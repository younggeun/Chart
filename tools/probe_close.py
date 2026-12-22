import json,urllib.request as u,time
def g(url): return json.loads(u.urlopen(u.Request(url,headers={"User-Agent":"Mozilla/5.0"}),timeout=15).read())
for c in ("000660.KS","005930.KS","247540.KQ","278470.KS"):
    for q in ("range=5d&interval=1d","range=5d&interval=60m"):
        try:
            r=g(f"https://query1.finance.yahoo.com/v8/finance/chart/{c}?{q}")["chart"]["result"][0]; k=r["indicators"]["quote"][0]; m=r["meta"]
            print("NV",c,q[9:],[(time.strftime("%m%d-%H%M",time.gmtime(t+32400)),x) for t,x in list(zip(r["timestamp"],k["close"]))[-4:]],m.get("regularMarketPrice"),time.strftime("%m%d-%H%M",time.gmtime(m["regularMarketTime"]+32400)))
        except Exception as e: print("NV",c,q,"ERR",e)
    n=c[:6]
    try: print("NV naver",n,g(f"https://api.stock.naver.com/chart/domestic/item/{n}/day?startDateTime=202612180000&endDateTime=202612232359")[-2:])
    except Exception as e: print("NV naver",e)
    try: b=g(f"https://m.stock.naver.com/api/stock/{n}/basic"); print("NV basic",b.get("closePrice"),b.get("localTradedAt"),b.get("overMarketPriceInfo"))
    except Exception as e: print("NV basic",e)
