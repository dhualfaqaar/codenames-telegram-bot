// Optional simulated browser test: start npm run preview:who-knows first.
import assert from 'node:assert/strict';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,headless:true,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const base=process.env.AVATAR_TEST_URL||'http://127.0.0.1:4174';
try{
 for(const [width,height,gender] of [[320,568,'boy'],[390,844,'girl'],[844,390,'girl'],[768,1024,'boy']]){
  const page=await browser.newPage({viewport:{width,height}}),errors=[],requested=[];
  page.on('request',r=>requested.push(r.url()));
  page.on('pageerror',e=>errors.push(e.message));
  try{
   await page.goto(base+'/?preview_user=333');await page.locator('[data-nav=profile]').click();await page.locator('#avatar-name').fill('لاعب تجريبي');await page.locator(`[data-gender=${gender}]`).click();await page.locator('.setup-next').click();await page.locator('[data-fit-status=ready]').waitFor({timeout:30000});
   assert(!requested.some(url=>url.includes('-wide.webp')),'wide room should load only when customization opens');
   await page.getByRole('button',{name:'تخصيص الشخصية'}).click();await page.locator('.room-screen.wide-ready').waitFor();assert(requested.some(url=>url.includes(`room-${gender}-wide.webp`)),'matching wider room was loaded');
   await page.getByRole('button',{name:'إغلاق'}).click();assert.equal(await page.locator('.room-screen.wide-ready').count(),0,'normal room restored on close');await page.getByRole('button',{name:'تخصيص الشخصية'}).click();await page.locator('.room-screen.wide-ready').waitFor();
   const layout=await page.evaluate(()=>{const a=document.querySelector('.room-character').getBoundingClientRect(),d=document.querySelector('.room-drawer').getBoundingClientRect(),n=document.querySelector('.preview-nav').getBoundingClientRect();return {a:{top:a.top,bottom:a.bottom,left:a.left,right:a.right},d:{top:d.top,bottom:d.bottom,left:d.left},n:{top:n.top}}});
   assert(layout.a.bottom<=layout.d.top+2||layout.a.right<=layout.d.left+2,JSON.stringify(layout));assert(layout.d.bottom<=layout.n.top+5,JSON.stringify(layout));
   await page.getByRole('button',{name:'ملابس'}).click();await page.getByRole('tab',{name:'لون الكنزة'}).click();await page.getByRole('button',{name:'أزرق',exact:true}).click();
   await page.reload();await page.locator('[data-nav=profile]').click();await page.locator('[data-fit-status=ready]').waitFor({timeout:30000});await page.getByRole('button',{name:'تخصيص الشخصية'}).click();await page.getByRole('button',{name:'ملابس'}).click();await page.getByRole('tab',{name:'لون الكنزة'}).click();assert.equal(await page.getByRole('button',{name:'أزرق',exact:true}).getAttribute('aria-pressed'),'true');
   await page.locator('.drawer-back').click();await page.getByRole('button',{name:'إكسسوارات'}).click();await page.getByRole('tab',{name:'الرقبة'}).click();assert.equal(await page.getByRole('button',{name:'قلادة',exact:true}).locator('svg.product-art').count(),1);await page.getByRole('button',{name:'قلادة',exact:true}).click();
   await page.getByRole('tab',{name:'اليد'}).click();await page.getByRole('button',{name:'ساعة',exact:true}).click();assert.equal(await page.getByRole('button',{name:'ساعة',exact:true}).getAttribute('aria-pressed'),'true');assert.deepEqual(errors,[]);
  }finally{await page.close()}
 }
 const page=await browser.newPage({viewport:{width:390,height:844}});
 try{await page.route('**/*-wide.webp',route=>route.abort());await page.goto(base+'/?preview_user=333');await page.locator('[data-nav=profile]').click();await page.locator('#avatar-name').fill('لاعب');await page.locator('[data-gender=girl]').click();await page.locator('.setup-next').click();await page.locator('[data-model-status=ready]').waitFor({timeout:30000});await page.getByRole('button',{name:'تخصيص الشخصية'}).click();await page.getByRole('button',{name:'إكسسوارات'}).click();await page.getByRole('tab',{name:'الرقبة'}).click();assert.equal(await page.locator('.room-screen.wide-ready').count(),0);await page.getByRole('button',{name:'إغلاق'}).click();await page.getByRole('button',{name:'تخصيص الشخصية'}).click();}finally{await page.close()}
 console.log('Customization preview: lazy wider room and fallback, layout, saved sweater color and illustrated accessories passed (simulated browser).');
}finally{await browser.close()}
