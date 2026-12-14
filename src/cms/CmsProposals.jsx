import {useEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {useCmsDraftGuard} from './useCmsDraftGuard.js'
import './CmsProposals.css'

const labels={draft:'Rascunho',sent:'Enviada',accepted:'Aceita',declined:'Recusada'}
const deliveryLabels={sending:'Enviando',sent:'Enviada',failed:'Falhou',uncertain:'Sem confirmação'}
const statusOrder=['draft','sent','accepted','declined']
const money=cents=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format((Number(cents)||0)/100)
const cents=value=>{
 const text=String(value).trim().replace(',','.')
 if(!/^\d{1,10}(\.\d{1,2})?$/.test(text))return NaN
 const [whole,fraction='']=text.split('.')
 return Number(whole)*100+Number(fraction.padEnd(2,'0'))
}
const priceInput=value=>(Number(value||0)/100).toFixed(2).replace('.',',')
const line=()=>({description:'',quantity:'1',unit:'0,00'})
const blank=()=>({title:'',recipient:'',status:'draft',validUntil:'',items:[line()],discount:'0,00',notes:'',deliveries:[]})
const editRow=item=>({
 id:item.id,
 title:item.title,
 recipient:item.recipient||'',
 status:item.status,
 validUntil:item.validUntil||'',
 items:(item.items||[]).map(entry=>({description:entry.description,quantity:String(entry.quantity),unit:priceInput(entry.unitCents)})),
 discount:priceInput(item.discountCents),
 notes:item.notes||'',
 deliveries:item.deliveries||[],
})
const comparable=draft=>JSON.stringify({title:draft.title,recipient:draft.recipient,status:draft.status,validUntil:draft.validUntil,items:draft.items,discount:draft.discount,notes:draft.notes})
const dateLabel=value=>value?value.split('-').reverse().join('/'):'Sem validade'
const dateTime=value=>{
 if(!value)return ''
 const date=new Date(value)
 if(Number.isNaN(date.getTime()))return ''
 return new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short'}).format(date)
}
const newKey=()=>globalThis.crypto?.randomUUID?.()||('proposal-'+Date.now()+'-'+Math.random().toString(36).slice(2,10))
const emailValid=value=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value).trim())

async function api(url,method='GET',data,signal){
 const csrf=decodeURIComponent(document.cookie.split('; ').find(value=>value.startsWith('csrftoken='))?.slice(10)||'')
 const response=await fetch(url,{method,credentials:'same-origin',cache:'no-store',signal,headers:{Accept:'application/json',...(method==='GET'?{}:{'Content-Type':'application/json','X-CSRFToken':csrf})},...(data?{body:JSON.stringify(data)}:{})})
 if(!response.ok){
  let body={}
  try{body=await response.json()}catch{}
  const code=body?.error||''
  const messages={
   email_disabled:'O envio por e-mail está desativado neste ambiente. Use a prévia para salvar em PDF.',
   email_failed:'O envio falhou e foi registrado no histórico. Tente novamente com o mesmo endereço.',
   delivery_in_progress:'Este envio já está em andamento. Aguarde alguns instantes e tente novamente.',
   delivery_uncertain:'O provedor não confirmou o envio. Confira se a mensagem chegou antes de iniciar outro envio.',
   delivery_recipient_changed:'Reabra o diálogo para conferir o destinatário da tentativa registrada.',
   invalid_delivery:'Confira o e-mail do destinatário e tente novamente.',
  }
  const error=Error(messages[code]||'Não foi possível concluir. Confira os dados e suas permissões.')
  error.code=code
  error.payload=body
  throw error
 }
 return response.json()
}

function Icon({name,size=18}){
 const paths={
  plus:<><path d="M12 5v14M5 12h14"/></>,
  check:<><path d="m5 12.5 4.4 4.5L19 7"/></>,
  close:<><path d="m6 6 12 12M18 6 6 18"/></>,
  back:<><path d="M19 12H5M11 6l-6 6 6 6"/></>,
  eye:<><path d="M2.7 12s3.4-6 9.3-6 9.3 6 9.3 6-3.4 6-9.3 6-9.3-6-9.3-6Z"/><circle cx="12" cy="12" r="2.7"/></>,
  trash:<><path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 11v5M14 11v5"/></>,
  mail:<><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/></>,
  send:<><path d="m4 4 17 8-17 8 3-8-3-8Z"/><path d="M7 12h14"/></>,
  alert:<><path d="M12 8v5M12 17h.01"/><path d="M10.3 3.9 2.4 18a2 2 0 0 0 1.8 3h15.6a2 2 0 0 0 1.8-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/></>,
  empty:<><path d="M7 3h7l4 4v14H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z"/><path d="M14 3v5h5M9 13h6M9 17h4"/></>,
  refresh:<><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></>,
  arrow:<><path d="M5 12h14M13 6l6 6-6 6"/></>,
  print:<><path d="M7 8V3h10v5"/><rect x="4" y="8" width="16" height="9" rx="2"/><path d="M7 14h10v7H7z"/></>,
  clock:<><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
  file:<><path d="M7 3h7l4 4v14H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z"/><path d="M14 3v5h5M9 12h6M9 16h4"/></>,
 }
 return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>
}

