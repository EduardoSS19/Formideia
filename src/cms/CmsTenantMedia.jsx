import {useCallback,useEffect,useState} from 'react'
import {useCmsDraftGuard} from './useCmsDraftGuard.js'

const bytes = n => new Intl.NumberFormat('pt-BR',{maximumFractionDigits:2}).format(n/1024/1024)+' MiB'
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
 if(!response.ok)throw new Error(errors[data.error]||'Não foi possível concluir a operação.')
 return data
}
function Thumbnail({item}){
 const fallback=item.variants.filter(v=>v.format==='jpg'||v.format==='png').sort((a,b)=>Math.max(a.width,a.height)-Math.max(b.width,b.height))[0]
 const modern=item.variants.filter(v=>v.format==='webp').sort((a,b)=>Math.max(a.width,a.height)-Math.max(b.width,b.height))[0]
 return <div className="cms-media-thumb">{fallback&&<picture>{modern&&<source srcSet={modern.url} type="image/webp"/>}<img src={fallback.url} alt="Prévia privada da imagem" loading="lazy" decoding="async"/></picture>}</div>
}
export function CmsTenantMedia({site}){
 const endpoint='/api/cms/sites/'+encodeURIComponent(String(site.id))+'/media/library/'
 const [items,setItems]=useState([]),[cursor,setCursor]=useState(null),[canUpload,setCanUpload]=useState(false)
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('')
 useCmsDraftGuard(false,busy)
 const load=useCallback(async (before=null,signal)=>{setLoading(true);setError('');try{
  const data=await request(endpoint+(before?'?before='+encodeURIComponent(before):''),{signal})
  if(signal?.aborted)return
  setItems(current=>before?[...current,...data.results]:data.results);setCursor(data.nextBefore);setCanUpload(data.canUpload)
 }catch(err){if(!signal?.aborted)setError(err.message)}finally{if(!signal?.aborted)setLoading(false)}},[endpoint])
 useEffect(()=>{const controller=new AbortController();load(null,controller.signal);return()=>controller.abort()},[load])
 async function upload(event){
  const file=event.target.files?.[0];event.target.value=''
  if(!file||busy)return
  if(file.size>10*1024*1024||file.size===0){setError(errors.image_size_invalid);return}
  setBusy(true);setError('');setMessage('')
  try{
   const form=new FormData();form.append('image',file)
   const result=await request(endpoint,{method:'POST',headers:{'X-CSRFToken':csrf()},body:form})
   setMessage('Imagem armazenada em alta fidelidade: '+bytes(result.totalBytes)+' incluindo original e versões.')
   await load()
  }catch(err){setError(err.message)}finally{setBusy(false)}
 }
 return <section><header className="cms-media-heading"><div><p className="cms-eyebrow">ACERVO PRIVADO</p><h1>Mídias<span>.</span></h1><p>Originais preservados e versões otimizadas. Os arquivos desta biblioteca não são publicados automaticamente.</p></div>{canUpload&&<label className={'cms-cover-upload'+(busy?' disabled':'')}>{busy?'Processando…':'＋ Enviar imagem'}<input type="file" aria-label="Enviar imagem privada" accept="image/jpeg,image/png,image/webp" onChange={upload} disabled={busy||loading}/></label>}</header>
 {error&&<p className="cms-media-message error" role="alert">{error}</p>}{message&&<p className="cms-media-message" role="status">{message}</p>}
 {loading&&<p role="status">Carregando biblioteca…</p>}{!loading&&!items.length&&!error&&<div className="cms-media-empty">Nenhuma mídia privada neste site.</div>}
 <div className="cms-media-grid">{items.map(item=><article key={item.id} className="cms-media-item"><Thumbnail item={item}/><div className="cms-media-info"><strong>Imagem privada</strong><small>{item.variants.length} versões · {bytes(item.totalBytes)} no total</small><span className="cms-media-kind">Original preservado</span></div><div>{item.variants.map(v=><small key={v.url} style={{display:'block'}}>{v.width} × {v.height} · {v.format.toUpperCase()}</small>)}</div></article>)}</div>
 {cursor&&<button className="cms-primary-button" disabled={loading||busy} onClick={()=>load(cursor)}>Carregar mais</button>}</section>
}
