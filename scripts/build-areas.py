"""Retain mapped park and school polygons from the existing OSM snapshot."""
import json
from pathlib import Path
import xml.etree.ElementTree as ET

root = Path(__file__).resolve().parents[1]
nodes, ways, relations = {}, {}, {}
for path in sorted(root.glob('tile*.osm')):
    for element in ET.parse(path).getroot():
        tags = {tag.get('k'): tag.get('v') for tag in element.findall('tag')}
        identity = element.get('id')
        if element.tag == 'node':
            nodes[identity] = [float(element.get('lon')), float(element.get('lat'))]
        elif element.tag == 'way':
            ways[identity] = ([node.get('ref') for node in element.findall('nd')], tags)
        elif element.tag == 'relation':
            relations[identity] = ([(member.get('ref'), member.get('role')) for member in element.findall('member') if member.get('type') == 'way'], tags)

def category(tags):
    if tags.get('leisure') in ('park', 'garden'):
        return 'park'
    if tags.get('amenity') in ('school', 'university', 'college'):
        return 'school'

def ring(identity):
    refs = ways.get(identity, ([], {}))[0]
    coordinates = [nodes[ref] for ref in refs if ref in nodes]
    return coordinates if len(coordinates) >= 4 and coordinates[0] == coordinates[-1] else None

features = []
for identity, (_, tags) in ways.items():
    kind, coordinates = category(tags), ring(identity)
    if not kind or not coordinates:
        continue
    features.append({'type': 'Feature', 'properties': {'id': identity, 'name': tags.get('name', ''), 'category': kind, 'source': 'OpenStreetMap'}, 'geometry': {'type': 'Polygon', 'coordinates': [coordinates]}})
for identity, (members, tags) in relations.items():
    kind = category(tags)
    if not kind:
        continue
    rings = [ring(ref) for ref, role in members if role == 'outer']
    polygons = [[coordinates] for coordinates in rings if coordinates]
    if polygons:
        features.append({'type': 'Feature', 'properties': {'id': 'r' + identity, 'name': tags.get('name', ''), 'category': kind, 'source': 'OpenStreetMap'}, 'geometry': {'type': 'MultiPolygon', 'coordinates': polygons}})
(root / 'public' / 'areas.json').write_text(json.dumps({'type': 'FeatureCollection', 'features': features}, ensure_ascii=False, separators=(',', ':')))
print(f'{len(features)} mapped park and school areas')
