import {useEffect,useState} from 'react'
import {useCmsDraftGuard} from './useCmsDraftGuard.js'
import './CmsCommercialCatalog.css'

const KIND_ORDER=['physical','digital','service']
const KINDS={
 physical:{label:'Produto físico',short:'Físico',description:'Peça, obra ou objeto com estoque opcional.'},
 digital:{label:'Produto digital',short:'Digital',description:'Arquivo ou entrega digital, sem estoque.'},
 service:{label:'Serviço',short:'Serviço',description:'Atendimento, projeto ou consultoria.'},
}
const STATUS=[
 {value:'all',label:'Todos'},
 {value:'active',label:'Ativos'},
 {value:'inactive',label:'Inativos'},
 {value:'sold-out',label:'Sem estoque'},
]
const money=value=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format((Number(value)||0)/100)
const parse=value=>{
 const text=String(value).trim().replace(',','.')
 if(!/^\d{1,10}(\.\d{1,2})?$/.test(text))return NaN
 const [whole,fraction='']=text.split('.')
 return Number(whole)*100+Number(fraction.padEnd(2,'0'))
}
const priceInput=value=>(Number(value||0)/100).toFixed(2).replace('.',',')
function blank(){return {title:'',description:'',kind:'physical',price:'0,00',stock:'',active:true,work:null}}
function availability(row){
 if(!row.active)return {label:'Inativo',tone:'inactive'}
 if(row.kind==='physical'&&row.stock===0)return {label:'Sem estoque',tone:'sold'}
 if(row.kind==='physical'&&row.stock!==null&&row.stock!==undefined)return {label:`${row.stock} em estoque`,tone:'active'}
 return {label:'Disponível',tone:'active'}
}
function stockLabel(row){
 if(row.kind==='digital')return 'Entrega digital'
 if(row.kind==='service')return 'Serviço sob demanda'
 if(row.stock===null||row.stock===undefined)return 'Estoque não controlado'
 return row.stock===0?'Sem unidades':`${row.stock} ${row.stock===1?'unidade':'unidades'}`
}
function categoryLabel(work){
 return work?.category?.title||work?.category||'Acervo'
}

async function api(url,method='GET',data,signal){
 const csrf=decodeURIComponent(document.cookie.split('; ').find(value=>value.startsWith('csrftoken='))?.slice(10)||'')
 const response=await fetch(url,{method,credentials:'same-origin',cache:'no-store',signal,headers:{Accept:'application/json',...(method==='GET'?{}:{'Content-Type':'application/json','X-CSRFToken':csrf})},...(data?{body:JSON.stringify(data)}:{})})
 if(!response.ok){
  let code=''
  try{code=(await response.json())?.error||''}catch{}
  if(code==='invalid_product')throw Error('Confira os dados do item. O acervo vinculado precisa pertencer a este site.')
  if(code==='not_found')throw Error('Este item não existe mais. Volte ao catálogo e tente novamente.')
  throw Error('Não foi possível concluir. Confira os dados e suas permissões.')
 }
 return response.json()
}

