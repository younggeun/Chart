// 지표 계산 검사: node tools/calc_check.js (받아 둔 종목 전부)
const C=require('../docs/stock/calc.js'),fs=require('fs'),z=require('zlib');const near=(a,b)=>Math.abs(a-b)<=1e-6*Math.max(1,Math.abs(b));let bad=0;const ck=(n,v)=>{if(!v){bad++;console.log('FAIL',n)}};
const dir='docs/stock/data/';for(const code of JSON.parse(fs.readFileSync(dir+'list.json')).items.map(v=>v[0]).filter(c=>fs.existsSync(dir+c+'.json.gz'))){const d=JSON.parse(z.gunzipSync(fs.readFileSync(dir+code+".json.gz")));
if(fs.existsSync(dir+code+'.h1.json.gz'))d.h1=JSON.parse(z.gunzipSync(fs.readFileSync(dir+code+'.h1.json.gz')));for(const tf of ['h1','h4','d','w','m'].filter(k=>d[k]&&d[k].t.length)){const b=d[tf],n=b.c.length,k=code+tf;
 ck(k+' ohlc',b.c.every((c,i)=>b.h[i]>=Math.max(c,b.o[i])-.01&&b.l[i]<=Math.min(c,b.o[i])+.01&&b.l[i]>0));ck(k+' order',b.t.every((t,i)=>!i||t>b.t[i-1]));
 for(const m of [5,20,200]){const s=C.sma(b.c,m);for(const i of [m-1,n-1])if(i<n&&i>=m-1)ck(k+' sma'+m,near(s[i],b.c.slice(i-m+1,i+1).reduce((a,v)=>a+v,0)/m))}
 const Z=C.zigzag(b.h,b.l,b.c,5.5);ck(k+' zz alt',Z.every((q,i)=>!i||(q.top!==Z[i-1].top&&q.i>Z[i-1].i&&(q.top?q.p>Z[i-1].p:q.p<Z[i-1].p))));
 // 확정된 점은 양옆 구간의 진짜 최고/최저인지
 // 예외: 새 저점(고점)을 찍으면서 앞 꼭짓점까지 넘긴 봉 하나는 어느 쪽인지 정할 수 없다
 for(let j=1;j<Z.length-1;j++){const t=Z[j].top,a=t?b.h:b.l,o=t?b.l:b.h,g=t?1:-1;for(let i=Z[j-1].i+1;i<Z[j+1].i;i++)if((a[i]-Z[j].p)*g>0){let out=i>Z[j].i;for(let m=Z[j].i+1;m<i;m++)if((o[m]-o[i])*g<0)out=false;ck(k+' zz ext '+b.t[i],out)}}
 // FVG: 남은 구간을 이후 봉이 안 건드렸는지
 const G=C.fvg(b.h,b.l,b.c);ck(k+' fvg',G.every(q=>{for(let i=q.i+2;i<n;i++)if(b.l[i]<q.hi&&b.h[i]>q.lo&&(q.up?b.l[i]<q.hi:b.h[i]>q.lo))return false;return true}));
 // 구조: 깬 봉이 종가로 처음 넘었는지, 이름이 맞는지
 for(const Z of [3,5.5,9].map(m=>C.zigzag(b.h,b.l,b.c,m))){const E=C.structure(b.c,Z),sg=e=>e.up?1:-1;ck(k+' bos',E.every((e,j)=>(b.c[e.i]-e.p)*sg(e)>0&&b.c.slice(e.from+1,e.i).every(v=>(v-e.p)*sg(e)<=0)&&e.p===(e.up?b.h:b.l)[e.from]&&e.turn===(j>0&&E[j-1].up!==e.up)&&(!j||e.i>=E[j-1].i)));
 // 오더블록: 반대색 캔들이고, 깬 뒤 종가가 반대편으로 나간 적이 없는지
 const O=C.orderBlocks(b.o,b.h,b.l,b.c,E);ck(k+' ob',O.every(q=>(q.up?b.c[q.i]<b.o[q.i]:b.c[q.i]>b.o[q.i])&&q.lo===b.l[q.i]&&q.hi===b.h[q.i]&&q.i<=q.at&&b.c.slice(q.at+1).every(v=>q.up?v>=q.lo:v<=q.hi)))}
 // 거래량 배수: 정의대로 다시 계산
 const it=tf[0]==='h',R=C.volRatio(b.v,b.t,it?100:0);for(const i of [n-1,n>>1,25]){if(i>=n)continue;const p=[];for(let j=i-1;j>=0&&p.length<20;j--)if(!it||b.t[j]%100===b.t[i]%100)p.push(b.v[j]);const m=p.reduce((a,v)=>a+v,0)/20;ck(k+' vr',p.length<20||!m?R[i]===null:near(R[i],b.v[i]/m))}
 const F=C.rangeFib(b.h,b.l,Math.max(0,n-105),n-1);if(F){const H=Math.max(...b.h.slice(-105)),W=Math.min(...b.l.slice(-105));ck(k+' 피보',F.a.i<F.b.i&&Math.max(F.a.p,F.b.p)===H&&Math.min(F.a.p,F.b.p)===W)}const r=C.rsi(b.c);ck(k+' rsi',r.every(v=>v==null||(v>=0&&v<=100)));
 const h=C.macd(b.c);ck(k+' macd',n<40||near(h.hist[n-1],h.line[n-1]-h.signal[n-1]));
 for(const fr of [0,Math.max(0,n-60),n-1]){const vp=C.profile(b,fr,n-1);if(!vp)continue;const T=b.v.slice(fr).reduce((a,v)=>a+v,0),S=vp.v.reduce((a,v)=>a+v,0),I=vp.v.slice(vp.l,vp.h+1).reduce((a,v)=>a+v,0);
 ck(k+' vp합',Math.abs(S/T-1)<1e-6);ck(k+' va70 '+I/T,I/T>=.6999&&(I-Math.max(vp.v[vp.l],vp.v[vp.h]))/T<.7000001);ck(k+' vp순서',vp.val<vp.poc&&vp.poc<vp.vah);if(0)console.log(k,'최근60봉',[vp.val,vp.poc,vp.vah].map(Math.round))}
 if(0)console.log(k,n,'파동',Z.length,'피보',F&&[b.t[F.a.i],F.a.p,b.t[F.b.i],F.b.p].join(' '),'fvg',G.length)}
 // 4시간봉 두 개 = 일봉
 const D=new Map(d.d.t.map((t,i)=>[t,i]));let c=0,m=0;for(let i=0;i<d.h4.t.length;i+=2){const j=D.get(Math.floor(d.h4.t[i]/100));if(j==null)continue;c++;if(d.h4.c[i+1]!==d.d.c[j]||d.h4.o[i]!==d.d.o[j]||Math.max(d.h4.h[i],d.h4.h[i+1])!==d.d.h[j]||Math.min(d.h4.l[i],d.h4.l[i+1])!==d.d.l[j]||d.h4.v[i]+d.h4.v[i+1]!==d.d.v[j])m++}ck(code+' 4h=일봉 '+m+'/'+c,m===0)}
// RSI를 정의대로 다시 계산해 비교
{const c=[...Array(80)].map((_,i)=>100+10*Math.sin(i/3)+i*.2),r=C.rsi(c);let u=0,d=0;for(let i=1;i<=14;i++){const x=c[i]-c[i-1];x>0?u+=x:d-=x}u/=14;d/=14;for(let i=15;i<80;i++){const x=c[i]-c[i-1];u=(u*13+Math.max(x,0))/14;d=(d*13+Math.max(-x,0))/14}ck('rsi ref',near(r[79],100-100/(1+u/d)))}
console.log('실패',bad);
