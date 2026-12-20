"""Add the official New Taipei main-route geometry to the local bus network."""
import json
import re
import sys
from pathlib import Path

network_path = Path(__file__).resolve().parents[1] / 'public/bus-network.json'
network = json.loads(network_path.read_text())
directions = {(s['routeId'], int(s['goBack'])) for s in network['stops']}
shapes = {}
for row in json.loads(Path(sys.argv[1]).read_text()):
    route, direction = row['RouteID'], row['GoBack']
    if row['SubRouteID'] != -1 or (route, direction) not in directions:
        continue
    wkt = re.fullmatch(r'LINESTRING\s*\((.+)\)', row['wkt'])
    key = f'{route}/{direction}'
    if not wkt or key in shapes:
        raise ValueError(f'Unexpected or duplicate official geometry for {key}')
    coordinates = [[round(float(value), 6) for value in point.split()]
                   for point in wkt[1].split(',')]
    if len(coordinates) < 2 or not all(
        len(p) == 2 and 119 < p[0] < 123 and 21 < p[1] < 27 for p in coordinates
    ):
        raise ValueError(f'Invalid WGS84 coordinates for {key}')
    shapes[key] = coordinates

missing = {f'{rid}/{direction}' for rid, direction in directions} - shapes.keys()
if missing:
    raise ValueError(f'Missing official geometry: {sorted(missing)}')
network['shapes'] = shapes
network_path.write_text(json.dumps(network, ensure_ascii=False, separators=(',', ':')))
print(f'{len(shapes)} directions, {len({route for route, _ in directions})} routes')
