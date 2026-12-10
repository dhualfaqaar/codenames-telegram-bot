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
  const page=await browser.newPage({viewport:{width:390,height:844}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  try{
   await page.goto(base+'/?preview_user=333');await page.locator('[data-nav=profile]').click();await page.locator('#avatar-name').fill('لاعب تجريبي');await page.locator(`[data-gender=${gender}]`).click();await page.locator('.setup-next').click();
   await page.locator('[data-model-status=ready]').waitFor({timeout:30000});await page.getByRole('button',{name:'تجربة الشخصيات الجديدة'}).click();
   const frame=page.frameLocator('.avatar-quality-overlay iframe');await frame.locator('#loading[hidden]').waitFor({state:'attached',timeout:60000});
   assert.equal(await frame.locator(`[data-gender=${gender}].active`).count(),1,'opens selected gender');
   await frame.locator('#customize').click();await frame.locator('#wide.ready').waitFor();await frame.locator('[data-hair=bob]').click();assert.equal(await frame.locator('[data-hair=bob]').getAttribute('aria-pressed'),'true');
   await frame.locator('[data-bottom=loose]').click();assert.equal(await frame.locator('[data-bottom=loose]').getAttribute('aria-pressed'),'true');await frame.locator('[data-top=long]').click();assert.equal(await frame.locator('[data-top=long]').getAttribute('aria-pressed'),'true');await frame.locator('[data-foot=shoes]').click();assert.equal(await frame.locator('[data-foot=shoes]').getAttribute('aria-pressed'),'true');await frame.locator('#close').click();assert.equal(await frame.locator('.room.editing').count(),0);
   await page.getByRole('button',{name:'الرجوع للملف'}).click();assert.equal(await page.locator('.avatar-quality-overlay').count(),0);assert.equal(await page.locator('.room-screen').count(),1);assert.deepEqual(errors,[]);
  }finally{await page.close()}
 }
 console.log('Experimental avatars: entry from test profile, both models, wide room, switches and return passed (simulated browser).');
}finally{await browser.close()}
