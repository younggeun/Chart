import json,re,time,urllib.request as u
def q(**b):
    r=u.Request("https://api.hyperliquid.xyz/info",json.dumps(b).encode(),{"content-type":"application/json"})
    x=u.urlopen(r,timeout=20); return json.loads(x.read()),x.headers.get("access-control-allow-origin")
d,cors=q(type="perpDexs"); print("HL cors",cors)
now=int(time.time()*1000)
for v in d:
    n=v["name"] if v else ""
    try: (m,c),_=q(type="metaAndAssetCtxs",dex=n)
    except Exception as e: print("HL ERR",n,e); continue
    L=[(a["name"],x.get("markPx"),x.get("oraclePx"),round(float(x.get("dayNtlVlm") or 0)/1e6,2),round(float(x.get("openInterest") or 0)*float(x.get("markPx") or 0)/1e6,2)) for a,x in zip(m["universe"],c) if not a.get("isDelisted")]
    print("HL DEX",n or "main",v and v.get("fullName"),len(L))
    if n:
        for x in sorted(L,key=lambda x:-x[3]): print("HL  ",*x)
for coin in ["xyz:XYZ100","xyz:SP500","xyz:SMSN","xyz:SKHX","xyz:HYUNDAI","xyz:KR200","xyz:EWY"]:
    for iv,days in (("1d",2000),("1m",1)):
        try:
            k,_=q(type="candleSnapshot",req=dict(coin=coin,interval=iv,startTime=now-days*86400000,endTime=now))
            print("HL C",coin,iv,len(k),k and time.strftime("%Y-%m-%d %H:%M",time.gmtime(k[0]["t"]/1000)),k and (time.strftime("%Y-%m-%d %H:%M",time.gmtime(k[-1]["t"]/1000)),k[-1]["c"],k[-1]["v"]))
        except Exception as e: print("HL C",coin,iv,"ERR",e)
