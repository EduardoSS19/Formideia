import {createContext,useContext,useCallback,useEffect,useRef,useState} from 'react'
import {useCmsSite} from './CmsSiteContext.js'
import {trackImage,imageReady} from './UploadNotifications.jsx'
import {useCmsDraftGuard} from './useCmsDraftGuard.js'
import {CmsImageEditor,CmsUploadReview} from './CmsImageEditor.jsx'

const bytes = n => {
 const unit=n>=1024*1024?'MiB':n>=1024?'KiB':'B'
 return new Intl.NumberFormat('pt-BR',{maximumFractionDigits:2}).format(n/(unit==='MiB'?1024*1024:unit==='KiB'?1024:1))+' '+unit
}
const errors = {
 invalid_recipe:'Recorte inválido. Revise os ajustes da imagem.',
 invalid_gallery:'Não foi possível salvar a galeria. Verifique as imagens e o limite de 500 imagens, incluindo a principal.',
 media_not_enabled:'A biblioteca está temporariamente indisponível.',
 storage_quota_not_configured:'A cota ainda não foi configurada. Consulte a equipe.',
 storage_quota_exceeded:'Não há espaço suficiente para o original e todas as versões.',
 invalid_image:'Imagem inválida ou formato não suportado.',
 image_size_invalid:'O arquivo deve ter até 10 MiB.',
 upload_rate_limit:'Limite de envios atingido. Tente novamente em um minuto.',
 upload_queue_full:'Fila de processamento cheia. Aguardando uma vaga.',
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
 if(!response.ok){const error=new Error(data.message||errors[data.error]||'Não foi possível concluir a operação.');error.status=response.status;error.code=data.error;throw error}
 return data
}
// Browser transfer progress is distinct from server-side preparation.
function uploadImage(endpoint, form, onProgress, onProcessing){
 return new Promise((resolve,reject)=>{
  const xhr=new XMLHttpRequest()
  xhr.open('POST',endpoint)
  xhr.setRequestHeader('Accept','application/json')
  xhr.setRequestHeader('X-CSRFToken',csrf())
  xhr.upload.onprogress=event=>{if(event.lengthComputable)onProgress(Math.min(100,Math.round(event.loaded/event.total*100)))}
  xhr.upload.onload=()=>onProcessing()
  xhr.onload=()=>{
   let data={}
   try{data=JSON.parse(xhr.responseText)}catch{}
   if(xhr.status>=200&&xhr.status<300&&data?.id){resolve(data);return}
   const error=new Error(errors[data?.error]||errors.storage_unavailable)
   error.status=xhr.status;error.code=data?.error;error.retryAfter=Number(xhr.getResponseHeader('Retry-After'))||0;reject(error)
  }
  xhr.onerror=xhr.ontimeout=xhr.onabort=()=>reject(new Error(errors.storage_unavailable))
  xhr.send(form)
 })
}
function Thumbnail({item,alt='Prévia privada da imagem'}){
 const byWidth=(a,b)=>a.width-b.width
 const fallback=item.variants.filter(v=>v.format==='jpg'||v.format==='png').sort(byWidth)
 const modern=item.variants.filter(v=>v.format==='webp').sort(byWidth)
 const sources=variants=>variants.map(v=>v.url+' '+v.width+'w').join(', ')
 const sizes="auto, (max-width: 640px) 90vw, 320px"
 return <div className="cms-media-thumb">{fallback.length>0&&<picture>
  {modern.length>0&&<source type="image/webp" srcSet={sources(modern)} sizes={sizes}/>}
  <img src={fallback[0].url} srcSet={sources(fallback)} sizes={sizes} alt={alt} loading="lazy" decoding="async"/>
 </picture>}</div>
}

