import urllib.request as u,urllib.error as ue,time,json,collections
def g(v):
    t=time.time()
    try:
        r=u.urlopen(u.Request(v,headers={"User-Agent":"Mozilla/5.0"}),timeout=15); b=r.read(); return r.status,b,time.time()-t
    except ue.HTTPError as e: return e.code,e.read(),time.time()-t
    except Exception as e: return 0,str(e).encode(),time.time()-t
now=time.strftime("%Y%m%d%H%M",time.gmtime(time.time()+32400)); print("NV",now)
K=lambda t:time.strftime("%m%d %H%M",time.gmtime(t+32400))
for c,suf in (("005930","KS"),("247540","KQ"),("0193T0","KS"),("001470","KS")):
    for iv,rg in (("5m","60d"),("5m","1mo"),("30m","60d")) if c=="005930" else (("5m","60d"),):
        s,b,d=g(f"https://query1.finance.yahoo.com/v8/finance/chart/{c}.{suf}?interval={iv}&range={rg}")
        try:
            r=json.loads(b)["chart"]["result"][0]; t=r["timestamp"]; q=r["indicators"]["quote"][0]; days=collections.Counter(K(x)[:4] for x in t); nul=sum(x is None for x in q["close"])
            print("NV yahoo",c,iv,rg,s,f"{d:.1f}s",len(b)//1000,"KB",len(t),"일수",len(days),"빈값",nul,"봉수",collections.Counter(days.values()).most_common(5),K(t[0]),"~",K(t[-1]))
            i=len(t)-160
            if c=="005930" and iv=="5m" and rg=="60d":
                x=[k for k in range(len(t)) if K(t[k])[:4]=="1222"]; print("NV  1222",[(K(t[k])[5:],q["open"][k],q["high"][k],q["low"][k],q["close"][k],q["volume"][k]) for k in x[:3]+x[-4:]])
        except Exception as e: print("NV yahoo",c,iv,rg,s,b[:200],e)
    for m in ("minute","minute5","minute30") if c=="005930" else ("minute5",):
        s,b,d=g(f"https://api.stock.naver.com/chart/domestic/item/{c}/{m}?startDateTime=202612010000&endDateTime={now}")
        try:
            j=json.loads(b); days=collections.Counter(x["localDateTime"][:8] for x in j)
            print("NV naver",c,m,s,f"{d:.1f}s",len(b)//1000,"KB",len(j),dict(days))
            if j and c=="005930":
                y=[x for x in j if x["localDateTime"][:8]=="20261222"]; f=lambda x:(x["localDateTime"][8:12],x["openPrice"],x["highPrice"],x["lowPrice"],x["currentPrice"],x["accumulatedTradingVolume"]); print("NV  1222",[f(x) for x in y[:3]+y[-4:]],"끝",[f(x) for x in j[-2:]])
        except Exception as e: print("NV naver",c,m,s,b[:200],e)
