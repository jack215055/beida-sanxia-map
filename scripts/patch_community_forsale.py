#!/usr/bin/env python3
"""Patch one community's detailed Foundi listings into public/for-sale.json."""
import datetime
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / "public"


def compact_sellers(listings):
    """Group concurrent listings by (store or src, price) keeping earliest/most recent time."""
    by_key = {}
    for s in listings or []:
        src = (s.get("src") or "").strip()
        store = (s.get("store") or "").strip()
        price = s.get("price")
        time_txt = (s.get("time") or "").strip()
        label = store if store else src
        key = (label, price)
        if key not in by_key:
            by_key[key] = {
                "src": src,
                "st": store,
                "p": price,
                "fs": time_txt,
                "srcs": [src] if src else [],
            }
        else:
            if src and src not in by_key[key]["srcs"]:
                by_key[key]["srcs"].append(src)
    out = []
    for v in by_key.values():
        entry = {"src": "/".join(v["srcs"]) if v["srcs"] else v["src"], "p": v["p"]}
        if v["st"]:
            entry["st"] = v["st"]
        if v["fs"]:
            entry["fs"] = v["fs"]
        out.append(entry)
    out.sort(key=lambda x: (x.get("p") or 9e9, x.get("st") or x.get("src") or ""))
    return out


def main():
    if len(sys.argv) < 3:
        print("Usage: patch_community_forsale.py <community_id> <extracted.json> [road_default]")
        sys.exit(1)
    cid = sys.argv[1]
    raw = json.loads(Path(sys.argv[2]).read_text("utf-8"))
    road_default = sys.argv[3] if len(sys.argv) > 3 else "新北市 三峽區"

    fs_path = ROOT / "for-sale.json"
    data = json.loads(fs_path.read_text("utf-8"))

    # Preserve existing road if we can match by floor+ping
    old_list = data.get("byCommunity", {}).get(cid, [])
    road_by_spec = {
        (it.get("fl", ""), round(float(it.get("tp") or 0), 1)): it.get("rd", "")
        for it in old_list
        if it.get("rd")
    }

    new_list = []
    for r in raw:
        fl = r.get("floor") or ""
        tp = r.get("totalPing")
        rd = r.get("road") or road_by_spec.get((fl, round(float(tp or 0), 1))) or road_default
        sellers = compact_sellers(r.get("listings"))
        item = {
            "id": r.get("id", ""),
            "t": r.get("title", ""),
            "p": r.get("price"),
            "u": r.get("unit"),
            "fl": fl,
            "tp": tp,
            "mp": r.get("mainPing"),
            "rm": r.get("rooms", ""),
            "ty": r.get("type", ""),
            "src": sellers[0]["src"] if sellers else "",
            "cnt": f"{r.get('totalPeriodListings') or len(r.get('listings') or [])}筆",
            "pk": "車位" in str(r.get("title", "")) or "平車" in str(r.get("title", "")) or "車" in str(r.get("title", "")),
            "rd": rd,
            "fs": (r.get("periodStart") or "").replace("/", "-"),
        }
        if r.get("allFirstSeen") and r.get("allFirstSeen") != r.get("periodStart"):
            item["afs"] = r["allFirstSeen"].replace("/", "-")
        diff = r.get("diff") or 0
        if diff or (r.get("high") and r.get("low") and r.get("high") != r.get("low")):
            item["chg"] = {"diff": diff, "high": r.get("high"), "low": r.get("low")}
        if sellers:
            item["sellers"] = sellers
        new_list.append(item)

    data.setdefault("byCommunity", {})[cid] = new_list
    data["updated"] = datetime.datetime.now().strftime("%Y-%m-%d")
    data["totalMatched"] = sum(len(v) for v in data["byCommunity"].values())
    fs_path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), "utf-8")
    print(f"Patched {cid}: {len(new_list)} units (totalMatched={data['totalMatched']})")


if __name__ == "__main__":
    main()
