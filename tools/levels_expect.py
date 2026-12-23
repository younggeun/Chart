"""4시간봉 레벨 기댓값 파일 만들기: 스크리너의 screener/levels.py를 합성 봉에 그대로 돌린다.

python tools/levels_expect.py <screener-claude 폴더>   (numpy, pandas 필요)
합성 봉을 일봉 자리에 넣고 숫자만 4시간봉 것으로 바꾼다. 결과는 tools/levels_expect.json, 비교는 node tools/levels_check.js
"""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, sys.argv[1])
from screener import levels as L  # noqa: E402

L.TF = {"D": {"k": 3, "merge": 1.0, "swing": 240, "vp": 120, "pre": "4H "}}


def bars(n, seed, start, wave, noise):
    rng = np.random.default_rng(seed)
    t = np.arange(n)
    c = start * (1 + wave * np.sin(t / 9) + 1.6 * wave * np.sin(t / 61)) + rng.normal(0, start * noise, n)
    o = np.r_[c[0], c[:-1]]
    hi, lo = np.maximum(o, c) * (1 + rng.random(n) * 0.01), np.minimum(o, c) * (1 - rng.random(n) * 0.01)
    v = 1e5 * (1 + rng.random(n) * 3)
    return {k: [int(round(x)) for x in a] for k, a in zip("ohlcv", (o, hi, lo, c, v))}


def rising(n, start):   # 신고가: 위에 저항이 없음
    c = [start + 37 * i for i in range(n)]
    return {"o": c, "h": [x + 20 for x in c], "l": [x - 20 for x in c], "c": c, "v": [1000 + i % 7 for i in range(n)]}


CASES = {
    "보통": bars(300, 1, 10000, 0.12, 0.004),
    "고가주": bars(300, 2, 1180000, 0.08, 0.006),
    "저가주": bars(280, 3, 900, 0.15, 0.006),
    "좁은 폭": bars(260, 4, 50000, 0.01, 0.004),
    "봉이 적음": bars(30, 5, 20000, 0.1, 0.01),
    "일곱 봉": bars(7, 6, 20000, 0.1, 0.01),
    "여섯 봉": bars(6, 7, 20000, 0.1, 0.01),
    "계속 오름": rising(130, 5000),
    "값이 안 움직임": {k: [3000] * 20 for k in "ohlcv"},
}

out = []
for name, b in CASES.items():
    n = len(b["c"])
    df = pd.DataFrame({"open": b["o"], "high": b["h"], "low": b["l"], "close": b["c"], "volume": b["v"]},
                      index=pd.bdate_range("2025-01-01", periods=n)).astype(float)
    lines = [{k: x[k] for k in ("kind", "price", "label", "src")} for x in L.sr_lines(df, float(df["close"].iloc[-1]))]
    out.append({"name": name, "bars": b, "lines": lines})
    print(name, n, [(x["label"], x["price"], x["src"]) for x in lines])
text = json.dumps(out, ensure_ascii=False, separators=(",", ":")).replace('{"name"', '\n{"name"')
Path(__file__).with_name("levels_expect.json").write_text(text + "\n", encoding="utf-8", newline="\n")
