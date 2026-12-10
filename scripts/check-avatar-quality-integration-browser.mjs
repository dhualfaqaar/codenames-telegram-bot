// Test the original GLB and renderer survive every customization action.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const options={headless:true,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']};
if(process.env.CHROMIUM_EXECUTABLE)options.executablePath=process.env.CHROMIUM_EXECUTABLE;
const browser=await chromium.launch(options),base=process.env.AVATAR_TEST_URL||'http://127.0.0.1:4191';
try{
 for(const [gender,width,height] of [['girl',320,568],['boy',390,844],['girl',390,844],['boy',844,390]]){
  const page=await browser.newPage({viewport:{width,height}}),errors=[],models=[],failed=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(r.url().endsWith('.glb?v=149'))models.push(r.url())});page.on('response',r=>{if(r.url().includes('room-')&&r.status()!==200)failed.push(r.url())});
  try{
   await page.goto(base+'/?preview_user=333');await page.locator('[data-nav=profile]').click();await page.locator('#avatar-name').fill('لاعب تجريبي');await page.locator(`[data-gender=${gender}]`).click();await page.locator('.setup-next').click();
   const holder=page.locator('.room-character');await page.locator('[data-model-status=ready]').waitFor({timeout:60000});
   await page.evaluate(()=>{window.__originalCanvas=document.querySelector('.room-character canvas');window.__originalRoom=document.querySelector('.room-screen')});
   assert.equal(await page.locator('.new-avatar, .room-screen iframe, .room-screen [data-gender]').count(),0);
   assert.equal(models.length,1);assert(models[0].includes(`/${gender}.glb`));
   await page.locator('.customize').click();await page.locator('.wide-ready').waitFor({timeout:10000});
   const background=await page.evaluate(()=>{const normal=getComputedStyle(document.querySelector('.room-background:not(.room-background-wide)')),wide=getComputedStyle(document.querySelector('.room-background-wide'));return {normal:normal.backgroundImage,wide:wide.backgroundImage,wideHeight:document.querySelector('.room-background-wide').getBoundingClientRect().height,screenHeight:document.querySelector('.room-screen').getBoundingClientRect().height,filter:wide.filter}});
   assert(background.wide.includes(`room-${gender}-wide.webp`),JSON.stringify(background));assert.equal(background.wideHeight,background.screenHeight);assert.equal(background.filter,'none');assert.equal(await page.locator('.drawer-section').count(),2);
   await page.getByRole('button',{name:'إكسسوارات'}).click();await page.getByRole('tab',{name:'نظارات'}).click();await page.locator('[data-slot=glasses][data-value=round]').click();await page.getByRole('tab',{name:'اليد'}).click();await page.locator('[data-slot=wrist][data-value=watch]').click();
   await page.evaluate(()=>window.__testTelegramBack());assert.equal(await page.locator('.drawer-section').count(),2,'back returns to two sections');
   await page.getByRole('button',{name:'ملابس'}).click();await page.getByRole('tab',{name:'لون الكنزة'}).click();await page.locator('[data-slot=topColor][data-value=blue]').click();
   await page.getByRole('tab',{name:'لون الشعر'}).click();await page.locator('[data-slot=hairColor][data-value=chestnut]').click();
   if(gender==='girl'){await page.getByRole('tab',{name:'تنورة'}).click();await page.locator('[data-slot=bottomCover][data-value=loose]').click();assert.equal(await page.locator('[data-slot=bottomCover][data-value=loose]').getAttribute('aria-pressed'),'true')}
   assert.equal(await page.evaluate(()=>window.__originalCanvas===document.querySelector('.room-character canvas')&&window.__originalRoom===document.querySelector('.room-screen')),true,'same canvas and room');assert.equal(models.length,1,'same GLB loaded once');
   const visual=await page.evaluate(()=>{const a=document.querySelector('.room-character').getBoundingClientRect(),d=document.querySelector('.room-drawer').getBoundingClientRect(),n=document.querySelector('.preview-nav').getBoundingClientRect();return {a:{bottom:a.bottom,right:a.right},d:{top:d.top,bottom:d.bottom,left:d.left},nav:n.top}});
   assert(visual.a.bottom<=visual.d.top+3||visual.a.right<=visual.d.left+3,JSON.stringify(visual));assert(visual.d.bottom<=visual.nav+5,JSON.stringify(visual));
   if(process.env.AVATAR_SAVE_COMPARISONS==='1')await page.screenshot({path:`.arena/original-${gender}-${width}.png`,timeout:60000});
   await page.evaluate(()=>window.__testTelegramBack());await page.locator('.drawer-section').first().waitFor();await page.getByRole('button',{name:'إغلاق'}).click();assert.equal(await page.locator('.wide-ready').count(),0);assert.equal(await holder.locator('canvas').count(),1);
   if(width===390){await page.reload();await page.locator('[data-nav=profile]').click();await page.locator('[data-model-status=ready]').waitFor({timeout:60000});await page.locator('.customize').click();await page.getByRole('button',{name:'ملابس'}).click();await page.getByRole('tab',{name:'لون الكنزة'}).click();assert.equal(await page.locator('[data-slot=topColor][data-value=blue]').getAttribute('aria-pressed'),'true')}
   assert.deepEqual(failed,[]);assert.deepEqual(errors,[]);
  }finally{await page.close()}
 }
 console.log('Original avatar: same canvas/GLB across accessories, garment, hair tint, drawer/back; crisp full-room image for both genders and sizes.');
}finally{await browser.close()}
