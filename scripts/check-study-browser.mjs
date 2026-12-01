// Optional browser test: npm install --no-save --package-lock=false playwright-core @sparticuz/chromium
// node --import tsx scripts/check-study-browser.mjs
import assert from 'node:assert/strict';
import {createServer} from 'node:http';import {readFile} from 'node:fs/promises';
import {StudyRooms} from '../src/services/studyRooms.ts';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const chromepath=process.env.CHROMIUM_EXECUTABLE||(await import('@sparticuz/chromium')).default.executablePath();
const store=new Map();const service=new StudyRooms({get:async k=>structuredClone(store.get(k)),put:async(k,v)=>{store.set(k,structuredClone(v))}});
const pageHtml=await readFile('public/study-app.html');const background=await readFile('public/assets/study-classroom.png');
const server=createServer(async(req,res)=>{try{const url=new URL(req.url,'http://local');if(url.pathname==='/study'){res.writeHead(200,{'content-type':'text/html'});res.end(pageHtml);return}if(url.pathname==='/assets/study-classroom.png'){res.writeHead(200,{'content-type':'image/png'});res.end(background);return}if(url.pathname==='/api/interactive/config'){res.writeHead(200,{'content-type':'application/json'});res.end('{"botUsername":"test_bot"}');return}if(url.pathname==='/api/study'){const id=String(req.headers.authorization||'').split(' ')[1];const name=id==='100001'?'علي':'سارة';let text='';for await(const chunk of req)text+=chunk;const result=await service.handle({id,name},req.method,text?JSON.parse(text):{});res.writeHead(result.status,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(result.data));return}res.writeHead(404);res.end();}catch(e){res.writeHead(500);res.end(String(e));}});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch({executablePath:await chromepath,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--no-zygote']});
async function make(id,width){const p=await browser.newPage({viewport:{width,height:850}});p.on('pageerror',error=>{throw error});await p.route('https://telegram.org/**',route=>route.fulfill({body:''}));await p.addInitScript(id=>{window.Telegram={WebApp:{initData:id,ready(){},expand(){}}}},id);await p.goto(base+'/study');await p.waitForFunction(()=>document.getElementById('welcome').textContent.includes('أهلاً'));return p}
try{
 const a=await make('100001',390);assert.equal(await a.locator('.seat').count(),12);assert(await a.locator('.seat').first().isDisabled());
 await a.locator('#roomName').fill('صف الاختبار');await a.locator('#createBtn').click();await a.waitForFunction(()=>!document.getElementById('inviteBtn').classList.contains('hidden'));
 const room=await service.handle({id:'100001',name:'علي'},'GET');const code=room.data.room.id;
 const b=await make('100002',1200);await b.locator('#roomCode').fill(code);await b.locator('#joinBtn').click();await b.waitForFunction(()=>!document.getElementById('inviteBtn').classList.contains('hidden'));
 await b.locator('.seat.free').nth(3).click();await b.locator('#moods button').nth(7).click();await a.reload();await a.waitForFunction(()=>document.querySelectorAll('.seat .mood').length===2);assert.equal(await a.locator('.seat .mood').nth(1).textContent(),'🤓');
 await b.locator('#chatText').fill('هلا');await b.locator('#chatSend').click();await a.reload();await a.waitForFunction(()=>document.getElementById('messages').textContent.includes('هلا'));await a.locator('#chatToggle').click();await b.reload();await b.waitForFunction(()=>document.getElementById('chatSend').disabled);
 await b.locator('#taskText').fill('واجب');await b.locator('#taskAdd').click();await b.locator('.task').first().waitFor();assert.equal(await b.locator('.task').count(),1);await b.locator('.task input').check();await b.waitForFunction(()=>document.querySelector('.task')?.classList.contains('done'));
 await b.locator('#minutes').fill('1');await b.locator('#subject').fill('رياضيات');await b.locator('#startBtn').click();await b.waitForFunction(()=>!document.getElementById('pauseBtn').classList.contains('hidden'));await b.locator('#pauseBtn').click();await b.waitForFunction(()=>document.getElementById('phase').textContent==='متوقف');
 const asnap=await service.handle({id:'100001',name:'علي'},'GET');assert.equal(asnap.data.user.session,null);const bsnap=await service.handle({id:'100002',name:'سارة'},'GET');assert.equal(bsnap.data.user.session.paused,true);
 for(const width of [320,390,768,1200]){await a.setViewportSize({width,height:850});const overflow=await a.evaluate(()=>document.documentElement.scrollWidth>innerWidth);assert.equal(overflow,false,`horizontal overflow ${width}`)}
 console.log('Study Chromium UI: two students, seat/mood/chat, tasks, independent pause and responsive widths passed (Telegram mocked).');
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
