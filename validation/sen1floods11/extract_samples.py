"""Extract a reproducible uniform, paired pixel sample from each labeled scene.
Run with a Python environment that provides osgeo.gdal and NumPy.
"""
import csv, hashlib, json, pathlib, argparse
import numpy as np
from osgeo import gdal
gdal.UseExceptions()

def run(data, manifest, output, n=16384):
    output.mkdir(parents=True, exist_ok=True)
    records=[]
    for row in csv.DictReader(manifest.open()):
        a,b=data/row['image'],data/row['label']
        if not (a.is_file() and b.is_file()): continue
        dst=output/(a.stem+'.npz')
        if dst.exists():
            continue
        try:
            radar, mask=gdal.Open(str(a)),gdal.Open(str(b))
            assert radar.RasterCount==2 and mask.RasterCount==1
            assert (radar.RasterXSize,radar.RasterYSize)==(mask.RasterXSize,mask.RasterYSize)==(512,512)
            assert np.allclose(radar.GetGeoTransform(),mask.GetGeoTransform(),atol=1e-10,rtol=0)
            assert radar.GetSpatialRef().IsSame(mask.GetSpatialRef())
            raw=radar.ReadAsArray(); lab=mask.ReadAsArray()
            assert set(np.unique(lab)).issubset({-1,0,1})
            keep=np.flatnonzero(np.isfinite(raw).all(axis=0).ravel() & np.isin(lab,[0,1]).ravel())
            if not keep.size:
                np.savez_compressed(dst,x=np.empty((0,2),dtype='float32'),y=np.empty(0,dtype='uint8'),valid_count=0)
                print('NO_VALID_PIXELS',a.name,flush=True); continue
            rng=np.random.default_rng(int(hashlib.sha256(a.name.encode()).hexdigest()[:16],16))
            sample=rng.choice(keep,min(n,len(keep)),replace=False)
            x=raw.reshape(2,-1)[:,sample].T.astype('float32')
            y=lab.ravel()[sample].astype('uint8')
            np.savez_compressed(dst,x=x,y=y,valid_count=len(keep))
            print(a.name,'valid',len(keep),'sampled',len(y),'water',int(y.sum()),flush=True)
        except Exception as e:
            print('INVALID',a.name,type(e).__name__,str(e)[:200],flush=True)

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--data',type=pathlib.Path,default=pathlib.Path('data'));p.add_argument('--manifest',type=pathlib.Path,default=pathlib.Path('manifest.csv'));p.add_argument('--output',type=pathlib.Path,default=pathlib.Path('samples')); args=p.parse_args()
    run(args.data,args.manifest,args.output)
