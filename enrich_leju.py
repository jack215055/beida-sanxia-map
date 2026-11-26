import json,re,csv
from pathlib import Path
root=Path(__file__).parent
facts=list({x['url'].split('?')[0]:x for x in json.loads((root/'data/leju-basic-20261126.json').read_text())}.values())
c=json.loads((root/'public/communities.json').read_text()); matched=[];unmatched=[]
def norm(s):return s.replace('之','-').replace('臺','台').replace(' ','')
for row in facts:
 f=row['fields']; address=f.get('地址',''); url=row['url'].split('?')[0]
 candidates=[x for x in c['features'] if norm(address) in [norm(a) for a in [x['properties'].get('address',''),*x['properties'].get('addresses',[])]] and '號' in address]
 if len(candidates)!=1:
  candidates=[x for x in c['features'] if x['properties'].get('leju','').split('?')[0]==url]
 if len(candidates)!=1:unmatched.append(row['name']);continue
 d=candidates[0]['properties'];d.update(leju=url,lejuName=row['name'],address=address,lejuChecked='2026/11/26',lejuFacts={k:v for k,v in f.items() if v and v!='--'})
 for key,field,pattern in [('households','總戶數',r'^(\d+)\s*戶'),('age','屋齡',r'^(\d+)\s*年')]:
  m=re.search(pattern,f.get(field,''))
  if m:d[key]=int(m[1])
 if re.search(r'^\d+\s*年',f.get('屋齡','')):d['ageSource']='樂居基本資料，核對日期 2026/11/26；屋齡依來源顯示。'
 ratio=f.get('公設比','').replace('％','').replace('%','').strip()
 if re.fullmatch(r'[\d.]+(?:~[\d.]+)?',ratio):d['ratio']=ratio
 matched.append({'地圖社區':d['name'],'樂居社區':row['name'],'地址':address,'戶數':f.get('總戶數',''),'屋齡':f.get('屋齡',''),'公設比':f.get('公設比',''),'樓高':f.get('總樓高',''),'來源':url,'核對日期':'2026/11/26'})
(root/'public/communities.json').write_text(json.dumps(c,ensure_ascii=False,separators=(',',':')))
b=json.loads((root/'public/buildings.json').read_text());idx={x['properties']['id']:x['properties'] for x in c['features']}
for x in b['features']:
 d=idx.get(x['properties'].get('community'),{})
 if d.get('lejuChecked'):x['properties']['age']=d.get('age')
(root/'public/buildings.json').write_text(json.dumps(b,ensure_ascii=False,separators=(',',':')))
(root/'data').mkdir(exist_ok=True)
(root/'data/leju-basic-20261126.json').write_text(json.dumps(facts,ensure_ascii=False,indent=2))
out=root.parents[1]/'outputs/樂居社區資料核對表.csv'
with out.open('w',encoding='utf-8-sig',newline='') as h:
 w=csv.DictWriter(h,fieldnames=list(matched[0]));w.writeheader();w.writerows(matched)
print(json.dumps({'collected':len(facts),'matched':len(matched),'unmatched':unmatched},ensure_ascii=False))
