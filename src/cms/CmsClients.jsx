import {useEffect,useState} from 'react'
import './CmsClients.css'
import {useCmsDraftGuard} from './useCmsDraftGuard.js'
const empty={name:'',email:'',phone:'',status:'lead',notes:''}
const labels={lead:'Contato',active:'Em atendimento',closed:'Concluído'}
async function request(url,method='GET',data,signal){
 const csrf=decodeURIComponent(document.cookie.split('; ').find(x=>x.startsWith('csrftoken='))?.slice(10)||'')
 const res=await fetch(url,{method,credentials:'same-origin',cache:'no-store',signal,headers:{Accept:'application/json',...(method==='GET'?{}:{'X-CSRFToken':csrf,'Content-Type':'application/json'})},...(data?{body:JSON.stringify(data)}:{})})
 if(!res.ok)throw Error('Não foi possível concluir. Confira os dados e suas permissões.')
 return res.json()
}
export function CmsClients({site,canEdit}){
 const base='/api/cms/sites/'+encodeURIComponent(site.id)+'/clients/'
 const [rows,setRows]=useState([]),[query,setQuery]=useState(''),[offset,setOffset]=useState(0),[more,setMore]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(''),[version,setVersion]=useState(0)
 const [draft,setDraft]=useState(null),[original,setOriginal]=useState(null),[busy,setBusy]=useState(false),[remove,setRemove]=useState(false)
 useCmsDraftGuard(Boolean(draft&&JSON.stringify(draft)!==JSON.stringify(original)),busy)
 useEffect(()=>{const controller=new AbortController();setLoading(true);setError('');request(base+'?'+new URLSearchParams({q:query,offset}),'GET',undefined,controller.signal).then(data=>{if(!controller.signal.aborted){setRows(data.results);setMore(data.hasMore)}}).catch(e=>{if(!controller.signal.aborted)setError(e.message)}).finally(()=>{if(!controller.signal.aborted)setLoading(false)});return()=>controller.abort()},[base,query,offset,version])
 const edit=item=>{setDraft({...item});setOriginal({...item});setRemove(false);setError('')}
 const finish=()=>{setDraft(null);setOriginal(null);setRemove(false);setVersion(v=>v+1)}
 const save=async e=>{e.preventDefault();if(busy)return;setBusy(true);setError('');try{const data=Object.fromEntries(Object.keys(empty).map(k=>[k,draft[k]]));await request(draft.id?base+draft.id+'/':base,draft.id?'PUT':'POST',data);finish()}catch(e){setError(e.message)}finally{setBusy(false)}}
 const erase=async()=>{setBusy(true);setError('');try{await request(base+draft.id+'/','DELETE');finish()}catch(e){setError(e.message)}finally{setBusy(false)}}
 return <section className="cms-workspace-modules"><header><p className="cms-eyebrow">GESTÃO</p><h1>Clientes.</h1><p>Organize contatos e acompanhe atendimentos. Dados privados do seu espaço.</p></header>{error&&<p role="alert">{error}</p>}
 {draft?<form className="cms-client-form" onSubmit={save}>{[['name','Nome'],['email','E-mail'],['phone','Telefone']].map(([k,label])=><label key={k}>{label}<input required={k==='name'} maxLength={k==='name'?160:k==='email'?254:60} type={k==='email'?'email':'text'} value={draft[k]} disabled={busy||!canEdit} onChange={e=>setDraft({...draft,[k]:e.target.value})}/></label>)}<label>Etapa<select value={draft.status} disabled={busy||!canEdit} onChange={e=>setDraft({...draft,status:e.target.value})}>{Object.entries(labels).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label><label>Anotações privadas<textarea maxLength={4000} rows={4} value={draft.notes} disabled={busy||!canEdit} onChange={e=>setDraft({...draft,notes:e.target.value})}/></label><div>{canEdit&&<button type="submit" className="cms-primary-button" disabled={busy}>Salvar cliente</button>} <button type="button" disabled={busy} onClick={()=>{if(JSON.stringify(draft)===JSON.stringify(original)||window.confirm('Descartar alterações?')){setDraft(null);setOriginal(null)}}}>Voltar</button> {canEdit&&draft.id&&<button type="button" disabled={busy} onClick={()=>setRemove(true)}>Excluir</button>}{remove&&<p>Excluir definitivamente este contato? <button type="button" disabled={busy} onClick={erase}>Confirmar exclusão</button> <button type="button" onClick={()=>setRemove(false)}>Cancelar</button></p>}</div></form>:<><div className="cms-library-tools"><input aria-label="Buscar clientes" placeholder="Nome ou e-mail" value={query} onChange={e=>{setQuery(e.target.value);setOffset(0)}}/>{canEdit&&<button className="cms-primary-button" onClick={()=>edit(empty)}>Novo cliente</button>}</div>{loading?<p role="status">Carregando clientes…</p>:rows.length?<div className="cms-module-grid">{rows.map(item=><button className="cms-module-option" key={item.id} onClick={()=>edit(item)}><span><strong>{item.name}</strong><small>{item.email||item.phone||'Sem contato'}</small><small>{labels[item.status]}</small></span></button>)}</div>:<p>Nenhum cliente cadastrado.</p>}<div><button disabled={!offset||loading} onClick={()=>setOffset(v=>Math.max(0,v-50))}>Anterior</button> <button disabled={!more||loading} onClick={()=>setOffset(v=>v+50)}>Próxima</button></div></>}
 </section>
}
