// Run after starting scripts/preview-avatar-quality.mjs. UI and rendering smoke
// test only: this does not certify garment quality or real mobile performance.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const options={headless:true,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']};
if(process.env.CHROMIUM_EXECUTABLE)options.executablePath=process.env.CHROMIUM_EXECUTABLE;
const browser=await chromium.launch(options),base=process.env.AVATAR_TEST_URL||'http://127.0.0.1:4177';
try{
 for(const [width,height] of [[320,568],[390,844],[844,390]]){
  const page=await browser.newPage({viewport:{width,height}}),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  try{
   await page.goto(base);await page.locator('#loading[hidden]').waitFor({state:'attached',timeout:45000});assert.equal(await page.locator('#view canvas').count(),1);
   assert.equal(await page.locator('#customize').getAttribute('aria-expanded'),'true');await page.locator('#wide.ready').waitFor();
   const dim=await page.evaluate(()=>{const v=document.querySelector('#view').getBoundingClientRect(),d=document.querySelector('#drawer').getBoundingClientRect();return {top:v.top,bottom:v.bottom,left:v.left,right:v.right,drawerTop:d.top,drawerLeft:d.left,drawerRight:d.right}});assert(dim.bottom<=dim.drawerTop+1||dim.left>=dim.drawerRight-1||dim.right<=dim.drawerLeft+1,JSON.stringify(dim));
   await page.locator('[data-tab=bottom]').click();await page.locator('[data-bottom=loose]').click();assert.equal(await page.locator('[data-bottom=loose]').getAttribute('aria-pressed'),'true');await page.locator('[data-tab=hair]').click();await page.locator('[data-hair=bob]').click();assert.equal(await page.locator('[data-hair=bob]').getAttribute('aria-pressed'),'true');await page.locator('[data-tab=top]').click();await page.locator('[data-top=short]').click();assert.equal(await page.locator('[data-top=short]').getAttribute('aria-pressed'),'true');await page.locator('[data-tab=foot]').click();await page.locator('[data-foot=shoes]').click();assert.equal(await page.locator('[data-foot=shoes]').getAttribute('aria-pressed'),'true');await page.locator('[data-foot=sandals]').click();assert.equal(await page.locator('[data-foot=sandals]').getAttribute('aria-pressed'),'true');
   if(process.env.AVATAR_SAVE_COMPARISONS==='1')await page.screenshot({path:`.arena/avatar-new-validation/quality-preview-${width}.png`});
   await page.locator('#close').click();assert.equal(await page.locator('#customize').getAttribute('aria-expanded'),'false');assert.equal(await page.locator('.room.editing').count(),0);
   await page.locator('[data-gender=boy]').click();await page.locator('#loading[hidden]').waitFor({state:'attached',timeout:45000});assert.equal(await page.locator('[data-gender=boy].active').count(),1);
   await page.locator('#customize').click();await page.locator('[data-tab=bottom]').click();await page.locator('[data-bottom=trousers]').click();await page.locator('[data-tab=foot]').click();await page.locator('[data-foot=boots]').click();
   await page.locator('[data-gender=girl]').click();await page.locator('#loading[hidden]').waitFor({state:'attached',timeout:45000});
   assert.equal(await page.locator('[data-bottom=loose]').getAttribute('aria-pressed'),'true');assert.equal(await page.locator('[data-foot=sandals]').getAttribute('aria-pressed'),'true');
   await page.locator('[data-gender=boy]').click();await page.locator('#loading[hidden]').waitFor({state:'attached',timeout:45000});
   assert.equal(await page.locator('[data-bottom=trousers]').getAttribute('aria-pressed'),'true');assert.equal(await page.locator('[data-foot=boots]').getAttribute('aria-pressed'),'true');
   if(width===390){await page.reload();await page.locator('#loading[hidden]').waitFor({state:'attached',timeout:45000});await page.locator('[data-gender=boy]').click();await page.locator('#loading[hidden]').waitFor({state:'attached',timeout:45000});assert.equal(await page.locator('[data-foot=boots]').getAttribute('aria-pressed'),'true');}
   assert.deepEqual(errors,[]);
  }finally{await page.close()}
 }
 console.log('Experimental preview: both models, room transition, controls and layout passed in simulated browser.');
}finally{await browser.close()}
