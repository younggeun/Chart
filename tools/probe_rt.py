import urllib.request as u,urllib.error as ue,time
O="https://example.github.io"
L={"naver polling":"https://polling.finance.naver.com/api/realtime/domestic/stock/005930",
"naver polling2":"https://polling.finance.naver.com/api/realtime?query=SERVICE_ITEM:005930",
"naver basic":"https://m.stock.naver.com/api/stock/005930/basic",
"naver front":"https://stock.naver.com/api/polling/domestic/stock?itemCodes=005930",
"naver minute":"https://api.stock.naver.com/chart/domestic/item/005930/minute?startDateTime=202612220900&endDateTime=202612231530",
"naver fchart":"https://fchart.stock.naver.com/sise.nhn?symbol=005930&timeframe=minute&count=5&requestType=0",
"daum":"https://finance.daum.net/api/quotes/A005930?summary=false&changeStatistics=true",
"yahoo":"https://query1.finance.yahoo.com/v8/finance/chart/005930.KS?range=1d&interval=1m",
"yahoo2":"https://query2.finance.yahoo.com/v8/finance/chart/005930.KS?range=1d&interval=1m",
"yahoo spark":"https://query1.finance.yahoo.com/v7/finance/spark?symbols=005930.KS&range=1d&interval=5m",
"tossinvest":"https://wts-info-api.tossinvest.com/api/v2/stock-prices?codes=A005930"}
for k,v in L.items():
    for extra in ({"Origin":O,"Referer":O+"/"},):
        try:
            r=u.urlopen(u.Request(v,headers={"User-Agent":"Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15",**extra}),timeout=12); b=r.read(); st=r.status; h=r.headers
        except ue.HTTPError as e: b=e.read(); st=e.code; h=e.headers
        except Exception as e: print("NV",k,"ERR",e); continue
        print("NV",k,st,"ACAO=",h.get("access-control-allow-origin"),"cache",h.get("cache-control"),len(b),b[:330].decode("utf8","replace").replace("\n"," "))
print("NV",time.strftime("%F %T",time.gmtime(time.time()+32400)))
