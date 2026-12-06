import {useCallback,useEffect,useRef,useState} from 'react'
import {useCmsDraftGuard} from './useCmsDraftGuard.js'

const bytes = n => {
 const unit=n>=1024*1024?'MiB':n>=1024?'KiB':'B'
 return new Intl.NumberFormat('pt-BR',{maximumFractionDigits:2}).format(n/(unit==='MiB'?1024*1024:unit==='KiB'?1024:1))+' '+unit
}
const errors = {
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
  setRows(list.map(file=>({name:file.name,status:'Aguardando'})))
  const uploaded=[]
  try{
   for(let i=0;i<list.length;i++){
    if(stop.current){change(i,{status:'Não enviado'});continue}
    const file=list[i]
    if(!file.size||file.size>10*1024*1024){change(i,{status:'Falhou',error:errors.image_size_invalid});continue}
    change(i,{status:'Enviando e processando…'})
    try{
     const form=new FormData();form.append('image',file)
     const item=await request(endpoint,{method:'POST',headers:{'X-CSRFToken':csrf()},body:form})
     uploaded.push(item);change(i,{status:'Concluído',item})
    }catch(err){
     change(i,{status:'Falhou',error:err.message})
     // Stop on rate limits, quota conflicts and uncertain writes.
     if(![400,413,415].includes(err.status)||err.code==='storage_quota_exceeded'){
      stop.current=true
      setNotice('Fila interrompida. Confira a biblioteca antes de reenviar arquivos; um envio sem confirmação pode já ter sido armazenado.')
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
  {queue.rows.map((row,i)=><div key={i} className="cms-media-info"><strong style={{overflowWrap:'anywhere'}}>{row.name}</strong><small>{row.status}</small>{row.error&&<small role="alert">{row.error}</small>}{row.item&&onChoose&&<><Thumbnail item={row.item} alt={'Imagem enviada '+row.name}/><button type="button" className="cms-cover-upload" disabled={queue.running||disabled} onClick={()=>onChoose(row.item)}>Usar imagem enviada como capa</button></>}</div>)}
  {queue.running&&<button type="button" className="cms-editor-cancel" onClick={queue.cancel}>Cancelar próximos envios</button>}
 </div>}</>
}

export function CmsTenantWorkCover({endpoint, libraryEndpoint, canEdit, onSavingChange, draftCover=null, onDraftCoverChange}){
 const queue=useImageQueue(libraryEndpoint)
 const [cover,setCover]=useState(null)
 const [library,setLibrary]=useState(null)
 const [busy,setBusy]=useState(false)
 const [ready,setReady]=useState(false)
 const [error,setError]=useState('')
 const [message,setMessage]=useState('')
 useCmsDraftGuard(false,busy||queue.running)

 useEffect(()=>{
  if(!endpoint){setReady(true);return}
  const controller=new AbortController()
  request(endpoint,{signal:controller.signal}).then(data=>{
   if(!controller.signal.aborted){setCover(data.cover);setReady(true)}
  }).catch(err=>{if(!controller.signal.aborted)setError(err.message)})
  return()=>controller.abort()
 },[endpoint])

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
   setMessage(bundle?'Capa privada salva.':'Capa privada desvinculada.')
  }catch(err){setError(err.message)}finally{setBusy(false);onSavingChange(false)}
 }

 async function upload(files){
  if(busy||queue.running||!files?.length)return
  setBusy(true);onSavingChange(true);setError('');setMessage('')
  try{
   await queue.start(files,async(items,count)=>{
    // A batch adds assets to the private library; only its first item can be
    // linked as a cover. Preserve an existing cover for multi-file uploads.
    if(count>1&&(endpoint?cover:draftCover)){
     setMessage('Imagens enviadas à biblioteca. Escolha qual usar como capa.')
     return
    }
    const item=items[0]
    if(endpoint){
     try{const data=await request(endpoint,{method:'PATCH',headers:{'Content-Type':'application/json','X-CSRFToken':csrf()},body:JSON.stringify({bundle:item.id})});setCover(data.cover);setMessage('Capa privada salva.')}
     catch(err){setError('Imagem enviada, mas a capa não foi vinculada. '+err.message)}
    }else{onDraftCoverChange(item);setMessage('Capa preparada. Salve a obra para vinculá-la.')}
    setLibrary(null)
   })
  }finally{setBusy(false);onSavingChange(false)}
 }
 const visibleCover=endpoint?cover:draftCover
 return <details open={endpoint?undefined:true} className="cms-editor-section cms-cover-section cms-editor-collapsible">
  <summary className="cms-editor-section-heading"><span><h2>Capa privada</h2><p>Selecione uma imagem da biblioteca para preparar a capa da obra.</p></span><span className="cms-editor-collapse-indicator" aria-hidden="true">⌄</span></summary>
  <div className="cms-cover-controls">
   <small>{endpoint?'A capa pública segue a publicação atual.':'Envie ou escolha a capa antes de salvar a obra.'}</small>
   {visibleCover&&<Thumbnail item={visibleCover} alt="Capa privada selecionada"/>}
   {ready&&!visibleCover&&<p>Nenhuma capa privada selecionada.</p>}
   {error&&<p role="alert">{error}</p>}
   {message&&<p role="status">{message}</p>}
   <ImageQueueStatus queue={queue} disabled={busy} onChoose={canEdit?item=>save(item.id,item):undefined}/>
   {ready&&canEdit&&<div onDragOver={event=>event.preventDefault()} onDrop={event=>{event.preventDefault();if(!busy)upload(Array.from(event.dataTransfer.files||[]))}}>
    <label className={'cms-cover-upload'+(busy?' disabled':'')}>{busy?'Processando…':'＋ Enviar imagens'}<input type="file" multiple aria-label="Enviar capa privada" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={event=>{const files=Array.from(event.target.files||[]);event.target.value='';upload(files)}}/></label>
    <small> ou arraste até 6 imagens. As demais ficam na biblioteca para uso posterior; escolha a capa abaixo. </small>
    <button type="button" className="cms-cover-upload" disabled={busy} onClick={()=>library?setLibrary(null):loadLibrary()}>{library?'Fechar biblioteca':'Escolher na biblioteca'}</button>
    {visibleCover&&<button type="button" className="cms-cover-upload" disabled={busy} onClick={()=>save(null)}>Desvincular capa privada</button>}
   </div>}
   {library&&<><div className="cms-media-grid">{library.results.map((item,index)=><article key={item.id} className="cms-media-item">
    <Thumbnail item={item} alt={'Imagem '+(index+1)+' da biblioteca'}/>
    <button type="button" className="cms-cover-upload" disabled={busy||visibleCover?.id===item.id} onClick={()=>save(item.id)}>{visibleCover?.id===item.id?'Capa selecionada':'Usar como capa'}</button>
   </article>)}</div>
    {!library.results.length&&<p>A biblioteca está vazia. Envie uma imagem na área Mídias.</p>}
    {library.nextBefore&&<button type="button" className="cms-cover-upload" disabled={busy} onClick={()=>loadLibrary(library.nextBefore)}>Carregar mais</button>}
   </>}
  </div>
 </details>
}
export function CmsTenantMedia({site}){
 const endpoint='/api/cms/sites/'+encodeURIComponent(String(site.id))+'/media/library/'
 const queue=useImageQueue(endpoint)
 const [items,setItems]=useState([]),[cursor,setCursor]=useState(null),[canUpload,setCanUpload]=useState(false)
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('')
 useCmsDraftGuard(false,busy)
 const load=useCallback(async (before=null,signal)=>{setLoading(true);setError('');try{
  const data=await request(endpoint+(before?'?before='+encodeURIComponent(before):''),{signal})
  if(signal?.aborted)return
  setItems(current=>before?[...current,...data.results]:data.results);setCursor(data.nextBefore);setCanUpload(data.canUpload)
 }catch(err){if(!signal?.aborted)setError(err.message)}finally{if(!signal?.aborted)setLoading(false)}},[endpoint])
 useEffect(()=>{const controller=new AbortController();load(null,controller.signal);return()=>controller.abort()},[load])
 async function upload(files){
  if(!canUpload||busy||loading||queue.running||!files?.length)return
  setBusy(true);setError('');setMessage('')
  try{await queue.start(files,async uploaded=>{
   setMessage(uploaded.length+' imagem(ns) armazenada(s).')
   await load()
  })}finally{setBusy(false)}
 }
 return <section><header className="cms-media-heading" onDragOver={event=>{if(canUpload)event.preventDefault()}} onDrop={event=>{if(canUpload){event.preventDefault();upload(Array.from(event.dataTransfer.files||[]))}}}><div><p className="cms-eyebrow">ACERVO PRIVADO</p><h1>Mídias<span>.</span></h1><p>Originais preservados e versões otimizadas. Os arquivos desta biblioteca não são publicados automaticamente.</p></div>{canUpload&&<label className={'cms-cover-upload'+(busy?' disabled':'')}>{busy?'Processando…':'＋ Enviar imagens'}<input type="file" multiple aria-label="Enviar imagem privada" accept="image/jpeg,image/png,image/webp" onChange={event=>{const files=Array.from(event.target.files||[]);event.target.value='';upload(files)}} disabled={busy||loading}/></label>}</header>
 {error&&<p className="cms-media-message error" role="alert">{error}</p>}{message&&<p className="cms-media-message" role="status">{message}</p>}
 <ImageQueueStatus queue={queue}/>
 {loading&&<p role="status">Carregando biblioteca…</p>}{!loading&&!items.length&&!error&&<div className="cms-media-empty">Nenhuma mídia privada neste site.</div>}
 <div className="cms-media-grid">{items.map(item=><article key={item.id} className="cms-media-item"><Thumbnail item={item}/><div className="cms-media-info"><strong>Imagem privada</strong><small>{item.variants.length} versões · {bytes(item.totalBytes)} no total</small><span className="cms-media-kind">Original preservado</span></div><details><summary>Versões otimizadas</summary>{item.variants.map(v=><small key={v.url} style={{display:'block'}}>{v.width} × {v.height} · {v.format.toUpperCase()}</small>)}</details></article>)}</div>
 {cursor&&<button className="cms-primary-button" disabled={loading||busy} onClick={()=>load(cursor)}>Carregar mais</button>}</section>
}
