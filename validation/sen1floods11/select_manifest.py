import argparse, csv, random, collections
p=argparse.ArgumentParser();p.add_argument("--all",action="store_true",help="Use every official hand-labeled chip instead of the fixed pilot sample");args=p.parse_args()
rng=random.Random(20261223)
countries={'India','Pakistan','Sri-Lanka','Bolivia'}
splits=collections.defaultdict(list)
for split in ('train','valid','test','bolivia'):
 for a,b in csv.reader(open(split+'.csv')):
  country=a.split('_')[0]
  group='geo_test' if country in countries else split
  splits[(group,country)].append((group,country,a,b))
output=[]
for (split, country),rows in sorted(splits.items()):
 rng.shuffle(rows)
 cap={'train':4,'valid':2,'test':2,'geo_test':5}[split]
 output.extend(rows if args.all else rows[:cap])
rng.shuffle(output)
with open('manifest.csv','w') as f:
 w=csv.writer(f);w.writerow(['split','event','image','label']);w.writerows(output)
print(collections.Counter(x[0] for x in output))
