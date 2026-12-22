import requests, re, json, datetime as dt, time
s=requests.Session(); s.headers["User-Agent"]="Mozilla/5.0 (compatible; trend-channel/1.0)"
TV={"20261204":1253000,"20261207":1234000,"20261208":1270000,"20261209":1229000,"20261210":1268000,"20261211":1165000,"20261214":1191000,"20261215":1155000,"20261216":1176000,"20261217":1224000,"20261218":1225000,"20261221":1247000,"20261222":1182000}
def api(c,a,b):
    r=s.get(f"https://api.stock.naver.com/chart/domestic/item/{c}/day",params=dict(startDateTime=a,endDateTime=b),timeout=20); j=r.json(); return [(x["localDate"],x["openPrice"],x["highPrice"],x["lowPrice"],x["closePrice"],x["accumulatedTradingVolume"]) for x in j]
def sise(c,a,b):
    t=s.get("https://api.finance.naver.com/siseJson.naver",params=dict(symbol=c,requestType=1,startTime=a,endTime=b,timeframe="day"),timeout=20).text
    return [(m[0],*map(float,m[1:])) for m in re.findall(r'\["(\d{8})",\s*([\d.]+),\s*([\d.]+),\s*([\d.]+),\s*([\d.]+),\s*([\d.]+)',t)]
def fch(c,a,b):
    t=s.get("https://fchart.stock.naver.com/sise.nhn",params=dict(symbol=c,timeframe="day",count=3000,requestType=0),timeout=20).text
    return [(p[0],*map(float,p[1:])) for p in (x.split("|") for x in re.findall(r'data="([^"]+)"',t)) if a[:8]<=p[0]<=b[:8]]
def mob(c,a,b):
    j=s.get(f"https://m.stock.naver.com/api/stock/{c}/price",params=dict(pageSize=60,page=1),timeout=20).json()
    f=lambda v: float(str(v).replace(",",""))
    return [(x["localTradedAt"][:10].replace("-",""),f(x["openPrice"]),f(x["highPrice"]),f(x["lowPrice"]),f(x["closePrice"]),x.get("accumulatedTradingVolume",0)) for x in j]
def yah(c,a,b):
    j=s.get(f"https://query1.finance.yahoo.com/v8/finance/chart/{c}.KS",params=dict(interval="1d",period1=int(dt.datetime.strptime(a[:8],"%Y%m%d").timestamp()),period2=int(time.time())),timeout=20).json()["chart"]["result"][0]; q=j["indicators"]["quote"][0]
    return [((dt.datetime.utcfromtimestamp(t)+dt.timedelta(hours=9)).strftime("%Y%m%d"),q["open"][i],q["high"][i],q["low"][i],q["close"][i],q["volume"][i]) for i,t in enumerate(j["timestamp"]) if q["close"][i]]
for n,f in (("api",api),("sise",sise),("fchart",fch),("mobile",mob),("yahoo",yah)):
    try:
        r=f("000660","202612040000" if n=="api" else "20261204","202612222359" if n=="api" else "20261222"); d={x[0]:x for x in r}
        print("NV",n,"같음",sum(d[k][4]==v for k,v in TV.items() if k in d),"/",sum(k in d for k in TV),{k[4:]:d[k][4]-v for k,v in TV.items() if k in d and d[k][4]!=v},"끝",r[-1] if n!="mobile" else r[0])
    except Exception as e: print("NV",n,repr(e)[:160])
for n,f in (("api",api),("sise",sise)):
    for a,b in (("19900101","20261222"),("20210412","20210416")):
        try:
            t0=time.time(); r=f("035720",a+("0000" if n=="api" else ""),b+("2359" if n=="api" else "")); print("NV",n,"카카오",a,"개수",len(r),r[:1],r[-1:],round(time.time()-t0,1),"초","빈시가",sum(not x[1] for x in r))
        except Exception as e: print("NV",n,a,repr(e)[:160])
