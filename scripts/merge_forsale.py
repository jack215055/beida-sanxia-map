#!/usr/bin/env python3
"""Merge Foundi active listings JSON into public/for-sale.json (deduplicated per unit)."""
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


def unit_key(cid: str, item: dict):
    if item.get("id"):
        return ("id", cid, str(item["id"]))
    fl = re.sub(r"\s+", "", str(item.get("fl") or item.get("floor") or ""))
    tp = round(float(item.get("tp") or num_of(item.get("totalPing")) or 0), 1)
    mp = round(float(item.get("mp") or num_of(item.get("mainPing")) or 0), 1)
    rm = re.sub(r"\s+", "", str(item.get("rm") or item.get("rooms") or ""))
    return ("spec", cid, fl, tp, mp, rm)


def group_items(items_with_cid):
    grouped = defaultdict(list)
    for cid, item in items_with_cid:
        grouped[unit_key(cid, item)].append((cid, item))

    by_com = defaultdict(list)
    total_units = 0
    for _, entries in grouped.items():
        cid = entries[0][0]
        base = dict(entries[0][1])
        sellers = []
        seen_seller = set()
        for _, it in entries:
            if isinstance(it.get("sellers"), list) and it["sellers"]:
                for s in it["sellers"]:
                    sk = (s.get("src", ""), s.get("st", ""), s.get("p"))
                    if sk in seen_seller:
                        continue
                    seen_seller.add(sk)
                    sellers.append({k: v for k, v in s.items() if v not in (None, "", [])})
            else:
                sk = (it.get("src", ""), it.get("st", ""), it.get("p"))
                if sk in seen_seller:
                    continue
                seen_seller.add(sk)
                seller = {"src": it.get("src", ""), "p": it.get("p")}
                if it.get("st"):
                    seller["st"] = it["st"]
                if it.get("fs"):
                    seller["fs"] = it["fs"]
                sellers.append(seller)
        sellers.sort(key=lambda s: (s.get("p") or 9e9, s.get("src", "")))
        prices = [s["p"] for s in sellers if s.get("p")]
        if prices:
            base["p"] = min(prices)
        if len(sellers) > 1 or any(s.get("st") or s.get("fs") for s in sellers):
            base["sellers"] = sellers
        if len(sellers) > 1:
            base["cnt"] = f"{len(sellers)}筆"
        by_com[cid].append(base)
        total_units += 1
    return dict(by_com), total_units


def main():
    if len(sys.argv) < 2:
        print("Usage: merge_forsale.py <raw_listings.json | --dedup-existing>")
        sys.exit(1)

    if sys.argv[1] == "--dedup-existing":
        existing = json.loads((ROOT / "for-sale.json").read_text("utf-8"))
        flat = [(cid, it) for cid, lst in existing.get("byCommunity", {}).items() for it in lst]
        by_com, total_units = group_items(flat)
        out = {
            "updated": existing.get("updated") or datetime.datetime.now().strftime("%Y-%m-%d"),
            "totalMatched": total_units,
            "byCommunity": by_com,
        }
        (ROOT / "for-sale.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), "utf-8")
        print(f"Deduplicated for-sale.json: {len(flat)} -> {total_units} unique units across {len(by_com)} communities")
        return

    raw_input = json.loads(Path(sys.argv[1]).read_text("utf-8"))
    rows = raw_input if isinstance(raw_input, list) else raw_input.get("rows", [])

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

    matched_items = []
    for r in rows:
        rd = r.get("road", "")
        if rd.startswith("新北市 樹林區 ") and not any(rd.endswith(" " + s) for s in SHULIN_BEIDA_ROADS):
            continue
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
        item = {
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
            "rd": rd,
        }
        if r.get("id"):
            item["id"] = r["id"]
        if r.get("firstSeen"):
            item["fs"] = str(r["firstSeen"])[:10]
        if r.get("latestPriceChange"):
            item["chg"] = r["latestPriceChange"]
        if isinstance(r.get("sellers"), list) and r["sellers"]:
            item["sellers"] = [
                {
                    "src": s.get("src", ""),
                    "st": s.get("store", ""),
                    "p": num_of(s.get("price")),
                    "fs": str(s.get("firstSeen", ""))[:10],
                    "hist": s.get("history") or [],
                }
                for s in r["sellers"]
            ]
        matched_items.append((cid, item))

    by_com, total_units = group_items(matched_items)
    today = datetime.datetime.now().strftime("%Y-%m-%d")
    out = {"updated": today, "totalMatched": total_units, "byCommunity": by_com}
    (ROOT / "for-sale.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), "utf-8")
    print(f"Updated for-sale.json ({today}): {total_units} unique units across {len(by_com)} communities")


if __name__ == "__main__":
    main()
