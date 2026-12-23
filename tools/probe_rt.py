import urllib.request as u,urllib.error as ue,time,json
def g(v):
    try:
        r=u.urlopen(u.Request(v,headers={"User-Agent":"Mozilla/5.0"}),timeout=12); return r.status,r.read().decode("utf8","replace")
    except ue.HTTPError as e: return e.code,e.read().decode("utf8","replace")
    except Exception as e: return 0,str(e)
now=lambda:time.strftime("%T",time.gmtime(time.time()+32400))
for n in range(3):
    s,b=g("https://polling.finance.naver.com/api/realtime/domestic/stock/005930,000660,069500")
    print("NV",now(),"polling",s,len(b),b[:1500] if n==0 else "")
    try:
        for x in json.loads(b)["datas"]: print("NV  ",x.get("itemCode"),x.get("closePrice"),x.get("openPrice"),x.get("highPrice"),x.get("lowPrice"),x.get("accumulatedTradingVolume"),x.get("localTradedAt"),x.get("marketStatus"))
    except Exception as e: print("NV parse",e)
    s,b=g("https://query1.finance.yahoo.com/v8/finance/chart/005930.KS?range=1d&interval=1m")
    try:
        m=json.loads(b)["chart"]["result"][0]["meta"]; print("NV yahoo",m["regularMarketPrice"],"늦음(분)",round((time.time()-m["regularMarketTime"])/60,1))
    except Exception as e: print("NV yahoo",s,e)
    time.sleep(8)
