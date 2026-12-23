import csv, pathlib, subprocess, concurrent.futures
base='https://storage.googleapis.com/sen1floods11/v1.1/data/flood_events/HandLabeled/'
root=pathlib.Path('data'); root.mkdir(exist_ok=True)
files=[(f, d) for row in csv.DictReader(open('manifest.csv')) for f,d in zip((row['image'],row['label']),('S1Hand','LabelHand'))]
def download(pair):
 f,d=pair
 if pathlib.Path(f).name != f or not f.endswith(".tif"): raise ValueError("Invalid tile filename")
 out=root/f
 if out.exists() and out.stat().st_size>500:return f,True
 try:
  subprocess.run(['curl','-fLsS','--retry','2','--connect-timeout','12','--max-time','240',base+d+'/'+f,'-o',str(out)+'.tmp'],capture_output=True,check=True)
  pathlib.Path(str(out)+'.tmp').replace(out)
  return f,True
 except subprocess.CalledProcessError:return f,False
failed=[]
with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
 for i,(f,ok) in enumerate(pool.map(download,files),1):
  if not ok: failed.append(f); print('FAILED',f,flush=True)
  if i%10==0:print(i,'/',len(files),flush=True)

if failed: raise SystemExit(f"{len(failed)} downloads failed; rerun before training")
