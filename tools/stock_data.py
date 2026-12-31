"""종목 차트 페이지(docs/stock/)용 데이터: 국내 주식과 ETF의 1시간·4시간·일·주·월봉.

python -m tools.stock_data                      전 종목 → docs/stock/data/
python -m tools.stock_data --index              코스피200 + 코스닥150
python -m tools.stock_data --only 000660,005930

일봉은 네이버(수정주가), 넥스트레이드 이후의 고가·저가·종가는 야후의 정규장 값.
1시간봉은 야후, 4시간봉은 그것을 묶어서 만든다. 주봉·월봉은 일봉을 묶는다.
종목마다 {코드}.json.gz와 1시간봉 {코드}.h1.json.gz, 검색용 목록은 list.json. 파일이 많아 저장소에는 커밋하지 않는다.
"""
from __future__ import annotations

import argparse
import collections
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
NXT = "20250304"     # 넥스트레이드 시작일
HOURS = 6000         # 1시간봉으로 남길 개수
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


def index_codes() -> set[str]:
    """코스피200과 코스닥150 종목. 두 지수를 그대로 담는 ETF(KODEX 200, KODEX 코스닥150)의 구성 종목에서 얻는다."""
    out = set()
    for etf, least in (("069500", 190), ("229200", 140)):
        rows = get(f"https://stock.naver.com/api/domestic/detail/{etf}/ETFComponent", startIdx=0, pageSize=300).json()
        got = {x["componentItemCode"] for x in rows if x.get("componentItemCode")}
        print(f"구성 종목 {etf} {len(got)}")
        if len(got) < least:
            raise RuntimeError(f"{etf} 구성 종목이 {len(got)}개뿐")
        out |= got
    return out


def num(x: float):
    return int(x) if float(x).is_integer() else round(float(x), 2)


def fix(t, o, h, l, c, v):
    """거래정지일은 시가·고가·저가가 0으로 온다 → 종가로 채운다."""
    if not (o > 0 and h > 0 and l > 0):
        o = h = l = c
    return [t, o, max(h, o, c), min(l, o, c), c, v]


def naver(code: str) -> list[list]:
    """네이버 일봉 전체 (날짜, 시가, 고가, 저가, 종가, 거래량). 수정주가."""
    j = get(f"https://api.stock.naver.com/chart/domestic/item/{code}/day", startDateTime="198001010000",
            endDateTime=dt.datetime.now(KST).strftime("%Y%m%d2359")).json()
    k = ("openPrice", "highPrice", "lowPrice", "closePrice", "accumulatedTradingVolume")
    return [[x["localDate"], *[float(x[i] or 0) for i in k]] for x in j
            if x["closePrice"] and x["localDate"] >= "19900301"]     # 그 앞은 수정주가가 아니다


def yahoo_daily(code: str, suf: str, start: str, host: str = "query1") -> list[list]:
    """야후 일봉 (날짜, 시가, 고가, 저가, 종가, 거래량). start부터 오늘까지."""
    p1 = int(dt.datetime.strptime(start, "%Y%m%d").timestamp())
    j = get(f"https://{host}.finance.yahoo.com/v8/finance/chart/{code}.{suf}", interval="1d", period1=p1,
            period2=int(time.time())).json()
    r = j["chart"]["result"][0]
    q = r["indicators"]["quote"][0]
    rows = []
    for i, t in enumerate(r.get("timestamp") or []):
        x = [q[k][i] for k in ("open", "high", "low", "close", "volume")]
        if x[3] and x[3] > 0:
            rows.append([dt.datetime.fromtimestamp(t, KST).strftime("%Y%m%d"), *[v or 0 for v in x]])
    # 밤에는 그날 일봉이 비어 있다 → 정규장 마지막 가격으로 채운다 (시가 0 = 가격 기준을 맞출 필요 없음)
    m = r["meta"]
    if m.get("regularMarketPrice") and m.get("regularMarketTime"):
        day = dt.datetime.fromtimestamp(m["regularMarketTime"], KST).strftime("%Y%m%d")
        if day >= start and all(x[0] != day for x in rows):
            rows.append([day, 0, 0, 0, m["regularMarketPrice"], 0])
    return rows


