// Optional browser test: start npm run preview:who-knows first. Tests the new
// opt-in experiment without replacing the existing profile or pretending the
// experimental wardrobe is finished.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const options={headless:true,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']};
if(process.env.CHROMIUM_EXECUTABLE)options.executablePath=process.env.CHROMIUM_EXECUTABLE;
const browser=await chromium.launch(options),base=process.env.AVATAR_TEST_URL||'http://127.0.0.1:4174';
try{
 for(const gender of ['boy','girl']){
  const page=await browser.newPage({viewport:gender==='girl'?{width:320,height:568}:{width:390,height:844}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  try{
   await page.goto(base+'/?preview_user=333');await page.locator('[data-nav=profile]').click();await page.locator('#avatar-name').fill('لاعب تجريبي');await page.locator(`[data-gender=${gender}]`).click();await page.locator('.setup-next').click();
   await page.locator('[data-model-status=ready]').waitFor({timeout:30000});
   await page.locator('.room-tool.customize').click();await page.locator('.room-screen.wide-ready').waitFor();
   const visuals=await page.evaluate(()=>({background:getComputedStyle(document.querySelector('.room-drawer')).backgroundColor,blur:getComputedStyle(document.querySelector('.room-drawer')).backdropFilter,roomFilter:getComputedStyle(document.querySelector('.room-background-fill')).filter}));
   assert.equal(visuals.background,'rgb(255, 251, 245)');assert.equal(visuals.blur,'none');assert.equal(visuals.roomFilter,'none');
   await page.locator('.drawer-close').click();await page.getByRole('button',{name:'تجربة الشخصيات الجديدة'}).click();
   assert.equal(await page.locator('.room-character canvas').count(),0);const frame=page.frameLocator('.avatar-quality-overlay iframe');await frame.locator('#loading[hidden]').waitFor({state:'attached',timeout:60000});
   assert.equal(await frame.locator(`[data-gender=${gender}].active`).count(),1,'opens selected gender');if(gender==='girl')assert.equal(await frame.locator('[data-bottom=loose]').getAttribute('aria-pressed'),'true','girl starts with loose coverage');assert.equal(await page.locator('.room-screen > .avatar-quality-overlay').count(),1,'embedded in room');assert.equal(await page.locator('.preview-nav').isVisible(),true,'main navigation remains available');
   assert.equal(await frame.locator('#customize').getAttribute('aria-expanded'),'true');await frame.locator('#wide.ready').waitFor();await frame.locator('[data-tab=hair]').click();await frame.locator('[data-hair=bob]').click();assert.equal(await frame.locator('[data-hair=bob]').getAttribute('aria-pressed'),'true');
   await frame.locator('[data-tab=bottom]').click();await frame.locator('[data-bottom=loose]').click();assert.equal(await frame.locator('[data-bottom=loose]').getAttribute('aria-pressed'),'true');await frame.locator('[data-tab=top]').click();await frame.locator('[data-top=long]').click();assert.equal(await frame.locator('[data-top=long]').getAttribute('aria-pressed'),'true');await frame.locator('[data-tab=foot]').click();await frame.locator('[data-foot=shoes]').click();assert.equal(await frame.locator('[data-foot=shoes]').getAttribute('aria-pressed'),'true');if(process.env.AVATAR_SAVE_COMPARISONS==='1')await page.screenshot({path:`.arena/avatar-new-validation/integration-open-${gender}.png`});await page.evaluate(()=>window.__testTelegramBack());await frame.locator('#drawer').waitFor({state:'hidden'});assert.equal(await frame.locator('.room.editing').count(),0);await frame.locator('#customize').click();await frame.locator('#close').click();assert.equal(await frame.locator('.room.editing').count(),0);
   if(process.env.AVATAR_SAVE_COMPARISONS==='1')await page.screenshot({path:`.arena/avatar-new-validation/integration-${gender}.png`});await frame.locator('#previous').click();await page.locator('.avatar-quality-overlay').waitFor({state:'detached'});assert.equal(await page.locator('.avatar-quality-overlay').count(),0);assert.equal(await page.locator('.room-screen').count(),1);await page.locator('[data-model-status=ready]').waitFor({timeout:30000});assert.deepEqual(errors,[]);
  }finally{await page.close()}
 }
 console.log('Experimental avatars: entry from test profile, both models, wide room, switches and return passed (simulated browser).');
}finally{await browser.close()}
