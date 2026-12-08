import {useEffect,useRef,useState} from 'react'
import {useCmsDraftGuard} from './useCmsDraftGuard.js'
import './cms-image-editor.css'

export const FULL_RECIPE={x:0,y:0,w:10000,h:10000,rotation:0,flipX:false,flipY:false}
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v))
const position=(r,w,h)=>({...r,w,h,x:clamp(Math.round(r.x+(r.w-w)/2),0,10000-w),y:clamp(Math.round(r.y+(r.h-h)/2),0,10000-h)})
const largest=item=>[...(item?.variants||[])].filter(v=>['jpg','png','webp'].includes(v.format)).sort((a,b)=>Math.max(b.width,b.height)-Math.max(a.width,a.height))[0]
const presets=[['Livre',null],['1:1',1],['4:5',4/5],['3:2',3/2],['16:9',16/9],['9:16',9/16]]
const corners=['nw','ne','sw','se']
function hitCorner(x,y,r,b){
 return corners.find(c=>Math.abs(x-(r.x+(c.endsWith('e')?r.w:0)))<=24*10000/b.width&&Math.abs(y-(r.y+(c.startsWith('s')?r.h:0)))<=24*10000/b.height)
}
function resized(r,corner,dx,dy,locked){
 const west=corner.endsWith('w'),north=corner.startsWith('n')
 const anchorX=west?r.x+r.w:r.x,anchorY=north?r.y+r.h:r.y
 const maxW=west?anchorX:10000-anchorX,maxH=north?anchorY:10000-anchorY
 let w=clamp(r.w+(west?-dx:dx),100,maxW),h=clamp(r.h+(north?-dy:dy),100,maxH)
 if(locked){const scale=clamp(Math.abs(w/r.w-1)>Math.abs(h/r.h-1)?w/r.w:h/r.h,Math.max(100/r.w,100/r.h),Math.min(maxW/r.w,maxH/r.h));w=clamp(Math.round(r.w*scale),100,maxW);h=clamp(Math.round(r.h*scale),100,maxH)}
 return {...r,x:west?anchorX-w:anchorX,y:north?anchorY-h:anchorY,w,h}
}