def regular_close(raw: list[list], yahoo: list[list]) -> list[list]:
    """네이버는 넥스트레이드가 생긴 뒤로 종가가 저녁 8시 마지막 가격이고 고가·저가에도 저녁 거래가 섞인다
    → 야후의 정규장 값으로 바꾼다. 야후에 없는 날은 네이버 고가·저가 안으로만 맞춘다."""
    ref = {x[0]: x for x in yahoo}
    out = []
    for t, o, h, l, c, v in raw:
        if t >= NXT and o > 0 and h > 0 and l > 0:
            y = ref.get(t)
            k = o / y[1] if y and y[1] > 0 else 1        # 같은 날 시가로 가격 기준(분할)을 맞춘다
            k = 1.0 if abs(k - 1) < 0.02 else k
            if y and l * 0.995 <= y[4] * k <= h * 1.005:
                c = y[4] * k
                if 0 < y[3] <= y[4] <= y[2]:
                    h, l = min(h, y[2] * k), max(l, y[3] * k)
            c = min(h, max(l, c))
        out.append(fix(t, o, h, l, c, v))
    return out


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


def yahoo_hours(code: str, suf: str, host: str = "query1", **span) -> dict[str, list]:
    """날짜 → [(시, 시가, 고가, 저가, 종가, 거래량)]. """
    j = get(f"https://{host}.finance.yahoo.com/v8/finance/chart/{code}.{suf}", interval="60m", **span).json()
    r = j["chart"]["result"][0]
    q = r["indicators"]["quote"][0]
    hours: dict[str, list] = {}
    for i, t in enumerate(r.get("timestamp") or []):
        x = [q[k][i] for k in ("open", "high", "low", "close")]
        if any(v is None or v <= 0 for v in x):
            continue
        d = dt.datetime.fromtimestamp(t, KST)
        hours.setdefault(d.strftime("%Y%m%d"), []).append((d.hour, *x, q["volume"][i] or 0))
    return hours


def fill_recent(code: str, hours: dict[str, list], daily: list[list]) -> None:
    """야후가 며칠을 빼고 줄 때가 있다 → 최근 날이면 네이버 1시간봉(7거래일 치만 준다)으로 채운다."""
    lost = [d[0] for d in daily[-7:] if d[5] > 0 and len(hours.get(d[0], [])) < 4]
    if not lost:
        return
    try:
        j = get(f"https://api.stock.naver.com/chart/domestic/item/{code}/minute60",
                startDateTime=lost[0] + "0000", endDateTime=lost[-1] + "2359").json()
    except Exception:  # noqa: BLE001
        return
    got: dict[str, list] = {}
    for x in j:
        t = x["localDateTime"]
        got.setdefault(t[:8], []).append((int(t[8:10]), *[x[k] for k in (
            "openPrice", "highPrice", "lowPrice", "currentPrice", "accumulatedTradingVolume")]))
    hours.update({k: v for k, v in got.items() if k in lost})


def keep_old(one: list[list], daily: list[list], path: Path) -> list[list]:
    """지난번 파일에만 있는 날을 이어 쓴다. 그날 종가가 일봉과 같을 때만(그 뒤 분할이 있었으면 버린다)."""
    if not path.exists():
        return one
    old = json.loads(gzip.decompress(path.read_bytes()))
    have, close, days = {x[0][:8] for x in one}, {d[0]: d[4] for d in daily}, {}
    for x in zip(*(old[k] for k in "tohlcv")):
        days.setdefault(str(x[0])[:8], []).append([str(x[0]), *x[1:]])
    add = [x for d, xs in days.items() if d not in have and d in close and abs(xs[-1][4] - close[d]) < 0.02 for x in xs]
    return sorted(one + add)


