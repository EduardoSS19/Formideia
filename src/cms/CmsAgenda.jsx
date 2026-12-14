import {useEffect,useState} from 'react'
import {useCmsDraftGuard} from './useCmsDraftGuard.js'
import {
  AGENDA_TIME_ZONE,
  AGENDA_VIEWS,
  agendaPeriod,
  formatLongDay,
  formatTime,
  formatTimeRange,
  formatZoneOffset,
  fromInputValue,
  groupItemsByDay,
  movePeriod,
  overlaps,
  startOfZonedDay,
  toInputValue,
} from './agendaDates.js'
import './CmsAgenda.css'

const blank=()=>{
  const start=new Date(Math.ceil((Date.now()+3600000)/3600000)*3600000)
  return {title:'',startsAt:toInputValue(start),endsAt:toInputValue(new Date(start.getTime()+3600000)),notes:'',cancelled:false}
}

async function api(url,method='GET',data,signal){
  const csrf=decodeURIComponent(document.cookie.split('; ').find(value=>value.startsWith('csrftoken='))?.slice(10)||'')
  let response
  try{
    response=await fetch(url,{method,credentials:'same-origin',cache:'no-store',signal,headers:{Accept:'application/json',...(method==='GET'?{}:{'Content-Type':'application/json','X-CSRFToken':csrf})},...(data?{body:JSON.stringify(data)}:{})})
  }catch(cause){
    if(cause?.name==='AbortError')throw cause
    throw Error('Não foi possível conectar à agenda. Confira a conexão e tente novamente.')
  }
  if(!response.ok){
    if(response.status===409)throw Error('Já existe um compromisso ativo neste horário.')
    if(response.status===403||response.status===401)throw Error('Você não tem permissão para alterar a agenda deste site.')
    if(response.status===404)throw Error('Este compromisso não existe mais. Atualize a agenda.')
    throw Error('Não foi possível concluir a operação. Confira os dados e tente novamente.')
  }
  return response.json()
}

function ItemButton({item,onOpen,compact=false}){
  return <button type="button" className={'cms-agenda-item'+(item.cancelled?' is-cancelled':'')+(compact?' is-compact':'')} onClick={()=>onOpen(item)}>
    <span className="cms-agenda-item-time">{formatTime(item.startsAt)}</span>
    <span className="cms-agenda-item-body"><strong>{item.title}</strong><small>{formatTimeRange(item.startsAt,item.endsAt)}{item.cancelled?' · Cancelado':''}</small></span>
  </button>
}

function MonthCalendar({period,items,onOpen,onPick}){
  return <div className="cms-agenda-month" role="group" aria-label="Calendário do mês">
    <div className="cms-agenda-weekdays" aria-hidden="true">{['seg','ter','qua','qui','sex','sáb','dom'].map(day=><span key={day}>{day}</span>)}</div>
    <div className="cms-agenda-month-grid">
      {period.days.map(day=>{
        const entries=items.filter(item=>overlaps(item,day)).sort((a,b)=>new Date(a.startsAt)-new Date(b.startsAt))
        return <button type="button" key={day.key} className={'cms-agenda-cell'+(day.inMonth?'':' is-outside')+(entries.length?' has-items':'')} onClick={()=>onPick(day.start)} aria-label={entries.length?`${day.long}: ${entries.map(item=>`${formatTime(item.startsAt)} ${item.title}`).join('; ')}`:`${day.long}, sem compromissos`}>
          <span className="cms-agenda-cell-day">{day.day}</span>
          {entries.slice(0,2).map(item=><span className={'cms-agenda-chip'+(item.cancelled?' is-cancelled':'')} key={item.id}>{formatTime(item.startsAt)} {item.title}</span>)}
          {entries.length>2&&<span className="cms-agenda-more">+{entries.length-2}</span>}
          {entries.length>0&&<span className="cms-agenda-dot" aria-hidden="true"/>}
        </button>
      })}
    </div>
    {items.length===0&&<p className="cms-agenda-empty" role="status">Nenhum compromisso neste mês.</p>}
  </div>
}

function WeekCalendar({period,items,onOpen,onPick}){
  return <div className="cms-agenda-week">{period.days.map(day=>{
    const entries=items.filter(item=>overlaps(item,day)).sort((a,b)=>new Date(a.startsAt)-new Date(b.startsAt))
    return <article className={'cms-agenda-weekday'+(day.key===period.days[0].key?' is-first':'')} key={day.key}>
      <button type="button" className="cms-agenda-weekday-head" onClick={()=>onPick(day.start)}>{day.short}{entries.length>0&&<span>{entries.length}</span>}</button>
      <div className="cms-agenda-weekday-items">{entries.map(item=><ItemButton compact key={item.id} item={item} onOpen={onOpen}/>)}{!entries.length&&<p className="cms-agenda-empty-small">Livre</p>}</div>
    </article>
  })}</div>
}

