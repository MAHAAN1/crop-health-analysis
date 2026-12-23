"""Verify model JSON is executable without scikit-learn, and independently
reproduce reported test confusion matrices using only NumPy."""
import argparse, pathlib, json, csv
import numpy as np
def predict(m,x,key):
    if key=='vh_threshold': return x[:,1]<m['vh_threshold_db']
    f=np.column_stack([x,x[:,0]-x[:,1]])
    if key=='logistic':
        o=m[key]
        z=(f-np.array(o['mean']))/np.array(o['scale'])
        p=1/(1+np.exp(-(z@np.array(o['coef'])+o['intercept'])))
        return p>=o['threshold']
    o=m[key]; nodes=np.zeros(len(x),dtype=int)
    feature=np.array(o['feature']);cut=np.array(o['cut']);left=np.array(o['left']);right=np.array(o['right']);prob=np.array(o['water_probability'])
    for _ in range(len(left)):
        active=left[nodes]!=-1
        if not active.any(): break
        n=nodes[active]
        nodes[active]=np.where(f[active,feature[n]]<=cut[n],left[n],right[n])
    assert (left[nodes]==-1).all()
    return prob[nodes]>=o['threshold']
def main():
    ap=argparse.ArgumentParser();ap.add_argument('--samples',type=pathlib.Path,default=pathlib.Path('samples'));ap.add_argument('--manifest',type=pathlib.Path,default=pathlib.Path('manifest.csv'));ap.add_argument('--report',type=pathlib.Path,default=pathlib.Path('metrics.json'));ap.add_argument('--model',type=pathlib.Path,default=pathlib.Path('model.json'));a=ap.parse_args()
    m=json.loads(a.model.read_text());r=json.loads(a.report.read_text())
    rows=list(csv.DictReader(a.manifest.open()))
    for split,report_key in [('test','event_overlap_test'),('geo_test','geographic_holdout_test')]:
        x=[];y=[]
        for row in rows:
            if row['split']!=split:continue
            with np.load(a.samples/(pathlib.Path(row['image']).stem+'.npz')) as d:
                x.append(d['x']);y.append(d['y'])
        x=np.concatenate(x);y=np.concatenate(y).astype(bool)
        for k,metrics in r['test'][report_key]['models'].items():
            p=predict(m,x,k);actual=[int(np.sum(y&p)),int(np.sum(~y&p)),int(np.sum(y&~p)),int(np.sum(~y&~p))]
            assert actual==[metrics[n] for n in ('tp','fp','fn','tn')],(split,k,actual)
            print(split,k,'PASS',actual)
if __name__=='__main__':main()
