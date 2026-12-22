import requests, datetime as dt, time
K=dt.timezone(dt.timedelta(hours=9)); UA={"User-Agent":"Mozilla/5.0 (compatible; trend-channel/1.0)"}
def go(tag,host="query1",fresh=True,c="000660.KS",**p):
    try:
        r=requests.get(f"https://{host}.finance.yahoo.com/v8/finance/chart/{c}",params=p,headers=UA,timeout=15); j=r.json()["chart"]["result"][0]
        q=j["indicators"]["quote"][0]; d={}
        for t,x in zip(j.get("timestamp") or [],q["close"]): 
            if x: k=dt.datetime.fromtimestamp(t,K).strftime("%m%d"); d[k]=d.get(k,0)+1
        print("NV",tag,host,r.status_code,"일수",len(d),{k:d.get(k,0) for k in ("0202","0420","0710","0713","0714","0715","0716")})
    except Exception as e: print("NV",tag,host,repr(e)[:120])
ts=lambda s:int(dt.datetime.strptime(s,"%Y%m%d").replace(tzinfo=K).timestamp())
for i in range(4):
    for h in ("query1","query2"): go("730d",h,interval="60m",range="730d")
for h in ("query1","query2"):
    go("1h 1y",h,interval="1h",range="1y"); go("창 60m",h,interval="60m",period1=ts("20260713"),period2=ts("20260716")); go("넓은창",h,interval="60m",period1=ts("20260601"),period2=ts("20260831"))
    go("2월창",h,interval="60m",period1=ts("20260120"),period2=ts("20260210")); go("pre",h,interval="60m",range="1y",includePrePost="true")
