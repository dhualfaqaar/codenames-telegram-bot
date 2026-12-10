// Simulated-browser integration: new and old avatar share the same room and drawer.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const options={headless:true,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']};
if(process.env.CHROMIUM_EXECUTABLE)options.executablePath=process.env.CHROMIUM_EXECUTABLE;
const browser=await chromium.launch(options),base=process.env.AVATAR_TEST_URL||'http://127.0.0.1:4174';
try{
 for(const [gender,width,height] of [['girl',320,568],['boy',390,844],['girl',844,390]]){
  const page=await browser.newPage({viewport:{width,height}}),errors=[],requests=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>requests.push(r.url()));
  try{
   await page.goto(base+'/?preview_user=333');await page.locator('[data-nav=profile]').click();await page.locator('#avatar-name').fill('لاعب تجريبي');await page.locator(`[data-gender=${gender}]`).click();await page.locator('.setup-next').click();
   await page.locator('[data-model-status=ready]').waitFor({timeout:45000});
   const room=page.locator('.room-screen');await page.evaluate(()=>window.__originalRoom=document.querySelector('.room-screen'));
   await page.getByRole('button',{name:'تجربة الشخصيات الجديدة'}).click();
   assert.equal(await page.evaluate(()=>window.__originalRoom===document.querySelector('.room-screen')),true,'switches model without replacing room');
   await page.locator('[data-avatar-version=new][data-model-status=ready]').waitFor({timeout:90000});
   assert(requests.some(url=>url.includes(`/quality/models/${gender}.glb`)),'loads selected gender');
   assert.equal(await page.locator('.avatar-quality-overlay, .room-screen iframe, .room-screen [data-gender]').count(),0,'no separate screen or gender selector');
   assert.equal(await page.locator('.room-character canvas').count(),1,'single renderer');
   assert.equal(await page.locator('.room-drawer').isHidden(),true,'drawer remains closed until customize');
   await page.getByRole('button',{name:'تخصيص الشخصية'}).click();await page.locator('.room-screen.wide-ready').waitFor();
   const visuals=await page.evaluate(()=>{const a=document.querySelector('.room-character').getBoundingClientRect(),d=document.querySelector('.room-drawer').getBoundingClientRect(),n=document.querySelector('.preview-nav').getBoundingClientRect();return {a:{bottom:a.bottom,right:a.right},d:{top:d.top,bottom:d.bottom,left:d.left},nav:n.top,background:getComputedStyle(document.querySelector('.room-drawer')).backgroundColor,blur:getComputedStyle(document.querySelector('.room-drawer')).backdropFilter,roomFilter:getComputedStyle(document.querySelector('.room-background-fill')).filter}});
   assert(visuals.a.bottom<=visuals.d.top+2||visuals.a.right<=visuals.d.left+2,JSON.stringify(visuals));assert(visuals.d.bottom<=visuals.nav+5,JSON.stringify(visuals));assert.equal(visuals.background,'rgb(255, 251, 245)');assert.equal(visuals.blur,'none');assert.equal(visuals.roomFilter,'none');
   await page.getByRole('tab',{name:'الشعر'}).click();await page.locator('[data-slot=hair][data-value=bob]').click();
   await page.getByRole('tab',{name:'الجزء السفلي'}).click();if(gender==='girl')assert.equal(await page.locator('[data-slot=bottom][data-value=loose]').getAttribute('aria-pressed'),'true');await page.locator('[data-slot=bottom][data-value=loose]').click();
   await page.getByRole('tab',{name:'الملابس',exact:true}).click();const before=width===390?await page.locator('.room-character').screenshot({timeout:60000}):null;await page.locator('[data-slot=top][data-value=long]').click();if(before){const after=await page.locator('.room-character').screenshot({timeout:60000});assert.notDeepEqual(after,before,'garment visibly changes the model')}assert.equal(await page.locator('[data-slot=top][data-value=long]').getAttribute('aria-pressed'),'true');
   await page.getByRole('tab',{name:'الأحذية'}).click();await page.locator('[data-slot=foot][data-value=shoes]').click();assert.equal(await page.locator('[data-slot=foot][data-value=shoes]').getAttribute('aria-pressed'),'true');
   if(process.env.AVATAR_SAVE_COMPARISONS==='1')await page.screenshot({path:`.arena/avatar-new-validation/unified-${gender}-${width}.png`,timeout:60000});
   await page.evaluate(()=>window.__testTelegramBack());await page.locator('.room-drawer').waitFor({state:'hidden'});assert.equal(await page.locator('.room-screen.wide-ready').count(),0);assert.equal(await page.locator('[data-avatar-version=new]').count(),1,'back only closes drawer');
   await page.getByRole('button',{name:'تخصيص الشخصية'}).click();await page.getByRole('tab',{name:'الأحذية'}).click();assert.equal(await page.locator('[data-slot=foot][data-value=shoes]').getAttribute('aria-pressed'),'true');await page.getByRole('button',{name:'إغلاق'}).click();
   if(width===390){await page.reload();await page.locator('[data-nav=profile]').click();await page.locator('[data-avatar-version=new][data-model-status=ready]').waitFor({timeout:90000});await page.getByRole('button',{name:'تخصيص الشخصية'}).click();await page.getByRole('tab',{name:'الأحذية'}).click();assert.equal(await page.locator('[data-slot=foot][data-value=shoes]').getAttribute('aria-pressed'),'true');await page.getByRole('button',{name:'إغلاق'}).click()}
   await page.getByRole('button',{name:'الشخصية القديمة'}).click();await page.locator('[data-avatar-version=old][data-model-status=ready]').waitFor({timeout:45000});assert.deepEqual(errors,[]);
  }finally{await page.close()}
 }
 console.log('New avatar: same room and drawer, selected gender, wardrobe, persistence, native back and old avatar passed (simulated browser).');
}finally{await browser.close()}
