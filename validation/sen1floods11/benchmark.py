"""Train on pixels from selected events; select model and threshold on validation
data, then evaluate two untouched test partitions. Labels are WATER, not newly
flooded area or crop loss. No Vercel/CDSE connection is needed."""
import argparse,csv,json,pathlib,collections
import numpy as np
from sklearn.tree import DecisionTreeClassifier, export_text
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import make_pipeline

THRESHOLDS=np.arange(.1,.91,.05)

def scores(y,p):
    y=y.astype(bool); p=p.astype(bool)
    tp=int(np.sum(y&p));fp=int(np.sum(~y&p));fn=int(np.sum(y&~p));tn=int(np.sum(~y&~p))
    div=lambda a,b: float(a/b) if b else None
    return {'n':len(y),'water':tp+fn,'tp':tp,'fp':fp,'fn':fn,'tn':tn,'iou':div(tp,tp+fp+fn),'f1':div(2*tp,2*tp+fp+fn),'precision':div(tp,tp+fp),'recall':div(tp,tp+fn),'accuracy':div(tp+tn,len(y))}
def inputs(path,manifest):
    groups=collections.defaultdict(list); missing=[]; excluded=[]
    rows=list(csv.DictReader(manifest.open()))
    assert len(set(r['image'] for r in rows))==len(rows)
    for r in rows:
        f=path/(pathlib.Path(r['image']).stem+'.npz')
        if not f.exists():missing.append(r['image']);continue
        with np.load(f) as d:
            x=d['x']; y=d['y']
        if not len(y):
            excluded.append({'image':r['image'],'split':r['split'],'reason':'no valid paired pixels'})
            continue
        groups[r['split']].append((r['event'],r['image'],x,y))
    if missing: raise ValueError(f'{len(missing)} missing samples: '+','.join(missing))
    return groups,excluded
def combined(rows):
    return np.concatenate([r[2] for r in rows]),np.concatenate([r[3] for r in rows])
def features(x):
    return np.column_stack([x,x[:,0]-x[:,1]])
def best_threshold(y,prob):
    return max((float(t) for t in THRESHOLDS),key=lambda t: (scores(y,prob>=t)['iou'] or 0,-abs(t-.5)))
def main(args):
    g,excluded=inputs(args.samples,args.manifest)
    tr,va,te,geo=[g[s] for s in ('train','valid','test','geo_test')]
    assert not set(r[0] for r in geo)&set(r[0] for r in tr+va+te)
    x,y=combined(tr); xv,yv=combined(va)
    assert len(np.unique(y))==2 and len(np.unique(yv))==2
    models={
      'logistic':make_pipeline(StandardScaler(),LogisticRegression(class_weight='balanced',max_iter=200,random_state=42)),
      'tree_depth_6':DecisionTreeClassifier(max_depth=6,min_samples_leaf=300,class_weight='balanced',random_state=42),
    }
    for m in models.values(): m.fit(features(x),y)
    vpred={k:m.predict_proba(features(xv))[:,1] for k,m in models.items()}
    baseline=max((float(t) for t in np.arange(-32,-9,.25)),key=lambda t:scores(yv,xv[:,1]<t)['iou'] or 0)
    thresholds={k:best_threshold(yv,p) for k,p in vpred.items()}
    valid={'vh_threshold':scores(yv,xv[:,1]<baseline),**{k:scores(yv,p>=thresholds[k]) for k,p in vpred.items()}}
    winner=max(valid,key=lambda k:valid[k]['iou'] or 0)
    report={'dataset':'Sen1Floods11 v1.1 hand labels; water vs. non-water','selected':winner,'excluded_chips':excluded,'split_counts':{k:len(v) for k,v in g.items()},'pixel_counts':{k:int(sum(len(r[3]) for r in v)) for k,v in g.items()},'validation_metrics':valid,'always_dry_validation':scores(yv,np.zeros(len(yv),dtype=bool)),'validation_calibration':{'vh_threshold_db':baseline,'probability_thresholds':thresholds},'test':{}}
    for name, rows in [('event_overlap_test',te),('geographic_holdout_test',geo)]:
        xx,yy=combined(rows)
        def predict(key, xx):
            return xx[:,1]<baseline if key=='vh_threshold' else models[key].predict_proba(features(xx))[:,1]>=thresholds[key]
        report['test'][name]={'always_dry':scores(yy,np.zeros(len(yy),dtype=bool)),'models':{k:scores(yy,predict(k,xx)) for k in valid},'selected_by_event':{country:scores(yy0,predict(winner,xx0)) for country in sorted(set(r[0] for r in rows)) for xx0,yy0 in [combined([r for r in rows if r[0]==country])]}}
    tree=models['tree_depth_6'].tree_
    scaler,lr=models['logistic'].steps[0][1],models['logistic'].steps[1][1]
    artifact={'feature_order':['VV_dB','VH_dB','VV_minus_VH_dB'],'input_domain':'Sen1Floods11 Earth Engine Sentinel-1 GRD sigma0 dB; not verified for CDSE terrain-normalized means','selected':winner,'vh_threshold_db':baseline,'logistic':{'mean':scaler.mean_.tolist(),'scale':scaler.scale_.tolist(),'coef':lr.coef_[0].tolist(),'intercept':float(lr.intercept_[0]),'threshold':thresholds['logistic']},'tree_depth_6':{'left':tree.children_left.tolist(),'right':tree.children_right.tolist(),'feature':tree.feature.tolist(),'cut':tree.threshold.tolist(),'water_probability':(tree.value[:,0,1]/tree.value[:,0,:].sum(axis=1)).tolist(),'threshold':thresholds['tree_depth_6']}}
    args.report.write_text(json.dumps(report,indent=2)+'\n')
    args.model.write_text(json.dumps(artifact,indent=2)+'\n')
    print(json.dumps(report,indent=2))

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--samples',type=pathlib.Path,default=pathlib.Path('samples'));p.add_argument('--manifest',type=pathlib.Path,default=pathlib.Path('manifest.csv'));p.add_argument('--report',type=pathlib.Path,default=pathlib.Path('metrics.json'));p.add_argument('--model',type=pathlib.Path,default=pathlib.Path('model.json'));main(p.parse_args())