const PATHS={
 plus:<><path d="M12 5v14"/><path d="M5 12h14"/></>,
 search:<><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></>,
 back:<><path d="M15 18l-6-6 6-6"/></>,
 check:<><path d="M20 6 9 17l-5-5"/></>,
 close:<><path d="M6 6l12 12"/><path d="M18 6 6 18"/></>,
 arrow:<><path d="M5 12h14"/><path d="m13 6 6 6-6 6"/></>,
 alert:<><path d="M12 3 2.8 20h18.4L12 3Z"/><path d="M12 9v5"/><path d="M12 17h.01"/></>,
 box:<><path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z"/><path d="m4 7.5 8 4.5 8-4.5"/><path d="M12 12v9"/></>,
 digital:<><rect x="3.5" y="4" width="17" height="13" rx="2"/><path d="M8 21h8"/><path d="M12 17v4"/><path d="m9 10 3 3 3-3"/></>,
 service:<><path d="m12 3 2.4 5.5L20 10l-4.4 4.1L16.8 20 12 17.1 7.2 20l1.2-5.9L4 10l5.6-1.5L12 3Z"/></>,
 image:<><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m4 17 5-5 4 4 3-3 4 4"/></>,
 link:<><path d="M10 13a5 5 0 0 0 7.5.5l2-2a5 5 0 0 0-7-7l-1.1 1.1"/><path d="M14 11a5 5 0 0 0-7.5-.5l-2 2a5 5 0 0 0 7 7l1.1-1.1"/></>,
 trash:<><path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="m6 7 1 13h10l1-13"/><path d="M10 11v5M14 11v5"/></>,
 empty:<><path d="M4 8.5 12 4l8 4.5V19a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19V8.5Z"/><path d="M4 8.5 12 13l8-4.5"/><path d="M12 13v7"/></>,
 refresh:<><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></>,
 tag:<><path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8Z"/><circle cx="7.5" cy="7.5" r="1.4"/></>,
 layers:<><path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5"/><path d="m3 16 9 5 9-5"/></>,
}
function Icon({name,size=18}){
 return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{PATHS[name]||PATHS.box}</svg>
}

function CardMedia({row}){
 return <span className="cms-cat-card-media">
  {row.work?.image
   ?<img src={row.work.image} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer"/>
   :<span className="cms-cat-card-placeholder"><Icon name={row.kind==='physical'?'box':row.kind==='digital'?'digital':'service'} size={30}/></span>}
  <span className="cms-cat-card-badges">
   <span className="cms-cat-kind-chip">{KINDS[row.kind].short}</span>
   <span className={'cms-cat-state cms-cat-state-'+availability(row).tone}>{availability(row).label}</span>
  </span>
 </span>
}

