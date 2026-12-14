import {useEffect,useRef,useState} from 'react'
import {useCmsDraftGuard} from './useCmsDraftGuard.js'
import './CmsProjects.css'

const statuses={planning:'Planejamento',active:'Em andamento',review:'Em revisão',complete:'Concluído',cancelled:'Cancelado'}
const statusOrder=['planning','active','review','complete','cancelled']
const blank=()=>({title:'',status:'planning',dueDate:'',notes:'',tasks:[],clientId:null,collectionId:null,clientName:'',collectionTitle:''})
const editRow=item=>({id:item.id,title:item.title,status:item.status,dueDate:item.dueDate||'',notes:item.notes||'',tasks:(item.tasks||[]).map(task=>({label:task.label,done:Boolean(task.done)})),clientId:item.clientId??null,collectionId:item.collectionId??null,clientName:item.clientName||'',collectionTitle:item.collectionTitle||''})
const comparable=draft=>JSON.stringify({title:draft.title,status:draft.status,dueDate:draft.dueDate,notes:draft.notes,tasks:draft.tasks.map(task=>({label:task.label,done:task.done})),clientId:draft.clientId,collectionId:draft.collectionId})
const isoDate=value=>`${value.getFullYear()}-${String(value.getMonth()+1).padStart(2,'0')}-${String(value.getDate()).padStart(2,'0')}`
const dateLabel=value=>value?value.split('-').reverse().join('/'):'Sem prazo'
const dueView=(value,status)=>{
 if(!value)return {key:'none',label:'Sem prazo',icon:'calendar'}
 if(status==='complete')return {key:'done',label:'Concluído · '+dateLabel(value),icon:'check'}
 if(status==='cancelled')return {key:'none',label:'Cancelado · '+dateLabel(value),icon:'calendar'}
 const today=isoDate(new Date())
 if(value<today)return {key:'late',label:'Atrasado · '+dateLabel(value),icon:'clock'}
 if(value===today)return {key:'today',label:'Entrega hoje',icon:'clock'}
 const soon=new Date()
 soon.setDate(soon.getDate()+7)
 if(value<=isoDate(soon))return {key:'soon',label:'Próximo · '+dateLabel(value),icon:'clock'}
 return {key:'normal',label:dateLabel(value),icon:'calendar'}
}
const taskError=task=>!task.label.trim()||task.label.trim().length>200

async function api(url,method='GET',data,signal){
 const csrf=decodeURIComponent(document.cookie.split('; ').find(value=>value.startsWith('csrftoken='))?.slice(10)||'')
 const response=await fetch(url,{method,credentials:'same-origin',cache:'no-store',signal,headers:{Accept:'application/json',...(method==='GET'?{}:{'Content-Type':'application/json','X-CSRFToken':csrf})},...(data?{body:JSON.stringify(data)}:{})})
 if(!response.ok){
  const body=await response.json().catch(()=>null)
  const messages={
   invalid_project:'Confira título, prazo, tarefas e vínculos antes de salvar.',
   invalid_status:'O filtro de situação não é válido.',
   not_found:'Este projeto não existe mais ou pertence a outro site.',
  }
  throw Error(messages[body?.error]||(response.status===403?'Você não tem acesso a esta operação.':'Não foi possível concluir. Confira a conexão e tente novamente.'))
 }
 return response.json()
}

function Icon({name,size=18}){
 const paths={
  plus:<><path d="M12 5v14M5 12h14"/></>,
  check:<><path d="m5 12.5 4.4 4.5L19 7"/></>,
  close:<><path d="m6 6 12 12M18 6 6 18"/></>,
  back:<><path d="M19 12H5M11 6l-6 6 6 6"/></>,
  arrow:<><path d="M5 12h14M13 6l6 6-6 6"/></>,
  alert:<><path d="M12 8v5M12 17h.01"/><path d="M10.3 3.9 2.4 18a2 2 0 0 0 1.8 3h15.6a2 2 0 0 0 1.8-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/></>,
  empty:<><path d="M7 3h7l4 4v14H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z"/><path d="M14 3v5h5M9 13h6M9 17h4"/></>,
  refresh:<><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></>,
  clock:<><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
  calendar:<><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 11h18"/></>,
  lock:<><rect x="5" y="10" width="14" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></>,
  trash:<><path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 11v5M14 11v5"/></>,
  task:<><path d="M9 6h11M9 12h11M9 18h11"/><path d="m3.5 6 1.2 1.2L7 4.8M3.5 12l1.2 1.2L7 10.8M3.5 18l1.2 1.2L7 16.8"/></>,
 }
 return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>
}

