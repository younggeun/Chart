"""국내 전 종목을 받을 수 있는지 시험한다. 저장은 하지 않고 결과만 출력한다.

python -m tools.probe_stocks daily|hour
"""
import collections
import concurrent.futures as cf
import datetime as dt
import re
import statistics as st
import sys
import threading
import time

import requests

UA = {"User-Agent": "Mozilla/5.0 (compatible; trend-channel/1.0)"}
KST = dt.timezone(dt.timedelta(hours=9))
local = threading.local()
stop = threading.Event()


def get(url, **params):
    if not hasattr(local, "s"):
        local.s = requests.Session()
        local.s.headers.update(UA)
    r = local.s.get(url, params=params, timeout=20)
    if r.status_code != 200:
        raise RuntimeError(f"HTTP {r.status_code}")
    return r


def universe():
    out = []
    for mk, suf in (("KOSPI", "KS"), ("KOSDAQ", "KQ")):
        page = 1
        while page < 60:
            j = get(f"https://m.stock.naver.com/api/stocks/marketValue/{mk}", page=page, pageSize=100).json()
            rows = j.get("stocks") or []
            out += [(x["itemCode"], x["stockName"], suf, x.get("stockEndType")) for x in rows]
            if len(rows) < 100:
                break
            page += 1
    return out


def daily(code, suf):
    t = get("https://fchart.stock.naver.com/sise.nhn", symbol=code, timeframe="day", count=12000, requestType=0).text
    rows = [p.split("|") for p in re.findall(r'data="([^"]+)"', t)]
    if not rows:
        raise RuntimeError("빈 응답")
    c = [float(r[4]) for r in rows]
    # 하루 가격제한폭(30%)을 넘는 변화 = 분할 등이 반영되지 않은 의심 자리 (2015-06-15 이후만)
    jump = [(rows[i][0], c[i - 1], c[i]) for i in range(1, len(c))
            if rows[i][0] >= "20150616" and c[i - 1] > 0 and not 0.69 < c[i] / c[i - 1] < 1.31]
    zero = sum(1 for r in rows if float(r[1]) == 0)
    return rows[0][0], rows[-1][0], len(rows), jump, zero


def hour(code, suf):
    j = get(f"https://query1.finance.yahoo.com/v8/finance/chart/{code}.{suf}", interval="60m", range="730d").json()
    r = j["chart"]["result"][0]
    ts, c = r.get("timestamp") or [], r["indicators"]["quote"][0].get("close") or []
    good = [dt.datetime.fromtimestamp(t, KST) for t, v in zip(ts, c) if v]
    if not good:
        raise RuntimeError("빈 응답")
    hours = collections.Counter(d.strftime("%H:%M") for d in good)
    days = len({d.date() for d in good})
    return good[0].strftime("%Y%m%d"), good[-1].strftime("%Y%m%d"), len(good), [], round(len(good) / days, 2), hours


def main(kind):
    u = universe()
    print("종목 수", len(u), collections.Counter((x[2], x[3]) for x in u))
    fn = {"daily": daily, "hour": hour}[kind]
    for code in ("005930", "000660"):
        try:
            print("예시", code, fn(code, "KS"))
        except Exception as e:  # noqa: BLE001
            print("예시", code, "실패", e)
    errs, res, run, lock = collections.Counter(), {}, [0], threading.Lock()

    def one(x):
        if stop.is_set():
            return
        try:
            v = fn(x[0], x[2])
            with lock:
                res[x[0]] = v
                run[0] = 0
        except Exception as e:  # noqa: BLE001
            with lock:
                errs[str(e)[:60]] += 1
                run[0] += 1
                if run[0] >= 40:   # 연달아 막히면 그만 둔다
                    stop.set()

    t0 = time.time()
    with cf.ThreadPoolExecutor(4) as ex:
        list(ex.map(one, u))
    print(f"성공 {len(res)}/{len(u)}  {time.time() - t0:.0f}초  중단={stop.is_set()}  실패 {dict(errs)}")
    if not res:
        return
    n = [v[2] for v in res.values()]
    print("봉 수 중앙값", st.median(n), "최대", max(n))
    print("시작 연도", sorted(collections.Counter(v[0][:4] for v in res.values()).items()))
    print("마지막 날", collections.Counter(v[1] for v in res.values()).most_common(5))
    if kind == "daily":
        bad = {k: v[3] for k, v in res.items() if v[3]}
        print("30% 넘게 튄 종목", len(bad), list(bad.items())[:12])
        print("시가 0인 봉이 있는 종목", sum(1 for v in res.values() if v[4]))
    else:
        print("하루 봉 수 중앙값", st.median(v[4] for v in res.values()))


main(sys.argv[1])
