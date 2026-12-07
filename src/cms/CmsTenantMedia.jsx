import {useCallback,useEffect,useRef,useState} from 'react'
import {useCmsDraftGuard} from './useCmsDraftGuard.js'
import {CmsImageEditor,CmsUploadReview} from './CmsImageEditor.jsx'

const bytes = n => {
 const unit=n>=1024*1024?'MiB':n>=1024?'KiB':'B'
 return new Intl.NumberFormat('pt-BR',{maximumFractionDigits:2}).format(n/(unit==='MiB'?1024*1024:unit==='KiB'?1024:1))+' '+unit
}
const errors = {
 invalid_recipe:'Recorte inválido. Revise os ajustes da imagem.',
 invalid_gallery:'Não foi possível salvar a galeria. Verifique as imagens e o limite de 30 arquivos.',
 media_not_enabled:'A biblioteca está temporariamente indisponível.',
 storage_quota_not_configured:'A cota ainda não foi configurada. Consulte a equipe.',
 storage_quota_exceeded:'Não há espaço suficiente para o original e todas as versões.',
 invalid_image:'Imagem inválida ou formato não suportado.',
 image_size_invalid:'O arquivo deve ter até 10 MiB.',
 upload_rate_limit:'Limite de envios atingido. Tente novamente em um minuto.',
 storage_unavailable:'O armazenamento não confirmou o envio. Consulte a equipe antes de repetir.',
}
function csrf(){
 const entry=document.cookie.split('; ').find(v=>v.startsWith('csrftoken='))
 return entry?decodeURIComponent(entry.slice('csrftoken='.length)):''
}
async function request(url,options={}){
 const response=await fetch(url,{credentials:'same-origin',cache:'no-store',...options,
 headers:{Accept:'application/json',...options.headers}})
 const data=await response.json().catch(()=>({}))
 if(!response.ok){const error=new Error(errors[data.error]||'Não foi possível concluir a operação.');error.status=response.status;error.code=data.error;throw error}
 return data
}
function Thumbnail({item,alt='Prévia privada da imagem'}){
 const fallback=item.variants.filter(v=>v.format==='jpg'||v.format==='png').sort((a,b)=>Math.max(a.width,a.height)-Math.max(b.width,b.height))[0]
 const modern=item.variants.filter(v=>v.format==='webp').sort((a,b)=>Math.max(a.width,a.height)-Math.max(b.width,b.height))[0]
 return <div className="cms-media-thumb">{fallback&&<picture>{modern&&<source srcSet={modern.url} type="image/webp"/>}<img src={fallback.url} alt={alt} loading="lazy" decoding="async"/></picture>}</div>
}