function DayAgenda({period,items,onOpen}){
  const entries=items.filter(item=>overlaps(item,period)).sort((a,b)=>new Date(a.startsAt)-new Date(b.startsAt))
  if(!entries.length)return <p className="cms-agenda-empty" role="status">Nenhum compromisso neste dia.</p>
  return <div className="cms-agenda-day">{entries.map(item=><ItemButton key={item.id} item={item} onOpen={onOpen}/>)}</div>
}

function ListAgenda({items,onOpen}){
  const groups=groupItemsByDay(items)
  if(!groups.length)return <p className="cms-agenda-empty" role="status">Nenhum compromisso nos próximos 30 dias.</p>
  return <div className="cms-agenda-list">{groups.map(group=><section key={group.key} aria-label={formatLongDay(group.start)}><h3>{formatLongDay(group.start)}</h3>{group.items.map(item=><ItemButton key={item.id} item={item} onOpen={onOpen}/>)}</section>)}</div>
}

export function CmsAgenda({site,canEdit}){
  const base='/api/cms/sites/'+encodeURIComponent(site.id)+'/appointments/'
  const [view,setView]=useState('month')
  const [cursor,setCursor]=useState(()=>new Date())
  const [items,setItems]=useState([])
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState('')
  const [revision,setRevision]=useState(0)
  const [truncated,setTruncated]=useState(false)
  const [draft,setDraft]=useState(null)
  const [original,setOriginal]=useState(null)
  const [busy,setBusy]=useState(false)
  const [remove,setRemove]=useState(false)
  const dirty=Boolean(draft&&JSON.stringify(draft)!==JSON.stringify(original))
  const period=agendaPeriod(view,cursor)
  const cursorMs=cursor.getTime()
  useCmsDraftGuard(dirty,busy)
  useEffect(()=>{
    const controller=new AbortController()
    const range=agendaPeriod(view,new Date(cursorMs))
    const params=new URLSearchParams({from:range.start.toISOString(),to:range.end.toISOString()})
    setLoading(true)
    setError('')
    api(base+'?'+params,'GET',undefined,controller.signal)
      .then(data=>{if(!controller.signal.aborted){setItems(data.results||[]);setTruncated(Boolean(data.truncated))}})
      .catch(cause=>{if(!controller.signal.aborted)setError(cause.message||'Não foi possível carregar a agenda.')})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false)})
    return()=>controller.abort()
  },[base,view,cursorMs,revision])
  const open=item=>{
    const value=item?{id:item.id,title:item.title,startsAt:toInputValue(item.startsAt),endsAt:toInputValue(item.endsAt),notes:item.notes||'',cancelled:Boolean(item.cancelled)}:blank()
    setDraft(value)
    setOriginal(value)
    setError('')
    setRemove(false)
  }
  const close=()=>{setDraft(null);setOriginal(null);setRemove(false);setRevision(value=>value+1)}
  const save=async event=>{
    event.preventDefault()
    if(!canEdit||busy)return
    const start=fromInputValue(draft.startsAt)
    const end=fromInputValue(draft.endsAt)
    if(!draft.title.trim()){setError('Informe um título para o compromisso.');return}
    if(!start||!end||end<=start){setError('O fim precisa ser depois do início.');return}
    if(end-start>7*86400000){setError('Um compromisso pode durar no máximo 7 dias.');return}
    setBusy(true)
    setError('')
    try{
      const data={title:draft.title.trim(),startsAt:start.toISOString(),endsAt:end.toISOString(),notes:draft.notes,cancelled:draft.cancelled}
      const saved=await api(draft.id?base+draft.id+'/':base,draft.id?'PUT':'POST',data)
      setCursor(startOfZonedDay(saved.startsAt))
      close()
    }catch(cause){
      setError(cause.message)
    }finally{
      setBusy(false)
    }
  }
  const erase=async()=>{
    if(!canEdit||busy||!draft?.id)return
    setBusy(true)
    try{
      await api(base+draft.id+'/','DELETE')
      close()
    }catch(cause){
      setError(cause.message)
    }finally{
      setBusy(false)
    }
  }
  return <section className="cms-workspace-modules cms-agenda" data-view={view}>
    <header><p className="cms-eyebrow">GESTÃO · HORÁRIOS</p><h1>Agenda.</h1><p>Compromissos internos, sem reservas nem notificações para clientes. Todos os horários usam o fuso <strong>{AGENDA_TIME_ZONE}</strong> ({formatZoneOffset()}).</p></header>
    {draft?<form className="cms-agenda-fields" aria-label="Compromisso" aria-busy={busy} onSubmit={save}>
      <label>Título<input required maxLength={160} value={draft.title} disabled={!canEdit||busy} onChange={event=>setDraft({...draft,title:event.target.value})}/></label>
      <div className="cms-agenda-row">
        <label>Início<input type="datetime-local" required value={draft.startsAt} disabled={!canEdit||busy} onChange={event=>setDraft({...draft,startsAt:event.target.value})}/></label>
        <label>Fim<input type="datetime-local" required value={draft.endsAt} disabled={!canEdit||busy} onChange={event=>setDraft({...draft,endsAt:event.target.value})}/></label>
      </div>
      <p className="cms-agenda-hint">Datas em DD/MM/AAAA e horas em 24h, no fuso {AGENDA_TIME_ZONE}.</p>
      <label>Anotações privadas<textarea maxLength={4000} value={draft.notes} disabled={!canEdit||busy} onChange={event=>setDraft({...draft,notes:event.target.value})}/></label>
      <label className="cms-agenda-check"><input type="checkbox" checked={draft.cancelled} disabled={!canEdit||busy} onChange={event=>setDraft({...draft,cancelled:event.target.checked})}/> Cancelado (libera o horário)</label>
      {error&&<p className="cms-agenda-error" role="alert">{error}</p>}
      <div className="cms-agenda-actions">
        {canEdit&&<button className="cms-primary-button" disabled={busy}>Salvar compromisso</button>}
        <button type="button" disabled={busy} onClick={()=>{if(!dirty||window.confirm('Descartar alterações?'))close()}}>Voltar</button>
        {canEdit&&draft.id&&<button type="button" disabled={busy} onClick={()=>setRemove(true)}>Excluir</button>}
      </div>
      {remove&&<div className="cms-agenda-confirm" role="alert"><p>Excluir este compromisso?</p><button type="button" disabled={busy} onClick={erase}>Confirmar exclusão</button><button type="button" disabled={busy} onClick={()=>setRemove(false)}>Cancelar</button></div>}
    </form>:<>
      <div className="cms-agenda-toolbar">
        <div className="cms-agenda-viewswitch" role="group" aria-label="Visualização da agenda">{AGENDA_VIEWS.map(option=><button type="button" key={option.id} aria-pressed={view===option.id} className={view===option.id?'is-active':undefined} onClick={()=>setView(option.id)}>{option.label}</button>)}</div>
        <div className="cms-agenda-nav">
          <button type="button" onClick={()=>setCursor(value=>movePeriod(value,view,-1))}>Anterior</button>
          <strong aria-live="polite">{period.label}</strong>
          <button type="button" onClick={()=>setCursor(value=>movePeriod(value,view,1))}>Próximo</button>
          <button type="button" onClick={()=>setCursor(new Date())}>Hoje</button>
          {canEdit&&<button type="button" className="cms-primary-button" onClick={()=>open(null)}>Novo compromisso</button>}
        </div>
      </div>
      {error&&<div className="cms-agenda-feedback" role="alert"><p>{error}</p><button type="button" onClick={()=>setRevision(value=>value+1)}>Tentar novamente</button></div>}
      {loading?<p className="cms-agenda-empty" role="status">Carregando agenda…</p>:!error&&(view==='month'?<MonthCalendar period={period} items={items} onOpen={open} onPick={date=>{setCursor(date);setView('day')}}/>:view==='week'?<WeekCalendar period={period} items={items} onOpen={open} onPick={date=>{setCursor(date);setView('day')}}/>:view==='day'?<DayAgenda period={period} items={items} onOpen={open}/>:<ListAgenda items={items} onOpen={open}/>)}
      {truncated&&<p className="cms-agenda-note" role="status">Há mais de 500 compromissos no período. A lista está limitada aos primeiros 500.</p>}
      <p className="cms-agenda-note">Fuso {AGENDA_TIME_ZONE} ({formatZoneOffset()}) · datas em DD/MM/AAAA · horas em 24h.</p>
    </>}
  </section>
}
