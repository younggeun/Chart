"""받은 종목 데이터 검사. python -m tools.check_stock [폴더]"""
from __future__ import annotations

import collections
import gzip
import json
import sys
from pathlib import Path


def load(p: Path) -> dict:
    return json.loads(gzip.decompress(p.read_bytes()))


def main() -> None:
    out = Path(sys.argv[1] if len(sys.argv) > 1 else "docs/stock/data")
    items = json.loads((out / "list.json").read_text())["items"]
    bad: dict[str, list] = collections.defaultdict(list)
    ends, days, hours, main_kb, h1_kb = collections.Counter(), [], [], 0, 0
    for code, name, *_ in items:
        p = out / f"{code}.json.gz"
        d = load(p)
        main_kb += p.stat().st_size / 1000
        q = out / f"{code}.h1.json.gz"
        h1 = load(q) if q.exists() else {k: [] for k in "tohlcv"}
        h1_kb += q.stat().st_size / 1000 if q.exists() else 0
        ends[d["d"]["t"][-1]] += 1
        days.append(len(d["d"]["t"]))
        hours.append(len(h1["t"]))
        for tf, b in (("h1", h1), *((k, d[k]) for k in ("h4", "d", "w", "m"))):
            if any(y <= x for x, y in zip(b["t"], b["t"][1:])):
                bad[f"{tf} 날짜 순서"].append(name)
            if any(not (0 < lo <= min(o, c) + .01 and max(o, c) - .01 <= h) for o, h, lo, c in zip(b["o"], b["h"], b["l"], b["c"])):
                bad[f"{tf} 고가·저가"].append(name)
        t, c = d["d"]["t"], d["d"]["c"]
        j = [f"{t[i]} {c[i] / c[i - 1] - 1:+.0%}" for i in range(1, len(c)) if not 0.69 < c[i] / c[i - 1] < 1.31]
        if j:
            bad["일봉 급변(30% 초과)"].append(f"{name} {j[:3]}")
        t, c = d["w"]["t"], d["w"]["c"]
        j = [f"{t[i]} {c[i] / c[i - 1] - 1:+.0%}" for i in range(1, len(c)) if not 0.45 < c[i] / c[i - 1] < 2.2]
        if j:
            bad["주봉 급변(2배)"].append(f"{name} {j[:3]}")
        if not h1["t"]:
            bad["1시간봉 없음"].append(name)
            continue
        got = {x // 100 for x in h1["t"]}
        gap = [x for x, v in zip(d["d"]["t"], d["d"]["v"]) if x >= min(got) and x not in got and v]
        if len(gap) > 4:
            bad["1시간봉 빈 날 5일 이상"].append(f"{name} {len(gap)}일 {gap[:2]}")
        by = collections.defaultdict(list)
        for x, h, lo, cl, v in zip(h1["t"], h1["h"], h1["l"], h1["c"], h1["v"]):
            by[x // 100].append((h, lo, cl, v))
        for x, h, lo, cl, v in zip(*(d["d"][k] for k in "thlcv")):
            b = by.get(x)
            if b and (abs(max(r[0] for r in b) - h) > .02 or abs(min(r[1] for r in b) - lo) > .02 or b[-1][2] != cl or abs(sum(r[3] for r in b) - v) > 9):
                bad["1시간봉 합이 일봉과 다름"].append(f"{name} {x}")
                break
    last = ends.most_common(1)[0][0]
    print(f"검사 {len(items)}종목  마지막 날 {dict(ends.most_common(4))}  일봉 {min(days)}~{max(days)}개  1시간봉 {min(hours)}~{max(hours)}개  "
          f"기본 {main_kb / 1000:.1f}MB  1시간 {h1_kb / 1000:.1f}MB")
    for k, v in bad.items():
        print(f"검사 {k}: {len(v)}  {v[:12]}")
    print("검사 끝", last)


if __name__ == "__main__":
    main()
