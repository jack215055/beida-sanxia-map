import xml.etree.ElementTree as E,glob,json,pathlib
nodes={};ways={};rels={}
for f in glob.glob('tile*.osm'):
 for e in E.parse(f).getroot():
  t={x.get('k'):x.get('v') for x in e.findall('tag')}
  if e.tag=='node':nodes[e.get('id')]=(float(e.get('lon')),float(e.get('lat')),t)
  elif e.tag=='way':ways[e.get('id')]=([x.get('ref') for x in e.findall('nd')],t)
  elif e.tag=='relation':rels[e.get('id')]=([(x.get('ref'),x.get('role')) for x in e.findall('member') if x.get('type')=='way'],t)
def ring(ids):return [[nodes[n][0],nodes[n][1]] for n in ids if n in nodes]
def inside(p,r):
 x,y=p;v=False
 for a,b in zip(r,r[1:]+r[:1]):
  if (a[1]>y)!=(b[1]>y) and x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0]:v=not v
 return v
def center(r):return [sum(x[0] for x in r)/len(r),sum(x[1] for x in r)/len(r)]
communities=[]
for i,(ids,t) in ways.items():
 if t.get('landuse')=='residential' and t.get('name'):
  r=ring(ids)
  if len(r)>3:communities.append({'type':'Feature','geometry':{'type':'Polygon','coordinates':[r]},'properties':{'id':i,'name':t['name'],'center':center(r),'source':'OpenStreetMap','osm':'https://www.openstreetmap.org/way/'+i}})
for i,(ms,t) in rels.items():
 if t.get('landuse')=='residential' and t.get('name'):
  rs=[ring(ways[w][0]) for w,role in ms if w in ways and role=='outer']
  if rs:communities.append({'type':'Feature','geometry':{'type':'MultiPolygon','coordinates':[[r] for r in rs]},'properties':{'id':'r'+i,'name':t['name'],'center':center(rs[0]),'source':'OpenStreetMap','osm':'https://www.openstreetmap.org/relation/'+i}})
# Facts transcribed from the rendered Leju community list on 2026-11-26.
raw='''北大富御|大德路40號|0|33.98|40|Lc81133750dba02
北大品|學林路147號|1||33|L7ff127037c221f
早安北大29巴瓦|學林路91號|2|33.5|75|L22711509578b07
女王萬歲2|大德路7號|2|34.5|41|L3e01399473ac08
女王萬歲|三樹路175號|4|33.5|39|L7431137726ea7b
久年青田|學勤路239號|5|26.02|45|Le571114900bfa8
北大融園|學勤路521號|5|30.75|94|L0d2107392e14f8
大學1號院|大學路156-1號|6|33.54|42|L12c111224fd7f0
詠藝|學勤路13號|7|32.18|200|Le981383728f7cf
北大安置住宅|大學路1號|9|28.39|425|L6191038987de93
將捷MIT|大學路113號|9|32|155|L43810116475998
25藝|大觀路12-6號|9|34.02|34|L9291011702b55b
榮耀聖城基督徒社區|大學路206號|11|35|94|La4a99158f5e9a
文詠|學林路18號|11|30.69|60|Lcfa99814a121d
新北大|學勤路699號|11|31.83|54|L6d09904798b3d
皇勝秀鼎|學成路685號|12|29.51|67|L49f921981ad33'''
# Combine same-name mapped sections only when their centers are within about 500m.
merged=[];remap={}
for f in communities:
 d=f['properties'];m=next((x for x in merged if x['properties']['name']==d['name'] and sum((a-b)**2 for a,b in zip(x['properties']['center'],d['center']))<0.000025),None)
 if m:
  a=m['geometry'];b=f['geometry'];aa=a['coordinates'] if a['type']=='MultiPolygon' else [a['coordinates']];bb=b['coordinates'] if b['type']=='MultiPolygon' else [b['coordinates']]
  m['geometry']={'type':'MultiPolygon','coordinates':aa+bb}
 else:merged.append(f)
communities=merged
extra=[]
for line in raw.splitlines():
 n,a,age,ratio,h,slug=line.split('|');d={'name':n,'address':a,'age':int(age),'ratio':ratio,'households':int(h),'leju':'https://www.leju.com.tw/community/'+slug,'checked':'2026-11-26'}
 match=next((f for f in communities if f['properties']['name']==n),None)
 if match:match['properties'].update(d)
 else:extra.append(d)
buildings=[];pois=[]
for i,(ids,t) in ways.items():
 r=ring(ids)
 if len(r)<4:continue
 p=center(r)
 if t.get('building'):
  comm=next((f for f in communities if f['geometry']['type']!='Point' and any(inside(p,q[0]) for q in (f['geometry']['coordinates'] if f['geometry']['type']=='MultiPolygon' else [f['geometry']['coordinates']]))),None)
  prop={'id':i,'name':t.get('name','建築物'),'community':comm['properties']['id'] if comm else '', 'levels':t.get('building:levels',''),'address':t.get('addr:street','')+t.get('addr:housenumber','')}
  buildings.append({'type':'Feature','geometry':{'type':'Polygon','coordinates':[r]},'properties':prop})
 if t.get('name') and (t.get('amenity') in ['school','kindergarten','hospital','clinic','pharmacy','parking','bicycle_rental'] or t.get('shop') in ['supermarket','convenience'] or t.get('leisure')=='park'):
  pois.append({'type':'Feature','geometry':{'type':'Point','coordinates':p},'properties':{'name':t['name'],'category':t.get('amenity',t.get('shop',t.get('leisure'))) }})
