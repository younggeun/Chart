import json,os,collections,gzip,datetime as dt
D='docs/stock/data/'; it=json.load(open(D+'list.json'))['items']
D8=lambda t:dt.date(t//10000,t//100%100,t%100)
daily=[];weekly=collections.Counter();ws=[];edge={'짧음':[],'1시간없음':[],'싼것':[],'정지':[]}
for code,name,mk,etf in it:
    d=json.loads(gzip.open(D+code+'.json.gz').read());b=d['d'];t,c,v=b['t'],b['c'],b['v']
    if len(t)<25: edge['짧음'].append((len(t),code,name))
    if not os.path.exists(D+code+'.h1.json.gz'): edge['1시간없음'].append((sum(v[-60:]),code,name))
    if c[-1]<200: edge['싼것'].append((c[-1],code,name))
    if len(v)>20 and not any(v[-20:]): edge['정지'].append((code,name))
    if not etf:
        for i in range(1,len(c)):
            r=c[i]/c[i-1]
            if not .69<r<1.31:
                halt=0;k=i-1
                while k>=0 and v[k]==0: halt+=1;k-=1
                daily.append((name,code,t[i],f'{r-1:+.0%}','정지후' if halt else ('빈날' if (D8(t[i])-D8(t[i-1])).days>12 else '그냥'),b['o'][i],c[i-1],c[i]))
        w=d['w']
        for i in range(1,len(w['c'])):
            r=w['c'][i]/w['c'][i-1]
            if not .45<r<2.2:
                halt=w['v'][i-1]==0 or (D8(w['t'][i])-D8(w['t'][i-1])).days>8
                weekly[(w['t'][i]//100000*10,'정지후' if halt else '그냥')]+=1
                if not halt and w['t'][i]>20150615: ws.append((name,w['t'][i],f'{r-1:+.0%}'))
print('NV 일봉급변 주식',len(daily),collections.Counter(x[4] for x in daily))
for x in [x for x in daily if x[4]!='정지후'][:40]: print('NV  ',*x)
print('NV 주봉급변',sorted(weekly.items())); print('NV 2015뒤 정지아님',len(ws),ws[:40])
for k,a in edge.items(): print('NV',k,len(a),sorted(a)[:18])
