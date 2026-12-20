"""Clip New Taipei's open TWD97 zoning data to the two official plan boundaries.

Pass the zoning ZIP and the plan-boundary ZIP from dataset fe26e0a5-54c2-4876-bbc7-150243c048f5.
Requires pyshp, Shapely and pyproj for data preparation only.
"""
import argparse
import io
import json
from collections import Counter
from pathlib import Path
from zipfile import ZipFile

import shapefile
from pyproj import Transformer
from shapely import make_valid, set_precision, transform
from shapely.geometry import mapping, shape

PLANS = {'60': '三峽都市計畫', '73': '臺北大學社區特定區計畫'}
SOURCE = 'https://data.ntpc.gov.tw/datasets/fe26e0a5-54c2-4876-bbc7-150243c048f5'


def read_shapefile(path):
    with ZipFile(path) as archive:
        parts = {Path(name).suffix: io.BytesIO(archive.read(name))
                 for name in archive.namelist() if Path(name).suffix in ('.shp', '.shx', '.dbf')}
    return shapefile.Reader(shp=parts['.shp'], shx=parts['.shx'], dbf=parts['.dbf'],
                            encoding='cp950')


def polygons(geometry):
    if geometry.geom_type == 'Polygon' and not geometry.is_empty:
        yield geometry
    elif geometry.geom_type in ('MultiPolygon', 'GeometryCollection'):
        for part in geometry.geoms:
            yield from polygons(part)


def rounded_coordinates(value):
    if isinstance(value, (list, tuple)):
        return [rounded_coordinates(item) for item in value]
    return round(value, 7)


def build(zoning_path, plans_path):
    to_wgs84 = Transformer.from_crs(3826, 4326, always_xy=True)
    with read_shapefile(plans_path) as reader:
        plan_areas = {
            row.record['key']: make_valid(shape(row.shape.__geo_interface__))
            for row in reader.iterShapeRecords() if row.record['key'] in PLANS
        }
    if plan_areas.keys() != PLANS.keys():
        raise ValueError('Official plan boundaries must include IDs 60 and 73')
    features = []
    with read_shapefile(zoning_path) as reader:
        for plan_id, plan in plan_areas.items():
            for row in reader.iterShapeRecords(bbox=plan.bounds):
                zone = row.record['ZONE'].strip()
                if not zone:
                    continue
                geometry = make_valid(shape(row.shape.__geo_interface__))
                clipped = geometry.intersection(plan)
                wgs84 = transform(clipped, to_wgs84.transform, interleaved=False)
                for part in polygons(set_precision(make_valid(wgs84), 1e-7)):
                    geometry_wgs84 = mapping(part)
                    geometry_wgs84['coordinates'] = rounded_coordinates(geometry_wgs84['coordinates'])
                    features.append({'type': 'Feature', 'geometry': geometry_wgs84,
                                     'properties': {'zone': zone, 'plan': PLANS[plan_id]}})
    return {'type': 'FeatureCollection', 'features': features, 'source': SOURCE}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('zoning_zip', type=Path)
    parser.add_argument('plan_zip', type=Path)
    parser.add_argument('--output', type=Path, default=Path('public/zoning.json'))
    args = parser.parse_args()
    result = build(args.zoning_zip, args.plan_zip)
    args.output.write_text(json.dumps(result, ensure_ascii=False, separators=(',', ':')) + '\n')
    print(Counter(f['properties']['plan'] for f in result['features']))
