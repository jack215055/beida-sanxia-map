"""Add available public-service POIs from the already downloaded OSM snapshot."""
import xml.etree.ElementTree as E,json,pathlib,subprocess
nodes={};ways={}
for path in [pathlib.Path('tile'+str(i)+'.osm') for i in range(4)]:
 for e in E.parse(path).getroot():
  tags={t.get('k'):t.get('v') for t in e.findall('tag')}
  if e.tag=='node':nodes[e.get('id')]=(float(e.get('lon')),float(e.get('lat')),tags)
  elif e.tag=='way':ways[e.get('id')]=([n.get('ref') for n in e.findall('nd')],tags)
p=pathlib.Path('public/pois.json');data=json.loads(p.read_text());features=data['features'];seen={(f['properties']['name'],tuple(round(x,5) for x in f['geometry']['coordinates'])) for f in features}
for point,t in [(v[:2],v[2]) for v in nodes.values()]+[([sum(nodes[n][a] for n in ids if n in nodes)/sum(n in nodes for n in ids) for a in [0,1]],t) for ids,t in ways.values() if any(n in nodes for n in ids)]:
 cat=t.get('amenity') if t.get('amenity') in ['post_office','police','fire_station','townhall','marketplace'] else 'station' if t.get('railway')=='station' else None
 if not cat or not t.get('name'):continue
 key=(t['name'],tuple(round(x,5) for x in point))
 if key in seen:continue
 seen.add(key);features.append({'type':'Feature','geometry':{'type':'Point','coordinates':list(point)},'properties':{'name':t['name'],'category':cat}})
p.write_text(json.dumps(data,ensure_ascii=False,separators=(',',':')))
for icon in ['train-front','mail','landmark','store']:
 subprocess.run(['curl','--fail','--silent','--show-error','https://cdn.jsdelivr.net/npm/lucide-static@0.468.0/icons/'+icon+'.svg','-o','public/icon-'+icon+'.svg'],check=True)
print('POIs',len(features))
