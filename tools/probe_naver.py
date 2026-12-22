import requests, re, json
s=requests.Session(); s.headers["User-Agent"]="Mozilla/5.0 (compatible; trend-channel/1.0)"
def show(tag,u,**p):
    try:
        r=s.get(u,params=p,timeout=15); t=r.text
        try:
            j=r.json(); rows=j if isinstance(j,list) else j.get("priceInfos") or j
            if isinstance(rows,list): print("NV",tag,r.status_code,"개수",len(rows),"처음",json.dumps(rows[:1],ensure_ascii=False)[:260],"끝",json.dumps(rows[-8:],ensure_ascii=False)[:1500] if "끝" in tag else json.dumps(rows[-1:],ensure_ascii=False)[:260])
            else: print("NV",tag,r.status_code,str(rows)[:260])
        except ValueError:
            d=re.findall(r'data="([^"]+)"',t); print("NV",tag,r.status_code,"개수",len(d),d[:1],d[-1:],"" if d else t[:150].replace("\n"," "))
    except Exception as e: print("NV",tag,repr(e)[:150])
A="https://api.stock.naver.com/chart/domestic/item/000660/"
show("60분 끝",A+"minute60",startDateTime="202612180000",endDateTime="202612222359")
for a,b in (("202611010000","202612222359"),("202601010000","202612222359"),("202607010000","202607312359"),("202601020000","202602102359"),("202501020000","202501312359"),("202401020000","202401312359"),("202001020000","202001312359")):
    show(f"60분 {a[:8]}~{b[:8]}",A+"minute60",startDateTime=a,endDateTime=b)
for k in ("minute30","minute10","minute"): show(k,A+k,startDateTime="202601020000",endDateTime="202612222359")
F="https://fchart.stock.naver.com/sise.nhn"
for k in ("minute60","minute"): show("fchart "+k,F,symbol="000660",timeframe=k,count=5000,requestType=0)
show("siseJson","https://api.finance.naver.com/siseJson.naver",symbol="000660",requestType=1,startTime="20260101",endTime="20261222",timeframe="minute60")
