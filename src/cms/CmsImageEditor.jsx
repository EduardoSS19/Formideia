import {useEffect,useRef,useState} from 'react'
import {useCmsDraftGuard} from './useCmsDraftGuard.js'

const full={x:0,y:0,w:10000,h:10000,rotation:0,flipX:false,flipY:false}
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value))
const position=(recipe,w,h)=>({...recipe,w,h,x:clamp(Math.round(recipe.x+(recipe.w-w)/2),0,10000-w),y:clamp(Math.round(recipe.y+(recipe.h-h)/2),0,10000-h)})
const largest=item=>[...(item?.variants||[])].filter(v=>['jpg','png','webp'].includes(v.format)).sort((a,b)=>Math.max(b.width,b.height)-Math.max(a.width,a.height))[0]

export function CmsImageEditor({item,load,apply,onResult,onClose}){
 const [recipe,setRecipe]=useState(full),[source,setSource]=useState(null),[image,setImage]=useState(null)
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[original,setOriginal]=useState(false)
 const canvas=useRef(null),drag=useRef(null),active=useRef(false)
 useCmsDraftGuard(true,busy)
 useEffect(()=>{
  let live=true
  load(item.id).then(data=>{if(live){setSource(data.source);setRecipe(data.recipe)}}).catch(err=>{if(live)setError(err.message)})
  return()=>{live=false}
 },[item.id,load])
 useEffect(()=>{
  if(!source)return
  const variant=largest(source)
  if(!variant){setError('Prévia indisponível.');return}
  let live=true
  const img=new Image()
  img.onload=()=>{if(live)setImage(img)}
  img.onerror=()=>{if(live)setError('Não foi possível carregar a imagem.')}
  img.src=variant.url
  return()=>{live=false}
 },[source])
 const current=original?full:recipe
 const rotated=current.rotation%180!==0
 const naturalW=image?(rotated?image.naturalHeight:image.naturalWidth):1
 const naturalH=image?(rotated?image.naturalWidth:image.naturalHeight):1
 useEffect(()=>{
  if(!image||!canvas.current)return
  const node=canvas.current,ctx=node.getContext('2d')
  if(!ctx)return
  const scale=Math.min(1,800/Math.max(naturalW,naturalH))
  node.width=Math.max(1,Math.round(naturalW*scale));node.height=Math.max(1,Math.round(naturalH*scale))
  const w=node.width,h=node.height
  ctx.clearRect(0,0,w,h)
  ctx.save();ctx.translate(w/2,h/2);ctx.scale(current.flipX?-1:1,current.flipY?-1:1);ctx.rotate(current.rotation*Math.PI/180)
  const drawW=rotated?h:w,drawH=rotated?w:h
  ctx.drawImage(image,-drawW/2,-drawH/2,drawW,drawH);ctx.restore()
  if(original)return
  const x=current.x*w/10000,y=current.y*h/10000,cw=current.w*w/10000,ch=current.h*h/10000
  ctx.fillStyle='rgba(0,0,0,.58)';ctx.fillRect(0,0,w,y);ctx.fillRect(0,y,x,ch);ctx.fillRect(x+cw,y,w-x-cw,ch);ctx.fillRect(0,y+ch,w,h-y-ch)
  ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.strokeRect(x,y,cw,ch)
  ctx.lineWidth=1;ctx.beginPath()
  for(const fraction of [1/3,2/3]){ctx.moveTo(x+cw*fraction,y);ctx.lineTo(x+cw*fraction,y+ch);ctx.moveTo(x,y+ch*fraction);ctx.lineTo(x+cw,y+ch*fraction)}
  ctx.stroke()
 },[image,current,original,naturalW,naturalH,rotated])
 function patch(key,value){
  setRecipe(r=>({...r,[key]:value}))
 }
 function rotate(){setRecipe(r=>({...r,rotation:(r.rotation+90)%360,x:0,y:0,w:10000,h:10000}))}
 function aspect(ratio){
  setRecipe(r=>{
   const width=image?(r.rotation%180?image.naturalHeight:image.naturalWidth):1
   const height=image?(r.rotation%180?image.naturalWidth:image.naturalHeight):1
   const factor=ratio*height/width
   const w=clamp(Math.round(10000*Math.min(1,factor)),100,10000)
   const h=clamp(Math.round(10000*Math.min(1,1/factor)),100,10000)
   return position(r,w,h)
  })
 }
 function zoom(value){
  setRecipe(r=>{
   const factor=100/value,ratio=r.w/r.h
   const w=clamp(Math.round(10000*Math.min(1,ratio)*factor),100,10000)
   const h=clamp(Math.round(10000*Math.min(1,1/ratio)*factor),100,10000)
   return position(r,w,h)
  })
 }
 async function save(){
  if(active.current||!image)return
  active.current=true;setBusy(true);setError('')
  try{const result=await apply(item.id,recipe);await onResult(result)}
  catch(err){setError(err.message||'Não foi possível aplicar os ajustes. Confira a biblioteca antes de repetir.')}
  finally{active.current=false;setBusy(false)}
 }
 const slider=(label,key,min,max,change)=><label className="cms-editor-field">{label}<input aria-label={label} type="range" min={min} max={Math.max(min,max)} value={recipe[key]} disabled={busy||original} onChange={event=>change(Number(event.target.value))}/></label>
 return <section className="cms-editor-section" aria-label="Editor de imagem">
  <header className="cms-editor-section-heading"><div><h2>Editar imagem</h2><p>Seu arquivo original será preservado.</p></div><button type="button" className="cms-editor-cancel" disabled={busy} onClick={onClose}>Cancelar ajustes</button></header>
  {error&&<p role="alert">{error}</p>}
  {!image&&!error&&<p role="status">Carregando prévia…</p>}
  <div style={{display:'grid',justifyItems:'center',gap:12,padding:12,background:'rgba(127,127,127,.1)'}}>
   <canvas ref={canvas} aria-label="Prévia com área de recorte" style={{display:image?'block':'none',maxWidth:'100%',maxHeight:'min(48vh,480px)',width:'auto',height:'auto',touchAction:'none',cursor:original?'default':'move'}}
    onPointerDown={event=>{if(busy||original)return;drag.current={x:event.clientX,y:event.clientY,recipe:{...recipe}};event.currentTarget.setPointerCapture(event.pointerId)}}
    onPointerMove={event=>{if(!drag.current||busy||original)return;const d=drag.current,b=event.currentTarget.getBoundingClientRect();setRecipe({...d.recipe,x:clamp(Math.round(d.recipe.x+(event.clientX-d.x)*10000/b.width),0,10000-d.recipe.w),y:clamp(Math.round(d.recipe.y+(event.clientY-d.y)*10000/b.height),0,10000-d.recipe.h)})}}
    onPointerUp={()=>{drag.current=null}} onPointerCancel={()=>{drag.current=null}}/>
   <small>Arraste a área de recorte ou use os controles abaixo.</small>
  </div>
  <div className="cms-cover-controls" style={{display:'flex',flexWrap:'wrap',gap:8}}>
   <button type="button" className="cms-cover-upload" disabled={busy||!image} onClick={()=>setOriginal(v=>!v)}>{original?'Mostrar ajustes':'Comparar original'}</button>
   <button type="button" className="cms-cover-upload" disabled={busy||original||!image} onClick={rotate}>Girar 90°</button>
   <button type="button" className="cms-cover-upload" aria-pressed={recipe.flipX} disabled={busy||original||!image} onClick={()=>patch('flipX',!recipe.flipX)}>Espelhar horizontal</button>
   <button type="button" className="cms-cover-upload" aria-pressed={recipe.flipY} disabled={busy||original||!image} onClick={()=>patch('flipY',!recipe.flipY)}>Espelhar vertical</button>
  </div>
  <div className="cms-cover-controls" style={{display:'flex',flexWrap:'wrap',gap:8}}>
   <button type="button" disabled={busy||original||!image} className="cms-cover-upload" onClick={()=>setRecipe(r=>({...r,x:0,y:0,w:10000,h:10000}))}>Livre / imagem inteira</button>
   {[['1:1',1],['4:5',4/5],['3:2',3/2],['16:9',16/9]].map(([name,ratio])=><button type="button" disabled={busy||original||!image} key={name} className="cms-cover-upload" onClick={()=>aspect(ratio)}>{name}</button>)}
  </div>
  {image&&<div className="cms-editor-fields">
   {slider('Posição horizontal','x',0,10000-recipe.w,v=>patch('x',v))}
   {slider('Posição vertical','y',0,10000-recipe.h,v=>patch('y',v))}
   {slider('Largura do recorte','w',100,10000-recipe.x,v=>patch('w',v))}
   {slider('Altura do recorte','h',100,10000-recipe.y,v=>patch('h',v))}
   <label className="cms-editor-field">Zoom<input aria-label="Zoom do recorte" type="range" min="100" max="500" value={clamp(Math.round(1000000/Math.max(recipe.w,recipe.h)),100,500)} disabled={busy||original} onChange={event=>zoom(Number(event.target.value))}/></label>
  </div>}
  <div className="cms-editor-actions">
   <button type="button" className="cms-editor-cancel" disabled={busy} onClick={()=>{setRecipe({...full});setOriginal(false)}}>Restaurar original</button>
   <button type="button" className="cms-primary-button" disabled={busy||!image||original} onClick={save}>{busy?'Processando…':'Aplicar ajustes'}</button>
  </div>
 </section>
}
