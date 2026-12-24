// Public pilot checks only. No owner credentials or mutation calls.
const {chromium}=require('playwright-core')
const assert=require('node:assert/strict')
const url='https://paani-alert-karachi.vercel.app'
async function check(){
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-networking']})
try{
 const page=await browser.newPage({viewport:{width:1300,height:830}})
 page.setDefaultTimeout(50000)
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message.slice(0,150)))
 page.on('response',r=>{if(r.status()>=400&&r.url().startsWith(url+'/orbit/'))errors.push('Orbit asset '+r.status())})
 await page.goto(url,{waitUntil:'domcontentloaded'})
 await page.locator('iframe[title=Universe]').waitFor({state:'attached'})
 const result=await page.waitForFunction(()=>{const f=document.querySelector('iframe[title=Universe]');return f?.dataset.ready==='true'?'WebGL':f?.hidden?'fallback':null},{},{timeout:45000}).catch(()=>null)
 console.log('Universe renderer',result?await result.jsonValue():'timed out')
 await page.screenshot({path:'.local/live-website.png',timeout:30000})
 assert(await page.locator('a[href="/dashboard"]').count()>0)
 assert(await page.locator('a[href="/Paani-Alert.apk"]').count()>0)
 const discovery=await page.request.get(url+'/mobile-origin')
 assert.equal(discovery.status(),200)
 assert.match(await discovery.text(),/^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/)
 const apk=await page.request.head(url+'/Paani-Alert.apk')
 assert.equal(apk.status(),200)
 assert.match(apk.headers()['content-disposition'],/^attachment;/)
 await page.goto(url+'/dashboard',{waitUntil:'domcontentloaded'})
 await page.waitForURL('**/login',{waitUntil:'domcontentloaded'})
 await page.locator('input[name=email]').waitFor()
 assert.equal(await page.locator('input[name=password]').count(),1)
 assert.equal(await page.locator('input[name=code]').count(),0)
 assert.equal((await page.request.get(url+'/api/owner/overview')).status(),401)
 assert.equal((await page.request.get(url+'/api/reports')).status(),401)
 await page.setViewportSize({width:390,height:844})
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
 assert.deepEqual(errors,[])
 console.log('PASS deployed landing page, owner redirect, email form, mobile width and anonymous restrictions.')
}finally{await browser.close()}
}
check().catch(e=>{console.error(e.message.slice(0,520));process.exitCode=1})