// Keep uploads sequential: the existing API accepts one image per request and
// enforces a shared account rate limit. Never automatically retry ambiguous writes.
const MAX_BATCH=6
function reviewFiles(files){
 const list=Array.from(files||[])
 if(list.length>MAX_BATCH)throw new Error('Selecione até '+MAX_BATCH+' imagens por vez.')
 if(list.some(file=>!file.size||file.size>10*1024*1024))throw new Error(errors.image_size_invalid)
 return list
}
function useImageQueue(endpoint){
 const [rows,setRows]=useState([])
 const [running,setRunning]=useState(false)
 const [notice,setNotice]=useState('')
 const locked=useRef(false),stop=useRef(false)
 const change=(index,patch)=>setRows(current=>current.map((row,i)=>i===index?{...row,...patch}:row))
 async function start(files,after){
  if(locked.current||!files.length)return
  const list=Array.from(files)
  if(list.length>MAX_BATCH){setNotice('Selecione até '+MAX_BATCH+' imagens por vez. Nenhum arquivo foi enviado.');return}
  locked.current=true;stop.current=false;setRunning(true);setNotice('')
  setRows(list.map(({file})=>({name:file.name,status:'Aguardando'})))
  const uploaded=[]
  try{
   for(let i=0;i<list.length;i++){
    if(stop.current){change(i,{status:'Não enviado'});continue}
    const {file,recipe}=list[i]
    if(!file.size||file.size>10*1024*1024){change(i,{status:'Falhou',error:errors.image_size_invalid});continue}
    change(i,{status:'Enviando e processando…'})
    try{
     const form=new FormData();form.append('image',file);form.append('recipe',JSON.stringify(recipe))
     const item=await request(endpoint,{method:'POST',headers:{'X-CSRFToken':csrf()},body:form})
     uploaded.push(item);change(i,{status:'Concluído',item})
    }catch(err){
     change(i,{status:'Falhou',error:err.message})
     // Stop on rate limits, quota conflicts and uncertain writes.
     if(![400,413,415].includes(err.status)||err.code==='storage_quota_exceeded'){
      stop.current=true
      setNotice(err.code==='storage_quota_exceeded'?'Limite de armazenamento da conta atingido. Nenhuma versão deste arquivo foi armazenada.':'Fila interrompida. Confira a biblioteca antes de reenviar arquivos; um envio sem confirmação pode já ter sido armazenado.')
     }
    }
   }
   if(uploaded.length)await after?.(uploaded,list.length)
  }finally{locked.current=false;setRunning(false)}
 }
 return {rows,running,notice,start,cancel:()=>{stop.current=true;setNotice('Cancelando os próximos envios. A imagem em processamento será concluída.')}}
}
function ImageQueueStatus({queue,onChoose,disabled=false}){
 return <>{queue.notice&&<p role="status">{queue.notice}</p>}
 {queue.rows.length>0&&<div className="cms-media-item" aria-label="Progresso dos envios">
  <strong>{queue.rows.filter(row=>row.status==='Concluído').length} de {queue.rows.length} imagens enviadas</strong>
  {queue.rows.map((row,i)=><div key={i} className="cms-media-info"><strong style={{overflowWrap:'anywhere'}}>{row.name}</strong><small>{row.status}</small>{row.error&&<small role="alert">{row.error}</small>}{row.item&&onChoose&&<><Thumbnail item={row.item} alt={'Imagem enviada '+row.name}/><button type="button" className="cms-cover-upload" disabled={queue.running||disabled} onClick={()=>onChoose(row.item)}>Usar imagem enviada como principal</button></>}</div>)}
  {queue.running&&<button type="button" className="cms-editor-cancel" onClick={queue.cancel}>Cancelar próximos envios</button>}
 </div>}</>
}

