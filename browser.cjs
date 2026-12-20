const {chromium}=require('playwright'), {spawn}=require('child_process'), {randomUUID}=require('crypto')
const pass=randomUUID(),url='http://localhost:18796'
const schema='test_'+randomUUID().replaceAll('-','')
const launch=()=>spawn('pwsh',['-NoProfile','-File','server.ps1'],{windowsHide:true,env:{...process.env,AEGIS_INITIAL_PASSWORD:pass,AEGIS_PORT:'18796',AEGIS_DATA:require('path').join(require('os').tmpdir(),randomUUID()),AEGIS_STORAGE_ENGINE:'postgres',AEGIS_SCHEMA:schema}})
async function waitForReady(){
 for(let i=0;i<120;i++){
  try{ if((await fetch(url+'/healthz')).ok)return }catch{}
  await new Promise(r=>setTimeout(r,500))
 }
 throw Error('Readiness timeout')
}
let proc=launch()
proc.stderr.on('data',b=>console.log(String(b).slice(0,250)))
proc.stdout.on('data',b=>{if(String(b).includes('ERROR'))console.log(String(b).slice(-280))})
;(async()=>{
const browser=await chromium.launch({channel:'chrome'})
try{
const page=await browser.newPage({viewport:{width:1350,height:870}})
page.setDefaultTimeout(30000)
page.on('pageerror',e=>console.log(e.message))
page.on('response',r=>{if(!r.ok()) console.log(r.status(),r.url().slice(0,75))})
await waitForReady()
await page.goto(url,{waitUntil:'domcontentloaded'})
await page.fill('#login-username','admin')
await page.fill('#login-password',pass)
await page.click('#btn-login')
await page.waitForSelector('a[href="#/operations"]')
const vendor=await (await page.request.post(url+'/api/crm/vendors',{data:{name:'Synthetic Bearings'}})).json()
const customer=await (await page.request.post(url+'/api/crm/customers',{data:{name:'Synthetic Customer'}})).json()
if(!customer.id || !vendor.id) throw Error('CRM setup')
for(const [sku,quantity] of [['BRG-204',2],['PLT-800',9],['MTR-310',0],['KIT-109',4]]){
const r=await page.request.post(url+'/api/inventory',{data:{name:sku,sku,vendor_id:vendor.id,quantity,min_alert_threshold:10,price:2}})
console.log(r.status())
}
await page.click('a[href="#/operations"]')
await page.waitForSelector('#ops-result td')
if (process.env.ERP_SCREENSHOT) {
 const base=process.env.ERP_SCREENSHOT.replace(/.png$/,'')
 await page.waitForTimeout(3500)
 await page.screenshot({path:base+'.png'})
 await page.setViewportSize({width:390,height:844})
 await page.screenshot({path:base+'-mobile.png'})
 await page.click('#nav-toggle')
 await page.click('a[href="#/inventory"]')
 await page.waitForSelector('#inventory-table-body .td-row-select')
 await page.screenshot({path:base+'-inventory.png'})
 await page.click('#nav-toggle')
 await page.click('a[href="#/audit"]')
 await page.waitForSelector('#audit-table-body td[data-label]')
 await page.selectOption('#audit-filter-action','OPS_')
 await page.waitForSelector('#audit-table-body .badge')
 await page.screenshot({path:base+'-audit.png'})
 await page.click('#nav-toggle')
 await page.click('a[href="#/operations"]')
 await page.waitForSelector('#ops-result td')
 await page.setViewportSize({width:1350,height:870})
 await page.click('#report')
 await page.waitForSelector('.ops-checks td')
 await page.keyboard.press('Escape')
}

for(const op of ['reorder','receive','sale']){
 await page.click('#order')
 await page.selectOption('[name=tool]',op)
 await page.selectOption('[name=sku]','BRG-204')
 if(op==='sale'){
  await page.selectOption('[name=party]',customer.id)
  await page.fill('[name=units]','3')
 }
 await page.getByText('Review draft',{exact:true}).click()
 if(process.env.ERP_SCREENSHOT&&op==='reorder'){
    await page.waitForSelector('.ops-dialog dl')
    await page.screenshot({path:process.env.ERP_SCREENSHOT.replace(/.png$/,'-confirm.png')})
 }
 await page.getByText('Confirm change',{exact:true}).click()
 await page.getByText('Change recorded',{exact:true}).waitFor()
}
const rows=await (await page.request.get(url+'/api/inventory')).json()
if(rows.find(r=>r.sku==='BRG-204').quantity!==8)throw Error('balance mismatch')
const closed=new Promise(resolve=>proc.on('exit',resolve))
proc.kill()
await closed
proc=launch()
await waitForReady()
if(!(await page.request.get(url+'/healthz')).ok())throw Error('Readiness failed')
const persisted=await (await page.request.get(url+'/api/inventory')).json()
if(persisted.find(r=>r.sku==='BRG-204').quantity!==8)throw Error('Restart mismatch')
await page.reload({waitUntil:'domcontentloaded'})
await page.click('a[href="#/operations"]')
await page.click('[value=sales]')
await page.getByText('BRG-204',{exact:true}).waitFor()
console.log('Browser order flow and restart verified')

} catch(e){process.exitCode=1;console.log(e.message.slice(0,320)); console.log((await browser.contexts()[0].pages()[0].locator('body').innerText()).slice(-350))}
finally{await browser.close();proc.kill()}
})()
