// real=1: 진짜 API(Actions), 아니면 가짜 응답
const real=process.env.REAL, out=process.env.OUT||'/tmp/claude-0/s/468237915018/scratchpad/', url=process.env.URL||'http://localhost:8103/stock/';
const {chromium}=require(real?'playwright-core':'playwright');(async()=>{const b=await chromium.launch(real?{channel:'chrome'}:{});
for(const [sch,w] of [['light',390],['dark',320]]){const x=await b.newContext({viewport:{width:w,height:760},deviceScaleFactor:2,colorScheme:sch});const p=await x.newPage();p.on('pageerror',e=>console.log('NV ERR',e.message));p.on('console',m=>/warn|error/.test(m.type())&&console.log('NV',m.type(),m.text().slice(0,160)));
let sock;if(!real){const base={'xyz:XYZ100':27500,'xyz:SP500':7270,'xyz:SKHX':866,'xyz:SMSN':132.5};
await p.route('https://api.hyperliquid.xyz/info',r=>{const q=JSON.parse(r.request().postData()).req;r.fulfill({json:[{t:q.endTime+1-900000,c:String(base[q.coin])}],headers:{'access-control-allow-origin':'*'}})});
await p.routeWebSocket('wss://api.hyperliquid.xyz/ws',s=>{sock=s;s.onMessage(m=>{const c=JSON.parse(m).subscription?.coin;if(c)s.send(JSON.stringify({channel:'activeAssetCtx',data:{coin:c,ctx:{markPx:String({'xyz:XYZ100':27405,'xyz:SP500':7294,'xyz:SKHX':871.2,'xyz:SMSN':131.98}[c])}}}))})})}
await p.goto(url);await p.waitForTimeout(real?6000:900);const t=()=>p.evaluate(()=>{const e=document.querySelector('#live');return [e.hidden?'숨김':e.innerText.replace(/\n/g,' '),e.className,[...e.children].filter(c=>c.scrollWidth>c.clientWidth+1).length+'칸 넘침'].join(' | ')});console.log('NV',sch,await t());
await p.screenshot({path:out+'l-'+sch+'.png'});if(sch==='dark')break;
if(real){const a=await t();await p.waitForTimeout(8000);console.log('NV 8초 뒤',await t())}else{sock.send(JSON.stringify({channel:'activeAssetCtx',data:{coin:'xyz:SKHX',ctx:{markPx:'880'}}}));await p.waitForTimeout(80);console.log('갱신',await t());sock.close();await p.waitForTimeout(2600);console.log('끊긴 뒤 다시 연결',await t())}
await p.click('#ind');await p.waitForTimeout(100);await p.screenshot({path:out+'l-sheet.png'});await p.click('[data-live]');console.log('NV 끔',await t());await p.click('#none');await p.click('#reset');await p.waitForTimeout(700);console.log('NV 기본값',await t());await p.click('#done');await p.click('#live a:last-child');await p.waitForTimeout(500);console.log('NV 누름',await p.innerText('#nm'))}
await b.close()})()