export function CmsImageEditor({item,load,apply,onResult,onClose,localFile,initialRecipe=FULL_RECIPE,step,total,onPrevious,onNext,onSelect,onRemove,batchEntries,categoryControl}){
 const [recipe,setRecipe]=useState(initialRecipe),[url,setUrl]=useState(''),[image,setImage]=useState(null)
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[mode,setMode]=useState('crop'),[preset,setPreset]=useState('Livre')
 const [bounds,setBounds]=useState({width:1,height:1})
 const canvas=useRef(null),dialog=useRef(null),stage=useRef(null),drag=useRef(null),active=useRef(false)
 useCmsDraftGuard(true,busy)
 useEffect(()=>{
  const node=dialog.current
  node.showModal()
  return()=>{if(node.open)node.close()}
 },[])
 useEffect(()=>{
  const node=stage.current
  const observer=new ResizeObserver(([entry])=>setBounds({width:entry.contentRect.width,height:entry.contentRect.height}))
  observer.observe(node);return()=>observer.disconnect()
 },[])
 useEffect(()=>{
  let live=true
  if(localFile){const objectUrl=URL.createObjectURL(localFile);setUrl(objectUrl);return()=>URL.revokeObjectURL(objectUrl)}
  load(item.id).then(data=>{if(live){setRecipe(data.recipe);const next=data.sourcePreviewUrl||largest(data.source)?.url;if(!next)throw new Error('Prévia indisponível.');setUrl(next)}}).catch(err=>{if(live)setError(err.message)})
  return()=>{live=false}
 },[item?.id,localFile,load])
 useEffect(()=>{
  if(!url)return
  let live=true
  const img=new Image()
  img.onload=()=>{if(live){if(img.naturalWidth*img.naturalHeight>20000000){setError('A imagem excede 20 megapixels.');return}setImage(img)}}
  img.onerror=()=>{if(live)setError('Não foi possível carregar a imagem.')}
  img.src=url
  return()=>{live=false}
 },[url])
 const current=mode==='original'?FULL_RECIPE:recipe
 const rotated=current.rotation%180!==0
 const naturalW=image?(rotated?image.naturalHeight:image.naturalWidth):1
 const naturalH=image?(rotated?image.naturalWidth:image.naturalHeight):1
 const final=mode==='result'
 const outputW=naturalW*(final?recipe.w/10000:1),outputH=naturalH*(final?recipe.h/10000:1)
 const fit=Math.max(.01,Math.min(bounds.width/outputW,bounds.height/outputH))
 const displayW=Math.max(1,Math.floor(outputW*fit)),displayH=Math.max(1,Math.floor(outputH*fit))
 useEffect(()=>{
  if(!image||!canvas.current)return
  const node=canvas.current,ctx=node.getContext('2d')
  if(!ctx)return
  const scale=Math.min(1,1600/Math.max(naturalW,naturalH))
  const w=Math.max(1,Math.round(naturalW*scale)),h=Math.max(1,Math.round(naturalH*scale))
  const source=document.createElement('canvas');source.width=w;source.height=h
  const draw=source.getContext('2d');draw.translate(w/2,h/2);draw.scale(current.flipX?-1:1,current.flipY?-1:1);draw.rotate(current.rotation*Math.PI/180)
  const drawW=rotated?h:w,drawH=rotated?w:h
  draw.drawImage(image,-drawW/2,-drawH/2,drawW,drawH)
  const x=current.x*w/10000,y=current.y*h/10000,cw=current.w*w/10000,ch=current.h*h/10000
  node.width=final?Math.max(1,Math.round(cw)):w;node.height=final?Math.max(1,Math.round(ch)):h
  if(final){ctx.drawImage(source,x,y,cw,ch,0,0,node.width,node.height);return}
  ctx.drawImage(source,0,0)
  if(mode!=='crop')return
  ctx.fillStyle='rgba(0,0,0,.5)';ctx.fillRect(0,0,w,y);ctx.fillRect(0,y,x,ch);ctx.fillRect(x+cw,y,w-x-cw,ch);ctx.fillRect(0,y+ch,w,h-y-ch)
  const line=Math.max(w/displayW,h/displayH,1)
  ctx.strokeStyle='#fff';ctx.lineWidth=2*line;ctx.strokeRect(x,y,cw,ch)
  ctx.strokeStyle='rgba(255,255,255,.65)';ctx.lineWidth=line;ctx.beginPath()
  for(const f of [1/3,2/3]){ctx.moveTo(x+cw*f,y);ctx.lineTo(x+cw*f,y+ch);ctx.moveTo(x,y+ch*f);ctx.lineTo(x+cw,y+ch*f)}ctx.stroke()
  ctx.fillStyle='#fff';const handle=10*line
  for(const [px,py] of [[x,y],[x+cw,y],[x,y+ch],[x+cw,y+ch]])ctx.fillRect(clamp(px-handle/2,0,w-handle),clamp(py-handle/2,0,h-handle),handle,handle)
 },[image,current,mode,naturalW,naturalH,rotated,displayW,displayH,final])
 function patch(key,value){setRecipe(r=>({...r,[key]:value}))}
 function rotate(direction){setPreset('Livre');setRecipe(r=>({...r,rotation:(r.rotation+direction+360)%360,x:0,y:0,w:10000,h:10000}))}
 function aspect(name,ratio){
  setPreset(name)
  if(!ratio){setRecipe(r=>({...r,x:0,y:0,w:10000,h:10000}));return}
  setRecipe(r=>{const factor=ratio*naturalH/naturalW;return position(r,clamp(Math.round(10000*Math.min(1,factor)),100,10000),clamp(Math.round(10000*Math.min(1,1/factor)),100,10000))})
 }
 function zoom(value){setRecipe(r=>{const factor=100/value,ratio=r.w/r.h;return position(r,clamp(Math.round(10000*Math.min(1,ratio)*factor),100,10000),clamp(Math.round(10000*Math.min(1,1/ratio)*factor),100,10000))})}
 async function save(){
  if(active.current||!image)return
  active.current=true;setBusy(true);setError('')
  try{if(localFile)await onResult(recipe);else await onResult(await apply(item.id,recipe))}
  catch(err){setError(err.message||'Não foi possível aplicar os ajustes. Confira a biblioteca antes de repetir.')}
  finally{active.current=false;setBusy(false)}
 }
 const locked=busy||!image||mode!=='crop'
 const tool=(name,icon,click,pressed)=> <button type="button" title={name} aria-label={name} aria-pressed={pressed} disabled={locked} onClick={click}><span aria-hidden="true">{icon}</span><small>{name}</small></button>
 return <dialog ref={dialog} className="cms-crop-dialog" aria-label="Editor de imagem" onCancel={event=>{event.preventDefault();if(!busy)onClose()}}>
  <header className="cms-crop-header"><div><h2>{localFile?'Preparar imagem':'Editar imagem'}</h2><p>{localFile?'Imagem '+step+' de '+total+' · '+localFile.name:'O original será preservado.'}</p></div><button type="button" className="cms-crop-icon" aria-label="Cancelar ajustes" disabled={busy} onClick={onClose}>×</button></header>
  {categoryControl}
  {error&&<p role="alert" className="cms-crop-error">{error}</p>}
  <div className="cms-crop-body">
   <div className="cms-crop-visual">
    <div className="cms-crop-tabs" aria-label="Visualização">{[['crop','Recorte'],['result','Prévia final'],['original','Original']].map(([value,label])=><button key={value} type="button" aria-pressed={mode===value} disabled={!image||busy} onClick={()=>setMode(value)}>{label}</button>)}</div>
    <div className="cms-crop-stage" ref={stage}>
     {!image&&!error&&<p role="status">Carregando imagem…</p>}
     <canvas ref={canvas} aria-label="Prévia com área de recorte" tabIndex={mode==='crop'?0:-1} style={{display:image?'block':'none',width:displayW,height:displayH,cursor:mode==='crop'?'move':'default'}}
      onPointerDown={e=>{if(locked)return;const b=e.currentTarget.getBoundingClientRect(),x=(e.clientX-b.left)*10000/b.width,y=(e.clientY-b.top)*10000/b.height;const corner=hitCorner(x,y,recipe,b);if(!corner&&(x<recipe.x||x>recipe.x+recipe.w||y<recipe.y||y>recipe.y+recipe.h))return;drag.current={x:e.clientX,y:e.clientY,r:{...recipe},corner,b};e.currentTarget.setPointerCapture(e.pointerId)}}
      onPointerMove={e=>{if(!drag.current||locked)return;const d=drag.current,dx=Math.round((e.clientX-d.x)*10000/d.b.width),dy=Math.round((e.clientY-d.y)*10000/d.b.height);setRecipe(d.corner?resized(d.r,d.corner,dx,dy,preset!=='Livre'):{...d.r,x:clamp(d.r.x+dx,0,10000-d.r.w),y:clamp(d.r.y+dy,0,10000-d.r.h)})}}
      onPointerUp={()=>{drag.current=null}} onPointerCancel={()=>{drag.current=null}} onLostPointerCapture={()=>{drag.current=null}}
      onKeyDown={e=>{if(locked||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;e.preventDefault();const dx=e.key==='ArrowLeft'?-100:e.key==='ArrowRight'?100:0,dy=e.key==='ArrowUp'?-100:e.key==='ArrowDown'?100:0;setRecipe(r=>({...r,x:clamp(r.x+dx,0,10000-r.w),y:clamp(r.y+dy,0,10000-r.h)}))}}/>
    </div>
    {batchEntries&&batchEntries.length>1&&<div className="cms-crop-filmstrip" aria-label="Imagens selecionadas">{batchEntries.map((entry,i)=>({entry,i})).filter(({i})=>Math.abs(i-(step-1))<=8).map(({entry,i})=><UploadThumbnail key={entry.id} entry={entry} index={i} selected={step===i+1} disabled={busy} onSelect={()=>onSelect(i,recipe)} onRemove={()=>onRemove(i,recipe)}/>)}</div>}
    <p className="cms-crop-hint">{mode==='crop'?'Arraste o recorte ou os quatro cantos.':'Confira a imagem '+(mode==='result'?'que será usada.':'sem alterações.')}</p>
   </div>
   <aside className="cms-crop-controls">
    <div><h3>Proporção</h3><div className="cms-crop-presets">{presets.map(([name,ratio])=><button type="button" key={name} disabled={locked} aria-pressed={preset===name} onClick={()=>aspect(name,ratio)}>{name}</button>)}</div></div>
    <div><h3>Orientação</h3><div className="cms-crop-tools">{tool('Girar à esquerda','↶',()=>rotate(-90))}{tool('Girar 90°','↷',()=>rotate(90))}{tool('Espelhar horizontal','↔',()=>patch('flipX',!recipe.flipX),recipe.flipX)}{tool('Espelhar vertical','↕',()=>patch('flipY',!recipe.flipY),recipe.flipY)}</div></div>
    <label className="cms-crop-zoom">Zoom <span>{clamp(Math.round(1000000/Math.max(recipe.w,recipe.h)),100,500)}%</span><input aria-label="Zoom do recorte" type="range" min="100" max="500" value={clamp(Math.round(1000000/Math.max(recipe.w,recipe.h)),100,500)} disabled={locked} onChange={e=>zoom(Number(e.target.value))}/></label>
    <details><summary>Ajustes finos</summary>{[['Posição horizontal','x',0,10000-recipe.w],['Posição vertical','y',0,10000-recipe.h],['Largura do recorte','w',100,10000-recipe.x],['Altura do recorte','h',100,10000-recipe.y]].map(([label,key,min,max])=><label key={key} className="cms-crop-zoom">{label}<input aria-label={label} type="range" min={min} max={Math.max(min,max)} value={recipe[key]} disabled={locked} onChange={e=>{setPreset('Livre');patch(key,Number(e.target.value))}}/></label>)}</details>
    <button type="button" disabled={busy} onClick={()=>{setRecipe({...FULL_RECIPE});setPreset('Livre');setMode('crop')}}>Restaurar original</button>
    <p>{localFile?'Nada será enviado até confirmar o lote.':'Os ajustes criam uma versão privada, sem alterar a publicação.'}</p>
   </aside>
  </div>
  <footer className="cms-crop-footer"><span>{localFile?'Original preservado · versões geradas após confirmação':'Edição não destrutiva'}</span><div>{onPrevious&&<button type="button" disabled={busy} onClick={()=>onPrevious(recipe)}>Anterior</button>}{onNext&&<button type="button" disabled={busy} onClick={()=>onNext(recipe)}>Próxima imagem</button>}{localFile&&total===1&&<button type="button" disabled={busy} onClick={()=>onRemove(0,recipe)}>Remover imagem</button>}<button type="button" disabled={busy} onClick={onClose}>{localFile?'Cancelar lote':'Cancelar'}</button><button type="button" className="cms-crop-primary" disabled={busy||!image} onClick={save}>{busy?'Processando…':localFile?'Enviar '+total+(total===1?' imagem':' imagens'):'Aplicar ajustes'}</button></div></footer>
 </dialog>
}

function UploadThumbnail({entry,index,selected,disabled,onSelect,onRemove}){
 const [url,setUrl]=useState('')
 useEffect(()=>{const objectUrl=URL.createObjectURL(entry.file);setUrl(objectUrl);return()=>URL.revokeObjectURL(objectUrl)},[entry.file])
 return <div className="cms-crop-thumb" data-selected={selected}>
  <button type="button" className="cms-crop-thumb-select" aria-label={'Selecionar imagem '+(index+1)+': '+entry.file.name} aria-pressed={selected} disabled={disabled} onClick={onSelect}>
   {url&&<img src={url} alt="" draggable={false}/>}<span>{index+1}</span>
  </button>
  <button type="button" className="cms-crop-thumb-remove" title="Remover do envio" aria-label={'Remover imagem '+(index+1)+' do envio'} disabled={disabled} onClick={onRemove}>×</button>
 </div>
}

export function CmsUploadReview({files,onConfirm,onClose,categories=[],categoryEndpoint,initialCategory=''}){
 const [entries,setEntries]=useState(()=>files.map((file,id)=>({file,id,recipe:FULL_RECIPE})))
 const [index,setIndex]=useState(0)
 const [category,setCategory]=useState(initialCategory),[known,setKnown]=useState(categories),[creating,setCreating]=useState(false)
 useEffect(()=>{if(!categoryEndpoint)return;const controller=new AbortController();fetch(categoryEndpoint,{credentials:'same-origin',cache:'no-store',signal:controller.signal}).then(r=>r.ok?r.json():null).then(data=>{if(data&&!controller.signal.aborted)setKnown(data.categories||[])}).catch(()=>{});return()=>controller.abort()},[categoryEndpoint])
 const entry=entries[index]
 const categoryControl=<div className="cms-media-category-toolbar" style={{padding:'0 16px'}}><label>Categoria do lote<select aria-label="Categoria do lote" value={creating?'new':category?'category:'+category:'none'} onChange={e=>{const v=e.target.value;setCreating(v==='new');setCategory(v.startsWith('category:')?v.slice(9):'')}}><option value="none">Sem categoria</option>{known.filter(c=>c.name).map(c=><option key={c.name} value={'category:'+c.name}>{c.name}</option>)}<option value="new">＋ Criar categoria</option></select></label>{creating&&<label>Nome da nova categoria<input aria-label="Nome da nova categoria" maxLength={100} value={category} onChange={e=>setCategory(e.target.value)} placeholder="Ex.: Ensaio de casamento"/></label>}<small>Aplicada a todas as imagens deste lote.</small></div>
 function store(recipe){return entries.map((value,i)=>i===index?{...value,recipe}:value)}
 function navigate(target,recipe){if(target===index||target<0||target>=entries.length)return;setEntries(store(recipe));setIndex(target)}
 function remove(target,recipe){
  const remaining=store(recipe).filter((_,i)=>i!==target)
  if(!remaining.length){onClose();return}
  setEntries(remaining);setIndex(target<index?index-1:Math.min(index,remaining.length-1))
 }
 function send(recipe){return onConfirm(store(recipe).map(({file,recipe})=>({file,recipe,category:category.trim()})))}
 return <CmsImageEditor key={entry.id} localFile={entry.file} initialRecipe={entry.recipe} step={index+1} total={entries.length} batchEntries={entries} categoryControl={categoryControl} onResult={send} onClose={onClose} onSelect={navigate} onRemove={remove} onPrevious={index>0?recipe=>navigate(index-1,recipe):undefined} onNext={index<entries.length-1?recipe=>navigate(index+1,recipe):undefined}/>
}
