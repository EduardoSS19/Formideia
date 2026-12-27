import {useEffect,useRef,useState} from 'react'
import {useCmsDraftGuard} from './useCmsDraftGuard.js'
import './CmsFormBuilder.css'

const KINDS={
 text:{label:'Texto curto',description:'Uma linha para nome, título ou resposta objetiva.'},
 textarea:{label:'Texto longo',description:'Um espaço amplo para relatos e observações.'},
 email:{label:'E-mail',description:'Contato validado no formato de e-mail.'},
 select:{label:'Múltipla escolha',description:'Uma opção entre alternativas definidas.'},
 checkbox:{label:'Confirmação',description:'Um aceite ou confirmação simples.'},
}
const KIND_ORDER=['text','textarea','email','select','checkbox']
const MAX_FIELDS=40
const MAX_OPTIONS=20
let counter=0
function nextKey(){return 'f_'+Date.now().toString(36)+'_'+(++counter).toString(36)}
function newField(kind='text'){
 return {key:nextKey(),label:'',kind,required:false,options:kind==='select'?['Opção 1','Opção 2']:[]}
}
function blank(){return {title:'',introduction:'',fields:[newField()],isPublished:false,recipients:[],publicId:'',submissionCount:0}}
function duplicateField(field){
 const label=field.label.trim()?`${field.label.trim()} (cópia)`.slice(0,160):''
 return {key:nextKey(),label,kind:field.kind,required:field.required,options:[...field.options]}
}
function prepareField(field){
 return {key:field.key,label:field.label.trim(),kind:field.kind,required:Boolean(field.required),options:field.kind==='select'?field.options.map(option=>option.trim()).filter(Boolean):[]}
}
function fieldProblem(field){
 if(!field.label.trim())return 'Escreva o texto da pergunta.'
 if(field.kind==='select'){
  const options=field.options.map(option=>option.trim()).filter(Boolean)
  if(options.length<2)return 'Inclua pelo menos duas opções.'
  if(options.length>MAX_OPTIONS)return `Use no máximo ${MAX_OPTIONS} opções.`
  if(options.some(option=>option.length>120))return 'Cada opção pode ter até 120 caracteres.'
  if(new Set(options).size!==options.length)return 'As opções precisam ser diferentes entre si.'
 }
 return ''
}
function kindSummary(field){
 const kind=KINDS[field.kind]?.label||'Pergunta'
 const options=field.options.map(option=>option.trim()).filter(Boolean)
 return kind+(field.kind==='select'?` · ${options.length} ${options.length===1?'opção':'opções'}`:'')
}
function uniqueKinds(fields){
 return KIND_ORDER.filter(kind=>fields.some(field=>field.kind===kind))
}

const submissionDate = new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short'})
function formatSubmissionDate(value){const date=new Date(value);return Number.isNaN(date.getTime())?'Data indisponível':submissionDate.format(date)}
function submissionSummary(entry){
 const text=(entry.fields||[]).find(field=>field.kind==='text'&&field.value)||(entry.fields||[]).find(field=>field.kind==='textarea'&&field.value)||(entry.fields||[]).find(field=>field.kind==='email'&&field.value)
 return text?.value||'Resposta registrada'
}
function publicLink(publicId){return publicId?`${window.location.origin}/f/${publicId}/`:''}

async function api(url,method='GET',data,signal){
 const csrf=decodeURIComponent(document.cookie.split('; ').find(value=>value.startsWith('csrftoken='))?.slice(10)||'')
 const response=await fetch(url,{method,credentials:'same-origin',cache:'no-store',signal,headers:{Accept:'application/json',...(method==='GET'?{}:{'Content-Type':'application/json','X-CSRFToken':csrf})},...(data?{body:JSON.stringify(data)}:{})})
 if(!response.ok){
  let code=''
  try{code=(await response.json())?.error||''}catch{}
  if(code==='unverified_recipient')throw Error('Use um e-mail de integrante da conta ou de um domínio verificado deste site.')
  if(code==='invalid_recipients')throw Error('Confira os destinatários: até três e-mails válidos.')
  throw Error('Não foi possível concluir. Confira os dados e suas permissões.')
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
  copy:<><rect x="8" y="8" width="11" height="11" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></>,
  trash:<><path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 11v5M14 11v5"/></>,
  up:<><path d="m6 14 6-6 6 6"/></>,
  down:<><path d="m6 10 6 6 6-6"/></>,
  grip:<><circle cx="9" cy="7" r="1.2" fill="currentColor"/><circle cx="15" cy="7" r="1.2" fill="currentColor"/><circle cx="9" cy="12" r="1.2" fill="currentColor"/><circle cx="15" cy="12" r="1.2" fill="currentColor"/><circle cx="9" cy="17" r="1.2" fill="currentColor"/><circle cx="15" cy="17" r="1.2" fill="currentColor"/></>,
  arrow:<><path d="M5 12h14M13 6l6 6-6 6"/></>,
  layers:<><path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5"/><path d="m3 16 9 5 9-5"/></>,
  alert:<><path d="M12 8v5M12 17h.01"/><path d="M10.3 3.9 2.4 18a2 2 0 0 0 1.8 3h15.6a2 2 0 0 0 1.8-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/></>,
  empty:<><path d="M7 3h7l4 4v14H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z"/><path d="M14 3v5h5M9 13h6M9 17h4"/></>,
  spark:<><path d="m12 3 1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7L12 3Z"/></>,
  render:<><rect x="3" y="4" width="18" height="14" rx="2"/><path d="M8 21h8M12 18v3"/></>,
  mobile:<><rect x="7" y="2.5" width="10" height="19" rx="2.2"/><path d="M11 18.5h2"/></>,
  link:<><path d="M10 13a5 5 0 0 0 7.5.5l2-2a5 5 0 0 0-7-7l-1.1 1.1"/><path d="M14 11a5 5 0 0 0-7.5-.5l-2 2a5 5 0 0 0 7 7l1.1-1.1"/></>,
  mail:<><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/></>,
  inbox:<><path d="M4 13h4l1.5 3h5L16 13h4"/><path d="M5.5 5h13l2 8v5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-5l2-8Z"/></>,
  refresh:<><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></>,
 }
 return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>
}

