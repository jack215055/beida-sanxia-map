#!/usr/bin/env python3
"""Merge Foundi active listings JSON into public/for-sale.json."""
import datetime
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / "public"
SHULIN_BEIDA_ROADS = {"學勤路", "學成路", "學林路", "學士路", "大雅路", "大成路", "佳園路三段", "桃子腳路", "大義路"}
ALIASES = {
    "皇翔四季會館": "四季會館",
    "名軒萬寶隆": "萬寶隆",
    "峇里島花園": "皇翔峇里島",
    "櫻花學no3品學區": "櫻花學品學區",
    "皇都第三期": "皇都3",
    "台北新界二期abc區": "台北新界d區",
}


def norm_name(s: str) -> str:
    s = re.sub(r"\s+", "", str(s or "")).lower()
    return re.sub(r"[・･·\-_/()（）]", "", s)


def num_of(s):
    m = re.search(r"([\d,.]+)", str(s or ""))
    return float(m.group(1).replace(",", "")) if m else None


def main():
    if len(sys.argv) < 2:
        print("Usage: merge_forsale.py <raw_listings.json>")
        sys.exit(1)
    raw_input = json.loads(Path(sys.argv[1]).read_text("utf-8"))
    rows = raw_input if isinstance(raw_input, list) else raw_input.get("rows", [])

    # Keep Sanxia + Shulin-side Beida roads, deduplicate
    seen = set()
    dedup = []
    for r in rows:
        rd = r.get("road", "")
        if rd.startswith("新北市 樹林區 ") and not any(rd.endswith(" " + s) for s in SHULIN_BEIDA_ROADS):
            continue
        key = (rd, r.get("community"), r.get("title"), r.get("price"), r.get("floor"), r.get("totalPing"))
        if key in seen:
            continue
        seen.add(key)
        dedup.append(r)

    beida = json.loads((ROOT / "communities.json").read_text("utf-8"))["features"]
    old = json.loads((ROOT / "old-communities.json").read_text("utf-8"))["features"]
    name_to_id = {}
    all_coms = []
    for f in beida + old:
        p = f["properties"]
        cid = p["id"]
        names = [p.get("name"), p.get("lejuName")]
        for n in list(names):
            if n and "/" in n:
                names.extend(n.split("/"))
        for n in names:
            k = norm_name(n)
            if k and k not in name_to_id:
                name_to_id[k] = cid
        all_coms.append((cid, norm_name(p.get("lejuName") or p.get("name"))))

    by_com = defaultdict(list)
    matched = 0
    for r in dedup:
        cn = norm_name(r.get("community"))
        if not cn:
            continue
        cn = norm_name(ALIASES.get(cn, cn))
        cid = name_to_id.get(cn)
        if not cid:
            for cand_id, cnorm in all_coms:
                if len(cn) >= 3 and (cnorm.startswith(cn) or cn.startswith(cnorm)):
                    cid = cand_id
                    break
        if not cid:
            continue
        matched += 1
        by_com[cid].append({
            "t": r.get("title", ""),
            "p": num_of(r.get("price")),
            "u": num_of(r.get("unit")),
            "fl": r.get("floor", ""),
            "tp": num_of(r.get("totalPing")),
            "mp": num_of(r.get("mainPing")),
            "rm": r.get("rooms", ""),
            "ty": r.get("type", ""),
            "src": r.get("source", ""),
            "cnt": r.get("count", ""),
            "pk": bool(r.get("hasParking")),
            "rd": r.get("road", ""),
        })

    today = datetime.datetime.now().strftime("%Y-%m-%d")
    out = {"updated": today, "totalMatched": matched, "byCommunity": dict(by_com)}
    (ROOT / "for-sale.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), "utf-8")
    print(f"Updated for-sale.json ({today}): {matched} listings across {len(by_com)} communities")


if __name__ == "__main__":
    main()
