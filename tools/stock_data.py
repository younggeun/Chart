"""종목 차트 페이지(docs/stock/)용 데이터: 국내 주식과 ETF의 4시간·일·주·월봉.

python -m tools.stock_data                      전 종목 → docs/stock/data/
python -m tools.stock_data --only 000660,005930

일봉은 네이버(수정주가), 4시간봉은 야후 1시간봉을 묶어서 만든다. 주봉·월봉은 일봉을 묶고,
네이버에 없는 앞 기록(3,000일 이전)은 야후 일봉으로 잇는다.
종목마다 {코드}.json.gz 하나, 검색용 목록은 list.json. 파일이 많아 저장소에는 커밋하지 않는다.
"""
from __future__ import annotations

import argparse
import concurrent.futures as cf
import datetime as dt
import gzip
import json
import re
import threading
import time
from pathlib import Path

import requests

UA = {"User-Agent": "Mozilla/5.0 (compatible; trend-channel/1.0)"}
KST = dt.timezone(dt.timedelta(hours=9))
DAYS = 1500          # 일봉으로 남길 개수 (주봉은 받은 일봉 전부로 만든다)
local = threading.local()


def get(url: str, tries: int = 3, **params) -> requests.Response:
    if not hasattr(local, "s"):
        local.s = requests.Session()
        local.s.headers.update(UA)
    last = None
    for i in range(tries):
        try:
            r = local.s.get(url, params=params, timeout=20)
            if r.status_code == 200:
                return r
            last = RuntimeError(f"HTTP {r.status_code}")
            if r.status_code in (404, 422):   # 야후에 없는 종목
                break
        except requests.RequestException as e:
            last = e
        time.sleep(1.5 * (i + 1))
    raise last


def universe() -> list[dict]:
    out = []
    for mk, suf in (("KOSPI", "KS"), ("KOSDAQ", "KQ")):
        for page in range(1, 60):
            rows = get(f"https://m.stock.naver.com/api/stocks/marketValue/{mk}", page=page, pageSize=100).json().get("stocks") or []
            out += [{"code": x["itemCode"], "name": x["stockName"], "suf": suf, "type": x["stockEndType"]}
                    for x in rows if x.get("stockEndType") in ("stock", "etf")]
            if len(rows) < 100:
                break
    return out


def num(x: float):
    return int(x) if float(x).is_integer() else round(float(x), 2)


def fix(t, o, h, l, c, v):
    """거래정지일은 시가·고가·저가가 0으로 온다 → 종가로 채운다."""
    if not (o > 0 and h > 0 and l > 0):
        o = h = l = c
    return [t, o, max(h, o, c), min(l, o, c), c, v]


def naver(code: str, timeframe: str) -> list[list]:
    t = get("https://fchart.stock.naver.com/sise.nhn", symbol=code, timeframe=timeframe, count=3000, requestType=0).text
    rows = []
    for p in re.findall(r'data="([^"]+)"', t):
        d, *x = p.split("|")
        x = [float(i) if i not in ("", "null") else 0.0 for i in x]
        if x[3] > 0:
            rows.append(fix(d, *x))
    return rows


def group(rows: list[list], key) -> list[list]:
    out: list[list] = []
    for r in rows:
        k = key(r[0])
        if out and out[-1][0] == k:
            g = out[-1]
            g[2], g[3], g[4], g[5] = max(g[2], r[2]), min(g[3], r[3]), r[4], g[5] + r[5]
        else:
            out.append([k, *r[1:]])
    return out


def monday(s: str) -> str:
    d = dt.datetime.strptime(s, "%Y%m%d")
    return (d - dt.timedelta(days=d.weekday())).strftime("%Y%m%d")


def four_hour(code: str, suf: str, daily: list[list]) -> list[list]:
    """9~13시, 13시~장 마감 두 봉. 야후에는 15시 이후가 없어서 그날 일봉의 고가·저가·종가·거래량으로 마저 채운다."""
    j = get(f"https://query1.finance.yahoo.com/v8/finance/chart/{code}.{suf}", interval="60m", range="730d").json()
    r = j["chart"]["result"][0]
    q = r["indicators"]["quote"][0]
    hours: dict[str, list] = {}
    for i, t in enumerate(r.get("timestamp") or []):
        x = [q[k][i] for k in ("open", "high", "low", "close")]
        if any(v is None or v <= 0 for v in x):
            continue
        d = dt.datetime.fromtimestamp(t, KST)
        hours.setdefault(d.strftime("%Y%m%d"), []).append((d.hour, *x, q["volume"][i] or 0))
    out = []
    for day in daily:
        hs = hours.get(day[0])
        am, pm = [x for x in hs or [] if x[0] < 13], [x for x in hs or [] if x[0] >= 13]
        if not am or not pm:
            continue
        _, o, h, l, c, v = day
        k = o / am[0][1]
        k = k if abs(k - 1) > 0.05 else 1.0     # 야후 쪽에 분할이 덜 반영됐을 때
        cut = lambda x: min(h, max(l, x * k))   # noqa: E731
        ah, al, mid = cut(max(x[2] for x in am)), cut(min(x[3] for x in am)), cut(am[-1][4])
        ph, pl, po = cut(max(x[2] for x in pm)), cut(min(x[3] for x in pm)), cut(pm[0][1])
        if h > max(ah, ph):
            ph = h
        if l < min(al, pl):
            pl = l
        av = min(v, sum(x[5] for x in am))
        out.append(fix(day[0] + "09", o, ah, al, mid, av))
        out.append(fix(day[0] + "13", po, ph, pl, c, v - av))
    return out