export function CmsCommercialCatalog({site,canEdit}){
 const prefix='/api/cms/sites/'+encodeURIComponent(site.id)+'/',base=prefix+'products/'
 const [rows,setRows]=useState([]),[offset,setOffset]=useState(0),[more,setMore]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(''),[version,setVersion]=useState(0)
 const [search,setSearch]=useState(''),[kindFilter,setKindFilter]=useState('all'),[statusFilter,setStatusFilter]=useState('all')
 const [draft,setDraft]=useState(null),[original,setOriginal]=useState(null),[busy,setBusy]=useState(false),[showErrors,setShowErrors]=useState(false),[notice,setNotice]=useState(''),[remove,setRemove]=useState(false)
 const [query,setQuery]=useState(''),[works,setWorks]=useState([]),[worksLoading,setWorksLoading]=useState(false),[worksError,setWorksError]=useState(''),[worksVersion,setWorksVersion]=useState(0)
 const dirty=Boolean(draft&&JSON.stringify(draft)!==JSON.stringify(original))
 useCmsDraftGuard(dirty,busy)
 const editing=Boolean(draft)

 useEffect(()=>{
  const controller=new AbortController()
  setLoading(true);setError('')
  const timer=setTimeout(()=>api(base+'?'+new URLSearchParams({offset,q:search,kind:kindFilter,status:statusFilter}),'GET',undefined,controller.signal)
   .then(data=>{if(!controller.signal.aborted){setRows(data.results||[]);setMore(Boolean(data.hasMore))}})
   .catch(cause=>{if(!controller.signal.aborted)setError(cause.message)})
   .finally(()=>{if(!controller.signal.aborted)setLoading(false)}),150)
  return()=>{clearTimeout(timer);controller.abort()}
 },[base,offset,version,search,kindFilter,statusFilter])

 useEffect(()=>{
  if(!editing||!canEdit)return undefined
  const controller=new AbortController()
  const timer=setTimeout(()=>{
   setWorksLoading(true);setWorksError('')
   api(prefix+'works/?'+new URLSearchParams({q:query,limit:12,offset:0,status:'all'}),'GET',undefined,controller.signal)
    .then(data=>{if(!controller.signal.aborted)setWorks(data.results||[])})
    .catch(cause=>{if(!controller.signal.aborted)setWorksError(cause.message)})
    .finally(()=>{if(!controller.signal.aborted)setWorksLoading(false)})
  },180)
  return()=>{clearTimeout(timer);controller.abort()}
 },[editing,canEdit,prefix,query,worksVersion])

 const filtered=Boolean(search.trim()||kindFilter!=='all'||statusFilter!=='all')
 const resetFilters=()=>{setSearch('');setKindFilter('all');setStatusFilter('all');setOffset(0)}
 const stats=rows.reduce((total,row)=>{total.items+=1;if(row.active)total.active+=1;if(!row.active)total.inactive+=1;if(row.kind==='physical'&&row.stock===0)total.sold+=1;return total},{items:0,active:0,inactive:0,sold:0})

 function open(item){
  const value=item
   ?{id:item.id,title:item.title,description:item.description,kind:item.kind,price:priceInput(item.priceCents),stock:item.stock??'',active:item.active,work:item.work?{id:item.work.id,title:item.work.title,image:item.work.image,published:item.work.published,category:item.work.category}:null}
   :blank()
  setDraft(value);setOriginal(value);setShowErrors(false);setError('');setNotice('');setRemove(false)
  setQuery('');setWorks([]);setWorksError('');setWorksLoading(false)
 }
 function close(message=''){
  setDraft(null);setOriginal(null);setShowErrors(false);setRemove(false);setQuery('');setWorks([]);setWorksError('');setWorksLoading(false)
  setVersion(value=>value+1)
  if(message)setNotice(message)
 }
 function patch(key,value){
  setDraft(current=>({...current,[key]:value,...(key==='kind'&&value!=='physical'?{stock:''}:{})}))
 }
 function selectWork(work){
  if(!canEdit||busy)return
  setDraft(current=>current.work?.id===work.id
   ?{...current,work:null}
   :{...current,work:{id:work.id,title:work.title,image:work.image,published:work.published,category:work.category}})
 }

 const price=draft?parse(draft.price):NaN
 const stock=draft?.stock===''||draft?.kind!=='physical'?null:Number(draft.stock)
 const stockValid=stock===null||(Number.isInteger(stock)&&stock>=0&&stock<=1000000)
 const issues={}
 if(draft&&!draft.title.trim())issues.title='Informe um título para o item.'
 if(draft&&(!Number.isSafeInteger(price)||price<0||price>100000000000))issues.price='Use um valor como 150,00.'
 if(draft&&!stockValid)issues.stock='Informe um número inteiro entre 0 e 1.000.000.'
 const valid=Object.keys(issues).length===0
 const liveStatus=draft?(!draft.active?{label:'Inativo',tone:'inactive'}:draft.kind==='physical'&&stock===0?{label:'Sem estoque',tone:'sold'}:{label:'Disponível',tone:'active'}):null

 async function save(event){
  event.preventDefault()
  if(!canEdit||busy)return
  if(!valid){setShowErrors(true);setError('Revise os campos destacados antes de salvar.');return}
  setBusy(true);setError('');setShowErrors(false)
  try{
   await api(draft.id?base+draft.id+'/':base,draft.id?'PUT':'POST',{title:draft.title.trim(),description:draft.description,kind:draft.kind,priceCents:price,stock,active:draft.active,workId:draft.work?.id??null})
   close(draft.id?'Item atualizado.':'Item criado.')
  }catch(cause){setError(cause.message)}finally{setBusy(false)}
 }
 async function erase(){
  if(!canEdit||busy||!draft?.id)return
  setBusy(true);setError('')
  try{await api(base+draft.id+'/','DELETE');close('Item excluído.')}
  catch(cause){setError(cause.message)}finally{setBusy(false)}
 }

 return <section className="cms-workspace-modules cms-commercial">
  {!draft&&<header className="cms-cat-heading">
   <div className="cms-cat-heading-copy">
    <p className="cms-eyebrow">GESTÃO · CATÁLOGO</p>
    <h1>Catálogo comercial<span>.</span></h1>
    <p>Organize produtos, serviços e peças do acervo em um só lugar. Uso interno: nada é publicado automaticamente e nenhum pagamento ou pedido é processado.</p>
   </div>
   <div className="cms-cat-heading-actions">
    <span className="cms-cat-badge"><span aria-hidden="true"/> Sem checkout</span>
    {canEdit&&<button type="button" className="cms-primary-button" onClick={()=>open(null)}><Icon name="plus" size={16}/> Novo item</button>}
   </div>
  </header>}

  {notice&&<div className="cms-cat-notice" role="status"><span className="cms-cat-notice-icon"><Icon name="check" size={15}/></span><span>{notice}</span><button type="button" aria-label="Fechar aviso" onClick={()=>setNotice('')}><Icon name="close" size={14}/></button></div>}

  {!draft&&<div className="cms-cat-library">
   <div className="cms-cat-library-head">
    <div><h2>Itens do catálogo</h2><p>{stats.items?`${stats.items} ${stats.items===1?'item nesta página':'itens nesta página'} · ${stats.active} ${stats.active===1?'ativo':'ativos'}${stats.sold?` · ${stats.sold} sem estoque`:''}`:'Produtos, serviços e vínculos com o acervo.'}</p></div>
    {filtered&&<button type="button" className="cms-cat-clear" onClick={resetFilters}><Icon name="close" size={13}/> Limpar filtros</button>}
   </div>

   <div className="cms-cat-filters">
    <label className="cms-cat-search">
     <span className="cms-cat-sr">Buscar no catálogo</span>
     <Icon name="search" size={17}/>
     <input type="search" value={search} maxLength={160} placeholder="Buscar por nome ou descrição" onChange={event=>{setSearch(event.target.value);setOffset(0)}}/>
     {search&&<button type="button" aria-label="Limpar busca" onClick={()=>{setSearch('');setOffset(0)}}><Icon name="close" size={14}/></button>}
    </label>
    <div className="cms-cat-filter-row" role="group" aria-label="Filtrar por tipo">
     <span className="cms-cat-filter-label">Tipo</span>
     <div className="cms-cat-chips">
      <button type="button" aria-pressed={kindFilter==='all'} onClick={()=>{setKindFilter('all');setOffset(0)}}>Todos</button>
      {KIND_ORDER.map(kind=><button key={kind} type="button" aria-pressed={kindFilter===kind} onClick={()=>{setKindFilter(kind);setOffset(0)}}>{KINDS[kind].short}</button>)}
     </div>
    </div>
    <div className="cms-cat-filter-row" role="group" aria-label="Filtrar por situação">
     <span className="cms-cat-filter-label">Situação</span>
     <div className="cms-cat-chips">
      {STATUS.map(status=><button key={status.value} type="button" aria-pressed={statusFilter===status.value} onClick={()=>{setStatusFilter(status.value);setOffset(0)}}>{status.label}</button>)}
     </div>
    </div>
   </div>

   {loading?<div className="cms-cat-skeleton" role="status" aria-live="polite"><span className="cms-cat-sr">Carregando catálogo…</span>{[0,1,2,3].map(item=><span key={item}/>)}</div>
    :error?<div className="cms-cat-empty cms-cat-empty-error"><span className="cms-cat-state-icon"><Icon name="alert" size={24}/></span><h2>Não foi possível carregar o catálogo</h2><p>{error}</p><button type="button" className="cms-primary-button" onClick={()=>setVersion(value=>value+1)}><Icon name="refresh" size={15}/> Tentar novamente</button></div>
    :rows.length?<div className="cms-cat-grid">{rows.map(row=><button key={row.id} type="button" className="cms-cat-card" onClick={()=>open(row)} aria-label={`Abrir ${row.title}`}>
     <CardMedia row={row}/>
     <span className="cms-cat-card-body">
      <span className="cms-cat-card-title-row"><strong>{row.title}</strong><span className="cms-cat-card-arrow" aria-hidden="true"><Icon name="arrow" size={14}/></span></span>
      <span className="cms-cat-desc">{row.description||'Sem descrição. Abra o item para revisar os detalhes.'}</span>
      <span className="cms-cat-card-foot">
       <span className="cms-cat-price">{money(row.priceCents)}</span>
       <span className="cms-cat-stock">{stockLabel(row)}</span>
      </span>
      <span className="cms-cat-linked">{row.work?<><Icon name="link" size={13}/><span>{row.work.title}</span></>:<><Icon name="layers" size={13}/><span>Sem vínculo com o acervo</span></>}</span>
     </span>
    </button>)}</div>
    :<div className="cms-cat-empty"><span className="cms-cat-state-icon"><Icon name={filtered?'search':'empty'} size={25}/></span><h2>{filtered?'Nenhum item corresponde aos filtros':'Seu catálogo ainda está vazio'}</h2><p>{filtered?'Ajuste a busca ou limpe os filtros para ver todos os itens deste site.':'Cadastre produtos, serviços ou peças do acervo para consultar preço, disponibilidade e vínculos em um só lugar.'}</p>{filtered?<button type="button" className="cms-primary-button" onClick={resetFilters}>Limpar filtros</button>:canEdit?<button type="button" className="cms-primary-button" onClick={()=>open(null)}><Icon name="plus" size={15}/> Criar primeiro item</button>:<p className="cms-cat-muted">Você tem acesso somente para leitura.</p>}</div>}

   {(rows.length||offset)&&!loading&&!error&&<div className="cms-cat-pagination"><button type="button" disabled={!offset} onClick={()=>setOffset(value=>Math.max(0,value-30))}><Icon name="back" size={14}/> Anterior</button><span>Página {Math.floor(offset/30)+1}</span><button type="button" disabled={!more} onClick={()=>setOffset(value=>value+30)}>Próxima <Icon name="arrow" size={14}/></button></div>}
  </div>}

  {draft&&<form className="cms-cat-editor" onSubmit={save} noValidate>
   <div className="cms-cat-toolbar">
    <button type="button" className="cms-cat-back" onClick={()=>{if(!dirty||window.confirm('Descartar alterações?'))close()}} disabled={busy}><Icon name="back" size={16}/> Catálogo</button>
    <div className="cms-cat-toolbar-status">
     <span className={'cms-cat-save-state'+(busy?' is-busy':dirty?' is-dirty':' is-saved')}><span className="cms-cat-save-dot" aria-hidden="true"/>{busy?'Salvando…':dirty?'Alterações não salvas':draft.id?'Sem alterações':'Novo item'}</span>
     {!canEdit&&<span className="cms-cat-readonly">Somente leitura</span>}
    </div>
    {canEdit&&<button type="submit" className="cms-primary-button" disabled={busy||(!dirty&&Boolean(draft.id))}><Icon name={busy?'refresh':'check'} size={15}/> {draft.id?'Salvar alterações':'Criar item'}</button>}
   </div>

   {error&&<div className="cms-cat-alert" role="alert"><Icon name="alert" size={17}/><span>{error}</span><button type="button" aria-label="Fechar erro" onClick={()=>setError('')}><Icon name="close" size={14}/></button></div>}

   <section className="cms-cat-document">
    <header className="cms-cat-document-head">
     <div className="cms-cat-document-copy">
      <p className="cms-eyebrow">{draft.id?'ITEM DO CATÁLOGO':'NOVO ITEM'}</p>
      <h1>{draft.title.trim()||'Item sem título'}</h1>
      <p>{draft.work?`Vinculado a ${draft.work.title}. A capa do acervo é usada como referência visual.`:'Sem vínculo com o acervo. Você pode conectar um trabalho publicado ou em rascunho deste site.'}</p>
     </div>
     <div className="cms-cat-document-side">
      <span className={'cms-cat-state cms-cat-state-'+liveStatus.tone}>{liveStatus.label}</span>
      <span className="cms-cat-document-price">{money(price)}</span>
     </div>
    </header>

    <div className="cms-cat-editor-grid">
     <div className="cms-cat-main">
      <div className="cms-cat-fields">
       <label className="cms-cat-field cms-cat-field-wide">
        <span className="cms-cat-label-row"><strong>Título do item</strong><span className="cms-cat-counter">{draft.title.length}/160</span></span>
        <input id="cms-catalog-title" maxLength={160} value={draft.title} disabled={!canEdit||busy} aria-invalid={showErrors&&Boolean(issues.title)} aria-describedby={showErrors&&issues.title?'cms-catalog-title-error':undefined} onChange={event=>patch('title',event.target.value)} placeholder="Ex.: Gravura em linoleogravura"/>
        {showErrors&&issues.title&&<span className="cms-cat-field-error" id="cms-catalog-title-error">{issues.title}</span>}
       </label>

       <fieldset className="cms-cat-field cms-cat-field-wide cms-cat-kinds-field">
        <legend className="cms-cat-label">Tipo de item</legend>
        <div className="cms-cat-kinds">
         {KIND_ORDER.map(kind=><button key={kind} type="button" aria-pressed={draft.kind===kind} disabled={!canEdit||busy} onClick={()=>patch('kind',kind)}>
          <span className="cms-cat-kind-icon"><Icon name={kind==='physical'?'box':kind==='digital'?'digital':'service'} size={18}/></span>
          <span className="cms-cat-kind-copy"><strong>{KINDS[kind].short}</strong><small>{KINDS[kind].description}</small></span>
         </button>)}
        </div>
       </fieldset>

       <label className="cms-cat-field cms-cat-field-wide">
        <span className="cms-cat-label-row"><strong>Descrição</strong><span className="cms-cat-counter">{draft.description.length}/4000</span></span>
        <textarea rows={4} maxLength={4000} value={draft.description} disabled={!canEdit||busy} onChange={event=>patch('description',event.target.value)} placeholder="Materiais, medidas, prazo ou o que está incluído."/>
       </label>

       <label className="cms-cat-field">
        <span className="cms-cat-label-row"><strong>Preço</strong><span className="cms-cat-counter">BRL</span></span>
        <span className="cms-cat-input-affix"><span aria-hidden="true">R$</span><input inputMode="decimal" value={draft.price} disabled={!canEdit||busy} aria-invalid={showErrors&&Boolean(issues.price)} aria-describedby={showErrors&&issues.price?'cms-catalog-price-error':undefined} onChange={event=>patch('price',event.target.value)} placeholder="0,00"/></span>
        {showErrors&&issues.price?<span className="cms-cat-field-error" id="cms-catalog-price-error">{issues.price}</span>:<span className="cms-cat-help">Valor de referência. Nenhuma cobrança é feita pelo painel.</span>}
       </label>

       {draft.kind==='physical'&&<label className="cms-cat-field">
        <span className="cms-cat-label-row"><strong>Estoque</strong><span className="cms-cat-counter">opcional</span></span>
        <span className="cms-cat-input-affix"><input type="number" min="0" max="1000000" step="1" value={draft.stock} disabled={!canEdit||busy} aria-invalid={showErrors&&Boolean(issues.stock)} aria-describedby={showErrors&&issues.stock?'cms-catalog-stock-error':undefined} onChange={event=>patch('stock',event.target.value)} placeholder="Sem controle"/><span aria-hidden="true">un.</span></span>
        {showErrors&&issues.stock?<span className="cms-cat-field-error" id="cms-catalog-stock-error">{issues.stock}</span>:<span className="cms-cat-help">{stock===0?'Este item aparece como sem estoque.':stock===null?'Deixe vazio para não controlar unidades.':'Unidades disponíveis para consulta interna.'}</span>}
       </label>}

       <div className="cms-cat-field cms-cat-field-wide">
        <span className="cms-cat-label">Disponibilidade</span>
        <button type="button" role="switch" aria-checked={draft.active} className="cms-cat-toggle" disabled={!canEdit||busy} onClick={()=>patch('active',!draft.active)}>
         <span className="cms-cat-switch" aria-hidden="true"><span/></span>
         <span className="cms-cat-toggle-copy"><strong>{draft.active?'Ativo no catálogo':'Inativo'}</strong><small>{draft.active?'Visível para a equipe como item disponível.':'Oculto das listas de itens ativos, sem apagar o histórico.'}</small></span>
        </button>
       </div>
      </div>
     </div>

     <aside className="cms-cat-aside">
      <div className="cms-cat-media-panel">
       <div className="cms-cat-media-head"><span className="cms-cat-label">Referência visual</span>{draft.work&&<span className="cms-cat-media-source">Capa do acervo</span>}</div>
       {draft.work?.image
        ?<div className="cms-cat-media-frame"><img src={draft.work.image} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer"/></div>
        :<div className="cms-cat-media-frame is-empty"><Icon name="image" size={28}/><span>{draft.work?'Este trabalho ainda não tem capa.':'Vincule um trabalho do acervo para usar a capa como referência.'}</span></div>}
       <p>O catálogo não envia arquivos próprios nesta etapa. A imagem vem da capa do trabalho vinculado, sem copiar nem expor originais privados.</p>
      </div>

      <div className="cms-cat-work-panel">
       <div className="cms-cat-work-head"><span className="cms-cat-label">Trabalho do acervo</span><span className="cms-cat-counter">opcional</span></div>
       {draft.work?<div className="cms-cat-work-selected">
        <span className="cms-cat-work-thumb">{draft.work.image?<img src={draft.work.image} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer"/>:<Icon name="image" size={18}/>}</span>
        <span className="cms-cat-work-copy"><strong>{draft.work.title}</strong><small>{categoryLabel(draft.work)}{draft.work.published?' · publicado':' · rascunho'}</small></span>
        {canEdit&&<button type="button" aria-label="Remover vínculo com o acervo" title="Remover vínculo" disabled={busy} onClick={()=>patch('work',null)}><Icon name="close" size={14}/></button>}
       </div>:<p className="cms-cat-work-empty">Nenhum trabalho vinculado. O item continua válido, apenas sem imagem de referência.</p>}

       {canEdit&&<>
        <label className="cms-cat-work-search"><span className="cms-cat-sr">Buscar trabalho no acervo</span><Icon name="search" size={15}/><input type="search" value={query} maxLength={120} placeholder="Buscar no acervo por título" disabled={busy} onChange={event=>setQuery(event.target.value)}/></label>
        {worksLoading?<div className="cms-cat-work-loading" role="status"><span className="cms-cat-sr">Carregando trabalhos…</span><span/><span/></div>
         :worksError?<div className="cms-cat-work-feedback" role="alert"><span>{worksError}</span><button type="button" onClick={()=>setWorksVersion(value=>value+1)}>Tentar novamente</button></div>
         :works.length?<ul className="cms-cat-work-list">{works.map(work=>{
          const selected=draft.work?.id===work.id
          return <li key={work.id}><button type="button" aria-pressed={selected} className={selected?'is-selected':''} disabled={busy} onClick={()=>selectWork(work)}>
           <span className="cms-cat-work-thumb">{work.image?<img src={work.image} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer"/>:<Icon name="image" size={16}/>}</span>
           <span className="cms-cat-work-copy"><strong>{work.title}</strong><small>{categoryLabel(work)} · {work.published?'publicado':'rascunho'}</small></span>
           <span className="cms-cat-work-action">{selected?'Remover':'Vincular'}</span>
          </button></li>
         })}</ul>
         :<p className="cms-cat-work-empty">{query.trim()?'Nenhum trabalho encontrado para esta busca.':'Nenhum trabalho disponível no acervo deste site.'}</p>}
       </>}
      </div>
     </aside>
    </div>
   </section>

   {draft.id&&canEdit&&<section className="cms-cat-danger">
    <div><strong>Excluir este item</strong><p>Remove apenas o item comercial. O trabalho do acervo continua intacto.</p></div>
    {!remove?<button type="button" className="cms-cat-danger-button" disabled={busy} onClick={()=>setRemove(true)}><Icon name="trash" size={15}/> Excluir item</button>
     :<div className="cms-cat-confirm" role="group" aria-label="Confirmar exclusão"><span>Tem certeza?</span><button type="button" className="cms-cat-danger-button" disabled={busy} onClick={erase}>Confirmar exclusão</button><button type="button" className="cms-cat-secondary" disabled={busy} onClick={()=>setRemove(false)}>Cancelar</button></div>}
   </section>}
  </form>}
 </section>
}
