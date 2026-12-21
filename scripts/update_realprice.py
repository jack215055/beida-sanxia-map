#!/usr/bin/env python3
"""Fetch latest MOI real-price CSV (buy/sell + presale) and merge new Sanxia/Beida transactions."""
import csv
import io
import json
import re
import subprocess
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / "public"
URLS = [
    ("sale", "https://plvr.land.moi.gov.tw/Download?type=csv&fileName=f_lvr_land_a.csv"),
    ("presale", "https://plvr.land.moi.gov.tw/Download?type=csv&fileName=f_lvr_land_b.csv"),
]


def nfkc(s: str) -> str:
    return unicodedata.normalize("NFKC", str(s or "")).strip()


def norm_door(s: str) -> str:
    return re.sub(r"\s+", "", nfkc(s)).replace("之", "-").replace("號", "")


def in_ring(pt, ring):
    x, y = pt
    inside = False
    j = len(ring) - 1
    for i in range(len(ring)):
        xi, yi = ring[i]
        xj, yj = ring[j]
        if ((yi > y) != (yj > y)) and (x < (xj - xi) * (y - yi) / (yj - yi + 1e-18) + xi):
            inside = not inside
        j = i
    return inside


def contains(pt, feat):
    geom = feat.get("geometry") or {}
    gtype = geom.get("type")
    coords = geom.get("coordinates")
    if not coords or gtype == "Point":
        return False
    polys = coords if gtype == "MultiPolygon" else [coords]
    return any(in_ring(pt, poly[0]) and not any(in_ring(pt, hole) for hole in poly[1:]) for poly in polys)


def main():
    tx_path = ROOT / "transactions.json"
    com_path = ROOT / "communities.json"
    old_path = ROOT / "old-communities.json"
    bld_path = ROOT / "buildings.json"
    addr_path = ROOT / "addresses.json"

    tx_doc = json.loads(tx_path.read_text("utf-8"))
    com_doc = json.loads(com_path.read_text("utf-8"))
    old_doc = json.loads(old_path.read_text("utf-8"))
    bld_doc = json.loads(bld_path.read_text("utf-8"))
    addr_doc = json.loads(addr_path.read_text("utf-8"))

    known = {f["properties"]["id"] for f in tx_doc["features"] if f.get("properties", {}).get("id")}
    addr_idx = {}
    for f in addr_doc["features"]:
        k = norm_door(f["properties"].get("name", ""))
        if k and k not in addr_idx:
            addr_idx[k] = f["geometry"]["coordinates"]

    all_coms = com_doc["features"] + old_doc["features"]
    added = 0

    for kind, url in URLS:
        try:
            res = subprocess.run(
                ["curl", "-sSL", "--compressed", "--max-time", "30", url],
                capture_output=True,
                check=True,
            )
            raw = res.stdout.decode("utf-8-sig", errors="replace")
        except Exception as exc:
            print(f"Skip {kind}: {exc}")
            continue
        if "交易標的" not in raw:
            print(f"Skip {kind}: unexpected CSV format")
            continue
        reader = csv.DictReader(io.StringIO(raw))
        for row in reader:
            rid = (row.get("編號") or "").strip()
            if not rid or rid in known:
                continue
            district = nfkc(row.get("鄉鎮市區", ""))
            if district not in ("三峽區", "樹林區"):
                continue
            address = nfkc(row.get("土地位置建物門牌", ""))
            m = re.search(r"(?:三峽區|樹林區)(.*?號)", address)
            if not m:
                continue
            pt = addr_idx.get(norm_door(m.group(1)))
            if not pt:
                continue
            if not (121.350 <= pt[0] <= 121.395 and 24.915 <= pt[1] <= 24.960):
                continue
            try:
                area_sqm = float(row.get("建物移轉總面積平方公尺") or 0)
                unit_sqm = float(row.get("單價元平方公尺") or 0)
                total_price = float(row.get("總價元") or 0)
            except ValueError:
                continue
            unit = unit_sqm * 3.305785 / 10000.0
            if not (area_sqm > 0 and unit > 0):
                continue

            comm = next((c for c in all_coms if contains(pt, c)), None)
            note = nfkc(row.get("備註", ""))
            use = "預售屋" if kind == "presale" else nfkc(row.get("主要用途", ""))
            parking_price = float(row.get("車位總價元") or 0) / 10000.0
            parking_area = float(row.get("車位移轉總面積平方公尺") or 0) / 3.305785
            tx_doc["features"].append({
                "type": "Feature",
                "geometry": {"type": "Point", "coordinates": pt},
                "properties": {
                    "id": rid,
                    "address": address,
                    "date": nfkc(row.get("交易年月日", "")),
                    "price": round(total_price / 1000.0) / 10.0,
                    "unit": round(unit, 2),
                    "area": round(area_sqm / 3.305785, 2),
                    "parking": round(parking_price, 2),
                    "parkingArea": round(parking_area, 2),
                    "rooms": nfkc(row.get("建物現況格局-房", "")),
                    "floor": nfkc(row.get("移轉層次", "")),
                    "totalFloors": nfkc(row.get("總樓層數", "")) if re.search(r"建物0*1(?:車位|$)", nfkc(row.get("交易筆棟數", ""))) else "",
                    "note": note,
                    "special": bool(re.search(r"親友|特殊關係|含增建|未登記|部分持分", note)),
                    "residential": True if kind == "presale" else (use == "住家用"),
                    "use": use,
                    "community": comm["properties"]["id"] if comm else "__none__",
                    "communityName": comm["properties"]["name"] if comm else "未對應社區",
                    "built": nfkc(row.get("建築完成年月", "")),
                },
            })
            known.add(rid)
            added += 1

    print(f"New transactions added: {added} (total {len(tx_doc['features'])})")
    if not added:
        return

    tx_path.write_text(json.dumps(tx_doc, ensure_ascii=False, separators=(",", ":")), "utf-8")

    # Recompute community median unit & txCount
    by_com = {}
    for f in tx_doc["features"]:
        p = f["properties"]
        if p.get("special") or p.get("residential") is False:
            continue
        cid = p.get("community")
        if cid and cid != "__none__" and p.get("unit"):
            by_com.setdefault(cid, []).append(float(p["unit"]))

    com_units = {}
    for doc, path in [(com_doc, com_path), (old_doc, old_path)]:
        for f in doc["features"]:
            cid = f["properties"]["id"]
            vals = sorted(by_com.get(cid, []))
            if vals:
                n = len(vals)
                med = round(((vals[(n - 1) // 2] + vals[n // 2]) / 2.0), 1)
                f["properties"]["unit"] = med
                f["properties"]["txCount"] = n
                com_units[cid] = med
        path.write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")), "utf-8")

    for b in bld_doc["features"]:
        cid = b["properties"].get("community")
        if cid in com_units:
            b["properties"]["unit"] = com_units[cid]
    bld_path.write_text(json.dumps(bld_doc, ensure_ascii=False, separators=(",", ":")), "utf-8")


if __name__ == "__main__":
    main()
