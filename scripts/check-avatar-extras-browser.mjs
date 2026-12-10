// Optional browser test against npm run preview:who-knows (isolated in-memory demo).
// Set PLAYWRIGHT_MODULE and CHROMIUM_EXECUTABLE for your installation.
import assert from 'node:assert/strict';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,headless:true,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const base=process.env.AVATAR_TEST_URL||'http://127.0.0.1:4174',page=await browser.newPage({viewport:{width:390,height:844}}),errors=[];
page.on('pageerror',e=>errors.push(e.message));
async function api(id,kind,action,body={}){const r=await page.request.post(base+'/api/who-knows',{headers:{Authorization:'tma preview-'+id},data:{kind,action,body,previewId:String(id)}});const d=await r.json();assert.equal(r.status(),200,JSON.stringify(d));return d}
try{
 const initial=(await api(222,'challenge','activity')).completed;
 await page.goto(base+'/?preview_user=222');await page.locator('[data-nav=profile]').click();await page.locator('#avatar-name').fill('لاعب تجريبي');await page.locator('[data-gender=girl]').click();await page.locator('.setup-next').click();await page.locator('[data-model-status=ready]').waitFor({timeout:30000});
 if(initial===0){await page.getByRole('button',{name:'تخصيص الشخصية'}).click();await page.getByRole('tab',{name:'قبعات'}).click();await page.getByRole('button',{name:'تاج'}).click();await page.getByText(/كمّل 1 تحديات لفتح تاج/).waitFor();await page.getByRole('button',{name:'إغلاق'}).click();}
 for(let i=0;i<5;i++){const draft=await api(333,'challenge','prepare',{mode:'personal',method:'auto',count:5});const c=await api(333,'challenge','create',{token:draft.token});const result=await api(222,'challenge','submit',{id:c.id,answers:draft.items.map(item=>item.answer),name:'لاعب'});assert.equal(result.alreadyCompleted,false);if(i===0){await api(222,'challenge','submit',{id:c.id,answers:draft.items.map(item=>item.answer),name:'لاعب'});assert.equal((await api(222,'challenge','activity')).completed,initial+1)}}
 await page.locator('[data-nav=settings]').click();await page.getByRole('button',{name:/نشاطي ومكافآتي/}).click();await page.getByText('تحديات مكتملة',{exact:true}).waitFor();assert.equal(await page.locator('.activity-total b').textContent(),String(initial+5));
 await page.getByRole('button',{name:/الإعدادات/}).first().click();await page.getByRole('button',{name:/خلفية غرفتي/}).click();await page.getByRole('button',{name:'الغرفة الرياضية'}).click();await page.reload();await page.locator('[data-nav=settings]').click();await page.getByRole('button',{name:/خلفية غرفتي/}).click();assert.equal(await page.getByRole('button',{name:'الغرفة الرياضية'}).getAttribute('aria-pressed'),'true');
 await page.getByRole('button',{name:/الإعدادات/}).first().click();await page.getByRole('button',{name:/المساعدة/}).click();await page.locator('textarea').fill('اختبار');await page.getByRole('button',{name:'إرسال الرسالة'}).click();await page.getByText('هاي تجربة فقط؛ ما انرسلت أي رسالة.').waitFor();
 await page.locator('[data-nav=profile]').click();await page.locator('[data-model-status=ready]').waitFor({timeout:30000});await page.getByRole('button',{name:'تخصيص الشخصية'}).click();await page.getByRole('tab',{name:'قبعات'}).click();await page.getByRole('button',{name:'تاج'}).click();assert.equal(await page.getByRole('button',{name:'تاج'}).getAttribute('aria-pressed'),'true');
 assert.deepEqual(errors,[]);console.log('Avatar extras: room persistence, demo support, completion-count rewards, duplicate attempts and unlock passed.');
}finally{await browser.close()}