function StatusChip({status}){
 return <span className={'cms-proj-chip is-'+(status||'planning')}>{statuses[status]||status}</span>
}

function RelationPicker({label,value,endpoint,onSelect,disabled}){
 const [open,setOpen]=useState(false)
 const [query,setQuery]=useState('')
 const [offset,setOffset]=useState(0)
 const [version,setVersion]=useState(0)
 const [result,setResult]=useState(null)
 const serverSearch=endpoint.endsWith('/clients/')
 const params=new URLSearchParams({q:query.trim(),offset:String(offset)})
 const url=serverSearch?endpoint+'?'+params:endpoint

 useEffect(()=>{
  if(!open)return
  const controller=new AbortController()
  const timer=setTimeout(()=>{
   api(url,'GET',undefined,controller.signal)
    .then(data=>{if(!controller.signal.aborted)setResult({url,version,data})})
    .catch(()=>{if(!controller.signal.aborted)setResult({url,version,error:true})})
  },180)
  return()=>{clearTimeout(timer);controller.abort()}
 },[open,url,version])

 const current=result?.url===url&&result.version===version?result:null
 const items=current?.data?.results||[]
 const matches=serverSearch?items:items.filter(item=>item.title.toLocaleLowerCase('pt-BR').includes(query.trim().toLocaleLowerCase('pt-BR')))
 const choose=item=>{
  onSelect(item)
  setOpen(false)
  setQuery('')
  setOffset(0)
 }

 return <div className="cms-proj-relation">
  <strong>{label}</strong>
  <span>{value||'Sem vínculo'}</span>
  <button className="cms-proj-secondary" type="button" disabled={disabled} aria-expanded={open} onClick={()=>{if(!open)setVersion(count=>count+1);setOpen(!open)}}>{open?'Fechar':`Escolher ${label.toLowerCase()}`}</button>
  {open&&<div className="cms-proj-relation-options">
   <label className="cms-proj-field">Buscar {label.toLowerCase()}<input value={query} onChange={event=>{setQuery(event.target.value);setOffset(0)}} disabled={disabled}/></label>
   {!current?<p role="status">Carregando…</p>:current.error?<p role="alert">Não foi possível carregar. <button type="button" className="cms-proj-secondary" onClick={()=>setVersion(count=>count+1)}>Tentar novamente</button></p>:matches.length?<ul>{matches.map(item=><li key={item.id}><button type="button" className="cms-proj-secondary" disabled={disabled} onClick={()=>choose(item)}>{item.name??item.title}</button></li>)}</ul>:<p>Nenhum resultado.</p>}
   {(offset>0||current?.data?.hasMore)&&<div className="cms-proj-pagination">
    <button type="button" disabled={!offset||disabled} onClick={()=>setOffset(offset-50)}>Anterior</button>
    <button type="button" disabled={!current?.data?.hasMore||disabled} onClick={()=>setOffset(offset+50)}>Próxima</button>
   </div>}
   {value&&<button type="button" className="cms-proj-secondary" disabled={disabled} onClick={()=>choose(null)}>Remover vínculo de {label.toLowerCase()}</button>}
  </div>}
 </div>
}