def older(code: str, suf: str, daily: list[list]) -> list[list]:
    """네이버 첫날보다 앞선 야후 일봉. 겹치는 날의 종가 비율로 가격 기준을 맞춘다."""
    first = daily[0][0]
    j = get(f"https://query1.finance.yahoo.com/v8/finance/chart/{code}.{suf}", interval="1d", period1=0,
            period2=int(dt.datetime.strptime(first, "%Y%m%d").timestamp()) + 60 * 86400).json()
    r = j["chart"]["result"][0]
    q = r["indicators"]["quote"][0]
    rows = []
    for i, t in enumerate(r.get("timestamp") or []):
        x = [q[k][i] for k in ("open", "high", "low", "close", "volume")]
        if x[3] and x[3] > 0:
            rows.append(fix(dt.datetime.fromtimestamp(t, KST).strftime("%Y%m%d"), *[v or 0 for v in x]))
    base = {d[0]: d[4] for d in daily[:60]}
    ratio = sorted(base[x[0]] / x[4] for x in rows if x[0] in base)
    if len(ratio) < 10:
        raise RuntimeError("겹치는 날이 모자람")
    k = ratio[len(ratio) // 2]
    if ratio[-3] / ratio[2] > 1.05:
        raise RuntimeError("겹치는 구간의 가격이 서로 다름")
    k = 1.0 if abs(k - 1) < 0.02 else k
    return [[x[0], *[v * k for v in x[1:5]], x[5] / k] for x in rows if x[0] < first]


def cols(rows: list[list]) -> dict:
    return {k: [int(r[i]) if k in "tv" else num(r[i]) for r in rows] for i, k in enumerate("tohlcv")}


def collect(s: dict) -> tuple[dict, str]:
    daily = naver(s["code"], "day")
    if not daily:
        raise RuntimeError("일봉 없음")
    note, full = "", daily
    if len(daily) >= 2990:      # 네이버가 주는 최대치 → 그 앞이 더 있을 수 있다
        try:
            full = older(s["code"], s["suf"], daily) + daily
        except Exception as e:  # noqa: BLE001
            note = f"앞 기록 {e} "
    try:
        h4 = four_hour(s["code"], s["suf"], daily)
    except Exception as e:  # noqa: BLE001
        h4, note = [], note + f"4시간봉 {e}"
    return {"code": s["code"], "name": s["name"], "market": "코스피" if s["suf"] == "KS" else "코스닥", "type": s["type"],
            "updated": dt.datetime.now(KST).strftime("%Y-%m-%d %H:%M"),
            "h4": cols(h4), "d": cols(daily[-DAYS:]), "w": cols(group(full, monday)), "m": cols(group(full, lambda t: t[:6]))}, note


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="docs/stock/data")
    ap.add_argument("--only", default="")
    a = ap.parse_args()
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    u = universe()
    want = set(filter(None, a.only.split(",")))
    todo = [s for s in u if not want or s["code"] in want]
    t0, ok, notes, fails = time.time(), {}, [], []

    def one(s):
        try:
            d, note = collect(s)
            (out / f"{s['code']}.json.gz").write_bytes(
                gzip.compress(json.dumps(d, ensure_ascii=False, separators=(",", ":")).encode(), 9, mtime=0))
            ok[s["code"]] = d["d"]["c"][-1]
            if note:
                notes.append((s["code"], s["type"], note))
        except Exception as e:  # noqa: BLE001
            fails.append((s["code"], str(e)[:60]))

    with cf.ThreadPoolExecutor(4) as ex:
        list(ex.map(one, todo))
    # 이번에 실패했어도 지난번 파일이 남아 있으면 목록에 둔다. 시가총액 순서 그대로.
    items = [[s["code"], s["name"], "P" if s["suf"] == "KS" else "Q", 1 if s["type"] == "etf" else 0]
             for s in u if (out / f"{s['code']}.json.gz").exists()]
    (out / "list.json").write_text(json.dumps(
        {"updated": dt.datetime.now(KST).strftime("%Y-%m-%d %H:%M"), "items": items}, ensure_ascii=False, separators=(",", ":")))
    size = sum(f.stat().st_size for f in out.iterdir()) / 1e6
    print(f"저장 {len(ok)}/{len(todo)}  실패 {len(fails)} {fails[:5]}  빠진 것 있음 {len(notes)} {notes[:5]}  {size:.0f}MB  {time.time() - t0:.0f}초")
    if len(ok) < len(todo) * 0.9:
        raise SystemExit("90%를 못 받아 멈춤")


if __name__ == "__main__":
    main()
