import urllib.request as u,json,time,collections
g=lambda v:json.loads(u.urlopen(u.Request(v,headers={"User-Agent":"Mozilla/5.0"}),timeout=15).read())
K=lambda t:time.strftime("%m%d%H%M",time.gmtime(t+32400))
for c,s in (("005930","KS"),("0193T0","KS"),("247540","KQ")):
    j=g(f"https://api.stock.naver.com/chart/domestic/item/{c}/minute5?startDateTime=202612210000&endDateTime=202612222359")
    print("NV",c,"처음",j[0]["localDateTime"],[(x["localDateTime"][6:12],x["openPrice"],x["highPrice"],x["lowPrice"],x["currentPrice"],x["accumulatedTradingVolume"]) for x in j if "1505"<=x["localDateTime"][8:12]<="1550"])
    r=g(f"https://query1.finance.yahoo.com/v8/finance/chart/{c}.{s}?interval=60m&range=5d")["chart"]["result"][0]; q=r["indicators"]["quote"][0]
    print("NV 60m",[(K(t)[2:],q["open"][i],q["high"][i],q["low"][i],q["close"][i],q["volume"][i]) for i,t in enumerate(r["timestamp"]) if K(t)[:4] in("1221","1222") and K(t)[4:6]>"13"])
    p=g(f"https://m.stock.naver.com/api/stock/{c}/price?pageSize=3&page=1"); print("NV 종가",[(x["localTradedAt"],x["closePrice"],x.get("accumulatedTradingVolume")) for x in p])
