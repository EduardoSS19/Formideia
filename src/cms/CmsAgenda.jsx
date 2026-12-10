import {useEffect,useState} from 'react'
import {useCmsDraftGuard} from './useCmsDraftGuard.js'
import './CmsAgenda.css'

const dateFormat=new Intl.DateTimeFormat('pt-BR',{day:'2-digit',month:'2-digit',year:'numeric'})
const timeFormat=new Intl.DateTimeFormat('pt-BR',{hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
const weekdayFormat=new Intl.DateTimeFormat('pt-BR',{weekday:'long'})
const monthFormat=new Intl.DateTimeFormat('pt-BR',{month:'long',year:'numeric'})
const timeZone=Intl.DateTimeFormat().resolvedOptions().timeZone||'local do dispositivo'
const dayStart=date=>new Date(date.getFullYear(),date.getMonth(),date.getDate())
const addDays=(date,n)=>new Date(date.getFullYear(),date.getMonth(),date.getDate()+n)
const monthStart=(date,delta=0)=>new Date(date.getFullYear(),date.getMonth()+delta,1)
const weekStart=date=>addDays(dayStart(date),-(date.getDay()+6)%7)
const sameDay=(a,b)=>dayStart(a).getTime()===dayStart(b).getTime()
const label=date=>dateFormat.format(new Date(date))+' às '+timeFormat.format(new Date(date))
const dateFields=(start,end)=>({startDate:dateFormat.format(new Date(start)),startTime:timeFormat.format(new Date(start)),endDate:dateFormat.format(new Date(end)),endTime:timeFormat.format(new Date(end))})
export function parseAgendaDate(date,time){
 const d=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(date),t=/^(\d{2}):(\d{2})$/.exec(time)
 if(!d||!t)return null
 const [,dd,mm,yyyy]=d.map(Number),[,hh,min]=t.map(Number)
 if(yyyy<1900||yyyy>2200||mm<1||mm>12||dd<1||dd>31||hh>23||min>59)return null
 const result=new Date(yyyy,mm-1,dd,hh,min,0,0)
 return result.getFullYear()===yyyy&&result.getMonth()===mm-1&&result.getDate()===dd&&result.getHours()===hh&&result.getMinutes()===min?result:null
}
function rangeFor(date,view){
 if(view==='day')return [dayStart(date),addDays(date,1)]
 if(view==='week'){const start=weekStart(date);return [start,addDays(start,7)]}
 const month=monthStart(date),end=monthStart(date,1)
 if(view==='month'){const start=weekStart(month);return [start,addDays(start,42)]}
 return [month,end]
}
function stepDate(date,view,delta){
 if(view==='day'||view==='week')return addDays(date,delta*(view==='week'?7:1))
 return monthStart(date,delta)
}
const overlaps=(item,start,end)=>new Date(item.startsAt)<end&&new Date(item.endsAt)>start
const maskDateTime=(value,date)=>{const digits=value.replace(/\D/g,'').slice(0,date?8:4);return date?[digits.slice(0,2),digits.slice(2,4),digits.slice(4)].filter(Boolean).join('/'):[digits.slice(0,2),digits.slice(2)].filter(Boolean).join(':')}
function blank(date=new Date(),hour=null){
 const start=dayStart(date),now=new Date()
 start.setHours(hour??(sameDay(date,now)?Math.min(now.getHours()+1,23):9),0,0,0)
 return {title:'',...dateFields(start,new Date(start.getTime()+3600000)),notes:'',cancelled:false}
}
async function api(url,method='GET',data,signal){
 const csrf=decodeURIComponent(document.cookie.split('; ').find(v=>v.startsWith('csrftoken='))?.slice(10)||'')
 const res=await fetch(url,{method,credentials:'same-origin',cache:'no-store',signal,headers:{Accept:'application/json',...(method==='GET'?{}:{'Content-Type':'application/json','X-CSRFToken':csrf})},...(data?{body:JSON.stringify(data)}:{})})
 if(!res.ok)throw Error(res.status===409?'Já existe um compromisso ativo neste horário.':'Não foi possível concluir a operação. Confira os dados.')
 return res.json()
}
const VIEWS=[['month','Mês'],['week','Semana'],['day','Dia'],['list','Lista']]
function EventButton({item,onOpen,compact=false}){
 return <button type="button" className={'cms-agenda-event'+(item.cancelled?' is-cancelled':'')} onClick={()=>onOpen(item)} aria-label={item.title+', '+label(item.startsAt)+(item.cancelled?', cancelado':'')}><time dateTime={item.startsAt}>{compact?timeFormat.format(new Date(item.startsAt)):label(item.startsAt)}</time><strong>{item.title}</strong>{!compact&&<small>Até {label(item.endsAt)}</small>}{item.cancelled&&<small>Cancelado</small>}</button>
}
function CalendarGrid({date,view,items,onOpen,onDay}){
 const [start]=rangeFor(date,view)
 const days=Array.from({length:view==='month'?42:7},(_,i)=>addDays(start,i))
 return <div className={'cms-agenda-calendar is-'+view} aria-label={view==='month'?'Calendário mensal':'Calendário semanal'}>
 {['Seg','Ter','Qua','Qui','Sex','Sáb','Dom'].map(day=><div key={day} className="cms-agenda-weekday" aria-hidden="true">{day}</div>)}
 {days.map(day=>{
  const events=items.filter(item=>overlaps(item,day,addDays(day,1)))
  return <section key={day.toISOString()} className={'cms-agenda-cell'+(view==='month'&&day.getMonth()!==date.getMonth()?' is-outside':'')+(sameDay(day,new Date())?' is-today':'')} aria-label={dateFormat.format(day)}>
   <button type="button" className="cms-agenda-date" onClick={()=>onDay(day)} aria-label={'Abrir dia '+dateFormat.format(day)} aria-current={sameDay(day,new Date())?'date':undefined}><span>{day.getDate()}</span><small>{view==='week'?weekdayFormat.format(day):events.length?events.length+' comp.':''}</small></button>
   <div className="cms-agenda-cell-events">{events.slice(0,view==='month'?3:events.length).map(item=><EventButton key={item.id} item={item} onOpen={onOpen} compact/>)}</div>
   {view==='month'&&events.length>3&&<button type="button" className="cms-agenda-more" onClick={()=>onDay(day)}>+{events.length-3}</button>}
  </section>
 })}
 </div>
}
function DayTimeline({date,items,onOpen,onCreate,canEdit}){
 const first=dayStart(date),last=addDays(first,1)
 const dayItems=items.filter(item=>overlaps(item,first,last))
 const hourFor=item=>Math.max(0,new Date(item.startsAt)<first?0:new Date(item.startsAt).getHours())
 const hours=Array.from({length:24},(_,hour)=>hour)
 return <div className="cms-agenda-timeline" aria-label="Calendário diário">
 {!dayItems.length&&<p role="status" className="cms-agenda-empty-day">Nenhum compromisso neste dia. {canEdit?'Escolha um horário para adicionar.':''}</p>}
 {hours.map(hour=><section className="cms-agenda-hour" key={hour} aria-label={String(hour).padStart(2,'0')+':00'}>
  <time>{String(hour).padStart(2,'0')}:00</time><div>{dayItems.filter(item=>hourFor(item)===hour).map(item=><EventButton key={item.id} item={item} onOpen={onOpen}/>)}
  {canEdit&&<button type="button" className="cms-agenda-slot" aria-label={'Novo compromisso às '+String(hour).padStart(2,'0')+':00'} onClick={()=>onCreate(hour)}>＋</button>}</div>
 </section>)}
 </div>
}
export function CmsAgenda({site,canEdit}){
 const base='/api/cms/sites/'+encodeURIComponent(site.id)+'/appointments/'
 const [date,setDate]=useState(()=>dayStart(new Date())),[view,setView]=useState('month'),[items,setItems]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState(''),[revision,setRevision]=useState(0),[truncated,setTruncated]=useState(false)
 const [draft,setDraft]=useState(null),[original,setOriginal]=useState(null),[busy,setBusy]=useState(false),[remove,setRemove]=useState(false)
 const dirty=Boolean(draft&&JSON.stringify(draft)!==JSON.stringify(original))
 useCmsDraftGuard(dirty,busy)
 const [start,end]=rangeFor(date,view)
 const from=start.toISOString(),to=end.toISOString()
 useEffect(()=>{
  const controller=new AbortController();setLoading(true);setError('');setItems([]);setTruncated(false)
  const params=new URLSearchParams({from,to})
  api(base+'?'+params,'GET',undefined,controller.signal).then(data=>{if(!controller.signal.aborted){setItems(data.results||[]);setTruncated(Boolean(data.truncated))}}).catch(e=>{if(!controller.signal.aborted)setError(e.message)}).finally(()=>{if(!controller.signal.aborted)setLoading(false)})
  return()=>controller.abort()
 },[base,from,to,revision])
 const open=(item,hour=null)=>{const value=item?{...item,...dateFields(item.startsAt,item.endsAt)}:blank(date,hour);setDraft(value);setOriginal(value);setError('');setRemove(false)}
 const close=()=>{setDraft(null);setOriginal(null);setRemove(false);setRevision(v=>v+1)}
 const save=async e=>{
  e.preventDefault();if(!canEdit||busy)return
  const starts=parseAgendaDate(draft.startDate,draft.startTime),ends=parseAgendaDate(draft.endDate,draft.endTime)
  if(!starts||!ends||ends<=starts){setError('Informe datas válidas no formato DD/MM/AAAA, horários HH:mm e fim após o início.');return}
  setBusy(true);setError('')
  try{const data={title:draft.title,startsAt:starts.toISOString(),endsAt:ends.toISOString(),notes:draft.notes,cancelled:draft.cancelled};await api(draft.id?base+draft.id+'/':base,draft.id?'PUT':'POST',data);setDate(dayStart(starts));close()}catch(e){setError(e.message)}finally{setBusy(false)}
 }
 const erase=async()=>{if(!canEdit||busy||!draft?.id)return;setBusy(true);setError('');try{await api(base+draft.id+'/','DELETE');close()}catch(e){setError(e.message)}finally{setBusy(false)}}
 const openDay=day=>{setDate(day);setView('day')}
 const heading=view==='day'?weekdayFormat.format(date)+', '+dateFormat.format(date):view==='week'?dateFormat.format(start)+' – '+dateFormat.format(addDays(end,-1)):monthFormat.format(date)
 return <section className="cms-workspace-modules cms-agenda" lang="pt-BR"><header><p className="cms-eyebrow">GESTÃO · HORÁRIOS</p><h1>Agenda.</h1><p>Organize compromissos internos, sem envio de reservas ou notificações a clientes.</p><small>Fuso horário deste dispositivo: <strong>{timeZone}</strong> · Horário de 24 horas</small></header>{error&&<p className="cms-agenda-error" role="alert">{error}</p>}
 {draft?<form className="cms-agenda-fields" onSubmit={save}>
 <h2>{draft.id?'Editar compromisso':'Novo compromisso'}</h2>
 <label>Título<input required maxLength={160} value={draft.title} disabled={!canEdit||busy} onChange={e=>setDraft({...draft,title:e.target.value})}/></label>
 <div className="cms-agenda-date-fields">{[['startDate','Data de início','DD/MM/AAAA'],['startTime','Hora de início','HH:mm'],['endDate','Data de fim','DD/MM/AAAA'],['endTime','Hora de fim','HH:mm']].map(([key,name,placeholder])=><label key={key}>{name}<input required inputMode="numeric" placeholder={placeholder} maxLength={key.endsWith('Date')?10:5} value={draft[key]} disabled={!canEdit||busy} onChange={e=>setDraft({...draft,[key]:maskDateTime(e.target.value,key.endsWith('Date'))})}/><small>{placeholder}</small></label>)}</div>
 <label>Anotações privadas<textarea maxLength={4000} value={draft.notes} disabled={!canEdit||busy} onChange={e=>setDraft({...draft,notes:e.target.value})}/></label>
 <label><input type="checkbox" checked={draft.cancelled} disabled={!canEdit||busy} onChange={e=>setDraft({...draft,cancelled:e.target.checked})}/> Cancelado (libera o horário)</label>
 <div className="cms-agenda-actions">{canEdit&&<button className="cms-primary-button" disabled={busy}>Salvar compromisso</button>}<button type="button" disabled={busy} onClick={()=>{if(!dirty||window.confirm('Descartar alterações?'))close()}}>Voltar</button>{canEdit&&draft.id&&<button type="button" disabled={busy} onClick={()=>setRemove(true)}>Excluir</button>}</div>
 {remove&&<div className="cms-agenda-actions" role="group" aria-label="Confirmar exclusão"><p>Excluir compromisso?</p><button type="button" disabled={busy} onClick={erase}>Confirmar exclusão</button><button type="button" disabled={busy} onClick={()=>setRemove(false)}>Cancelar</button></div>}
 </form>:<>
 <div className="cms-agenda-controls"><div className="cms-agenda-view-switch" role="group" aria-label="Visualização da agenda">{VIEWS.map(([id,name])=><button type="button" key={id} aria-pressed={view===id} onClick={()=>setView(id)}>{name}</button>)}</div>{canEdit&&<button type="button" className="cms-primary-button" onClick={()=>open(null)}>＋ Novo compromisso</button>}</div>
 <div className="cms-agenda-nav"><button type="button" onClick={()=>setDate(d=>stepDate(d,view,-1))} aria-label="Período anterior">‹</button><h2 aria-live="polite">{heading}</h2><button type="button" onClick={()=>setDate(d=>stepDate(d,view,1))} aria-label="Próximo período">›</button><button type="button" onClick={()=>setDate(dayStart(new Date()))}>Hoje</button></div>
 {loading?<p role="status">Carregando agenda…</p>:error?<button type="button" onClick={()=>setRevision(v=>v+1)}>Tentar novamente</button>:<>
 {['month','week'].includes(view)?<CalendarGrid date={date} view={view} items={items} onOpen={open} onDay={openDay}/>:view==='day'?<DayTimeline date={date} items={items} onOpen={open} onCreate={hour=>open(null,hour)} canEdit={canEdit}/>:<div className="cms-agenda-list" aria-label="Lista de compromissos">{items.length?items.map(item=><EventButton key={item.id} item={item} onOpen={open}/>):<p>Nenhum compromisso neste período.</p>}</div>}
 {truncated&&<p role="status">Há mais de 500 compromissos no período. São exibidos os primeiros 500.</p>}
 </>}
 </>}</section>
}
