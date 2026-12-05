import {useCmsSite} from './CmsSiteContext.js'
import { useEffect, useState } from 'react'
import { LAYOUT_PRESETS } from '../layout/layoutPresets.js'

async function requestRevision(url,signal){
 const response=await fetch(url,{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'},signal})
 if(!response.ok)throw new Error('Não foi possível carregar o histórico. Tente novamente.')
 return response.json()
}

export function CmsDesignHistory({ onPreview, disabled, versionKey }){
 const endpoint=useCmsSite().endpoint('layout/history/')
 const [open,setOpen]=useState(false)
 const [results,setResults]=useState([])
 const [loading,setLoading]=useState(false)
 const [selected,setSelected]=useState(null)
 const [error,setError]=useState('')
 const [retry,setRetry]=useState(0)
 useEffect(()=>{
  if(!open)return
  const controller=new AbortController()
  setLoading(true);setError('')
  requestRevision(endpoint,controller.signal).then(data=>{if(!controller.signal.aborted)setResults(data.results||[])}).catch(err=>{if(!controller.signal.aborted)setError(err.message)}).finally(()=>{if(!controller.signal.aborted)setLoading(false)})
  return()=>controller.abort()
 },[open,versionKey,retry])
 const preview=async id=>{
  setSelected(id);setError('')
  try{
   const data=await requestRevision(endpoint+'?revision='+encodeURIComponent(id))
   if(!data.settings||typeof data.settings!=='object')throw new Error('Versão indisponível.')
   onPreview(data.settings)
  }catch(err){setError(err.message)}finally{setSelected(null)}
 }
 return <section className="cms-design-history" aria-label="Histórico de design">
  <button className="cms-history-toggle" type="button" aria-expanded={open} onClick={()=>setOpen(value=>!value)}><span><strong>Histórico de design</strong><small>Recupere uma versão anterior</small></span><span aria-hidden="true">{open?'−':'+'}</span></button>
  {open&&<div className="cms-history-body">
   <p>As últimas 30 versões substituídas ficam disponíveis. Você pode experimentar uma versão anterior na prévia. Ela só volta ao site ao salvar. Obras, mídias e perfil não são restaurados por este histórico; textos das seções personalizadas fazem parte da versão.</p>
   {loading?<p role="status">Carregando versões…</p>:error?<p role="alert">{error} <button type="button" onClick={()=>setRetry(value=>value+1)}>Tentar novamente</button></p>:!results.length?<p>As versões anteriores aparecerão aqui após sua primeira alteração de design salva.</p>:<ul>{results.map(item=><li key={item.id}><div><strong>{LAYOUT_PRESETS.find(model=>model.id===item.recipe)?.title||'Design anterior'}</strong><small>{new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short'}).format(new Date(item.recordedAt))}</small></div><button type="button" disabled={disabled||selected!==null} onClick={()=>preview(item.id)}>{selected===item.id?'Carregando…':'Experimentar versão'}</button></li>)}</ul>}
  </div>}
 </section>
}