for i,(x,y,t) in nodes.items():
 if t.get('name') and (t.get('amenity') in ['school','kindergarten','hospital','clinic','pharmacy','parking','bicycle_rental'] or t.get('shop') in ['supermarket','convenience'] or t.get('highway')=='bus_stop'):
  pois.append({'type':'Feature','geometry':{'type':'Point','coordinates':[x,y]},'properties':{'name':t['name'],'category':t.get('amenity',t.get('shop',t.get('highway')))}})
for name,fs in [('communities',communities),('buildings',buildings),('pois',pois)]:pathlib.Path('dist/'+name+'.json').write_text(json.dumps({'type':'FeatureCollection','features':fs},ensure_ascii=False,separators=(',',':')))
pathlib.Path('dist/unlocated.json').write_text(json.dumps(extra,ensure_ascii=False))
print('communities',len(communities),'buildings',len(buildings),'pois',len(pois),'unlocated',len(extra))
import unicodedata,re,csv,statistics
norm=lambda s:unicodedata.normalize('NFKC',s).replace('之','-').replace('號','').replace('臺','台')
addresses={}
for i,(x,y,t) in nodes.items():
 if t.get('addr:street') and t.get('addr:housenumber'):
  a=norm(t['addr:street']+t['addr:housenumber']);addresses.setdefault(a,[x,y])
for i,(ids,t) in ways.items():
 if t.get('addr:street') and t.get('addr:housenumber'):
  r=ring(ids)
  if r:addresses.setdefault(norm(t['addr:street']+t['addr:housenumber']),center(r))
# Match address points to mapped community boundary; unmatched facts stay unassigned.
for d in extra:
 p=addresses.get(norm(d['address']))
 if p:
  match=next((f for f in communities if f['geometry']['type']!='Point' and any(inside(p,q[0]) for q in (f['geometry']['coordinates'] if f['geometry']['type']=='MultiPolygon' else [f['geometry']['coordinates']]))),None)
  communities.append({'type':'Feature','geometry':{'type':'Point','coordinates':p},'properties':dict(d,id='leju'+d['leju'].split('/')[-1],center=p,source='樂居＋OSM門牌定位')})
addressfeatures=[]
for a,p in addresses.items():
 addressfeatures.append({'type':'Feature','geometry':{'type':'Point','coordinates':p},'properties':{'name':a+'號'}})
transactions=[]
seen=set()
for row in [r for fn in ['transactions.csv']+glob.glob('sales-*.csv') for r in csv.DictReader(open(fn,encoding='utf-8-sig'))]:
 if row['編號'] in seen:continue
 seen.add(row['編號'])
 a=unicodedata.normalize('NFKC',row['土地位置建物門牌']);m=re.search(r'(?:三峽區|樹林區)(.*?號)',a)
 if not m:continue
 p=addresses.get(norm(m[1]))
 if not p:continue
 comm=next((f for f in communities if f['geometry']['type']!='Point' and any(inside(p,q[0]) for q in (f['geometry']['coordinates'] if f['geometry']['type']=='MultiPolygon' else [f['geometry']['coordinates']]))),None)
 area=float(row['建物移轉總面積平方公尺'] or 0);price=float(row['總價元'] or 0);park=float(row['車位總價元'] or 0);pa=float(row['車位移轉總面積平方公尺'] or 0);unit=float(row['單價元平方公尺'] or 0)*3.305785/10000
 if area<=0 or unit<=0 or not (121.356<=p[0]<=121.390 and 24.926<=p[1]<=24.956):continue
 note=row['備註'];special=bool(re.search('親友|特殊關係|含增建|未登記|部分持分',note))
 d={'id':row['編號'],'address':a,'date':row['交易年月日'],'price':round(price/10000,1),'unit':round(unit,2),'area':round(area/3.305785,2),'parking':round(park/10000,1),'parkingArea':round(pa/3.305785,2),'rooms':row['建物現況格局-房'],'floor':row['移轉層次'],'totalFloors':row['總樓層數'] if re.search(r'建物0*1(?:車位|$)',row['交易筆棟數']) else '','note':note,'special':special,'use':row['主要用途'],'residential':row['主要用途']=='住家用','community':comm['properties']['id'] if comm else '', 'communityName':comm['properties']['name'] if comm else '未對應社區','built':row['建築完成年月']}
 transactions.append({'type':'Feature','geometry':{'type':'Point','coordinates':p},'properties':d})
for f in communities:
 d=f['properties'];ts=[t['properties'] for t in transactions if t['properties']['community']==d['id'] and not t['properties']['special'] and t['properties']['residential']]
 if ts:d['unit']=round(statistics.median(t['unit'] for t in ts),1);d['txCount']=len(ts)
 # observed building completion date, explicitly a transaction-derived age
 bs=[t['built'] for t in ts if re.fullmatch(r'\d{7}',t['built'] or '')]
 if bs and 'age' not in d:d['age']=2026-(1911+int(bs[0][:3]));d['ageSource']='成交建物完成年推算，僅供參考'
for f in communities:
 if f['geometry']['type']=='Point':continue
 ads=[a+'號' for a,p in addresses.items() if any(inside(p,q[0]) for q in (f['geometry']['coordinates'] if f['geometry']['type']=='MultiPolygon' else [f['geometry']['coordinates']]))]
 f['properties']['addresses']=ads
for b in buildings:
 cid=b['properties'].get('community');c=next((f['properties'] for f in communities if f['properties']['id']==cid),{})
 b['properties']['age']=c.get('age');b['properties']['unit']=c.get('unit')
for name,fs in [('communities',communities),('buildings',buildings),('addresses',addressfeatures),('transactions',transactions)]:pathlib.Path('dist/'+name+'.json').write_text(json.dumps({'type':'FeatureCollection','features':fs},ensure_ascii=False,separators=(',',':')))
print('located communities',len(communities),'address points',len(addressfeatures),'matched transactions',len(transactions))