function StatusChip({status,delivery=false}){
 const text=delivery?deliveryLabels[status]:labels[status]
 return <span className={'cms-prop-chip is-'+(status||'draft')}>{text||status}</span>
}

function DeliveryIcon({status}){
 if(status==='sent')return <Icon name="check" size={14}/>
 if(status==='failed'||status==='uncertain')return <Icon name="alert" size={14}/>
 return <Icon name="clock" size={14}/>
}

function rememberAttempt(storageKey, attempt){
 try{
  if(attempt)sessionStorage.setItem(storageKey,JSON.stringify(attempt))
  else sessionStorage.removeItem(storageKey)
 }catch{}
}

export function CmsProposals({site,canEdit}){
 const base='/api/cms/sites/'+encodeURIComponent(site.id)+'/proposals/'
 const [rows,setRows]=useState([]),[offset,setOffset]=useState(0),[more,setMore]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState(''),[version,setVersion]=useState(0),[emailEnabled,setEmailEnabled]=useState(false)
 const [queryInput,setQueryInput]=useState(''),[query,setQuery]=useState(''),[status,setStatus]=useState('all')
 const [draft,setDraft]=useState(null),[original,setOriginal]=useState(null),[busy,setBusy]=useState(false),[showErrors,setShowErrors]=useState(false),[remove,setRemove]=useState(false),[preview,setPreview]=useState(false)
 const [sendOpen,setSendOpen]=useState(false),[sendEmail,setSendEmail]=useState(''),[sendError,setSendError]=useState(''),[sendBusy,setSendBusy]=useState(false),[sendLocked,setSendLocked]=useState(false),[uncertainRecipient,setUncertainRecipient]=useState('')
 const previewCloseRef=useRef(null),previewPrintRef=useRef(null),previewTriggerRef=useRef(null),sendEmailRef=useRef(null),requestRef=useRef(0),pendingAttempt=useRef(null)
 const dirty=Boolean(draft&&original&&comparable(draft)!==comparable(original))
 useCmsDraftGuard(dirty,busy)

 useEffect(()=>{
  const timer=setTimeout(()=>{setQuery(queryInput.trim());setOffset(0)},260)
  return()=>clearTimeout(timer)
 },[queryInput])

 useEffect(()=>{
  const controller=new AbortController()
  const requestId=++requestRef.current
  setLoading(true);setError('')
  const params=new URLSearchParams({offset:String(offset)})
  if(query)params.set('q',query)
  if(status!=='all')params.set('status',status)
  api(base+'?'+params,'GET',undefined,controller.signal)
   .then(data=>{if(!controller.signal.aborted&&requestId===requestRef.current){setRows(data.results||[]);setMore(Boolean(data.hasMore));setEmailEnabled(Boolean(data.emailEnabled))}})
   .catch(e=>{if(!controller.signal.aborted&&requestId===requestRef.current)setError(e.message)})
   .finally(()=>{if(!controller.signal.aborted&&requestId===requestRef.current)setLoading(false)})
  return()=>controller.abort()
 },[base,offset,version,query,status])

 useEffect(()=>{
  const classes='cms-proposal-printing'
  if(preview)document.body.classList.add(classes)
  else document.body.classList.remove(classes)
  return()=>document.body.classList.remove(classes)
 },[preview])

 useEffect(()=>{
  if(!preview)return
  const trigger=previewTriggerRef.current
  previewCloseRef.current?.focus({preventScroll:true})
  return()=>trigger?.focus({preventScroll:true})
 },[preview])

 useEffect(()=>{
  if(sendOpen)sendEmailRef.current?.focus()
 },[sendOpen])

 useEffect(()=>{
  if(!preview&&!sendOpen)return
  const onKey=event=>{
   if(preview&&event.key==='Tab'){
    event.preventDefault()
    const next=document.activeElement===previewCloseRef.current?previewPrintRef:previewCloseRef
    next.current?.focus()
    return
   }
   if(event.key!=='Escape')return
   if(sendOpen&&!sendBusy)setSendOpen(false)
   else if(preview)setPreview(false)
  }
  window.addEventListener('keydown',onKey)
  return()=>window.removeEventListener('keydown',onKey)
 },[preview,sendOpen,sendBusy])

 const open=item=>{
  const next=item?editRow(item):blank()
  setDraft(next);setOriginal(next);setError('');setNotice('');setShowErrors(false);setRemove(false);setPreview(false);setSendOpen(false)
 }
 const close=()=>{
  if(dirty&&!window.confirm('Descartar as alterações não salvas desta proposta?'))return
  setDraft(null);setOriginal(null);setRemove(false);setPreview(false);setSendOpen(false);setVersion(value=>value+1)
 }
 const patch=(key,value)=>setDraft(old=>({...old,[key]:value}))
 const changeLine=(index,key,value)=>setDraft(old=>({...old,items:old.items.map((entry,position)=>position===index?{...entry,[key]:value}:entry)}))
 const removeLine=index=>setDraft(old=>({...old,items:old.items.filter((_,position)=>position!==index)}))
 const addLine=()=>setDraft(old=>({...old,items:[...old.items,line()]}))

 const items=draft?.items.map(entry=>({description:entry.description,quantity:Number(entry.quantity),unitCents:cents(entry.unit)}))||[]
 const subtotal=items.reduce((sum,entry)=>sum+(Number.isSafeInteger(entry.quantity)&&Number.isSafeInteger(entry.unitCents)?entry.quantity*entry.unitCents:0),0)
 const discount=draft?cents(draft.discount):0
 const total=subtotal-discount
 const itemError=entry=>!entry.description.trim()||!Number.isSafeInteger(entry.quantity)||entry.quantity<1||entry.quantity>10000||!Number.isSafeInteger(entry.unitCents)||entry.unitCents<0
 const valid=Boolean(draft?.title.trim())&&items.length>0&&items.every(entry=>!itemError(entry))&&Number.isSafeInteger(discount)&&discount>=0&&Number.isSafeInteger(subtotal)&&subtotal<=100000000000&&total>=0
 const titleError=Boolean(showErrors&&draft&&!draft.title.trim())
 const discountError=Boolean(showErrors&&draft&&(!Number.isSafeInteger(discount)||discount<0||total<0))

 const validate=()=>{
  if(valid)return true
  setShowErrors(true)
  setError('Revise os campos destacados antes de salvar a proposta.')
  return false
 }

 const save=async event=>{
  event?.preventDefault()
  if(!canEdit||busy||!validate())return
  setBusy(true);setError('');setNotice('')
  try{
   const data={title:draft.title,recipient:draft.recipient,status:draft.status,validUntil:draft.validUntil||null,items,discountCents:discount,notes:draft.notes}
   const saved=await api(draft.id?base+draft.id+'/':base,draft.id?'PUT':'POST',data)
   const next=editRow(saved)
   setDraft(next);setOriginal(next);setShowErrors(false)
   setNotice(draft.id?'Alterações salvas.':'Proposta criada. Você já pode gerar a prévia e enviar.')
   setVersion(value=>value+1)
  }catch(e){setError(e.message)}
  finally{setBusy(false)}
 }

 const erase=async()=>{
  if(!canEdit||busy||!draft?.id)return
  setBusy(true);setError('')
  try{
   await api(base+draft.id+'/','DELETE')
   setDraft(null);setOriginal(null);setRemove(false);setVersion(value=>value+1)
   setNotice('Proposta excluída.')
  }catch(e){setError(e.message)}
  finally{setBusy(false)}
 }

 const openPreview=()=>{
  if(!validate())return
  setPreview(true)
 }

 const attemptStorageKey=`cms:proposal-send:${site.id}:${draft?.id}`
 const openSend=()=>{
  if(!canEdit||!draft?.id||dirty||!validate())return
  let attempt=pendingAttempt.current?.storageKey===attemptStorageKey?pendingAttempt.current:null
  try{
   attempt=JSON.parse(sessionStorage.getItem(attemptStorageKey))||attempt
  }catch{}
  pendingAttempt.current=attempt
  const last=draft.deliveries?.[0]
  setSendEmail(attempt?.recipient||last?.recipient||'')
  setUncertainRecipient(last?.status==='uncertain'?last.recipient:'')
  setSendLocked(Boolean(attempt))
  setSendError('')
  setSendOpen(true)
 }

 const send=async event=>{
  event?.preventDefault()
  if(!canEdit||sendBusy||!draft?.id||sendEmail.trim().toLowerCase()===uncertainRecipient.toLowerCase())return
  if(!emailValid(sendEmail)){setSendError('Informe um e-mail válido para o destinatário.');return}
  const attempt=pendingAttempt.current||{storageKey:attemptStorageKey,recipient:sendEmail.trim(),idempotencyKey:newKey()}
  pendingAttempt.current=attempt
  rememberAttempt(attemptStorageKey,attempt)
  setSendLocked(true)
  setSendBusy(true);setSendError('')
  try{
   const {recipient,idempotencyKey}=attempt
   const result=await api(base+draft.id+'/send/','POST',{recipient,idempotencyKey})
   pendingAttempt.current=null
   rememberAttempt(attemptStorageKey,null)
   const next=editRow(result.proposal)
   setDraft(next);setOriginal(next);setShowErrors(false);setSendOpen(false)
   setNotice(result.duplicate?`Este envio já estava registrado para ${result.delivery.recipient}; nada foi reenviado.`:`Proposta enviada para ${result.delivery.recipient}.`)
   setVersion(value=>value+1)
  }catch(e){
   setSendError(e.code?e.message:'Não foi possível obter a confirmação. Tente novamente para consultar a mesma tentativa.')
   if(e.payload?.delivery)setDraft(old=>old?{...old,deliveries:[e.payload.delivery,...old.deliveries.filter(entry=>entry.id!==e.payload.delivery.id)]}:old)
   if(e.code==='delivery_uncertain'){
    setUncertainRecipient(e.payload.delivery.recipient)
    pendingAttempt.current=null
    rememberAttempt(attemptStorageKey,null)
    setSendLocked(false)
   }
  }
  finally{setSendBusy(false)}
 }

 const clearFilters=()=>{setQueryInput('');setQuery('');setStatus('all');setOffset(0)}

 const filterControls=<div className="cms-prop-toolbar">
  <label className="cms-prop-search">
   <span className="cms-prop-sr">Buscar propostas</span>
   <Icon name="file" size={16}/>
   <input value={queryInput} onChange={event=>setQueryInput(event.target.value)} placeholder="Buscar por título ou destinatário" autoComplete="off"/>
   {queryInput&&<button type="button" aria-label="Limpar busca" onClick={()=>setQueryInput('')}><Icon name="close" size={14}/></button>}
  </label>
  <div className="cms-prop-filter-row">
   <span className="cms-prop-filter-label">Situação</span>
   <div className="cms-prop-chips" role="group" aria-label="Filtrar por situação">
    <button type="button" aria-pressed={status==='all'} onClick={()=>{setStatus('all');setOffset(0)}}>Todas</button>
    {statusOrder.map(value=><button type="button" key={value} aria-pressed={status===value} onClick={()=>{setStatus(value);setOffset(0)}}>{labels[value]}</button>)}
   </div>
  </div>
 </div>

 if(!draft)return <section className="cms-workspace-modules cms-proposals">
  <header className="cms-prop-heading">
   <div className="cms-prop-heading-copy">
    <p className="cms-eyebrow">GESTÃO · COMERCIAL</p>
    <h1>Propostas e <span>orçamentos.</span></h1>
    <p>Organize valores, condições e validade em um documento claro. A prévia pode ser impressa ou salva em PDF; o envio por e-mail registra cada tentativa sem duplicar entregas.</p>
   </div>
   <div className="cms-prop-heading-actions">
    <span className="cms-prop-badge"><span/> {rows.length} {rows.length===1?'proposta':'propostas'}{more?' nesta página':''}</span>
    {canEdit&&<button type="button" className="cms-primary-button" onClick={()=>open(null)}><Icon name="plus" size={15}/> Nova proposta</button>}
   </div>
  </header>

  {notice&&<div className="cms-prop-notice" role="status"><span className="cms-prop-notice-icon"><Icon name="check" size={14}/></span><span>{notice}</span><button type="button" aria-label="Fechar aviso" onClick={()=>setNotice('')}><Icon name="close" size={13}/></button></div>}
  {error&&<div className="cms-prop-alert" role="alert"><Icon name="alert" size={16}/><span>{error}</span><button type="button" aria-label="Fechar erro" onClick={()=>setError('')}><Icon name="close" size={14}/></button></div>}

  <section className="cms-prop-library" aria-labelledby="cms-prop-library-title">
   <div className="cms-prop-library-head">
    <div><h2 id="cms-prop-library-title">Suas propostas</h2><p>Revise rascunhos, acompanhe o status e consulte o histórico de envios.</p></div>
    {(query||status!=='all')&&<button type="button" className="cms-prop-clear" onClick={clearFilters}><Icon name="refresh" size={13}/> Limpar filtros</button>}
   </div>
   {filterControls}

   {loading&&!rows.length?<div className="cms-prop-skeleton" role="status"><span className="cms-prop-sr">Carregando propostas</span>{[0,1,2,3].map(value=><span key={value}/>)}</div>
    :error&&!rows.length?<div className="cms-prop-empty cms-prop-empty-error"><span className="cms-prop-empty-icon"><Icon name="alert" size={23}/></span><h2>Não foi possível carregar as propostas</h2><p>{error}</p><button type="button" className="cms-primary-button" onClick={()=>setVersion(value=>value+1)}><Icon name="refresh" size={15}/> Tentar novamente</button></div>
    :!rows.length?<div className="cms-prop-empty"><span className="cms-prop-empty-icon"><Icon name={query||status!=='all'?'empty':'file'} size={24}/></span><h2>{query||status!=='all'?'Nenhuma proposta corresponde aos filtros':'Seu primeiro orçamento começa aqui'}</h2><p>{query||status!=='all'?'Ajuste a busca ou limpe os filtros para ver todas as propostas deste site.':'Reúna itens, quantidades e condições em uma proposta pronta para revisar, imprimir e enviar.'}</p>{query||status!=='all'?<button type="button" className="cms-primary-button" onClick={clearFilters}>Limpar filtros</button>:canEdit?<button type="button" className="cms-primary-button" onClick={()=>open(null)}><Icon name="plus" size={15}/> Criar primeira proposta</button>:<p className="cms-prop-muted">Você tem acesso somente para leitura.</p>}</div>
    :<div className="cms-prop-grid">{rows.map(row=><button type="button" key={row.id} className="cms-prop-card" onClick={()=>open(row)} aria-label={`Abrir ${row.title}`}>
     <span className="cms-prop-card-top"><StatusChip status={row.status}/><span className="cms-prop-card-id">#{row.id}</span></span>
     <span className="cms-prop-card-copy"><strong>{row.title}</strong><small>{row.recipient||'Sem destinatário'}</small></span>
     <span className="cms-prop-card-meta"><span>{row.items.length} {row.items.length===1?'item':'itens'}</span><span>{dateLabel(row.validUntil)}</span></span>
     {row.deliveries?.length>0&&<span className="cms-prop-card-delivery"><DeliveryIcon status={row.deliveries[0].status}/><span>{deliveryLabels[row.deliveries[0].status]} para {row.deliveries[0].recipient}</span></span>}
     <span className="cms-prop-card-foot"><span className="cms-prop-card-total">{money(row.totalCents)}</span><span className="cms-prop-card-open">Abrir <Icon name="arrow" size={14}/></span></span>
    </button>)}</div>}

   <div className="cms-prop-pagination">
    <button type="button" disabled={!offset||loading} onClick={()=>setOffset(value=>Math.max(0,value-30))}><Icon name="back" size={14}/> Anterior</button>
    <span>{offset+1}–{offset+rows.length}</span>
    <button type="button" disabled={!more||loading} onClick={()=>setOffset(value=>value+30)}>Próxima <Icon name="arrow" size={14}/></button>
   </div>
  </section>
 </section>

 const deliveryHistory=draft.deliveries||[]
 const lastDelivery=deliveryHistory[0]
 const sendHint=!draft.id?'Salve a proposta para habilitar a prévia e o envio.':dirty?'Salve as alterações antes de enviar.':!emailEnabled?'Envio por e-mail desativado neste ambiente. Use a prévia para salvar em PDF.':'O envio é imediato e fica registrado no histórico abaixo.'

 return <section className="cms-workspace-modules cms-proposals">
  <div className="cms-prop-editor">
   <div className="cms-prop-toolbar cms-prop-editor-toolbar">
    <button type="button" className="cms-prop-back" onClick={close} disabled={busy}><Icon name="back" size={15}/> Propostas</button>
    <div className="cms-prop-toolbar-status">
     <span className={'cms-prop-save-state'+(busy?' is-busy':dirty?' is-dirty':' is-saved')}><span className="cms-prop-save-dot"/>{busy?'Salvando…':dirty?'Alterações não salvas':draft.id?'Tudo salvo':'Nova proposta'}</span>
     {!canEdit&&<span className="cms-prop-readonly">Somente leitura</span>}
     {!emailEnabled&&<span className="cms-prop-readonly">Envio desativado</span>}
    </div>
    <div className="cms-prop-toolbar-actions">
     <button type="button" className="cms-prop-secondary" ref={previewTriggerRef} onClick={openPreview} disabled={busy}><Icon name="eye" size={15}/> Prévia</button>
     {canEdit&&<button type="button" className="cms-primary-button" onClick={save} disabled={busy}><Icon name="check" size={15}/> {draft.id?'Salvar alterações':'Criar proposta'}</button>}
    </div>
   </div>

   {notice&&<div className="cms-prop-notice" role="status"><span className="cms-prop-notice-icon"><Icon name="check" size={14}/></span><span>{notice}</span><button type="button" aria-label="Fechar aviso" onClick={()=>setNotice('')}><Icon name="close" size={13}/></button></div>}
   {error&&<div className="cms-prop-alert" role="alert"><Icon name="alert" size={16}/><span>{error}</span><button type="button" aria-label="Fechar erro" onClick={()=>setError('')}><Icon name="close" size={14}/></button></div>}

   <section className="cms-prop-document">
    <header className="cms-prop-document-head">
     <div className="cms-prop-document-copy">
      <p className="cms-eyebrow">PROPOSTA COMERCIAL</p>
      <h1>{draft.title.trim()||'Nova proposta'}</h1>
      <p>{draft.recipient.trim()?`Para ${draft.recipient.trim()}`:site.name} · {draft.validUntil?`válida até ${dateLabel(draft.validUntil)}`:'sem prazo definido'}</p>
     </div>
     <div className="cms-prop-document-side">
      <StatusChip status={draft.status}/>
      <span className="cms-prop-document-total">{valid?money(total):'—'}</span>
      <small>{items.length} {items.length===1?'item':'itens'} · {lastDelivery?`${deliveryLabels[lastDelivery.status].toLowerCase()} ${dateTime(lastDelivery.createdAt)}`:'sem envios'}</small>
     </div>
    </header>

    <div className="cms-prop-editor-grid">
     <div className="cms-prop-main">
      <div className="cms-prop-fields">
       <label className="cms-prop-field cms-prop-field-wide">
        <span className="cms-prop-label-row"><strong>Título da proposta</strong><span className="cms-prop-counter">{draft.title.length}/160</span></span>
        <input id="cms-proposal-title" value={draft.title} maxLength={160} disabled={!canEdit||busy} placeholder="Ex.: Identidade visual completa" aria-invalid={titleError?true:undefined} onChange={event=>patch('title',event.target.value)}/>
        {titleError&&<span className="cms-prop-field-error" id="cms-proposal-title-error">Informe um título para a proposta.</span>}
       </label>
       <label className="cms-prop-field">
        <span className="cms-prop-label-row"><strong>Destinatário</strong><span className="cms-prop-counter">Nome ou empresa</span></span>
        <input value={draft.recipient} maxLength={160} disabled={!canEdit||busy} placeholder="Ex.: Marina Costa" onChange={event=>patch('recipient',event.target.value)}/>
       </label>
       <label className="cms-prop-field">
        <span className="cms-prop-label-row"><strong>Válida até</strong><span className="cms-prop-counter">Opcional</span></span>
        <input type="date" value={draft.validUntil} disabled={!canEdit||busy} onChange={event=>patch('validUntil',event.target.value)}/>
       </label>
      </div>

      <div className="cms-prop-field cms-prop-status-field">
       <span className="cms-prop-label-row"><strong>Situação</strong><span className="cms-prop-counter">Registro manual; envios marcam rascunhos como enviados</span></span>
       <div className="cms-prop-statuses" role="group" aria-label="Situação da proposta">
        {statusOrder.map(value=><button type="button" key={value} aria-pressed={draft.status===value} disabled={!canEdit||busy} onClick={()=>patch('status',value)}><StatusChip status={value}/>{value==='accepted'&&<Icon name="check" size={13}/>}</button>)}
       </div>
      </div>

      <section className="cms-prop-items" aria-labelledby="cms-prop-items-title">
       <div className="cms-prop-items-head"><div><h2 id="cms-prop-items-title">Itens e serviços</h2><p>Descreva o que está incluído, a quantidade e o valor unitário.</p></div><span className="cms-prop-count-pill">{draft.items.length}/50</span></div>
       {draft.items.map((entry,index)=>{
        const parsed=items[index]||{}
        const problems=itemError(parsed)
        return <article className={'cms-prop-item'+(showErrors&&problems?' is-invalid':'')} key={index}>
         <div className="cms-prop-item-top">
          <span className="cms-prop-item-index" aria-hidden="true">{String(index+1).padStart(2,'0')}</span>
          <span className="cms-prop-item-line-total">{Number.isSafeInteger(parsed.quantity)&&Number.isSafeInteger(parsed.unitCents)?money(parsed.quantity*parsed.unitCents):'—'}</span>
          {canEdit&&<button type="button" className="cms-prop-item-remove" aria-label={`Remover item ${index+1}`} title="Remover item" disabled={busy||draft.items.length===1} onClick={()=>removeLine(index)}><Icon name="trash" size={14}/></button>}
         </div>
         <label className="cms-prop-field">
          <span className="cms-prop-label-row"><strong>Descrição</strong><span className="cms-prop-counter">{entry.description.length}/300</span></span>
          <input value={entry.description} maxLength={300} disabled={!canEdit||busy} placeholder="Ex.: Logotipo principal e manual de uso" aria-invalid={showErrors&&!entry.description.trim()?true:undefined} onChange={event=>changeLine(index,'description',event.target.value)}/>
          {showErrors&&!entry.description.trim()&&<span className="cms-prop-field-error">Descreva este item.</span>}
         </label>
         <div className="cms-prop-item-grid">
          <label className="cms-prop-field">
           <span className="cms-prop-label">Quantidade</span>
           <input type="number" min="1" max="10000" step="1" inputMode="numeric" value={entry.quantity} disabled={!canEdit||busy} aria-invalid={showErrors&&(!Number.isSafeInteger(parsed.quantity)||parsed.quantity<1||parsed.quantity>10000)?true:undefined} onChange={event=>changeLine(index,'quantity',event.target.value)}/>
           {showErrors&&(!Number.isSafeInteger(parsed.quantity)||parsed.quantity<1||parsed.quantity>10000)&&<span className="cms-prop-field-error">Use de 1 a 10.000.</span>}
          </label>
          <label className="cms-prop-field">
           <span className="cms-prop-label">Valor unitário (R$)</span>
           <div className="cms-prop-input-affix"><span>R$</span><input inputMode="decimal" value={entry.unit} disabled={!canEdit||busy} aria-invalid={showErrors&&(!Number.isSafeInteger(parsed.unitCents)||parsed.unitCents<0)?true:undefined} onChange={event=>changeLine(index,'unit',event.target.value)}/></div>
           {showErrors&&(!Number.isSafeInteger(parsed.unitCents)||parsed.unitCents<0)&&<span className="cms-prop-field-error">Use um valor como 150,00.</span>}
          </label>
         </div>
        </article>
       })}
       {canEdit&&<button type="button" className="cms-prop-add-item" disabled={busy||draft.items.length>=50} onClick={addLine}><Icon name="plus" size={15}/> Adicionar item</button>}
      </section>

      <label className="cms-prop-field cms-prop-notes">
       <span className="cms-prop-label-row"><strong>Condições e observações</strong><span className="cms-prop-counter">{draft.notes.length}/4000</span></span>
       <textarea rows={5} value={draft.notes} maxLength={4000} disabled={!canEdit||busy} placeholder="Prazo de entrega, formas de pagamento, rodadas de ajuste ou outras condições." onChange={event=>patch('notes',event.target.value)}/>
      </label>
     </div>

     <aside className="cms-prop-aside">
      <section className="cms-prop-summary" aria-labelledby="cms-prop-summary-title">
       <div className="cms-prop-summary-head"><p className="cms-eyebrow">VALORES</p><h2 id="cms-prop-summary-title">Resumo</h2></div>
       <div className="cms-prop-summary-row"><span>Subtotal</span><strong>{valid||Number.isSafeInteger(subtotal)?money(subtotal):'—'}</strong></div>
       <label className="cms-prop-field cms-prop-discount">
        <span className="cms-prop-label">Desconto (R$)</span>
        <div className="cms-prop-input-affix"><span>−</span><input inputMode="decimal" value={draft.discount} disabled={!canEdit||busy} aria-invalid={discountError?true:undefined} onChange={event=>patch('discount',event.target.value)}/></div>
        {discountError&&<span className="cms-prop-field-error">O desconto deve caber no subtotal.</span>}
       </label>
       <div className="cms-prop-summary-total"><span>Total</span><strong>{valid?money(total):'Confira os valores'}</strong></div>
       {canEdit&&<div className="cms-prop-actions">
        <button type="button" className="cms-prop-secondary" onClick={openSend} disabled={busy||!draft.id||dirty||!emailEnabled} title={sendHint}><Icon name="send" size={15}/> {lastDelivery?.status==='failed'?'Tentar envio novamente':'Enviar por e-mail'}</button>
        <small className="cms-prop-hint"><Icon name={emailEnabled?'mail':'alert'} size={13}/> {sendHint}</small>
       </div>}
      </section>

      <section className="cms-prop-history" aria-labelledby="cms-prop-history-title">
       <div className="cms-prop-history-head"><div><p className="cms-eyebrow">ENTREGAS</p><h2 id="cms-prop-history-title">Histórico de envios</h2></div><span className="cms-prop-count-pill">{deliveryHistory.length}</span></div>
       {deliveryHistory.length?<ul className="cms-prop-history-list">{deliveryHistory.map(entry=><li key={entry.id} className={'is-'+(entry.status||'failed')}>
        <span className="cms-prop-history-icon"><DeliveryIcon status={entry.status}/></span>
        <span className="cms-prop-history-copy"><strong>{entry.recipient}</strong><small>{dateTime(entry.createdAt)} · {deliveryLabels[entry.status]||entry.status}</small>{entry.error&&<small className="cms-prop-history-error">{entry.error}</small>}</span>
       </li>)}</ul>:<p className="cms-prop-history-empty">Nenhum envio registrado. A primeira tentativa aparece aqui, inclusive em caso de falha.</p>}
       <p className="cms-prop-history-note">Cada tentativa usa uma chave de segurança: repetir a mesma falha não cria uma segunda entrega.</p>
      </section>

      {canEdit&&draft.id&&<section className="cms-prop-danger" aria-labelledby="cms-prop-danger-title">
       <div><strong id="cms-prop-danger-title">Excluir esta proposta</strong><p>O histórico de envios também é removido. Esta ação não afeta obras, catálogo ou clientes.</p></div>
       {remove?<div className="cms-prop-confirm"><span>Excluir definitivamente?</span><button type="button" className="cms-prop-danger-button" onClick={erase} disabled={busy}>Confirmar exclusão</button><button type="button" className="cms-prop-secondary" onClick={()=>setRemove(false)} disabled={busy}>Cancelar</button></div>:<button type="button" className="cms-prop-danger-button" onClick={()=>setRemove(true)} disabled={busy}><Icon name="trash" size={14}/> Excluir</button>}
      </section>}
     </aside>
    </div>
   </section>
  </div>

   {preview&&valid&&createPortal(<div className="cms-proposals cms-prop-preview" role="dialog" aria-modal="true" aria-labelledby="cms-prop-preview-title">
   <div className="cms-prop-preview-bar">
    <div><p className="cms-eyebrow">PRÉVIA PARA CLIENTE</p><strong>Confira o documento antes de imprimir ou enviar.</strong></div>
    <div className="cms-prop-preview-actions">
      <button type="button" className="cms-prop-secondary" ref={previewPrintRef} onClick={()=>window.print()}><Icon name="print" size={15}/> Imprimir / salvar em PDF</button>
     <button type="button" className="cms-primary-button" ref={previewCloseRef} onClick={()=>setPreview(false)}><Icon name="close" size={15}/> Fechar prévia</button>
    </div>
   </div>
   <article className="cms-prop-sheet" aria-label="Proposta pronta para o cliente">
    <header className="cms-prop-sheet-head">
     <div><p className="cms-prop-sheet-brand">{site.name}</p><p className="cms-prop-sheet-kicker">Proposta comercial</p></div>
     <div className="cms-prop-sheet-meta"><span>{new Date().toLocaleDateString('pt-BR')}</span>{draft.validUntil&&<span>Válida até {dateLabel(draft.validUntil)}</span>}</div>
    </header>
    <h1 id="cms-prop-preview-title">{draft.title.trim()||'Proposta'}</h1>
    <p className="cms-prop-sheet-recipient">{draft.recipient.trim()?`Para ${draft.recipient.trim()}`:'Proposta preparada para o cliente'}</p>
    <table className="cms-prop-sheet-table">
     <thead><tr><th>Item</th><th>Qtd.</th><th>Unitário</th><th>Total</th></tr></thead>
     <tbody>{items.map((entry,index)=><tr key={index}><td>{entry.description}</td><td>{entry.quantity}</td><td>{money(entry.unitCents)}</td><td>{money(entry.quantity*entry.unitCents)}</td></tr>)}</tbody>
    </table>
    <div className="cms-prop-sheet-totals">
     <p><span>Subtotal</span><strong>{money(subtotal)}</strong></p>
     {discount>0&&<p><span>Desconto</span><strong>− {money(discount)}</strong></p>}
     <p className="cms-prop-sheet-total"><span>Total</span><strong>{money(total)}</strong></p>
    </div>
    {draft.notes.trim()&&<section className="cms-prop-sheet-notes"><h2>Condições e observações</h2><p>{draft.notes}</p></section>}
    <footer className="cms-prop-sheet-foot"><span>{site.name}</span><span>Proposta gerada pelo painel do estúdio · {new Date().toLocaleDateString('pt-BR')}</span></footer>
   </article>
   </div>,document.body)}

  {sendOpen&&<div className="cms-prop-modal" role="dialog" aria-modal="true" aria-labelledby="cms-prop-send-title">
   <form className="cms-prop-modal-card" onSubmit={send}>
    <div className="cms-prop-modal-head"><div><p className="cms-eyebrow">ENVIO CONFIRMADO</p><h2 id="cms-prop-send-title">Enviar proposta por e-mail</h2></div><button type="button" aria-label="Fechar envio" onClick={()=>setSendOpen(false)} disabled={sendBusy}><Icon name="close" size={16}/></button></div>
    <div className="cms-prop-send-summary"><span><small>Proposta</small><strong>{draft.title.trim()||'Sem título'}</strong></span><span><small>Cliente</small><strong>{draft.recipient.trim()||'Sem destinatário'}</strong></span><span><small>Total</small><strong>{money(total)}</strong></span></div>
    <label className="cms-prop-field">
     <span className="cms-prop-label-row"><strong>E-mail do destinatário</strong><span className="cms-prop-counter">Explícito e conferido por você</span></span>
      <input ref={sendEmailRef} type="email" value={sendEmail} maxLength={254} readOnly={sendLocked} disabled={sendBusy||!emailEnabled} placeholder="cliente@dominio.com" onChange={event=>{setSendEmail(event.target.value);setSendError('')}} autoComplete="email"/>
    </label>
    {!emailEnabled?<div className="cms-prop-warning"><Icon name="alert" size={16}/><span>O envio por e-mail está desativado neste ambiente. Nenhuma mensagem será enviada. Use a prévia para imprimir ou salvar em PDF.</span></div>:<div className="cms-prop-send-note"><Icon name="mail" size={15}/><span>O envio é imediato para o endereço acima. O histórico registra sucesso ou falha e permite tentar novamente sem duplicar uma entrega concluída.</span></div>}
    {sendError&&<div className="cms-prop-alert" role="alert"><Icon name="alert" size={16}/><span>{sendError}</span></div>}
    <div className="cms-prop-modal-actions">
     <button type="button" className="cms-prop-secondary" onClick={()=>setSendOpen(false)} disabled={sendBusy}>Cancelar</button>
      <button type="submit" className="cms-primary-button" disabled={sendBusy||!emailEnabled||!emailValid(sendEmail)||sendEmail.trim().toLowerCase()===uncertainRecipient.toLowerCase()}><Icon name="send" size={15}/> {sendBusy?'Enviando…':sendLocked?'Tentar novamente':'Enviar proposta'}</button>
    </div>
    <p className="cms-prop-modal-foot">Ao enviar, o rascunho passa para “Enviada”. O status pode ser ajustado manualmente depois.</p>
   </form>
  </div>}
 </section>
}
