// Build-time captures from the actual synthetic model renderer.
// No authenticated browser session, tenant data, live forms or server browser.
import { chromium } from '@playwright/test'
import { spawn } from 'node:child_process'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { LAYOUT_PRESETS } from '../src/layout/layoutPresets.js'

const output=resolve(process.argv[2]||'public/model-previews')
const base='http://127.0.0.1:4189'
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','4189','--strictPort'],{stdio:'inherit',env:{...process.env,NODE_ENV:'development'}})
let browser
const manifest={}
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
try{
 for(let i=0;i<60;i++){
  if(server.exitCode!==null)throw Error('Preview server stopped')
  if(await fetch(base).then(r=>r.ok).catch(()=>false))break
  if(i===59)throw Error('Preview server unavailable')
  await wait(500)
 }
 await rm(output,{recursive:true,force:true})
 await mkdir(output,{recursive:true})
 browser=await chromium.launch({headless:true,args:['--no-sandbox','--disable-dev-shm-usage']})
 const context=await browser.newContext({viewport:{width:1100,height:688},deviceScaleFactor:1,reducedMotion:'reduce',serviceWorkers:'block'})
 await context.route('**/*',route=>{
  const request=route.request(),url=new URL(request.url())
  if(url.origin===base&&!url.pathname.startsWith('/api/'))return route.continue()
  // Remote resources may be real demo images/fonts, but never scripts or writes.
  if(request.method()==='GET'&&['image','font'].includes(request.resourceType())&&url.protocol==='https:')return route.continue()
  return route.abort()
 })
 let next=0
 await Promise.all(Array.from({length:3},async()=>{
  const page=await context.newPage()
  try{
   while(next<LAYOUT_PRESETS.length){
    const model=LAYOUT_PRESETS[next++]
    try{
     await page.goto(base+'/?layout_preview=1&layout_preview_compact=1&studio_demo='+encodeURIComponent(model.id),{waitUntil:'domcontentloaded',timeout:15000})
     await page.locator('.composer-site').waitFor({state:'visible',timeout:10000})
     await page.addStyleTag({content:'html{scroll-behavior:auto!important}*{animation:none!important;transition:none!important}'})
     const sections=await page.locator('.composer-site .composer-section[data-visual-section]').evaluateAll(nodes=>nodes.filter(node=>node.getClientRects().length&&node.offsetHeight>40).map(node=>({id:node.id,title:(node.querySelector('h1,h2')?.textContent||node.id).trim().slice(0,100)})))
     if(!sections.length)throw Error('No rendered sections')
     const candidates=[0,1,Math.round((sections.length-1)/2),sections.length-2,sections.length-1]
     const selected=[...new Set(candidates.filter(i=>i>=0&&i<sections.length))].sort((a,b)=>a-b)
     const slides=[]
     for(const index of selected){
      const section=sections[index]
      await page.evaluate(({id,index})=>{const node=document.getElementById(id);const top=index===0?0:Math.max(0,window.scrollY+(node?.getBoundingClientRect().top||0)-24);window.scrollTo({top,behavior:'instant'})},{id:section.id,index})
      // Let the visible images settle, but do not wait indefinitely on remote media.
      await page.evaluate(async()=>{const visible=Array.from(document.images).filter(img=>{const r=img.getBoundingClientRect();return r.top<innerHeight&&r.bottom>0});await Promise.race([Promise.allSettled([document.fonts.ready,...visible.map(img=>img.decode())]),new Promise(resolve=>setTimeout(resolve,1400))])})
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
      const file=model.id+'-'+index+'.jpg'
      await page.screenshot({path:resolve(output,file),type:'jpeg',quality:72,animations:'disabled',timeout:8000})
      slides.push({file,title:section.title||'Seção '+(index+1)})
     }
     manifest[model.id]=slides
     console.log('Captured '+model.id+': '+slides.length+' sections')
    }catch(error){console.warn('Skipping '+model.id+': '+error.message)}
   }
  }finally{await page.close()}
 }))
 await context.close()
 await writeFile(resolve(output,'manifest.json'),JSON.stringify(manifest))
 console.log('Captured '+Object.keys(manifest).length+' / '+LAYOUT_PRESETS.length+' models')
 if(process.env.STRICT_MODEL_PREVIEWS==='1'&&Object.keys(manifest).length!==LAYOUT_PRESETS.length)throw Error('Incomplete model preview catalog')
}finally{
 await browser?.close()
 server.kill()
}