// Keep uploads sequential: the existing API accepts one image per request and
// enforces a shared account rate limit. Never automatically retry ambiguous writes.
const MAX_SYNC_BATCH=6,MAX_QUEUED_BATCH=500
const MAX_WORK_IMAGES=500
const batchLimit=queued=>queued?MAX_QUEUED_BATCH:MAX_SYNC_BATCH
function reviewFiles(files,queued){
 const MAX_BATCH=batchLimit(queued)
 const list=Array.from(files||[])
 if(list.length>MAX_BATCH)throw new Error('Selecione até '+MAX_BATCH+' imagens por vez.')
 if(list.some(file=>!file.size||file.size>10*1024*1024))throw new Error(errors.image_size_invalid)
 return list
}
export const BackgroundUploads=createContext(null)
export function useImageQueue(endpoint,workspaceSite){
 const {site:contextSite}=useCmsSite()
 const site=workspaceSite||contextSite
 const queued=Boolean(site?.queuedMediaUploads)
 const [rows,setRows]=useState([])
 useEffect(()=>{
  function receive(event){
   if(event.detail.site!==site?.id)return
   const results=new Map(event.detail.results.map(job=>[job.id,job]))
   setRows(current=>current.map(row=>{
    const job=results.get(row.job)
    if(!job)return row
    return job.status==='succeeded'?{...row,status:'Concluído',file:null,item:job.item,finishedAt:Date.now()}:{...row,status:'Falhou',file:null,finishedAt:Date.now(),error:'Falha no processamento. Consulte a equipe antes de reenviar.'}
   }))
  }
  window.addEventListener(imageReady,receive)
  return()=>window.removeEventListener(imageReady,receive)
 },[site?.id])
 const [running,setRunning]=useState(false)
 const [notice,setNotice]=useState('')
 const locked=useRef(false),stop=useRef(false)
 const change=(index,patch)=>setRows(current=>current.map((row,i)=>i===index?{...row,...patch}:row))
 async function start(files,after){
  if(locked.current||!files.length)return
  const list=Array.from(files),MAX_BATCH=batchLimit(queued)
  if(list.length>MAX_BATCH){setNotice('Selecione até '+MAX_BATCH+' imagens por vez. Nenhum arquivo foi enviado.');return}
  locked.current=true;stop.current=false;setRunning(true);setNotice('')
  setRows(list.map(({file})=>({name:file.name,file:null,status:'Aguardando',progress:0})))
  const uploaded=[],requestTimes=[]
  async function pause(ms){const until=Date.now()+ms;while(!stop.current&&Date.now()<until)await new Promise(resolve=>setTimeout(resolve,Math.min(1000,until-Date.now())));return !stop.current}
  async function pace(index){
   while(requestTimes.length&&Date.now()-requestTimes[0]>=61000)requestTimes.shift()
   if(requestTimes.length>=6){change(index,{status:'Aguardando limite de envios…'});if(!await pause(61000-(Date.now()-requestTimes[0])))return false;return pace(index)}
   requestTimes.push(Date.now());return !stop.current
  }
  try{
   for(let i=0;i<list.length;i++){
    if(stop.current){change(i,{status:'Não enviado'});continue}
    const {file,recipe,category}=list[i]
    if(!file.size||file.size>10*1024*1024){change(i,{status:'Falhou',error:errors.image_size_invalid});continue}
    if(queued&&!await pace(i)){change(i,{status:'Não enviado'});continue}
    const startedAt=Date.now()
    change(i,{status:'Enviando…',progress:0,startedAt,attemptStartedAt:startedAt,file:queued?file:null})
    try{
     const form=new FormData();form.append('image',file);form.append('recipe',JSON.stringify(recipe));if(category)form.append('category',category)
     const destination=queued?'/api/cms/sites/'+site.id+'/media/uploads/':endpoint
     let item,attempt=0
     for(;;){
      try{item=await uploadImage(destination,form,progress=>change(i,{progress}),()=>change(i,{status:'Processando…',progress:100,transferredAt:Date.now()}));break}
      catch(err){
       // Only explicit pre-enqueue refusals can be retried; never ambiguous writes.
       if(!queued||err.status!==429||!['upload_queue_full','upload_rate_limit'].includes(err.code)||attempt++>=20)throw err
       change(i,{status:'Aguardando vaga de processamento…',progress:0,transferredAt:null})
       if(!await pause(Math.max(1,Math.min(120,err.retryAfter||(err.code==='upload_rate_limit'?61:5)))*1000)||!await pace(i))break
       change(i,{status:'Enviando…',progress:0,attemptStartedAt:Date.now()})
      }
     }
     if(!item){change(i,{status:'Não enviado',file:null,finishedAt:Date.now()});continue}
     if(queued){
      if(!['queued','running','succeeded','failed'].includes(item.status))throw new Error(errors.storage_unavailable)
      change(i,{job:item.id,status:'Preparando versões…',progress:100,acceptedAt:Date.now()})
      trackImage(site.id,item.id)
      continue
     }
     uploaded.push(item);change(i,{status:'Concluído',progress:100,item,finishedAt:Date.now()})
    }catch(err){
     change(i,{status:'Falhou',file:null,error:err.message,finishedAt:Date.now()})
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
 return {rows,running,notice,start,queued,cancel:()=>{stop.current=true;setNotice('Cancelando os próximos envios. A imagem em processamento será concluída.')}}
}
function useDashboardQueue(endpoint){
 const shared=useContext(BackgroundUploads)
 const local=useImageQueue(endpoint)
 return shared?.queued?shared:local
}
function LocalThumbnail({file}){
 const [url,setUrl]=useState('')
 useEffect(()=>{const objectUrl=URL.createObjectURL(file);setUrl(objectUrl);return()=>URL.revokeObjectURL(objectUrl)},[file])
 return url?<img width="64" height="64" style={{objectFit:'contain'}} src={url} decoding="async" alt="Prévia local do envio"/>:null
}
function UploadTiming({row}){
 const [now,setNow]=useState(Date.now)
 useEffect(()=>{
  if(!row.startedAt||row.finishedAt)return
  setNow(Date.now());const timer=setInterval(()=>setNow(Date.now()),250)
  return()=>clearInterval(timer)
 },[row.startedAt,row.finishedAt])
 if(!row.startedAt)return null
 const elapsed=(start,end)=>new Intl.NumberFormat('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:1}).format(Math.max(0,end-start)/1000)+' s'
 const end=row.finishedAt||Math.max(now,row.startedAt)
 return <small className="cms-upload-timing" aria-label={'Tempo do envio de '+row.name}>Total: {elapsed(row.startedAt,end)}{row.transferredAt?<> · Transferência: {elapsed(row.attemptStartedAt||row.startedAt,row.transferredAt)} · Preparação{row.acceptedAt?' / fila':''}: {elapsed(row.transferredAt,Math.max(end,row.transferredAt))}</>:row.acceptedAt?<> · Transferência: não medida · Preparação / fila: {elapsed(row.acceptedAt,Math.max(end,row.acceptedAt))}</>:null}{row.job&&row.finishedAt&&' (inclui consulta de status)'}</small>
}
export function ImageQueueStatus({queue,onChoose,disabled=false}){
 const [page,setPage]=useState(0),pageSize=30
 const count=Math.max(1,Math.ceil(queue.rows.length/pageSize)),current=Math.min(page,count-1)
 return <>{queue.notice&&<p role="status">{queue.notice}</p>}
 {queue.rows.length>0&&<section className="cms-upload-queue" aria-label="Progresso dos envios" aria-busy={queue.running}>
  <strong>{queue.rows.filter(row=>row.status==='Concluído').length} de {queue.rows.length} imagens enviadas</strong>
  {queue.rows.slice(current*pageSize,(current+1)*pageSize).map((row,i)=><div key={current*pageSize+i} className="cms-upload-queue-row">{row.file&&<LocalThumbnail file={row.file}/>}<div className="cms-upload-queue-caption"><strong>{row.name}</strong><small>{row.status}{row.status==='Enviando…'?' · '+row.progress+'%':''}</small><UploadTiming row={row}/></div>{['Processando…','Preparando versões…'].includes(row.status)?<progress aria-label={'Processando '+row.name}/>:<progress aria-label={'Transferência de '+row.name} value={row.progress??0} max={100}/>}{row.error&&<small role="alert">{row.error}</small>}{row.item&&onChoose&&<><Thumbnail item={row.item} alt={'Imagem enviada '+row.name}/><button type="button" className="cms-cover-upload" disabled={queue.running||disabled} onClick={()=>onChoose(row.item)}>Adicionar à obra</button></>}</div>)}
  {count>1&&<div className="cms-media-category-toolbar"><button type="button" disabled={current===0} onClick={()=>setPage(current-1)}>Anterior</button><span>Envios {current*pageSize+1}–{Math.min(queue.rows.length,(current+1)*pageSize)} de {queue.rows.length}</span><button type="button" disabled={current===count-1} onClick={()=>setPage(current+1)}>Próximos</button></div>}
  {queue.running&&<button type="button" className="cms-editor-cancel" onClick={queue.cancel}>Cancelar próximos envios</button>}
 </section>}</>
}

function CollapsedMediaCategory({category,endpoint,renderItem,onAddMany,disabled}){
 const [open,setOpen]=useState(false),[items,setItems]=useState([]),[cursor,setCursor]=useState(null),[loading,setLoading]=useState(false),[error,setError]=useState('')
 async function load(before=null){setLoading(true);setError('');try{const params=new URLSearchParams({category:category.name});if(before)params.set('before',before);const data=await request(endpoint+'?'+params);setItems(current=>before?[...current,...data.results]:data.results);setCursor(data.nextBefore)}catch(err){setError(err.message)}finally{setLoading(false)}}
 return <details className="cms-media-category" onToggle={e=>{const next=e.currentTarget.open;setOpen(next);if(next&&!items.length&&!loading)void load()}}><summary>{category.name} · {category.count} imagens</summary>{open&&<>{error&&<p role="alert">{error} <button type="button" onClick={()=>load()}>Tentar novamente</button></p>}{loading&&<p role="status">Carregando categoria…</p>}{onAddMany&&items.length>0&&<button type="button" disabled={disabled||loading} onClick={()=>onAddMany(items)}>Adicionar imagens carregadas</button>}<div className="cms-media-grid cms-image-card-grid">{items.map(renderItem)}</div>{cursor&&<button type="button" disabled={loading} onClick={()=>load(cursor)}>Carregar mais</button>}</>}</details>
}
const uniqueImages=items=>[...new Map(items.filter(Boolean).map(item=>[item.id,item])).values()]
export function CmsTenantWorkCover({endpoint, libraryEndpoint, canEdit, onSavingChange, draftCover=null, onDraftCoverChange, galleryEndpoint=null, draftGallery=[], onDraftGalleryChange, onPublicationChange}){
 const queue=useDashboardQueue(libraryEndpoint)
 const [cover,setCover]=useState(null),[gallery,setGallery]=useState([])
 const [visibleImages,setVisibleImages]=useState(30)
 const [dragged,setDragged]=useState(null),[editTarget,setEditTarget]=useState(null),[staged,setStaged]=useState(null)
 const [library,setLibrary]=useState(null),[busy,setBusy]=useState(false),[ready,setReady]=useState(!galleryEndpoint),[error,setError]=useState(''),[message,setMessage]=useState('')
 const [loadedEndpoint,setLoadedEndpoint]=useState(null),[reload,setReload]=useState(0),[libraryLoading,setLibraryLoading]=useState(false)
 const galleryLoaded=!galleryEndpoint||(ready&&loadedEndpoint===galleryEndpoint)
 const loadEdit=useCallback(id=>request(libraryEndpoint+encodeURIComponent(id)+'/edit/'),[libraryEndpoint])
 const applyEdit=useCallback((id,recipe)=>request(libraryEndpoint+encodeURIComponent(id)+'/edit/',{method:'POST',headers:{'Content-Type':'application/json','X-CSRFToken':csrf()},body:JSON.stringify(recipe)}),[libraryEndpoint])
 const visibleCover=galleryEndpoint?cover:draftCover
 const images=uniqueImages([visibleCover,...(galleryEndpoint?gallery:draftGallery)])
 useCmsDraftGuard(Boolean(staged||editTarget),busy||(!queue.queued&&queue.running))
 useEffect(()=>{
  if(!galleryEndpoint){setReady(true);return}
  const controller=new AbortController()
  setReady(false);setError('')
  request(galleryEndpoint,{signal:controller.signal}).then(data=>{
   if(!controller.signal.aborted){if(!Array.isArray(data.results))throw new Error('Resposta de galeria inválida.');setCover(data.cover||null);setGallery(data.results);setLoadedEndpoint(galleryEndpoint);setReady(true)}
  }).catch(err=>{if(!controller.signal.aborted)setError(err.message)})
  return()=>controller.abort()
 },[galleryEndpoint,reload])
 async function persist(items,primary=items[0]){
  const list=uniqueImages(items),main=primary||null,rest=list.filter(item=>item.id!==main?.id)
  if(list.length>MAX_WORK_IMAGES)throw new Error('A obra aceita até '+MAX_WORK_IMAGES+' imagens, incluindo a principal.')
  if(!galleryEndpoint){onDraftCoverChange(main);onDraftGalleryChange(rest);return}
  const data=await request(galleryEndpoint,{method:'PATCH',headers:{'Content-Type':'application/json','X-CSRFToken':csrf()},body:JSON.stringify({primary:main?.id||null,bundles:rest.map(item=>item.id)})})
  setCover(data.cover||null);setGallery(data.results||[]);if('publicationJob' in data)onPublicationChange?.(data.publicationJob)
 }
 async function change(items,primary=items[0],notice='Imagens da obra atualizadas.'){
  if(!galleryLoaded||busy||!canEdit)return
  setBusy(true);onSavingChange(true);setError('');setMessage('')
  try{await persist(items,primary);setMessage(notice)}
  catch(err){setError(err.message)}
  finally{setBusy(false);onSavingChange(false)}
 }
 function makePrimary(item){
  return change([item,...images],item,'Imagem principal salva.')
 }
 function add(item){return change([...images,item],visibleCover||images[0]||item)}
 function addMany(items){const next=uniqueImages([...images,...items]);if(next.length>MAX_WORK_IMAGES){setError('A obra aceita até '+MAX_WORK_IMAGES+' imagens.');return}return change(next,visibleCover||next[0])}
 function remove(item){
  const next=images.filter(v=>v.id!==item.id)
  return change(next,visibleCover?.id===item.id?next[0]:visibleCover||next[0],next.length?'Imagem removida da obra.':'Imagem principal desvinculada.')
 }
 function move(from,to){
  if(from===to||from<0||to<0||from>=images.length||to>=images.length)return
  const next=[...images],[item]=next.splice(from,1);next.splice(to,0,item)
  return change(next,next[0])
 }
 async function loadLibrary(cursor=null){
  setBusy(true);setLibraryLoading(true);setError('')
  try{const params=new URLSearchParams({category:''});if(cursor)params.set('before',cursor);let data=await request(libraryEndpoint+(cursor?'?'+params:''));if(!cursor&&data.categories?.some(c=>c.name))data=await request(libraryEndpoint+'?'+params);setLibrary(current=>({...data,results:cursor?[...(current?.results||[]),...data.results]:data.results}))}
  catch(err){setError(err.message)}finally{setBusy(false);setLibraryLoading(false)}
 }
 function prepareUpload(files){
  if(!galleryLoaded||busy||queue.running||staged||!canEdit)return
  try{const list=reviewFiles(files,queue.queued);if(images.length+list.length>MAX_WORK_IMAGES)throw new Error('A obra aceita até '+MAX_WORK_IMAGES+' imagens.');if(list.length){setStaged(list);setError('');onSavingChange(true)}}catch(err){setError(err.message)}
 }
 function cancelUpload(){setStaged(null);onSavingChange(false)}
 async function upload(files){
  if(busy||queue.running||!files?.length)return
  if(queue.queued){onSavingChange(false);setError('');setMessage('');void queue.start(files);return}
  setBusy(true);onSavingChange(true);setError('');setMessage('')
  try{
   await queue.start(files,async items=>{
    try{await persist([...images,...items],visibleCover||images[0]||items[0]);setMessage('Imagens adicionadas à obra.');setLibrary(null)}
    catch(err){setError('Imagens salvas na biblioteca, mas não vinculadas à obra. '+err.message)}
   })
  }finally{setBusy(false);onSavingChange(false)}
 }
 function openEdit(item){
  if(busy||!canEdit||!item?.variants?.length)return
  setError('');setEditTarget(item);onSavingChange(true)
 }
 function closeEdit(){setEditTarget(null);onSavingChange(false)}
 async function useEdited(item){
  try{
   const next=uniqueImages(images.map(v=>v.id===editTarget.id?item:v))
   await persist(next,visibleCover?.id===editTarget.id?item:visibleCover||next[0])
   setMessage('Ajustes aplicados. O original foi preservado.')
  }catch(err){setError('Imagem preparada, mas não vinculada. Selecione-a na biblioteca. '+err.message)}
  finally{closeEdit()}
 }
 return <>
 <details open={endpoint?undefined:true} className="cms-editor-section cms-cover-section cms-editor-collapsible">
  <summary className="cms-editor-section-heading"><span><h2>Imagens da obra</h2><p>Organize todas as imagens em uma única galeria.</p></span><span className="cms-editor-collapse-indicator" aria-hidden="true">⌄</span></summary>
  <div className="cms-cover-controls cms-work-gallery-controls" aria-busy={!galleryLoaded&&!error}>
   <small>A primeira imagem representa a obra na grade do portfólio. Arraste para ordenar ou defina outra como principal.</small>
   {endpoint&&<small>As alterações não são publicadas automaticamente.</small>}
   {error&&<p role="alert">{error}</p>}{message&&<p role="status">{message}</p>}
   {!galleryLoaded&&!error&&<p role="status" className="cms-gallery-loading">Carregando imagens…</p>}
   {!galleryLoaded&&error&&<button type="button" className="cms-cover-upload" onClick={()=>{setError('');setReload(v=>v+1)}}>Tentar carregar imagens novamente</button>}
   <ImageQueueStatus queue={queue} onChoose={queue.queued?add:null} disabled={busy||!galleryLoaded||!canEdit}/>
   {queue.queued&&queue.rows.length>0&&<small>As imagens ficam na biblioteca quando prontas. Escolha quais adicionar à obra.</small>}
   {galleryLoaded&&canEdit&&<div className="cms-work-images-toolbar" onDragOver={event=>event.preventDefault()} onDrop={event=>{event.preventDefault();if(!busy)prepareUpload(event.dataTransfer.files)}}>
    <label className={'cms-cover-upload'+(busy?' disabled':'')}>{busy?'Processando…':'＋ Enviar imagens'}<input type="file" multiple aria-label="Enviar imagens da obra" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={event=>{const files=Array.from(event.target.files||[]);event.target.value='';prepareUpload(files)}}/></label>
    <button type="button" className="cms-cover-upload" disabled={busy} onClick={()=>library?setLibrary(null):loadLibrary()}>{library?'Fechar biblioteca':'Escolher na biblioteca'}</button>
    <small>Até {batchLimit(queue.queued)} arquivos por lote · {images.length}/{MAX_WORK_IMAGES} imagens</small>
   </div>}
   {libraryLoading&&!library&&<p role="status" className="cms-gallery-loading">Carregando biblioteca…</p>}
   {galleryLoaded&&library&&<section className="cms-image-picker" aria-label="Escolher imagens da biblioteca"><h3>Sem categoria</h3>{library.results.length>0&&<button type="button" className="cms-cover-upload" disabled={busy||!canEdit} onClick={()=>addMany(library.results)}>Adicionar imagens carregadas</button>}<div className="cms-media-grid cms-image-card-grid">{library.results.map((item,index)=>{
    const linked=images.some(v=>v.id===item.id)
    return <article key={item.id} className="cms-media-item"><Thumbnail item={item} alt={'Imagem '+(index+1)+' da biblioteca'}/>
     <button type="button" className="cms-cover-upload" disabled={busy||linked||!canEdit||!ready} onClick={()=>add(item)}>{linked?'Na obra':'Adicionar à obra'}</button>
    </article>
   })}</div>{!library.results.length&&<p>Nenhuma imagem sem categoria.</p>}{library.nextBefore&&<button type="button" className="cms-cover-upload" disabled={busy} onClick={()=>loadLibrary(library.nextBefore)}>Carregar mais</button>}{(library.categories||[]).filter(category=>category.name).map(category=><CollapsedMediaCategory key={category.name} category={category} endpoint={libraryEndpoint} onAddMany={addMany} disabled={busy||!canEdit} renderItem={(item,index)=><article key={item.id} className="cms-media-item"><Thumbnail item={item} alt={'Imagem '+(index+1)+' da biblioteca'}/><button type="button" className="cms-cover-upload" disabled={busy||images.some(v=>v.id===item.id)||!canEdit||!ready} onClick={()=>add(item)}>{images.some(v=>v.id===item.id)?'Na obra':'Adicionar à obra'}</button></article>}/>)}</section>}
   {galleryLoaded&&!images.length&&<p>Nenhuma imagem na obra. Envie arquivos ou escolha na biblioteca.</p>}
   {galleryLoaded&&images.length>0&&<div className="cms-media-grid cms-image-card-grid cms-work-images-grid" aria-label="Galeria de imagens da obra">{images.slice(0,visibleImages).map((item,index)=>{
    const primary=visibleCover?.id===item.id
    return <article key={item.id} className="cms-media-item cms-work-image-card" data-primary={primary} draggable={canEdit&&!busy} onDragStart={event=>{if(busy)return;setDragged(index);event.dataTransfer.setData('text/plain',String(index))}} onDragOver={event=>{if(dragged!==null)event.preventDefault()}} onDrop={event=>{if(dragged!==null){event.preventDefault();move(dragged,index);setDragged(null)}}} onDragEnd={()=>setDragged(null)}>
     <div className="cms-work-image-preview"><Thumbnail item={item} alt={'Imagem '+(index+1)+' da obra'}/><span className="cms-work-image-index">{index+1}</span>{primary&&<span className="cms-work-image-primary">★ Principal</span>}</div>
     {canEdit&&<div className="cms-work-image-actions">
      <button type="button" disabled={busy||primary} aria-label={'Definir imagem '+(index+1)+' como principal'} onClick={()=>makePrimary(item)}>{primary?'★ Principal':'☆ Definir como principal'}</button>
      <button type="button" disabled={busy||!item.variants?.length} aria-label={primary?'Editar imagem principal':'Editar imagem '+(index+1)} onClick={()=>openEdit(item)}>Editar imagem</button>
      <div className="cms-work-image-order"><button type="button" aria-label={'Mover imagem '+(index+1)+' para trás'} disabled={busy||index===0} onClick={()=>move(index,index-1)}>←</button><button type="button" aria-label={'Mover imagem '+(index+1)+' para frente'} disabled={busy||index===images.length-1} onClick={()=>move(index,index+1)}>→</button><button type="button" aria-label={'Remover imagem '+(index+1)+' da obra'} disabled={busy} onClick={()=>remove(item)}>Remover</button></div>
     </div>}
    </article>
   })}</div>}
   {images.length>visibleImages&&<button type="button" className="cms-cover-upload" onClick={()=>setVisibleImages(n=>n+30)}>Mostrar mais imagens ({Math.min(visibleImages,images.length)} de {images.length})</button>}
   {galleryLoaded&&images.length>0&&<small>Remover uma imagem da obra mantém o arquivo na biblioteca de mídias.</small>}
  </div>
 </details>
 {staged&&<CmsUploadReview files={staged} categoryEndpoint={libraryEndpoint} onClose={cancelUpload} onConfirm={files=>{setStaged(null);return upload(files)}}/>}
 {editTarget&&<CmsImageEditor item={editTarget} load={loadEdit} apply={applyEdit} onResult={useEdited} onClose={closeEdit}/>}
 </>
}
export function CmsTenantMedia({site}){
 const endpoint='/api/cms/sites/'+encodeURIComponent(String(site.id))+'/media/library/'
 const queue=useDashboardQueue(endpoint)
 const [items,setItems]=useState([]),[cursor,setCursor]=useState(null),[canUpload,setCanUpload]=useState(false)
 const [categories,setCategories]=useState([]),[filter,setFilter]=useState(null),[selected,setSelected]=useState([]),[categoryName,setCategoryName]=useState('')
 const [staged,setStaged]=useState(null),[editTarget,setEditTarget]=useState(null)
 const loadEdit=useCallback(id=>request(endpoint+encodeURIComponent(id)+'/edit/'),[endpoint])
 const applyEdit=useCallback((id,recipe)=>request(endpoint+encodeURIComponent(id)+'/edit/',{method:'POST',headers:{'Content-Type':'application/json','X-CSRFToken':csrf()},body:JSON.stringify(recipe)}),[endpoint])
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState(''),[loadedSite,setLoadedSite]=useState(null)
 const mediaReady=loadedSite===endpoint
 useCmsDraftGuard(Boolean(staged||editTarget),busy)
 const load=useCallback(async (before=null,signal)=>{setLoading(true);setError('');try{
  const params=new URLSearchParams();if(before)params.set('before',before);if(filter!==null)params.set('category',filter);const data=await request(endpoint+(params.size?'?'+params:''),{signal})
  if(signal?.aborted)return
  if(!Array.isArray(data.results))throw new Error('Resposta da biblioteca inválida.')
  setItems(current=>before?[...current,...data.results]:data.results);setCursor(data.nextBefore);setCanUpload(data.canUpload);setCategories(data.categories||[]);setLoadedSite(endpoint)
 }catch(err){if(!signal?.aborted)setError(err.message)}finally{if(!signal?.aborted)setLoading(false)}},[endpoint,filter])
 useEffect(()=>{const controller=new AbortController();load(null,controller.signal);return()=>controller.abort()},[load])
 useEffect(()=>{
  const controller=new AbortController()
  function refresh(event){if(event.detail.site===site.id&&event.detail.results.some(job=>job.status==='succeeded'))load(null,controller.signal)}
  window.addEventListener(imageReady,refresh)
  return()=>{controller.abort();window.removeEventListener(imageReady,refresh)}
 },[site.id,load])
 function prepareUpload(files){
  if(!canUpload||busy||loading||queue.running||staged)return
  try{const list=reviewFiles(files,queue.queued);if(list.length){setError('');setStaged(list)}}catch(err){setError(err.message)}
 }
 async function upload(files){
  if(!canUpload||busy||loading||queue.running||!files?.length)return
  if(queue.queued){setError('');setMessage('');void queue.start(files);return}
  setBusy(true);setError('');setMessage('')
  try{await queue.start(files,async uploaded=>{
   setMessage(uploaded.length+' imagem(ns) armazenada(s).')
   await load()
  })}finally{setBusy(false)}
 }
 async function categorize(){if(!selected.length||busy)return;setBusy(true);setError('');try{await request(endpoint,{method:'PATCH',headers:{'Content-Type':'application/json','X-CSRFToken':csrf()},body:JSON.stringify({bundles:selected,category:categoryName})});setSelected([]);setCategoryName('');setMessage('Categoria atualizada.');await load()}catch(err){setError(err.message)}finally{setBusy(false)}}
 if(staged)return <CmsUploadReview files={staged} categories={categories} initialCategory={filter||''} onClose={()=>setStaged(null)} onConfirm={files=>{setStaged(null);return upload(files)}}/>
 if(editTarget)return <CmsImageEditor item={editTarget} load={loadEdit} apply={applyEdit} onClose={()=>setEditTarget(null)} onResult={async()=>{setEditTarget(null);setMessage('Versão privada preparada. O original foi preservado.');await load()}}/>
 return <section><header className="cms-media-heading" onDragOver={event=>{if(canUpload)event.preventDefault()}} onDrop={event=>{if(canUpload){event.preventDefault();prepareUpload(event.dataTransfer.files)}}}><div><p className="cms-eyebrow">ACERVO PRIVADO</p><h1>Mídias<span>.</span></h1><p>Originais preservados e versões otimizadas. Os arquivos desta biblioteca não são publicados automaticamente.</p></div>{canUpload&&<label className={'cms-cover-upload'+(busy?' disabled':'')}>{busy?'Processando…':'＋ Enviar imagens'}<input type="file" multiple aria-label="Enviar imagem privada" accept="image/jpeg,image/png,image/webp" onChange={event=>{const files=Array.from(event.target.files||[]);event.target.value='';prepareUpload(files)}} disabled={busy||loading}/></label>}</header>
 {error&&<p className="cms-media-message error" role="alert">{error} <button type="button" disabled={busy||loading} onClick={()=>load()}>Tentar novamente</button></p>}{message&&<p className="cms-media-message" role="status">{message}</p>}
 <ImageQueueStatus queue={queue}/>
 <div className="cms-media-category-toolbar"><label>Categoria <select aria-label="Filtrar categoria de mídia" value={filter===null?'all':'category:'+filter} onChange={e=>{setFilter(e.target.value==='all'?null:e.target.value.slice(9));setSelected([])}}><option value="all">Todas as imagens</option><option value="category:">Sem categoria</option>{categories.filter(c=>c.name).map(c=><option key={c.name} value={'category:'+c.name}>{c.name} ({c.count})</option>)}</select></label>{canUpload&&<><button type="button" disabled={!items.length||loading} onClick={()=>setSelected(items.slice(0,100).map(i=>i.id))}>Selecionar imagens da página</button>{selected.length>0&&<><span>{selected.length} selecionadas</span><label>Categoria de destino<input aria-label="Categoria de destino" list="media-categories" maxLength={100} placeholder="Nome novo ou existente" value={categoryName} onChange={e=>setCategoryName(e.target.value)}/></label><datalist id="media-categories">{categories.filter(c=>c.name).map(c=><option key={c.name} value={c.name}/>)}</datalist><button type="button" disabled={busy||loading} onClick={categorize}>{categoryName.trim()?'Mover para categoria':'Remover categoria'}</button><button type="button" onClick={()=>setSelected([])}>Cancelar seleção</button></>}</>}</div>
 {(loading||!mediaReady)&&!error&&<p role="status" className="cms-gallery-loading">Carregando biblioteca…</p>}{mediaReady&&!loading&&!items.length&&!error&&<div className="cms-media-empty">Nenhuma mídia privada neste site.</div>}
 {mediaReady&&items.length>0&&<div className="cms-media-grid cms-image-card-grid cms-private-media-grid" aria-label="Imagens da biblioteca">{items.map(item=><article key={item.id} className="cms-media-item"><Thumbnail item={item}/><div className="cms-media-info"><strong>Imagem privada</strong><small>{item.category||"Sem categoria"}</small>{canUpload&&<label><input type="checkbox" aria-label={"Selecionar imagem "+item.id} checked={selected.includes(item.id)} disabled={busy||(!selected.includes(item.id)&&selected.length>=100)} onChange={e=>setSelected(old=>e.target.checked?[...old,item.id]:old.filter(id=>id!==item.id))}/> Selecionar</label>}<small>{item.variants.length} versões · {bytes(item.totalBytes)} no total</small><span className="cms-media-kind">Original preservado</span></div>{canUpload&&<button type="button" className="cms-cover-upload" disabled={busy||loading||!item.variants?.length} onClick={()=>setEditTarget(item)}>Editar imagem</button>}<details><summary>Versões otimizadas</summary>{item.variants.map(v=><small key={v.url} style={{display:'block'}}>{v.width} × {v.height} · {v.format.toUpperCase()}</small>)}</details></article>)}</div>}
 {mediaReady&&cursor&&<button className="cms-primary-button" disabled={loading||busy} onClick={()=>load(cursor)}>Carregar mais</button>}</section>
}
