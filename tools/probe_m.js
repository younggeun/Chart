const {chromium}=require('playwright-core'),fs=require('fs');(async()=>{const w=(await import('data:text/javascript;base64,'+fs.readFileSync('worker/quote.js').toString('base64'))).default,site='https://younggeun.github.io';
const b=await chromium.launch({channel:'chrome'});const x=await b.newContext({viewport:{width:390,height:760}});const p=await x.newPage();p.on('pageerror',e=>console.log('NV ERR',e.message));p.on('console',m=>/warn|error/.test(m.type())&&console.log('NV',m.type(),m.text().slice(0,200)));
await x.route(site+'/Chart/**',r=>{let f='docs/'+new URL(r.request().url()).pathname.replace('/Chart/','');if(f.endsWith('/'))f+='index.html';fs.existsSync(f)?r.fulfill({path:f}):r.fulfill({status:404,body:''})});
let log=[];await x.route('https://quote.screener-83c803.workers.dev/**',async r=>{const u=r.request().url(),t=Date.now(),q=await w.fetch(new Request(u,{headers:{origin:site}})),body=Buffer.from(await q.arrayBuffer());log.push(u.split('?')[1].replace('code=','')+' '+q.status+' '+Math.round(body.length/1000)+'KB '+(Date.now()-t)+'ms');r.fulfill({status:q.status,headers:Object.fromEntries(q.headers),body})});
const t=async k=>{console.log('NV',k,'|',await p.evaluate(()=>['#nm','#last','#now','#ohlc','#mas','#msg'].map(s=>document.querySelector(s).innerText.replace(/\n/g,' ')).join(' | ')),'|',await p.$eval('[data-tf][aria-pressed=true]',e=>e.textContent));console.log('NV    ',log.join(' ; '));log=[]};
await p.goto(site+'/Chart/stock/#000660');await p.waitForTimeout(2500);await t('시작');
for(const tf of ['i5','i30','h1','h4']){await p.click(`[data-tf=${tf}]`);await p.waitForTimeout(tf==='i5'?4000:900);await t(tf)}
await p.click('[data-tf=i5]');await p.waitForTimeout(12000);await t('i5 12초 뒤');
for(const c of ['0193T0','247540','001470','005930']){await p.evaluate(c=>{location.hash=c},c);await p.waitForTimeout(4000);await t(c)}
// 일봉과 맞는지
for(const [c,mk] of [['000660','KS'],['247540','KQ'],['0193T0','KS'],['005930','KS']]){const d=JSON.parse(require('zlib').gunzipSync(fs.readFileSync(`docs/stock/data/${c}.json.gz`)));global.window={};global.Quote={get:async q=>{const r=await w.fetch(new Request('https://x/?'+q));if(!r.ok)throw new Error(r.status);return r.json()}};eval(fs.readFileSync('docs/stock/minute.js','utf8'));
await window.Minute.load(d,true);const i=d.i5,by=new Map();i.t.forEach((t,k)=>{const D=Math.floor(t/1e4);(by.get(D)||by.set(D,[]).get(D)).push(k)});let days=0,cl=[],vol=[],hl=0;for(const [D,ks] of by){const j=d.d.t.indexOf(D);if(j<0||D>=20261223)continue;days++;if(Math.abs(i.c[ks.at(-1)]-d.d.c[j])>.01)cl.push(D);vol.push(ks.reduce((s,k)=>s+i.v[k],0)/d.d.v[j]);if(Math.max(...ks.map(k=>i.h[k]))!==d.d.h[j]||Math.min(...ks.map(k=>i.l[k]))!==d.d.l[j])hl++}
let bad=0;for(let k=0;k<i.t.length;k++)if((k&&i.t[k]<=i.t[k-1])||i.l[k]>Math.min(i.o[k],i.c[k])+.01||i.h[k]<Math.max(i.o[k],i.c[k])-.01)bad++;
console.log('NV 대조',c,'날',days,'5분',i.t.length,'30분',d.i30.t.length,'종가 다름',cl.length,cl.slice(0,8).join(),'고저 다름',hl,'거래량비',Math.min(...vol).toFixed(3),Math.max(...vol).toFixed(3),'이상한 봉',bad,'끝',i.t.at(-1),d.i30.t.at(-1),d.h4.t.slice(-3).join())}
await b.close()})()
// 다시