export function CmsTenantWorkCover({endpoint, libraryEndpoint, canEdit, onSavingChange, draftCover=null, onDraftCoverChange, galleryEndpoint=null, draftGallery=[], onDraftGalleryChange}){
 const queue=useImageQueue(libraryEndpoint)
 const [cover,setCover]=useState(null)
 const [gallery,setGallery]=useState([]),[galleryReady,setGalleryReady]=useState(!galleryEndpoint),[galleryError,setGalleryError]=useState('')
 const [dragged,setDragged]=useState(null)
 const [editTarget,setEditTarget]=useState(null),[staged,setStaged]=useState(null)
 const loadEdit=useCallback(id=>request(libraryEndpoint+encodeURIComponent(id)+'/edit/'),[libraryEndpoint])
 const applyEdit=useCallback((id,recipe)=>request(libraryEndpoint+encodeURIComponent(id)+'/edit/',{method:'POST',headers:{'Content-Type':'application/json','X-CSRFToken':csrf()},body:JSON.stringify(recipe)}),[libraryEndpoint])
 const visibleGallery=galleryEndpoint?gallery:draftGallery
 const [library,setLibrary]=useState(null)
 const [busy,setBusy]=useState(false)
 const [ready,setReady]=useState(false)
 const [error,setError]=useState('')
 const [message,setMessage]=useState('')
 useCmsDraftGuard(Boolean(staged),busy||queue.running)

 useEffect(()=>{
  if(!endpoint){setReady(true);return}
  const controller=new AbortController()
  request(endpoint,{signal:controller.signal}).then(data=>{
   if(!controller.signal.aborted){setCover(data.cover);setReady(true)}
  }).catch(err=>{if(!controller.signal.aborted)setError(err.message)})
  return()=>controller.abort()
 },[endpoint])

 useEffect(()=>{
  if(!galleryEndpoint){setGalleryReady(true);return}
  const controller=new AbortController()
  setGalleryReady(false);setGalleryError('')
  request(galleryEndpoint,{signal:controller.signal}).then(data=>{
   if(!controller.signal.aborted){setGallery(data.results||[]);setGalleryReady(true)}
  }).catch(err=>{if(!controller.signal.aborted)setGalleryError(err.message)})
  return()=>controller.abort()
 },[galleryEndpoint])

 async function persistGallery(items){
  if(items.length>30)throw new Error('A galeria aceita até 30 imagens.')
  if(!galleryEndpoint){onDraftGalleryChange(items);return}
  const data=await request(galleryEndpoint,{method:'PATCH',headers:{'Content-Type':'application/json','X-CSRFToken':csrf()},body:JSON.stringify({bundles:items.map(item=>item.id)})})
  setGallery(data.results)
 }
 async function changeGallery(items){
  if(!galleryReady||busy||!canEdit)return
  setBusy(true);onSavingChange(true);setGalleryError('')
  try{await persistGallery(items)}
  catch(err){setGalleryError(err.message)}
  finally{setBusy(false);onSavingChange(false)}
 }
 function appendGallery(items){
  const current=endpoint?cover:draftCover
  return [...new Map([...visibleGallery,...items].filter(item=>item.id!==current?.id).map(item=>[item.id,item])).values()]
 }
 function moveGallery(from,to){
  if(from===to||from<0||to<0||to>=visibleGallery.length)return
  const items=[...visibleGallery], [item]=items.splice(from,1)
  items.splice(to,0,item);changeGallery(items)
 }

 async function loadLibrary(cursor=null){
  setBusy(true);setError('')
  try{
   const data=await request(libraryEndpoint+(cursor?'?before='+encodeURIComponent(cursor):''))
   setLibrary(current=>({...data,results:cursor?[...current.results,...data.results]:data.results}))
  }catch(err){setError(err.message)}finally{setBusy(false)}
 }

 async function save(bundle,item=null){
  if(!endpoint){onDraftCoverChange(bundle===null?null:item||library?.results.find(item=>item.id===bundle)||null);setLibrary(null);return}
  setBusy(true);setError('');setMessage('')
  onSavingChange(true)
  try{
   const data=await request(endpoint,{method:'PATCH',headers:{'Content-Type':'application/json','X-CSRFToken':csrf()},body:JSON.stringify({bundle})})
   setCover(data.cover)
   setLibrary(null)
   setMessage(bundle?'Imagem principal salva.':'Imagem principal desvinculada.')
  }catch(err){setError(err.message)}finally{setBusy(false);onSavingChange(false)}
 }

 function prepareUpload(files){
  if(busy||queue.running||staged||!canEdit)return
  try{const list=reviewFiles(files);if(list.length){setStaged(list);setError('');onSavingChange(true)}}catch(err){setError(err.message)}
 }
 function cancelUpload(){setStaged(null);onSavingChange(false)}
 async function upload(files){
  if(busy||queue.running||!files?.length)return
  setBusy(true);onSavingChange(true);setError('');setMessage('')
  try{
   await queue.start(files,async(items,count)=>{
    const current=endpoint?cover:draftCover
    // Keep the existing cover for a batch; attach the remaining files.
    if(count>1&&current){
     try{if(!galleryReady)throw new Error('Galeria indisponível.');await persistGallery(appendGallery(items));setMessage('Imagens adicionadas à galeria.')}
     catch(err){setGalleryError('Imagens salvas na biblioteca. '+err.message)}
     return
    }
    const item=items[0]
    if(endpoint){
     try{const data=await request(endpoint,{method:'PATCH',headers:{'Content-Type':'application/json','X-CSRFToken':csrf()},body:JSON.stringify({bundle:item.id})});setCover(data.cover);setMessage('Imagem principal salva.')}
     catch(err){setError('Imagem enviada, mas não foi vinculada como principal. '+err.message)}
    }else{onDraftCoverChange(item);setMessage('Imagem principal preparada. Salve a obra para vinculá-la.')}
    if(items.length>1){
     try{if(!galleryReady)throw new Error('Galeria indisponível.');await persistGallery(appendGallery(items.slice(1)))}
     catch(err){setGalleryError('Imagens salvas na biblioteca. '+err.message)}
    }
    setLibrary(null)
   })
  }finally{setBusy(false);onSavingChange(false)}
 }
 const visibleCover=endpoint?cover:draftCover
 function openEdit(item,kind){
  if(busy||!canEdit||!item?.variants?.length)return
  setError('');setGalleryError('');setEditTarget({item,kind});onSavingChange(true)
 }
 function closeEdit(){setEditTarget(null);onSavingChange(false)}
 async function useEdited(item){
  try{
   if(editTarget.kind==='cover'){
    if(endpoint){
     const data=await request(endpoint,{method:'PATCH',headers:{'Content-Type':'application/json','X-CSRFToken':csrf()},body:JSON.stringify({bundle:item.id})})
     setCover(data.cover)
    }else onDraftCoverChange(item)
   }else{
    const oldId=editTarget.item.id
    const next=visibleGallery.map(v=>v.id===oldId?item:v)
    await persistGallery([...new Map(next.map(v=>[v.id,v])).values()])
   }
   setMessage('Ajustes aplicados. O original foi preservado.')
  }catch(err){setError('Imagem preparada, mas não vinculada. Selecione-a na biblioteca. '+err.message)}
  finally{closeEdit()}
 }
 if(staged)return <CmsUploadReview files={staged} onClose={cancelUpload} onConfirm={files=>{setStaged(null);return upload(files)}}/>
 if(editTarget)return <CmsImageEditor item={editTarget.item} load={loadEdit} apply={applyEdit} onResult={useEdited} onClose={closeEdit}/>
 return <details open={endpoint?undefined:true} className="cms-editor-section cms-cover-section cms-editor-collapsible">
  <summary className="cms-editor-section-heading"><span><h2>Imagens da obra</h2><p>Adicione imagens e escolha qual representa a obra no portfólio.</p></span><span className="cms-editor-collapse-indicator" aria-hidden="true">⌄</span></summary>
  <div className="cms-cover-controls">
   <small>{endpoint?'As alterações só aparecem no portfólio após publicar.':'Envie ou escolha as imagens antes de salvar a obra.'}</small>
   {visibleCover&&<><strong>Imagem principal</strong><Thumbnail item={visibleCover} alt="Imagem principal selecionada"/>{canEdit&&<button type="button" className="cms-cover-upload" disabled={busy||!visibleCover.variants?.length} onClick={()=>openEdit(visibleCover,'cover')}>Editar imagem principal</button>}</>}
   {ready&&!visibleCover&&<p>Nenhuma imagem principal selecionada.</p>}
   {error&&<p role="alert">{error}</p>}
   {message&&<p role="status">{message}</p>}
   <ImageQueueStatus queue={queue} disabled={busy} onChoose={canEdit?item=>save(item.id,item):undefined}/>
   {ready&&canEdit&&<div onDragOver={event=>event.preventDefault()} onDrop={event=>{event.preventDefault();if(!busy)prepareUpload(event.dataTransfer.files)}}>
    <label className={'cms-cover-upload'+(busy?' disabled':'')}>{busy?'Processando…':'＋ Enviar imagens'}<input type="file" multiple aria-label="Enviar imagens da obra" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={event=>{const files=Array.from(event.target.files||[]);event.target.value='';prepareUpload(files)}}/></label>
    <small> ou arraste até 6 imagens. A primeira imagem representa a obra; as demais entram na galeria. </small>
    <button type="button" className="cms-cover-upload" disabled={busy} onClick={()=>library?setLibrary(null):loadLibrary()}>{library?'Fechar biblioteca':'Escolher na biblioteca'}</button>
    {visibleCover&&<button type="button" className="cms-cover-upload" disabled={busy} onClick={()=>save(null)}>Desvincular imagem principal</button>}
   </div>}
   {library&&<><div className="cms-media-grid">{library.results.map((item,index)=><article key={item.id} className="cms-media-item">
    <Thumbnail item={item} alt={'Imagem '+(index+1)+' da biblioteca'}/>
    <button type="button" className="cms-cover-upload" disabled={busy||visibleCover?.id===item.id} onClick={()=>save(item.id)}>{visibleCover?.id===item.id?'Imagem principal':'Definir como principal'}</button>
    {canEdit&&<button type="button" className="cms-cover-upload" disabled={busy||!galleryReady||visibleCover?.id===item.id||visibleGallery.some(v=>v.id===item.id)} onClick={()=>changeGallery(appendGallery([item]))}>Adicionar à galeria</button>}
   </article>)}</div>
    {!library.results.length&&<p>A biblioteca está vazia. Envie uma imagem na área Mídias.</p>}
    {library.nextBefore&&<button type="button" className="cms-cover-upload" disabled={busy} onClick={()=>loadLibrary(library.nextBefore)}>Carregar mais</button>}
   </>}
   <section aria-label="Galeria privada da obra" className="cms-editor-section">
    <h3>Imagens adicionais</h3>
    <small>Arraste para organizar ou use as setas. As alterações não publicam imagens automaticamente.</small>
    {galleryError&&<p role="alert">{galleryError}</p>}
    {!visibleGallery.length&&galleryReady&&<p>Nenhuma imagem adicional. Envie imagens ou escolha na biblioteca acima.</p>}
    <div className="cms-media-grid">{visibleGallery.map((item,index)=><article key={item.id} className="cms-media-item" draggable={canEdit&&!busy} onDragStart={event=>{setDragged(index);event.dataTransfer.setData('text/plain',String(index))}} onDragOver={event=>{if(dragged!==null)event.preventDefault()}} onDrop={event=>{event.preventDefault();if(dragged!==null&&!busy)moveGallery(dragged,index);setDragged(null)}} onDragEnd={()=>setDragged(null)}>
      <Thumbnail item={item} alt={'Imagem adicional '+(index+1)}/>
      <small>Imagem {index+1}{visibleCover?.id===item.id?' · também usada como principal':''}</small>
      {canEdit&&<div className="cms-gallery-item-actions"><button type="button" disabled={busy||!item.variants?.length} onClick={()=>openEdit(item,'gallery')}>Editar imagem</button><button type="button" aria-label={'Mover imagem '+(index+1)+' para trás'} disabled={busy||index===0} onClick={()=>moveGallery(index,index-1)}>←</button><button type="button" aria-label={'Mover imagem '+(index+1)+' para frente'} disabled={busy||index===visibleGallery.length-1} onClick={()=>moveGallery(index,index+1)}>→</button><button type="button" disabled={busy} onClick={()=>changeGallery(visibleGallery.filter(v=>v.id!==item.id))}>Remover da galeria</button></div>}
    </article>)}</div>
   </section>
  </div>
 </details>
}
export function CmsTenantMedia({site}){
 const endpoint='/api/cms/sites/'+encodeURIComponent(String(site.id))+'/media/library/'
 const queue=useImageQueue(endpoint)
 const [items,setItems]=useState([]),[cursor,setCursor]=useState(null),[canUpload,setCanUpload]=useState(false)
 const [staged,setStaged]=useState(null),[editTarget,setEditTarget]=useState(null)
 const loadEdit=useCallback(id=>request(endpoint+encodeURIComponent(id)+'/edit/'),[endpoint])
 const applyEdit=useCallback((id,recipe)=>request(endpoint+encodeURIComponent(id)+'/edit/',{method:'POST',headers:{'Content-Type':'application/json','X-CSRFToken':csrf()},body:JSON.stringify(recipe)}),[endpoint])
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('')
 useCmsDraftGuard(Boolean(staged||editTarget),busy)
 const load=useCallback(async (before=null,signal)=>{setLoading(true);setError('');try{
  const data=await request(endpoint+(before?'?before='+encodeURIComponent(before):''),{signal})
  if(signal?.aborted)return
  setItems(current=>before?[...current,...data.results]:data.results);setCursor(data.nextBefore);setCanUpload(data.canUpload)
 }catch(err){if(!signal?.aborted)setError(err.message)}finally{if(!signal?.aborted)setLoading(false)}},[endpoint])
 useEffect(()=>{const controller=new AbortController();load(null,controller.signal);return()=>controller.abort()},[load])
 function prepareUpload(files){
  if(!canUpload||busy||loading||queue.running||staged)return
  try{const list=reviewFiles(files);if(list.length){setError('');setStaged(list)}}catch(err){setError(err.message)}
 }
 async function upload(files){
  if(!canUpload||busy||loading||queue.running||!files?.length)return
  setBusy(true);setError('');setMessage('')
  try{await queue.start(files,async uploaded=>{
   setMessage(uploaded.length+' imagem(ns) armazenada(s).')
   await load()
  })}finally{setBusy(false)}
 }
 if(staged)return <CmsUploadReview files={staged} onClose={()=>setStaged(null)} onConfirm={files=>{setStaged(null);return upload(files)}}/>
 if(editTarget)return <CmsImageEditor item={editTarget} load={loadEdit} apply={applyEdit} onClose={()=>setEditTarget(null)} onResult={async()=>{setEditTarget(null);setMessage('Versão privada preparada. O original foi preservado.');await load()}}/>
 return <section><header className="cms-media-heading" onDragOver={event=>{if(canUpload)event.preventDefault()}} onDrop={event=>{if(canUpload){event.preventDefault();prepareUpload(event.dataTransfer.files)}}}><div><p className="cms-eyebrow">ACERVO PRIVADO</p><h1>Mídias<span>.</span></h1><p>Originais preservados e versões otimizadas. Os arquivos desta biblioteca não são publicados automaticamente.</p></div>{canUpload&&<label className={'cms-cover-upload'+(busy?' disabled':'')}>{busy?'Processando…':'＋ Enviar imagens'}<input type="file" multiple aria-label="Enviar imagem privada" accept="image/jpeg,image/png,image/webp" onChange={event=>{const files=Array.from(event.target.files||[]);event.target.value='';prepareUpload(files)}} disabled={busy||loading}/></label>}</header>
 {error&&<p className="cms-media-message error" role="alert">{error}</p>}{message&&<p className="cms-media-message" role="status">{message}</p>}
 <ImageQueueStatus queue={queue}/>
 {loading&&<p role="status">Carregando biblioteca…</p>}{!loading&&!items.length&&!error&&<div className="cms-media-empty">Nenhuma mídia privada neste site.</div>}
 <div className="cms-media-grid">{items.map(item=><article key={item.id} className="cms-media-item"><Thumbnail item={item}/><div className="cms-media-info"><strong>Imagem privada</strong><small>{item.variants.length} versões · {bytes(item.totalBytes)} no total</small><span className="cms-media-kind">Original preservado</span></div>{canUpload&&<button type="button" className="cms-cover-upload" disabled={busy||loading||!item.variants?.length} onClick={()=>setEditTarget(item)}>Editar imagem</button>}<details><summary>Versões otimizadas</summary>{item.variants.map(v=><small key={v.url} style={{display:'block'}}>{v.width} × {v.height} · {v.format.toUpperCase()}</small>)}</details></article>)}</div>
 {cursor&&<button className="cms-primary-button" disabled={loading||busy} onClick={()=>load(cursor)}>Carregar mais</button>}</section>
}