function TypeGlyph({kind,size=20}){
 if(kind==='textarea')return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><path d="M4 6h16M4 11h13M4 16h16M4 20h9"/></svg>
 if(kind==='email')return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/></svg>
 if(kind==='select')return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><circle cx="5" cy="7" r="1.3" fill="currentColor"/><circle cx="5" cy="12" r="1.3"/><circle cx="5" cy="17" r="1.3"/><path d="M10 7h10M10 12h10M10 17h7"/></svg>
 if(kind==='checkbox')return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8 12 2.6 2.7L16.5 9"/></svg>
 return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><path d="M5 6V4h14v2M12 4v15M8.5 19h7"/></svg>
}

export function CmsFormBuilder({site,canEdit}){
 const base='/api/cms/sites/'+encodeURIComponent(site.id)+'/forms/'
 const [rows,setRows]=useState([]),[offset,setOffset]=useState(0),[more,setMore]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState(''),[version,setVersion]=useState(0)
 const [draft,setDraft]=useState(null),[original,setOriginal]=useState(null),[selectedKey,setSelectedKey]=useState(''),[removeKey,setRemoveKey]=useState(''),[showErrors,setShowErrors]=useState(false)
 const [busy,setBusy]=useState(false),[preview,setPreview]=useState(false),[previewDevice,setPreviewDevice]=useState('desktop'),[previewAnswers,setPreviewAnswers]=useState({}),[previewSent,setPreviewSent]=useState(false)
 const [dragIndex,setDragIndex]=useState(null),[dropIndex,setDropIndex]=useState(null),[announcement,setAnnouncement]=useState('')
 const [recipientEmail,setRecipientEmail]=useState(''),[recipientError,setRecipientError]=useState(''),[linkCopied,setLinkCopied]=useState(false)
 const [inbox,setInbox]=useState(null),[inboxError,setInboxError]=useState(''),[inboxLoading,setInboxLoading]=useState(false),[inboxMore,setInboxMore]=useState(false),[inboxVersion,setInboxVersion]=useState(0)
 const previewCloseRef=useRef(null)
 const dragIndexRef=useRef(null)
 const dirty=Boolean(draft&&JSON.stringify(draft)!==JSON.stringify(original))
 useCmsDraftGuard(dirty,busy)

 useEffect(()=>{
  const controller=new AbortController()
  setLoading(true);setError('')
  api(base+'?'+new URLSearchParams({offset}),'GET',undefined,controller.signal)
   .then(data=>{if(!controller.signal.aborted){setRows(data.results||[]);setMore(Boolean(data.hasMore))}})
   .catch(e=>{if(!controller.signal.aborted)setError(e.message)})
   .finally(()=>{if(!controller.signal.aborted)setLoading(false)})
  return()=>controller.abort()
 },[base,offset,version])

 useEffect(()=>{
  if(!preview)return undefined
  const close=event=>{if(event.key==='Escape')setPreview(false)}
  document.addEventListener('keydown',close)
  previewCloseRef.current?.focus()
  return()=>document.removeEventListener('keydown',close)
 },[preview])

 useEffect(()=>{
  if(!draft?.id)return undefined
  const controller=new AbortController()
  setInboxLoading(true);setInboxError('')
  api(base+draft.id+'/submissions/','GET',undefined,controller.signal)
   .then(data=>{if(!controller.signal.aborted){setInbox(data);setInboxMore(Boolean(data.hasMore))}})
   .catch(cause=>{if(!controller.signal.aborted)setInboxError(cause.message)})
   .finally(()=>{if(!controller.signal.aborted)setInboxLoading(false)})
  return()=>controller.abort()
 },[base,draft?.id,inboxVersion])

 const prepared=draft?draft.fields.map(prepareField):[]
 const invalidFields=draft?draft.fields.map((field,index)=>({field,index,problem:fieldProblem(field)})).filter(item=>item.problem):[]
 const valid=Boolean(draft?.title.trim())&&prepared.length>0&&prepared.length<=MAX_FIELDS&&invalidFields.length===0
 const selectedIndex=draft&&selectedKey?draft.fields.findIndex(field=>field.key===selectedKey):-1
 const selectedField=selectedIndex>=0?draft.fields[selectedIndex]:null
 const answeredCount=prepared.filter(field=>field.kind==='checkbox'?previewAnswers[field.key]===true:String(previewAnswers[field.key]||'').trim()).length
 const previewProgress=prepared.length?Math.round(answeredCount/prepared.length*100):0

 function open(item){
  const next=item
   ?{id:item.id,title:item.title,introduction:item.introduction,fields:item.fields.map(field=>({...field,options:[...field.options]})),isPublished:Boolean(item.isPublished),recipients:[...(item.recipients||[])],publicId:item.publicId||'',submissionCount:item.submissionCount||0}
   :blank()
  setDraft(next);setOriginal(next);setSelectedKey(next.fields[0]?.key||'');setRemoveKey('');setShowErrors(false);setError('');setNotice('');setPreview(false)
  setInbox(null);setInboxError('');setInboxMore(false);setRecipientEmail('');setRecipientError('');setLinkCopied(false)
 }
 function close(message=''){
  setDraft(null);setOriginal(null);setSelectedKey('');setRemoveKey('');setShowErrors(false);setPreview(false);setRecipientEmail('');setRecipientError('');setLinkCopied(false)
  setVersion(value=>value+1)
  if(message)setNotice(message)
 }
 function back(){if(busy)return;if(!dirty||window.confirm('Descartar alterações não salvas?'))close()}
 function patch(key,value){setDraft(current=>({...current,[key]:value}))}
 function change(key,keyName,value){
  setDraft(current=>({...current,fields:current.fields.map(field=>field.key===key?{
   ...field,
   [keyName]:value,
   ...(keyName==='kind'?(value==='select'&&!field.options.length?{options:['Opção 1','Opção 2']}:value!=='select'?{options:[]}:{}):{}),
  }:field)}))
 }
 function moveTo(from,to){
  if(from===to||from<0||to<0)return
  setDraft(current=>{
   if(!current||to>=current.fields.length)return current
   const fields=[...current.fields]
   const [item]=fields.splice(from,1)
   fields.splice(to,0,item)
   return {...current,fields}
  })
  setAnnouncement(`Pergunta movida para a posição ${to+1}.`)
 }
 function addField(kind){
  if(!canEdit||busy||!draft||draft.fields.length>=MAX_FIELDS)return
  const field=newField(kind)
  setDraft(current=>({...current,fields:[...current.fields,field]}))
  setSelectedKey(field.key);setShowErrors(false);setAnnouncement(`${KINDS[kind].label} adicionada.`)
 }
 function duplicate(field){
  if(!canEdit||busy||!draft||draft.fields.length>=MAX_FIELDS)return
  const copy=duplicateField(field)
  setDraft(current=>{
   const index=current.fields.findIndex(item=>item.key===field.key)
   const fields=[...current.fields]
   fields.splice(index+1,0,copy)
   return {...current,fields}
  })
  setSelectedKey(copy.key);setAnnouncement('Pergunta duplicada.')
 }
 function eraseField(key){
  if(!canEdit||busy||!draft||draft.fields.length<=1)return
  const index=draft.fields.findIndex(field=>field.key===key)
  const nextKey=draft.fields[index+1]?.key||draft.fields[index-1]?.key||''
  setDraft(current=>({...current,fields:current.fields.filter(field=>field.key!==key)}))
  setSelectedKey(nextKey);setRemoveKey('');setAnnouncement('Pergunta removida.')
 }
 function optionChange(fieldKey,index,value){
  setDraft(current=>({...current,fields:current.fields.map(field=>field.key===fieldKey?{...field,options:field.options.map((option,position)=>position===index?value:option)}:field)}))
 }
 function addOption(fieldKey){
  setDraft(current=>({...current,fields:current.fields.map(field=>field.key===fieldKey&&field.options.length<MAX_OPTIONS?{...field,options:[...field.options,'Nova opção']}:field)}))
 }
 function removeOption(fieldKey,index){
  setDraft(current=>({...current,fields:current.fields.map(field=>field.key===fieldKey&&field.options.length>2?{...field,options:field.options.filter((_,position)=>position!==index)}:field)}))
 }
 function dragStart(event,index){
  if(!canEdit||busy)return
  dragIndexRef.current=index
  setDragIndex(index);setDropIndex(index)
  event.dataTransfer.effectAllowed='move'
  event.dataTransfer.setData('text/plain',String(index))
 }
 function dragOver(event,index){
  if(dragIndexRef.current===null)return
  event.preventDefault()
  event.dataTransfer.dropEffect='move'
  if(dropIndex!==index)setDropIndex(index)
 }
 function drop(event,index){
  event.preventDefault()
  const from=dragIndexRef.current??Number(event.dataTransfer.getData('text/plain'))
  if(Number.isInteger(from)&&from>=0)moveTo(from,index)
  dragIndexRef.current=null
  setDragIndex(null);setDropIndex(null)
 }
 function dragEnd(){
  dragIndexRef.current=null
  setDragIndex(null);setDropIndex(null)
 }
 function keyboardMove(event,index){
  if(!canEdit||busy||!event.altKey)return
  if(event.key==='ArrowUp'&&index>0){event.preventDefault();moveTo(index,index-1)}
  if(event.key==='ArrowDown'&&draft&&index<draft.fields.length-1){event.preventDefault();moveTo(index,index+1)}
 }
 function openPreview(){
  if(!valid||busy)return
  setPreviewDevice('desktop');setPreviewAnswers({});setPreviewSent(false);setPreview(true)
 }
 async function save(event){
  event.preventDefault()
  if(!canEdit||busy)return
  if(!valid){setShowErrors(true);setError('Revise os campos destacados antes de salvar.');return}
  setBusy(true);setError('');setShowErrors(false)
  try{
   await api(draft.id?base+draft.id+'/':base,draft.id?'PUT':'POST',{title:draft.title,introduction:draft.introduction,fields:prepared,isPublished:Boolean(draft.isPublished),recipients:draft.recipients})
   close(draft.id?'Formulário atualizado.':'Formulário criado.')
  }catch(e){setError(e.message)}finally{setBusy(false)}
 }
 async function erase(){
  if(!canEdit||busy||!draft?.id)return
  setBusy(true);setError('')
  try{await api(base+draft.id+'/','DELETE');close('Formulário excluído.')}
  catch(e){setError(e.message)}finally{setBusy(false)}
 }
 function addRecipient(){
  if(!canEdit||busy||!draft)return
  const email=recipientEmail.trim().toLowerCase()
  setRecipientError('')
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254){setRecipientError('Informe um endereço de e-mail válido.');return}
  if(draft.recipients.length>=3){setRecipientError('Use no máximo três destinatários por formulário.');return}
  if(draft.recipients.includes(email)){setRecipientError('Este e-mail já está na lista.');return}
  setDraft(current=>({...current,recipients:[...current.recipients,email]}))
  setRecipientEmail('')
 }
 function removeRecipient(email){
  if(!canEdit||busy)return
  setDraft(current=>({...current,recipients:current.recipients.filter(item=>item!==email)}))
  setRecipientError('')
 }
 async function copyLink(){
  const link=publicLink(draft?.publicId)
  if(!link)return
  try{
   await navigator.clipboard.writeText(link)
  }catch{
   const field=document.createElement('textarea')
   field.value=link;field.setAttribute('readonly','');document.body.appendChild(field);field.select()
   try{document.execCommand('copy')}catch{}
   document.body.removeChild(field)
  }
  setLinkCopied(true)
  window.setTimeout(()=>setLinkCopied(false),2400)
 }
 async function loadMoreInbox(){
  if(!draft?.id||inboxLoading)return
  setInboxLoading(true);setInboxError('')
  try{
   const data=await api(base+draft.id+'/submissions/?'+new URLSearchParams({offset:inbox?.results?.length||0}),'GET')
   setInbox(current=>({...data,results:[...(current?.results||[]),...(data.results||[])]}))
   setInboxMore(Boolean(data.hasMore))
  }catch(e){setInboxError(e.message)}finally{setInboxLoading(false)}
 }

 function renderPreviewField(field,index){
  const id='cms-preview-'+field.key
  const changeAnswer=value=>{setPreviewAnswers(current=>({...current,[field.key]:value}));setPreviewSent(false)}
  return <div className="cms-fb-preview-field" key={field.key}>
   <label className="cms-fb-preview-label" htmlFor={id}><span aria-hidden="true">{String(index+1).padStart(2,'0')}</span>{field.label}{field.required&&<em aria-label="obrigatória">*</em>}</label>
   {field.kind==='textarea'
    ?<textarea id={id} rows={3} required={field.required} value={previewAnswers[field.key]||''} onChange={event=>changeAnswer(event.target.value)} placeholder="Escreva sua resposta"/>
    :field.kind==='select'
    ?<select id={id} required={field.required} value={previewAnswers[field.key]||''} onChange={event=>changeAnswer(event.target.value)}><option value="">Selecione uma opção</option>{field.options.map(option=><option key={option} value={option}>{option}</option>)}</select>
    :field.kind==='checkbox'
    ?<label className="cms-fb-preview-check" htmlFor={id}><input id={id} type="checkbox" required={field.required} checked={previewAnswers[field.key]===true} onChange={event=>changeAnswer(event.target.checked)}/><span>Confirmo esta informação</span></label>
    :<input id={id} type={field.kind==='email'?'email':'text'} required={field.required} value={previewAnswers[field.key]||''} onChange={event=>changeAnswer(event.target.value)} placeholder={field.kind==='email'?'voce@exemplo.com':'Digite sua resposta'}/>}
  </div>
 }

 return <section className="cms-workspace-modules cms-form-builder">
  <p className="cms-fb-sr" role="status" aria-live="polite">{announcement}</p>

  {!draft&&<header className="cms-fb-heading">
   <div className="cms-fb-heading-copy">
    <p className="cms-eyebrow">GESTÃO · BRIEFINGS</p>
    <h1>Formulários<span>.</span></h1>
    <p>Modele perguntas reutilizáveis para briefings e diagnósticos. Publique um link seguro quando quiser e acompanhe cada resposta no painel.</p>
   </div>
   {canEdit&&<button type="button" className="cms-primary-button" onClick={()=>open(null)}><Icon name="plus" size={16}/> Novo formulário</button>}
  </header>}

  {notice&&<div className="cms-fb-notice" role="status"><span className="cms-fb-notice-icon"><Icon name="check" size={15}/></span><span>{notice}</span><button type="button" aria-label="Fechar aviso" onClick={()=>setNotice('')}><Icon name="close" size={14}/></button></div>}

  {!draft&&<div className="cms-fb-library-view">
   <div className="cms-fb-library-heading">
    <div><p className="cms-eyebrow">SEUS MODELOS</p><h2>{loading?'Carregando':rows.length?`${rows.length} ${rows.length===1?'formulário':'formulários'}`:'Nenhum formulário'}</h2></div>
    <span className="cms-fb-privacy-badge"><span aria-hidden="true"/> Respostas no painel</span>
   </div>

   {error&&!loading?<div className="cms-fb-state cms-fb-state-error" role="alert">
    <span className="cms-fb-state-icon"><Icon name="alert" size={24}/></span>
    <h2>Não foi possível carregar</h2><p>{error}</p>
    <button type="button" className="cms-fb-secondary" onClick={()=>setVersion(value=>value+1)}>Tentar novamente</button>
   </div>:loading?<div className="cms-fb-skeleton" role="status" aria-live="polite" aria-busy="true"><span className="cms-fb-sr">Carregando formulários…</span>{[0,1,2].map(item=><span className="cms-fb-skeleton-card" key={item}/>)}</div>:rows.length?<div className="cms-fb-library">{rows.map(row=>{
    const kinds=uniqueKinds(row.fields)
    return <button type="button" className="cms-fb-card" key={row.id} onClick={()=>open(row)}>
     <span className="cms-fb-card-top"><span className="cms-fb-card-mark"><Icon name="layers" size={18}/></span><span className={'cms-fb-status'+(row.isPublished?' is-published':'')}>{row.isPublished?'Publicado':'Rascunho'}</span><span className="cms-fb-card-open"><Icon name="arrow" size={16}/></span></span>
     <strong>{row.title}</strong>
     <span className="cms-fb-card-intro">{row.introduction||'Sem introdução. Abra para revisar as perguntas.'}</span>
     <span className="cms-fb-card-meta"><span>{row.fields.length} {row.fields.length===1?'pergunta':'perguntas'}</span><span>{row.isPublished?(row.submissionCount?`${row.submissionCount} ${row.submissionCount===1?'resposta':'respostas'}`:'Publicado · sem respostas'):'Rascunho privado'}</span></span>
     <span className="cms-fb-card-kinds">{kinds.map(kind=><span className="cms-fb-kind-chip" key={kind}><TypeGlyph kind={kind} size={12}/>{KINDS[kind].label}</span>)}</span>
    </button>
   })}</div>:<div className="cms-fb-state">
    <span className="cms-fb-state-icon"><Icon name="empty" size={25}/></span>
    <h2>Comece pelo primeiro briefing</h2>
    <p>Monte uma sequência de perguntas, defina o que é obrigatório e visualize a experiência antes de reutilizar o modelo.</p>
    {canEdit?<button type="button" className="cms-primary-button" onClick={()=>open(null)}><Icon name="plus" size={15}/> Criar primeiro formulário</button>:<p className="cms-fb-muted">Você tem acesso somente para leitura.</p>}
   </div>}

   {!loading&&!error&&(offset>0||more)&&<nav className="cms-fb-pagination" aria-label="Paginação de formulários">
    <button type="button" className="cms-fb-secondary" disabled={!offset||loading} onClick={()=>setOffset(value=>Math.max(0,value-30))}>Anterior</button>
    <span>Página {Math.floor(offset/30)+1}</span>
    <button type="button" className="cms-fb-secondary" disabled={!more||loading} onClick={()=>setOffset(value=>value+30)}>Próxima</button>
   </nav>}
  </div>}

  {draft&&<form className="cms-fb-editor-form" onSubmit={save} noValidate>
   <div className="cms-fb-toolbar">
    <button type="button" className="cms-fb-back" onClick={back} disabled={busy}><Icon name="back" size={16}/> Formulários</button>
    <div className="cms-fb-toolbar-status">
     <span className={'cms-fb-save-state '+(busy?'is-busy':dirty?'is-dirty':draft.id?'is-saved':'is-new')} role="status">
      <span className="cms-fb-save-dot" aria-hidden="true"/>{busy?'Salvando…':dirty?'Alterações não salvas':draft.id?'Tudo salvo':'Novo formulário'}
     </span>
     {!canEdit&&<span className="cms-fb-readonly">Somente leitura</span>}
    </div>
    <div className="cms-fb-toolbar-actions">
     <button type="button" className="cms-fb-secondary" onClick={openPreview} disabled={!valid||busy}><Icon name="eye" size={16}/> Prévia</button>
     {canEdit&&<button type="submit" className="cms-primary-button" disabled={busy||(!dirty&&Boolean(draft.id))}><Icon name={busy?'spark':'check'} size={16}/> {busy?'Salvando…':draft.id?'Salvar alterações':'Criar formulário'}</button>}
    </div>
   </div>

   {error&&<div className="cms-fb-alert" role="alert"><Icon name="alert" size={17}/><span>{error}</span><button type="button" aria-label="Fechar erro" onClick={()=>setError('')}><Icon name="close" size={14}/></button></div>}
   {showErrors&&!valid&&<div className="cms-fb-error-summary" role="alert">
    <strong>Revise antes de salvar</strong>
    <ul>
     {!draft.title.trim()&&<li><button type="button" onClick={()=>document.getElementById('cms-form-title')?.focus()}>Dê um título ao formulário.</button></li>}
     {invalidFields.map(item=><li key={item.field.key}><button type="button" onClick={()=>setSelectedKey(item.field.key)}>Pergunta {item.index+1}: {item.problem}</button></li>)}
    </ul>
   </div>}

   <section className="cms-fb-document" aria-labelledby="cms-form-document-title">
    <header className="cms-fb-document-head">
     <div><p className="cms-eyebrow">CAPA DO FORMULÁRIO</p><h2 id="cms-form-document-title">Apresentação</h2><p>O primeiro contato de quem responde. Use um tom claro e direto.</p></div>
     <span className="cms-fb-document-mark" aria-hidden="true">F<span>.</span></span>
    </header>
    <div className="cms-fb-editor-grid">
     <label className="cms-fb-field">
      <span className="cms-fb-label-row"><strong>Título do formulário</strong><span className="cms-fb-counter">{draft.title.length}/160</span></span>
      <input id="cms-form-title" value={draft.title} maxLength={160} disabled={!canEdit||busy} onChange={event=>patch('title',event.target.value)} placeholder="Ex.: Briefing de identidade visual" aria-invalid={showErrors&&!draft.title.trim()?true:undefined}/>
     </label>
     <label className="cms-fb-field">
      <span className="cms-fb-label-row"><strong>Introdução</strong><span className="cms-fb-counter">{draft.introduction.length}/4000</span></span>
      <textarea rows={3} value={draft.introduction} maxLength={4000} disabled={!canEdit||busy} onChange={event=>patch('introduction',event.target.value)} placeholder="Contexto, objetivo e o que você espera das respostas."/>
     </label>
    </div>
   </section>

   <section className="cms-fb-delivery" aria-labelledby="cms-form-delivery-title">
    <header className="cms-fb-section-head">
     <div><p className="cms-eyebrow">DESTINO</p><h2 id="cms-form-delivery-title">Publicação e respostas</h2><p>Escolha se o formulário aceita respostas e quem recebe um aviso. O histórico completo fica no painel.</p></div>
     <span className={'cms-fb-status'+(draft.isPublished?' is-published':'')}>{draft.isPublished?'Publicado':'Rascunho'}</span>
    </header>
    <div className="cms-fb-delivery-grid">
     <div className="cms-fb-delivery-main">
      <button type="button" role="switch" aria-checked={draft.isPublished} className="cms-fb-publish" disabled={!canEdit||busy} onClick={()=>patch('isPublished',!draft.isPublished)}>
       <span className="cms-fb-switch-track" aria-hidden="true"><span/></span>
       <span><strong>Receber respostas</strong><small>{draft.isPublished?'O link público está ativo para qualquer visitante com o endereço.':'Ative para abrir o link público e começar a receber respostas.'}</small></span>
      </button>
      <div className="cms-fb-public-link">
       <span className="cms-fb-public-link-label"><Icon name="link" size={15}/> Link público</span>
       {!draft.id?<p>Salve o formulário para gerar o endereço público.</p>:!draft.isPublished?<p>O link fica indisponível enquanto o formulário estiver como rascunho.</p>:<div className="cms-fb-public-link-row"><code>{publicLink(draft.publicId)}</code><button type="button" onClick={copyLink}>{linkCopied?'Copiado':'Copiar'}</button><a href={publicLink(draft.publicId)} target="_blank" rel="noreferrer" aria-label="Abrir formulário público em nova aba"><Icon name="arrow" size={15}/></a></div>}
      </div>
      <p className="cms-fb-inbox-hint"><Icon name="inbox" size={16}/><span>As respostas chegam em <strong>Formulários → {draft.title.trim()||'este formulário'} → Respostas recebidas</strong>. Nenhuma mensagem é enviada sem destinatários verificados.</span></p>
     </div>
     <div className="cms-fb-recipients">
      <div className="cms-fb-recipients-head"><strong>Destinatários por e-mail</strong><span>{draft.recipients.length}/3</span></div>
      <p>Opcional. Aceitamos apenas e-mails de integrantes da conta ou de domínios verificados deste site. A resposta sempre permanece no painel; o aviso por e-mail depende da configuração da plataforma.</p>
      {draft.recipients.length>0?<ul className="cms-fb-recipient-list">{draft.recipients.map(email=><li key={email}><Icon name="mail" size={14}/><span>{email}</span>{canEdit&&<button type="button" aria-label={`Remover ${email}`} title="Remover destinatário" disabled={busy} onClick={()=>removeRecipient(email)}><Icon name="close" size={13}/></button>}</li>)}</ul>:<p className="cms-fb-recipients-empty">Nenhum destinatário. As respostas continuam disponíveis na caixa de entrada.</p>}
      {canEdit&&<div className="cms-fb-recipient-form">
       <input type="email" value={recipientEmail} maxLength={254} disabled={busy||draft.recipients.length>=3} placeholder="nome@dominio.com" aria-label="E-mail do destinatário" onChange={event=>{setRecipientEmail(event.target.value);setRecipientError('')}} onKeyDown={event=>{if(event.key==='Enter'){event.preventDefault();addRecipient()}}}/>
       <button type="button" className="cms-fb-secondary" onClick={addRecipient} disabled={busy||!recipientEmail.trim()||draft.recipients.length>=3}><Icon name="plus" size={14}/> Adicionar</button>
      </div>}
      {recipientError&&<p className="cms-fb-field-error" role="alert">{recipientError}</p>}
     </div>
    </div>
   </section>

   <section className="cms-fb-questions" aria-labelledby="cms-form-questions-title">
    <header className="cms-fb-section-head">
     <div><p className="cms-eyebrow">ROTEIRO</p><h2 id="cms-form-questions-title">Perguntas</h2></div>
     <span className="cms-fb-count-pill">{draft.fields.length}/{MAX_FIELDS}</span>
    </header>
    <p className="cms-fb-drag-hint"><Icon name="grip" size={14}/> Arraste pelo marcador ou use <kbd>Alt</kbd> + <kbd>↑</kbd>/<kbd>↓</kbd> para reordenar.</p>

    {draft.fields.map((field,index)=>{
     const selected=field.key===selectedKey
     const problem=fieldProblem(field)
     return <article key={field.key} className={'cms-fb-question'+(selected?' is-selected':'')+(dragIndex===index?' is-dragging':'')+(dropIndex===index&&dragIndex!==null?' is-drop-target':'')} onDragOver={event=>dragOver(event,index)} onDrop={event=>drop(event,index)} onDragEnd={dragEnd} onKeyDown={event=>keyboardMove(event,index)}>
      <div className="cms-fb-question-top">
       <span className="cms-fb-drag" title="Arrastar para reordenar" draggable={canEdit&&!busy} onDragStart={event=>dragStart(event,index)} aria-hidden="true"><Icon name="grip" size={16}/></span>
       <button type="button" className="cms-fb-question-main" aria-expanded={selected} aria-controls={`cms-field-editor-${field.key}`} onClick={()=>setSelectedKey(selected?'':field.key)}>
        <span className="cms-fb-index" aria-hidden="true">{String(index+1).padStart(2,'0')}</span>
        <span className="cms-fb-question-copy"><strong>{field.label.trim()||'Pergunta sem título'}</strong><small>{kindSummary(field)}{field.required?' · Obrigatória':''}{selected&&problem?' · Revisar':''}</small></span>
        <span className="cms-fb-type-glyph" aria-hidden="true"><TypeGlyph kind={field.kind} size={20}/></span>
       </button>
       <div className="cms-fb-move">
        <button type="button" aria-label={`Mover pergunta ${index+1} para cima`} title="Mover para cima" disabled={!canEdit||busy||index===0} onClick={()=>moveTo(index,index-1)}><Icon name="up" size={15}/></button>
        <button type="button" aria-label={`Mover pergunta ${index+1} para baixo`} title="Mover para baixo" disabled={!canEdit||busy||index===draft.fields.length-1} onClick={()=>moveTo(index,index+1)}><Icon name="down" size={15}/></button>
       </div>
      </div>

      {selected&&<div className="cms-fb-question-editor" id={`cms-field-editor-${field.key}`}>
       <label className="cms-fb-field">
        <span className="cms-fb-label-row"><strong>Texto da pergunta</strong><span className="cms-fb-counter">{field.label.length}/160</span></span>
        <input value={field.label} maxLength={160} disabled={!canEdit||busy} autoFocus={field.label===''} onChange={event=>change(field.key,'label',event.target.value)} placeholder="O que você gostaria de saber?" aria-invalid={problem&&field.label.trim()?true:undefined}/>
        {problem&&<small className="cms-fb-field-error">{problem}</small>}
       </label>

       <div className="cms-fb-field">
        <span className="cms-fb-label-row"><strong>Tipo de resposta</strong><span className="cms-fb-counter">Toque para trocar</span></span>
        <div className="cms-fb-type-picker" role="group" aria-label={`Tipo da pergunta ${index+1}`}>
         {KIND_ORDER.map(kind=><button type="button" key={kind} aria-pressed={field.kind===kind} disabled={!canEdit||busy} onClick={()=>change(field.key,'kind',kind)}><TypeGlyph kind={kind} size={15}/><span>{KINDS[kind].label}</span></button>)}
        </div>
       </div>

       <button type="button" role="switch" aria-checked={field.required} className="cms-fb-switch" disabled={!canEdit||busy} onClick={()=>change(field.key,'required',!field.required)}>
        <span className="cms-fb-switch-track" aria-hidden="true"><span/></span>
        <span><strong>Resposta obrigatória</strong><small>{field.required?'Quem responder precisa preencher esta pergunta.':'Esta pergunta pode ficar em branco.'}</small></span>
       </button>

       {field.kind==='select'&&<div className="cms-fb-options">
        <div className="cms-fb-options-head"><strong>Opções</strong><span>{field.options.length}/{MAX_OPTIONS}</span></div>
        {field.options.map((option,optionIndex)=><div className="cms-fb-option-row" key={optionIndex}>
         <span className="cms-fb-option-index" aria-hidden="true">{String.fromCharCode(65+optionIndex)}</span>
         <input aria-label={`Opção ${optionIndex+1}`} value={option} maxLength={120} disabled={!canEdit||busy} onChange={event=>optionChange(field.key,optionIndex,event.target.value)}/>
         <button type="button" aria-label={`Remover opção ${optionIndex+1}`} title="Remover opção" disabled={!canEdit||busy||field.options.length<=2} onClick={()=>removeOption(field.key,optionIndex)}><Icon name="close" size={14}/></button>
        </div>)}
        <button type="button" className="cms-fb-add-option" disabled={!canEdit||busy||field.options.length>=MAX_OPTIONS} onClick={()=>addOption(field.key)}><Icon name="plus" size={14}/> Adicionar opção</button>
       </div>}

       {canEdit&&<div className="cms-fb-question-actions">
        <button type="button" className="cms-fb-secondary" onClick={()=>duplicate(field)} disabled={busy||draft.fields.length>=MAX_FIELDS}><Icon name="copy" size={15}/> Duplicar pergunta</button>
        <button type="button" className="cms-fb-secondary cms-fb-danger" onClick={()=>setRemoveKey(field.key)} disabled={busy||draft.fields.length===1}><Icon name="trash" size={15}/> Excluir</button>
        {removeKey===field.key&&<div className="cms-fb-inline-confirm" role="alert"><span>Excluir esta pergunta?</span><button type="button" onClick={()=>eraseField(field.key)} disabled={busy}>Confirmar exclusão</button><button type="button" onClick={()=>setRemoveKey('')} disabled={busy}>Cancelar</button></div>}
       </div>}
      </div>}
     </article>
    })}

    {canEdit&&<div className="cms-fb-palette" id="cms-form-question-library">
     <header className="cms-fb-palette-head">
      <div><p className="cms-eyebrow">BIBLIOTECA DE PERGUNTAS</p><h2>Adicione o próximo passo</h2></div>
      <span className="cms-fb-count-pill">{MAX_FIELDS-draft.fields.length} {MAX_FIELDS-draft.fields.length===1?'vaga':'vagas'}</span>
     </header>
     <p>Escolha um formato. Você pode ajustar o texto, as opções e a obrigatoriedade logo depois.</p>
     <div className="cms-fb-palette-grid">
      {KIND_ORDER.map(kind=><button type="button" className="cms-fb-type-card" key={kind} disabled={busy||draft.fields.length>=MAX_FIELDS} onClick={()=>addField(kind)} aria-label={`Adicionar pergunta de ${KINDS[kind].label.toLowerCase()}`}>
       <span className="cms-fb-type-card-icon"><TypeGlyph kind={kind} size={20}/></span>
       <span><strong>{KINDS[kind].label}</strong><small>{KINDS[kind].description}</small></span>
       <span className="cms-fb-type-card-add" aria-hidden="true"><Icon name="plus" size={14}/></span>
      </button>)}
     </div>
     {draft.fields.length>=MAX_FIELDS&&<p className="cms-fb-limit">Este formulário atingiu o limite de {MAX_FIELDS} perguntas.</p>}
    </div>}
   </section>

   {draft.id&&<section className="cms-fb-inbox" aria-labelledby="cms-form-inbox-title">
    <header className="cms-fb-section-head">
     <div><p className="cms-eyebrow">CAIXA DE ENTRADA</p><h2 id="cms-form-inbox-title">Respostas recebidas</h2><p>{inbox?`${inbox.total} ${inbox.total===1?'resposta armazenada':'respostas armazenadas'} neste formulário.`:'Carregando as respostas armazenadas neste formulário.'}</p></div>
     <button type="button" className="cms-fb-secondary" onClick={()=>setInboxVersion(value=>value+1)} disabled={inboxLoading}><Icon name="refresh" size={15}/> Atualizar</button>
    </header>
    {inboxLoading&&!inbox?<div className="cms-fb-inbox-skeleton" role="status" aria-live="polite"><span className="cms-fb-sr">Carregando respostas…</span><span/><span/></div>
     :inboxError&&!inbox?<div className="cms-fb-inbox-empty" role="alert"><span className="cms-fb-state-icon"><Icon name="alert" size={20}/></span><strong>Não foi possível carregar as respostas</strong><p>{inboxError}</p><button type="button" className="cms-fb-secondary" onClick={()=>setInboxVersion(value=>value+1)}>Tentar novamente</button></div>
     :!inbox?.results?.length?<div className="cms-fb-inbox-empty"><span className="cms-fb-state-icon"><Icon name="inbox" size={21}/></span><strong>Nenhuma resposta ainda</strong><p>{draft.isPublished?'Compartilhe o link público. As respostas aparecem aqui, sem depender de e-mail.':'Ative “Receber respostas” e compartilhe o link público para começar.'}</p></div>
     :<div className="cms-fb-inbox-list">{inbox.results.map(entry=><article className="cms-fb-inbox-item" key={entry.id}>
      <header><strong>{submissionSummary(entry)}</strong><time dateTime={entry.createdAt}>{formatSubmissionDate(entry.createdAt)}</time></header>
      <details><summary>Ver resposta completa</summary><dl>{(entry.fields||[]).map(field=><div key={field.key}><dt>{field.label}</dt><dd>{field.kind==='checkbox'?(field.value?'Sim':'Não'):(field.value||'—')}</dd></div>)}</dl></details>
     </article>)}</div>}
    {inboxError&&inbox&&<p className="cms-fb-alert" role="alert"><Icon name="alert" size={15}/><span>{inboxError}</span></p>}
    {inboxMore&&inbox&&<button type="button" className="cms-fb-secondary cms-fb-inbox-more" onClick={loadMoreInbox} disabled={inboxLoading}>{inboxLoading?'Carregando…':'Carregar mais respostas'}</button>}
   </section>}

   {draft.id&&canEdit&&<section className="cms-fb-danger-zone">
    <div><strong>Excluir formulário</strong><p>O modelo será removido deste site. Esta ação não pode ser desfeita.</p></div>
    {removeKey==='__form__'
     ?<div className="cms-fb-inline-confirm" role="alert"><span>Excluir modelo definitivamente?</span><button type="button" onClick={erase} disabled={busy}>Confirmar exclusão</button><button type="button" onClick={()=>setRemoveKey('')} disabled={busy}>Cancelar</button></div>
     :<button type="button" className="cms-fb-secondary cms-fb-danger" onClick={()=>setRemoveKey('__form__')} disabled={busy}><Icon name="trash" size={15}/> Excluir formulário</button>}
   </section>}
  </form>}

  {preview&&draft&&<div className="cms-fb-preview-layer">
   <button type="button" className="cms-fb-preview-backdrop" aria-label="Fechar prévia" onClick={()=>setPreview(false)}/>
   <section className="cms-fb-preview-dialog" role="dialog" aria-modal="true" aria-labelledby="cms-preview-title">
    <header className="cms-fb-preview-head">
     <div className="cms-fb-preview-head-copy"><p className="cms-eyebrow">PRÉVIA INTERATIVA</p><strong id="cms-preview-title">{draft.title||'Formulário sem título'}</strong></div>
     <div className="cms-fb-device-switch" role="group" aria-label="Tamanho da prévia">
      <button type="button" aria-pressed={previewDevice==='desktop'} onClick={()=>setPreviewDevice('desktop')}><Icon name="render" size={15}/> Desktop</button>
      <button type="button" aria-pressed={previewDevice==='mobile'} onClick={()=>setPreviewDevice('mobile')}><Icon name="mobile" size={15}/> Celular</button>
     </div>
     <button type="button" ref={previewCloseRef} className="cms-fb-preview-close" aria-label="Fechar prévia" onClick={()=>setPreview(false)}><Icon name="close" size={18}/></button>
    </header>
    <div className="cms-fb-preview-stage" data-device={previewDevice}>
     <div className="cms-fb-preview-window">
      <div className="cms-fb-preview-chrome" aria-hidden="true"><i/><i/><i/><span>Prévia segura · sem envio</span></div>
      <div className="cms-fb-preview-page">
       <div className="cms-fb-preview-progress" aria-hidden="true"><span style={{width:Math.max(4,previewProgress)+'%'}}/></div>
       <div className="cms-fb-preview-intro">
        <p className="cms-eyebrow">FORMULÁRIO PRIVADO</p>
        <h2>{draft.title}</h2>
        {draft.introduction&&<p>{draft.introduction}</p>}
       </div>
       <form className="cms-fb-preview-form" onSubmit={event=>{event.preventDefault();setPreviewSent(true)}}>
        {prepared.map(renderPreviewField)}
        <button type="submit" className="cms-fb-preview-submit">Enviar respostas <Icon name="arrow" size={16}/></button>
       </form>
       {previewSent&&<p className="cms-fb-preview-sent" role="status"><Icon name="check" size={15}/> Prévia concluída. Nenhuma resposta foi enviada ou armazenada.</p>}
       <p className="cms-fb-preview-note">Prévia de teste — nenhuma resposta será armazenada.</p>
      </div>
     </div>
    </div>
   </section>
  </div>}
 </section>
}