export function CmsProjects({site,canEdit}){
 const prefix='/api/cms/sites/'+encodeURIComponent(site.id)+'/'
 const base=prefix+'projects/'
 const [rows,setRows]=useState([]),[offset,setOffset]=useState(0),[more,setMore]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(''),[listError,setListError]=useState(''),[notice,setNotice]=useState(''),[version,setVersion]=useState(0)
 const [queryInput,setQueryInput]=useState(''),[query,setQuery]=useState(''),[status,setStatus]=useState('all')
 const [draft,setDraft]=useState(null),[original,setOriginal]=useState(null),[busy,setBusy]=useState(false),[showErrors,setShowErrors]=useState(false),[remove,setRemove]=useState(false)
 const editorHeading=useRef(null)
 const listHeading=useRef(null)
 const showListFocus=useRef(false)
 const editing=Boolean(draft)
 const dirty=Boolean(draft&&original&&comparable(draft)!==comparable(original))
 useCmsDraftGuard(dirty,busy)

 useEffect(()=>{
  if(editing){
   showListFocus.current=true
   editorHeading.current?.focus()
  }else if(showListFocus.current){
   listHeading.current?.focus()
  }
 },[editing])

 useEffect(()=>{
  const timer=setTimeout(()=>{setQuery(queryInput.trim());setOffset(0)},260)
  return()=>clearTimeout(timer)
 },[queryInput])

 useEffect(()=>{
  const controller=new AbortController()
  setLoading(true);setListError('')
  const params=new URLSearchParams({offset:String(offset)})
  if(query)params.set('q',query)
  if(status!=='all')params.set('status',status)
  api(base+'?'+params,'GET',undefined,controller.signal)
   .then(data=>{if(!controller.signal.aborted){setRows(data.results||[]);setMore(Boolean(data.hasMore))}})
   .catch(e=>{if(!controller.signal.aborted)setListError(e.message)})
   .finally(()=>{if(!controller.signal.aborted)setLoading(false)})
  return()=>controller.abort()
 },[base,offset,version,query,status])

 const open=item=>{
  const next=item?editRow(item):blank()
  setDraft(next);setOriginal(next);setError('');setNotice('');setShowErrors(false);setRemove(false)
 }
 const close=()=>{
  if(dirty&&!window.confirm('Descartar as alterações não salvas deste projeto?'))return
  setDraft(null);setOriginal(null);setRemove(false);setVersion(value=>value+1)
 }
 const patch=(key,value)=>setDraft(current=>({...current,[key]:value}))
 const addTask=()=>setDraft(current=>({...current,tasks:[...current.tasks,{label:'',done:false}]}))
 const changeTask=(index,key,value)=>setDraft(current=>({...current,tasks:current.tasks.map((task,position)=>position===index?{...task,[key]:value}:task)}))
 const removeTask=index=>setDraft(current=>({...current,tasks:current.tasks.filter((_,position)=>position!==index)}))

 const taskTotal=draft?.tasks.length||0
 const taskDone=draft?.tasks.filter(task=>task.done).length||0
 const percent=taskTotal?Math.round(taskDone/taskTotal*100):0
 const titleError=Boolean(showErrors&&draft&&!draft.title.trim())
 const valid=Boolean(draft?.title.trim())&&draft.title.trim().length<=160&&draft.notes.length<=4000&&draft.tasks.length<=50&&draft.tasks.every(task=>!taskError(task))

 const save=async event=>{
  event?.preventDefault()
  if(!canEdit||busy)return
  if(!valid){
   setShowErrors(true)
   setError('Revise os campos destacados antes de salvar o projeto.')
   return
  }
  setBusy(true);setError('');setNotice('')
  try{
   const data={
    title:draft.title.trim(),
    status:draft.status,
    dueDate:draft.dueDate||null,
    notes:draft.notes,
    tasks:draft.tasks.map(task=>({label:task.label.trim(),done:Boolean(task.done)})),
    clientId:draft.clientId,
    collectionId:draft.collectionId,
   }
   const saved=await api(draft.id?base+draft.id+'/':base,draft.id?'PUT':'POST',data)
   const next=editRow(saved)
   setDraft(next);setOriginal(next);setShowErrors(false)
   setNotice(draft.id?'Alterações salvas.':'Projeto criado.')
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
   setNotice('Projeto excluído.')
  }catch(e){setError(e.message)}
  finally{setBusy(false)}
 }

 const clearFilters=()=>{setQueryInput('');setQuery('');setStatus('all');setOffset(0)}

 const filterControls=<div className="cms-proj-toolbar">
  <label className="cms-proj-search">
   <span className="cms-proj-sr">Buscar projetos</span>
   <Icon name="task" size={16}/>
   <input value={queryInput} onChange={event=>setQueryInput(event.target.value)} placeholder="Buscar por título ou cliente" autoComplete="off"/>
   {queryInput&&<button type="button" aria-label="Limpar busca" onClick={()=>setQueryInput('')}><Icon name="close" size={14}/></button>}
  </label>
  <div className="cms-proj-filter-row">
   <span className="cms-proj-filter-label">Situação</span>
   <div className="cms-proj-chips" role="group" aria-label="Filtrar por situação">
    <button type="button" aria-pressed={status==='all'} onClick={()=>{setStatus('all');setOffset(0)}}>Todos</button>
    {statusOrder.map(value=><button type="button" key={value} aria-pressed={status===value} onClick={()=>{setStatus(value);setOffset(0)}}>{statuses[value]}</button>)}
   </div>
  </div>
 </div>

 if(!draft)return <section className="cms-workspace-modules cms-projects">
  <header className="cms-proj-heading">
   <div className="cms-proj-heading-copy">
    <p className="cms-eyebrow">GESTÃO · ENTREGAS</p>
    <h1 ref={listHeading} tabIndex={-1}>Projetos<span>.</span></h1>
    <p>Acompanhe suas entregas em um só lugar, com prazos, tarefas e vínculos com clientes e coleções.</p>
   </div>
   <div className="cms-proj-heading-actions">
    <span className="cms-proj-badge"><span/> {rows.length} {rows.length===1?'projeto':'projetos'}{more?' nesta página':''}</span>
    {canEdit&&<button type="button" className="cms-primary-button" onClick={()=>open(null)}><Icon name="plus" size={15}/> Novo projeto</button>}
   </div>
  </header>

  {notice&&<div className="cms-proj-notice" role="status"><span className="cms-proj-notice-icon"><Icon name="check" size={14}/></span><span>{notice}</span><button type="button" aria-label="Fechar aviso" onClick={()=>setNotice('')}><Icon name="close" size={13}/></button></div>}
  <section className="cms-proj-library" aria-labelledby="cms-proj-library-title">
   <div className="cms-proj-library-head">
    <div><h2 id="cms-proj-library-title">Seus projetos</h2><p>Acompanhe entregas por situação, prazo e progresso das tarefas.</p></div>
    {(query||status!=='all')&&<button type="button" className="cms-proj-clear" onClick={clearFilters}><Icon name="refresh" size={13}/> Limpar filtros</button>}
   </div>
   {filterControls}

   {loading&&!rows.length?<div className="cms-proj-skeleton" role="status"><span className="cms-proj-sr">Carregando projetos</span>{[0,1,2,3].map(value=><span key={value}/>)}</div>
    :listError?<div className="cms-proj-empty cms-proj-empty-error" role="alert"><span className="cms-proj-empty-icon"><Icon name="alert" size={23}/></span><h2>Não foi possível carregar os projetos</h2><p>{listError}</p><button type="button" className="cms-primary-button" onClick={()=>setVersion(value=>value+1)}><Icon name="refresh" size={15}/> Tentar novamente</button></div>
    :!rows.length?<div className="cms-proj-empty"><span className="cms-proj-empty-icon"><Icon name={query||status!=='all'?'empty':'task'} size={24}/></span><h2>{query||status!=='all'?'Nenhum projeto corresponde aos filtros':'Seu primeiro projeto começa aqui'}</h2><p>{query||status!=='all'?'Ajuste a busca ou limpe os filtros para ver todos os projetos deste site.':'Reúna prazos, tarefas e responsáveis em um só lugar, sem publicar nada no site.'}</p>{query||status!=='all'?<button type="button" className="cms-primary-button" onClick={clearFilters}>Limpar filtros</button>:canEdit?<button type="button" className="cms-primary-button" onClick={()=>open(null)}><Icon name="plus" size={15}/> Criar primeiro projeto</button>:<p className="cms-proj-muted">Você tem acesso somente para leitura.</p>}</div>
    :<div className="cms-proj-grid">{rows.map(row=>{
     const due=dueView(row.dueDate,row.status)
     const total=row.tasks.length
     const done=row.tasks.filter(task=>task.done).length
     const progress=total?Math.round(done/total*100):0
     return <button type="button" key={row.id} className="cms-proj-card" onClick={()=>open(row)} aria-label={`Abrir ${row.title}`}>
      <span className="cms-proj-card-top"><StatusChip status={row.status}/><span className="cms-proj-card-id">#{row.id}</span></span>
      <span className="cms-proj-card-copy"><strong>{row.title}</strong><small>{row.clientName||'Sem cliente'} · {row.collectionTitle||'Sem coleção'}</small></span>
      <span className={'cms-proj-card-due is-'+due.key}><Icon name={due.icon} size={13}/>{due.label}</span>
      <span className="cms-proj-card-progress">
       <span className="cms-proj-progress-label"><span>{done}/{total} tarefas</span><span>{progress}%</span></span>
       <span className="cms-proj-progress-track" aria-hidden="true"><span style={{width:progress+'%'}}/></span>
      </span>
      <span className="cms-proj-card-foot"><span>{total?`${total-done} ${total-done===1?'pendente':'pendentes'}`:'Sem tarefas'}</span><span className="cms-proj-card-open">Abrir <Icon name="arrow" size={14}/></span></span>
     </button>
    })}</div>}

   {!listError&&(offset>0||more)&&<div className="cms-proj-pagination">
    <button type="button" disabled={!offset||loading} onClick={()=>setOffset(value=>Math.max(0,value-30))}><Icon name="back" size={14}/> Anterior</button>
    <span>{rows.length?`${offset+1}–${offset+rows.length}`:'0'}</span>
    <button type="button" disabled={!more||loading} onClick={()=>setOffset(value=>value+30)}>Próxima <Icon name="arrow" size={14}/></button>
   </div>}
  </section>
 </section>

 const due=dueView(draft.dueDate,draft.status)
 return <section className="cms-workspace-modules cms-projects">
  <div className="cms-proj-editor">
   <div className="cms-proj-toolbar cms-proj-editor-toolbar">
    <button type="button" className="cms-proj-back" onClick={close} disabled={busy}><Icon name="back" size={15}/> Projetos</button>
    <div className="cms-proj-toolbar-status">
     <span className={'cms-proj-save-state'+(busy?' is-busy':dirty?' is-dirty':' is-saved')}><span className="cms-proj-save-dot"/>{busy?'Salvando…':dirty?'Alterações não salvas':draft.id?'Tudo salvo':'Novo projeto'}</span>
     {!canEdit&&<span className="cms-proj-readonly">Somente leitura</span>}
    </div>
    {canEdit&&<div className="cms-proj-toolbar-actions"><button type="button" className="cms-primary-button" onClick={save} disabled={busy}><Icon name="check" size={15}/> {draft.id?'Salvar alterações':'Criar projeto'}</button></div>}
   </div>

   {notice&&<div className="cms-proj-notice" role="status"><span className="cms-proj-notice-icon"><Icon name="check" size={14}/></span><span>{notice}</span><button type="button" aria-label="Fechar aviso" onClick={()=>setNotice('')}><Icon name="close" size={13}/></button></div>}
   {error&&<div className="cms-proj-alert" role="alert"><Icon name="alert" size={16}/><span>{error}</span><button type="button" aria-label="Fechar erro" onClick={()=>setError('')}><Icon name="close" size={14}/></button></div>}

   <section className="cms-proj-document">
    <header className="cms-proj-document-head">
     <div className="cms-proj-document-copy">
      <p className="cms-eyebrow">PROJETO INTERNO</p>
      <h1 ref={editorHeading} tabIndex={-1}>{draft.title.trim()||'Novo projeto'}</h1>
      <p>{draft.clientName||'Sem cliente'}{draft.collectionTitle?` · ${draft.collectionTitle}`:' · sem coleção'} · {taskTotal?`${taskDone} de ${taskTotal} tarefas concluídas`:'nenhuma tarefa ainda'}</p>
     </div>
     <div className="cms-proj-document-side">
      <StatusChip status={draft.status}/>
      <span className={'cms-proj-due is-'+due.key}><Icon name={due.icon} size={14}/>{due.label}</span>
      <small>{draft.dueDate?'Prazo de entrega':'Defina um prazo para acompanhar'}</small>
     </div>
    </header>

    <div className="cms-proj-editor-grid">
     <div className="cms-proj-main">
      <div className="cms-proj-fields">
       <label className="cms-proj-field cms-proj-field-wide">
        <span className="cms-proj-label-row"><strong>Título do projeto</strong><span className="cms-proj-counter">{draft.title.length}/160</span></span>
        <input id="cms-project-title" value={draft.title} maxLength={160} disabled={!canEdit||busy} placeholder="Ex.: Identidade visual da Ateliê Sul" aria-invalid={titleError?true:undefined} onChange={event=>patch('title',event.target.value)}/>
        {titleError&&<span className="cms-proj-field-error" id="cms-project-title-error">Informe um título para o projeto.</span>}
       </label>
       <label className="cms-proj-field">
        <span className="cms-proj-label-row"><strong>Prazo de entrega</strong><span className="cms-proj-counter">Opcional</span></span>
        <input type="date" value={draft.dueDate} disabled={!canEdit||busy} onChange={event=>patch('dueDate',event.target.value)}/>
        {draft.dueDate&&<span className={'cms-proj-field-note is-'+due.key}>{due.label}</span>}
       </label>
      </div>

      <div className="cms-proj-field cms-proj-status-field">
       <span className="cms-proj-label-row"><strong>Situação</strong><span className="cms-proj-counter">Registro manual do andamento</span></span>
       <div className="cms-proj-statuses" role="group" aria-label="Situação do projeto">
        {statusOrder.map(value=><button type="button" key={value} aria-pressed={draft.status===value} disabled={!canEdit||busy} onClick={()=>patch('status',value)}><StatusChip status={value}/>{value==='complete'&&<Icon name="check" size={13}/>}</button>)}
       </div>
      </div>

      {canEdit&&<div className="cms-proj-relations">
       <RelationPicker label="Cliente" endpoint={prefix+'clients/'} value={draft.clientName} disabled={busy} onSelect={item=>setDraft(current=>({...current,clientId:item?.id??null,clientName:item?.name||''}))}/>
       <RelationPicker label="Coleção" endpoint={prefix+'collections/'} value={draft.collectionTitle} disabled={busy} onSelect={item=>setDraft(current=>({...current,collectionId:item?.id??null,collectionTitle:item?.title||''}))}/>
      </div>}

      <section className="cms-proj-tasks" aria-labelledby="cms-proj-tasks-title">
       <div className="cms-proj-tasks-head">
        <div><h2 id="cms-proj-tasks-title">Tarefas</h2><p>Divida a entrega em passos curtos e acompanhe o progresso.</p></div>
        <span className="cms-proj-count-pill">{taskDone}/{taskTotal}</span>
       </div>
       <div className="cms-proj-progress-track cms-proj-progress-large" aria-hidden="true"><span style={{width:percent+'%'}}/></div>
       {draft.tasks.length?<ol className="cms-proj-task-list">{draft.tasks.map((task,index)=><li key={index} className={'cms-proj-task'+(task.done?' is-done':'')+(showErrors&&taskError(task)?' is-invalid':'')}>
        <input type="checkbox" className="cms-proj-check" aria-label={`Concluir tarefa ${index+1}`} checked={task.done} disabled={!canEdit||busy} onChange={event=>changeTask(index,'done',event.target.checked)}/>
        <div className="cms-proj-task-body">
         <input className="cms-proj-task-label" aria-label={`Tarefa ${index+1}`} value={task.label} maxLength={200} disabled={!canEdit||busy} placeholder="Ex.: Enviar briefing para aprovação" aria-invalid={showErrors&&taskError(task)?true:undefined} onChange={event=>changeTask(index,'label',event.target.value)}/>
         {showErrors&&taskError(task)&&<span className="cms-proj-field-error">Descreva a tarefa.</span>}
        </div>
        {canEdit&&<button type="button" className="cms-proj-item-remove" aria-label={`Remover tarefa ${index+1}`} title="Remover tarefa" disabled={busy} onClick={()=>removeTask(index)}><Icon name="trash" size={14}/></button>}
       </li>)}</ol>:<p className="cms-proj-tasks-empty">Nenhuma tarefa ainda. Adicione passos para acompanhar o andamento sem sobrecarregar o projeto.</p>}
       {canEdit&&<button type="button" className="cms-proj-add-task" disabled={busy||draft.tasks.length>=50} onClick={addTask}><Icon name="plus" size={15}/> Adicionar tarefa</button>}
      </section>

      <label className="cms-proj-field cms-proj-notes">
       <span className="cms-proj-label-row"><strong>Notas internas</strong><span className="cms-proj-counter">{draft.notes.length}/4000</span></span>
       <textarea rows={5} value={draft.notes} maxLength={4000} disabled={!canEdit||busy} placeholder="Contexto, combinados, referências ou próximos passos. Visível apenas para a equipe." onChange={event=>patch('notes',event.target.value)}/>
      </label>
     </div>

     <aside className="cms-proj-aside">
      <section className="cms-proj-summary" aria-labelledby="cms-proj-summary-title">
       <div className="cms-proj-summary-head"><div><p className="cms-eyebrow">ANDAMENTO</p><h2 id="cms-proj-summary-title">Resumo</h2></div><StatusChip status={draft.status}/></div>
       <div className="cms-proj-summary-progress"><strong>{percent}%</strong><span>{taskDone} de {taskTotal} tarefas</span></div>
       <div className="cms-proj-progress-track" aria-hidden="true"><span style={{width:percent+'%'}}/></div>
       <div className="cms-proj-summary-row"><span>Pendentes</span><strong>{taskTotal-taskDone}</strong></div>
       <div className="cms-proj-summary-row"><span>Prazo</span><strong className={'is-'+due.key}>{due.label}</strong></div>
       <div className="cms-proj-summary-row"><span>Cliente</span><strong>{draft.clientName||'Sem cliente'}</strong></div>
       <div className="cms-proj-summary-row"><span>Coleção</span><strong>{draft.collectionTitle||'Sem coleção'}</strong></div>
       <p className="cms-proj-hint"><Icon name="lock" size={13}/> Projeto interno: notas, tarefas e prazos não aparecem no site público.</p>
      </section>

      <section className="cms-proj-attachments" aria-labelledby="cms-proj-attachments-title">
       <div className="cms-proj-attachments-head"><span className="cms-proj-attachments-icon"><Icon name="lock" size={15}/></span><div><h2 id="cms-proj-attachments-title">Anexos privados</h2><p>Indisponíveis neste ambiente.</p></div></div>
      </section>

      {canEdit&&draft.id&&<section className="cms-proj-danger" aria-labelledby="cms-proj-danger-title">
       <div><strong id="cms-proj-danger-title">Excluir este projeto</strong><p>As tarefas são removidas junto. Clientes, coleções e trabalhos não são afetados.</p></div>
       {remove?<div className="cms-proj-confirm"><span>Excluir definitivamente?</span><button type="button" className="cms-proj-danger-button" onClick={erase} disabled={busy}>Confirmar exclusão</button><button type="button" className="cms-proj-secondary" onClick={()=>setRemove(false)} disabled={busy}>Cancelar</button></div>:<button type="button" className="cms-proj-danger-button" onClick={()=>setRemove(true)} disabled={busy}><Icon name="trash" size={14}/> Excluir</button>}
      </section>}
     </aside>
    </div>
   </section>
  </div>
 </section>
}
