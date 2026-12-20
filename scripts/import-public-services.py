"""Import official New Taipei camera locations and scheduled garbage stops."""
from pathlib import Path
import json

root = Path(__file__).resolve().parents[1]
work = root / 'work'
public = root / 'public'
checked = '2026/11/27'
base = 'https://data.ntpc.gov.tw/datasets/'

def point(row):
    try:
        x, y = float(row['longitude']), float(row['latitude'])
    except (KeyError, ValueError, TypeError):
        return None
    return [x, y] if 121.356 <= x <= 121.390 and 24.926 <= y <= 24.956 else None

def feature(coordinates, properties):
    return {'type': 'Feature', 'geometry': {'type': 'Point', 'coordinates': coordinates}, 'properties': properties}

path = public / 'government.json'
features = [f for f in json.loads(path.read_text())['features'] if f['properties']['category'] not in ('cctv', 'garbage')]
cameras = []
for row in json.loads((work / 'cctv.json').read_text()):
    coordinates = point(row)
    if coordinates is None:
        continue
    cameras.append(feature(coordinates, {'category': 'cctv', 'name': row['address'], 'cameraId': row['areacode'], 'cameraUrl': 'https://atis.ntpc.gov.tw/ATIS/ShowFrame4CCTV/' + row['areacode'], 'source': '新北市政府交通局', 'sourceUrl': base + '157501bf-f1cd-4838-92a7-612770351e43', 'checked': checked}))

stops = {}
seen = set()
rows = json.loads((work / 'garbage.json').read_text())
for page in (1, 2):
    rows += json.loads((work / ('garbage-page' + str(page) + '.json')).read_text())
days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
for row in rows:
    coordinates = point(row)
    if coordinates is None:
        continue
    identity = tuple(row.get(key, '') for key in ('lineid', 'rank', 'name', 'time', 'longitude', 'latitude'))
    if identity in seen:
        continue
    seen.add(identity)
    key = (row['name'], *coordinates)
    if key not in stops:
        stops[key] = feature(coordinates, {'category': 'garbage', 'name': row['name'], 'district': row['city'], 'village': row['village'], 'source': '新北市政府環境保護局', 'sourceUrl': base + 'edc3ad26-8ae7-4916-a00b-bc6048d19bf8', 'checked': checked, 'schedules': []})
    schedule = {'routeId': row['lineid'], 'route': row['linename'], 'time': row['time'], 'memo': row['memo']}
    for prefix in ('garbage', 'recycling', 'foodscraps'):
        schedule[prefix + 'Days'] = [i for i, day in enumerate(days) if row.get(prefix + day) == 'Y']
    stops[key]['properties']['schedules'].append(schedule)
for stop in stops.values():
    stop['properties']['schedules'].sort(key=lambda row: (row['time'], row['routeId']))
features += cameras + list(stops.values())
path.write_text(json.dumps({'type': 'FeatureCollection', 'features': features}, ensure_ascii=False, separators=(',', ':')))
print(json.dumps({'cameras': len(cameras), 'scheduledStops': len(stops), 'scheduleRows': len(seen), 'features': len(features)}))
