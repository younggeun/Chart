import requests, re
s=requests.Session(); s.headers["User-Agent"]="Mozilla/5.0 (compatible; trend-channel/1.0)"
def g(tag,u,**p):
    try:
        r=s.get(u,params=p,timeout=12); r.encoding=r.apparent_encoding if "finance.naver" in u else "utf-8"
        t=r.text; c=list(dict.fromkeys(re.findall(r'(?:code=|"(?:itemCode|code|reutersCode)"\s*:\s*")(\d{5}[0-9A-Z])',t)))
        print("NV",tag,r.status_code,len(t),"코드",len(c),c[:4],t[:170].replace("\n"," ") if len(c)<3 else re.findall(r'"totalCount"\s*:\s*\d+',t)[:1])
    except Exception as e: print("NV",tag,repr(e)[:120])
M="https://m.stock.naver.com/api/index/"
for k in ("KPI200","KQ150","KOSDAQ150","KSQ150"):
    g("m "+k,M+k+"/enrollStocks",page=1,pageSize=100)
    g("m2 "+k,"https://m.stock.naver.com/api/stocks/marketValue/"+k,page=1,pageSize=100)
    g("pc "+k,"https://finance.naver.com/sise/entryJongmok.naver",code=k,page=1)
    g("basic "+k,M+k+"/basic")
g("pc 마지막","https://finance.naver.com/sise/entryJongmok.naver",code="KPI200",page=20)
g("etf 229200","https://m.stock.naver.com/api/stock/229200/etfAnalysis")
g("etf cu","https://stock.naver.com/api/domestic/detail/229200/ETFComponent",startIdx=0,pageSize=200)
g("wisereport","https://navercomp.wisereport.co.kr/v2/ETF/index.aspx",cmpCode="229200")
g("daum KQ150","https://finance.daum.net/api/quotes/KQ150")
g("wiki","https://ko.wikipedia.org/wiki/코스닥_150")
