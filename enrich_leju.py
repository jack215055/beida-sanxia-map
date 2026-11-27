import json,re,csv,copy
from pathlib import Path
root=Path(__file__).parent
facts=json.loads((root/'data/leju-basic-20261127.json').read_text())
c=json.loads((root/'public/communities.json').read_text())
# Keep original OSM geometry separately so the import can be repeated.
base=root/'data/osm-communities-before-leju-1127.json'
if not base.exists():base.write_text(json.dumps(c,ensure_ascii=False,separators=(',',':')))
c=json.loads(base.read_text())
addresses=json.loads((root/'public/addresses.json').read_text())['features']
def norm(s):return s.replace('之','-').replace('臺','台').replace(' ','')
idx={norm(f['properties']['name']):f['geometry']['coordinates'] for f in addresses}
aliases={'早安北大二三行館':'二三行館','北大悅園':'悅園','皇翔玉鼎/創富i-cashier':'皇翔玉鼎','耕讀園/濟弘三期':'耕讀園','北大臻善美':'臻善美','遠雄翡冷翠':'翡冷翠','遠雄京都':'大學京都','濟弘四期':'哈佛學園','濟弘大廈/濟弘二期':'哈佛學園2','遠雄耶魯':'大學耶魯','遠雄碧連天':'碧連天','舘藏/館藏':'館藏','爵仕悅':'爵士悅','中悅夏宮維也納區':'中悅維也納','中悅夏宮彼得堡':'中悅彼得堡','心六藝':'新六藝','北大馥園':'馥園','遠雄大學哈佛':'大學哈佛','北大逸園':'逸園','遠雄大學劍橋':'大學劍橋','碧城秀墅2祥龍尊邸':'祥龍尊邸','日內瓦花園會館':'日內瓦花園','遠雄大學風呂':'大學風呂','北大菁英':'北大精英館','達人生活':'達人生活館','麗寶維也納花園':'麗寶ABC','博士林':'博士林社區','Yes歐洲':'YES歐洲','雙囍臨門':'雙囍','大學1號院/早安北大27':'大學1號院','北大隆恩安置宅/北大青年社會住宅':'北大安置住宅','榮耀聖城':'榮耀聖城基督徒社區','麗寶康橋水花園':'康橋水花園','遠雄紫京城':'紫京城'}
locations=json.loads((root/'data/leju-location-sources-20261127.json').read_text())
allfields=list(dict.fromkeys(k for r in facts for k in r['fields'] if k!='地址'))
used=set();report=[]
for row in facts:
 fields=row['fields'];name=row['name'];address=fields.get('地址','');url=row['url'].split('?')[0]
 targets=[f for f in c['features'] if f['properties']['name']==aliases.get(name,name)]
 target=targets[0] if len(targets)==1 and targets[0]['properties']['id'] not in used else None
 if target is None:
  coord=idx.get(norm(address)) or locations.get(name,{}).get('coordinates');target={'type':'Feature','geometry':{'type':'Point','coordinates':coord} if coord else None,'properties':{'id':url.rsplit('/',1)[-1],'name':name,'center':coord,'source':'樂居基本資料；OSM門牌定位' if coord else '樂居基本資料；尚無可核對定位','addresses':[]}}
  c['features'].append(target)
 d=target['properties'];used.add(d['id']);d.update(leju=url,lejuName=name,lejuCanonical=True,address=address,lejuChecked='2026/11/27',lejuFacts={k:v for k,v in fields.items() if v and v!='--'})
 d['locationNote']='社區位置依 OSM 同名社區範圍或完整門牌對應，非地籍界線。' if d.get('center') else '目前圖資尚無可核對的社區座標；可查閱完整基本資料，暫不在地圖標點。'
 if name in locations:
  d['locationNote']=locations[name]['note'];d['locationSource']=locations[name]['source']
 # Clear previous inferred core fields when the selected authoritative source lacks them.
 for k in ['age','households','ratio']:d[k]=None
 for key,field,pattern in [('households','總戶數',r'^(\d+)\s*戶'),('age','屋齡',r'^(\d+)\s*年')]:
  m=re.search(pattern,fields.get(field,''))
  if m:d[key]=int(m[1])
 d['ageSource']='樂居基本資料，核對日期 2026/11/27；屋齡依來源顯示。'
 ratio=fields.get('公設比','').replace('％','').replace('%','').strip()
 if re.fullmatch(r'[\d.]+(?:~[\d.]+)?',ratio):d['ratio']=ratio
 report.append({'社區':name,'地址':address,**{k:fields.get(k) or '樂居未提供' for k in allfields},'地圖定位':'已對應' if d.get('center') else '尚無精確位置','來源':url,'核對日期':'2026/11/27'})
for f in c['features']:
 if f['properties']['id'] not in used:
  for k in ['leju','lejuName','lejuChecked','lejuFacts','lejuCanonical']:f['properties'].pop(k,None)
(root/'public/communities.json').write_text(json.dumps(c,ensure_ascii=False,separators=(',',':')))
b=json.loads((root/'public/buildings.json').read_text());ci={f['properties']['id']:f['properties'] for f in c['features']}
for f in b['features']:
 d=ci.get(f['properties'].get('community'),{})
 if d.get('lejuCanonical'):f['properties']['age']=d['age']
(root/'public/buildings.json').write_text(json.dumps(b,ensure_ascii=False,separators=(',',':')))
for filename in ['樂居社區資料核對表.csv','北大101社區完整資料.csv']:
 with (root.parents[1]/'outputs'/filename).open('w',encoding='utf-8-sig',newline='') as h:
  w=csv.DictWriter(h,fieldnames=list(report[0]));w.writeheader();w.writerows(report)
print(json.dumps({'source':len(facts),'imported':len(used),'located':sum(bool(f['properties'].get('center')) for f in c['features'] if f['properties'].get('lejuCanonical')),'unlocated':[f['properties']['lejuName'] for f in c['features'] if f['properties'].get('lejuCanonical') and not f['properties'].get('center')]},ensure_ascii=False))
assert len(facts)==len(used)==101