def intraday(hours: dict[str, list], daily: list[list]) -> list[list]:
    """1시간봉.
    야후에는 15시 이후가 없어서 그날 일봉의 고가·저가·종가·거래량으로 마저 채운다.
    그래서 1시간봉의 15시 봉은 종가만 정확하고 시가는 직전 봉의 종가다."""
    # 야후는 9시 거래량을 0으로 줄 때가 많다. 그런 날은 남는 거래량을 평소 9시와 15시 이후의 비율로 나눈다.
    vols = {d[0]: d[5] for d in daily}
    share = []
    for d, hs in hours.items():
        first = sum(x[5] for x in hs if x[0] == 9)
        rest = vols.get(d, 0) - sum(x[5] for x in hs if 9 < x[0] < 15)
        if 0 < first <= rest:
            share.append(first / rest)
    share = sorted(share)[len(share) // 2] if share else 0.5
    one = []
    for day in daily:
        hs = [x for x in hours.get(day[0]) or [] if 9 <= x[0] < 15]
        am, pm = [x for x in hs if x[0] < 13], [x for x in hs if x[0] >= 13]
        if not am or not pm:
            continue
        _, o, h, l, c, v = day
        k = o / am[0][1]
        k = k if abs(k - 1) > 0.05 else 1.0     # 야후 쪽에 분할이 덜 반영됐을 때
        cut = lambda x: min(h, max(l, x * k))   # noqa: E731
        bars, left = [], v
        for x in hs:
            vol = min(left, x[5])
            left -= vol
            bars.append([f"{day[0]}{x[0]:02d}", *[cut(p) for p in x[1:5]], vol])
        bars[0][1] = o
        if hs[0][0] == 9 and not bars[0][5]:
            bars[0][5] = round(left * share)
            left -= bars[0][5]
        end = bars[-1][4]
        bars.append([day[0] + "15", end, max(end, c), min(end, c), c, left])
        if h > max(b[2] for b in bars):
            bars[-1][2] = h
        if l < min(b[3] for b in bars):
            bars[-1][3] = l
        one += [fix(*b) for b in bars]
    return one


def cols(rows: list[list]) -> dict:
    return {k: [int(r[i]) if k in "tv" else num(r[i]) for r in rows] for i, k in enumerate("tohlcv")}


def collect(s: dict, out: Path) -> tuple[dict, dict, str]:
    raw = naver(s["code"])
    if not raw:
        raise RuntimeError("일봉 없음")
    note, yahoo = "", []
    try:
        yahoo = yahoo_daily(s["code"], s["suf"], NXT)
    except Exception as e:  # noqa: BLE001
        note = f"야후 일봉 {e} "
    lost = {x[0] for x in raw if x[0] >= NXT and x[5] > 0} - {x[0] for x in yahoo}
    if yahoo and lost:          # 야후가 가끔 며칠을 빼고 준다 → 다른 서버로 한 번 더
        try:
            yahoo += [x for x in yahoo_daily(s["code"], s["suf"], min(lost), "query2") if x[0] in lost]
        except Exception:  # noqa: BLE001
            pass
        lost -= {x[0] for x in yahoo}
    hours: dict[str, list] = {}
    try:
        for span in ("730d", "2y", "1y", "6mo", "3mo", "1mo"):     # 상장한 지 얼마 안 된 종목은 긴 기간을 거절한다
            try:
                hours = yahoo_hours(s["code"], s["suf"], range=span)
                break
            except RuntimeError as e:
                if "422" not in str(e) or span == "1mo":
                    raise
    except Exception as e:  # noqa: BLE001
        note += f"시간봉 {e} "
    for d in sorted(lost):      # 일봉에 없는 날은 15시 봉의 끝 가격이 정규장 종가다
        b = {x[0]: x for x in hours.get(d, [])}
        if 9 in b and 15 in b:
            yahoo.append([d, b[9][1], 0, 0, b[15][4], 0])
            lost.discard(d)
    if lost:
        note += f"정규장 종가 없는 날 {len(lost)} "
    daily = regular_close(raw, yahoo)
    h1: list[list] = []
    if hours:
        try:
            fill_recent(s["code"], hours, daily)
            h1 = intraday(hours, daily)
        except Exception as e:  # noqa: BLE001
            note += f"시간봉 {e}"
    h1 = keep_old(h1, daily, out / f"{s['code']}.h1.json.gz")
    h4 = group(h1, lambda t: t[:8] + ("09" if t[8:] < "13" else "13"))      # 9~13시, 13시~장 마감
    return {"code": s["code"], "name": s["name"], "market": "코스피" if s["suf"] == "KS" else "코스닥", "type": s["type"],
            "updated": dt.datetime.now(KST).strftime("%Y-%m-%d %H:%M"),
            "h4": cols(h4), "d": cols(daily[-DAYS:]), "w": cols(group(daily, monday)), "m": cols(group(daily, lambda t: t[:6]))}, cols(h1[-HOURS:]), note


def pack(path: Path, d: dict) -> None:
    path.write_bytes(gzip.compress(json.dumps(d, ensure_ascii=False, separators=(",", ":")).encode(), 9, mtime=0))


def last_px(b: dict) -> list:
    """목록에 보일 [마지막 가격, 앞 봉 대비 %]."""
    c = b["c"]
    return [c[-1], round((c[-1] / c[-2] - 1) * 100, 2) if len(c) > 1 and c[-2] else 0]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="docs/stock/data")
    ap.add_argument("--only", default="")
    ap.add_argument("--index", action="store_true", help="코스피200과 코스닥150만")
    a = ap.parse_args()
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    u = universe()
    want = set(filter(None, a.only.split(",")))
    if a.index:
        want |= index_codes()
    todo = [s for s in u if not want or s["code"] in want]
    t0, ok, notes, fails = time.time(), {}, [], []

    def one(s):
        try:
            d, h1, note = collect(s, out)
            pack(out / f"{s['code']}.json.gz", d)
            if h1["t"]:     # 크기가 커서 따로 두고 1시간봉을 누를 때만 받는다
                pack(out / f"{s['code']}.h1.json.gz", h1)
            ok[s["code"]] = last_px(d["d"])
            if note:
                notes.append((s["code"], s["type"], note))
        except Exception as e:  # noqa: BLE001
            fails.append((s["code"], str(e)[:60]))

    with cf.ThreadPoolExecutor(4) as ex:
        list(ex.map(one, todo))
    if not want and len(u) > 3000:      # 상장폐지된 종목의 지난 파일은 지운다
        keep = {s["code"] for s in u}
        for f in out.glob("*.json.gz"):
            if f.name.split(".")[0] not in keep:
                f.unlink()
    # 이번에 실패했어도 지난번 파일이 남아 있으면 목록에 둔다. 시가총액 순서 그대로.
    items = [[s["code"], s["name"], "P" if s["suf"] == "KS" else "Q", 1 if s["type"] == "etf" else 0]
             for s in (todo if a.index else u) if (out / f"{s['code']}.json.gz").exists()]
    (out / "list.json").write_text(json.dumps(
        {"updated": dt.datetime.now(KST).strftime("%Y-%m-%d %H:%M"), "scope": "코스피200·코스닥150" if a.index else "", "items": items, "px": ok}, ensure_ascii=False, separators=(",", ":")))
    size = sum(f.stat().st_size for f in out.iterdir()) / 1e6
    print(f"저장 {len(ok)}/{len(todo)}  실패 {len(fails)} {fails[:5]}  빠진 것 있음 {len(notes)} {[n for n in notes if "정규장" not in n[2]][:12]} 정규장 {sorted(collections.Counter(re.sub("[^0-9]", "", n[2]) for n in notes if "정규장" in n[2]).items())}  {size:.0f}MB  {time.time() - t0:.0f}초")
    if len(ok) < len(todo) * 0.9:
        raise SystemExit("90%를 못 받아 멈춤")


if __name__ == "__main__":
    main()
