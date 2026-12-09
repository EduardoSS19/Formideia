import {useCallback,useEffect,useRef,useState} from 'react'
import {CmsAnalytics} from './CmsAnalytics.jsx'
import {CmsTenantWorks} from './CmsTenantWorks.jsx'
import {UploadNotifications} from './UploadNotifications.jsx'
import {BackgroundUploads,CmsTenantMedia,ImageQueueStatus,useImageQueue} from './CmsTenantMedia.jsx'
import {CmsCategoryManager} from './CmsCategoryManager.jsx'
import {CmsSiteContext} from './CmsSiteContext.js'
import {CmsDraftContext} from './useCmsDraftGuard.js'
import {useCmsConfirm} from './useCmsConfirm.jsx'
import {CmsLayoutManager} from './CmsLayoutManager.jsx'
import {CmsProfileManager} from './CmsProfileManager.jsx'
import {CmsContentManager} from './CmsContentManager.jsx'
import {CmsWorkspaceNav,WorkspaceIcon} from './CmsWorkspaceNav.jsx'
import {CmsCollections} from './CmsCollections.jsx'
import {CmsProposals} from './CmsProposals.jsx'
import {CmsClients} from './CmsClients.jsx'
import {CmsAgenda} from './CmsAgenda.jsx'
import {CmsCommercialCatalog} from './CmsCommercialCatalog.jsx'
import {CmsFormBuilder} from './CmsFormBuilder.jsx'
import {CmsContracts} from './CmsContracts.jsx'
import {CmsExhibitions} from './CmsExhibitions.jsx'
import {CmsProjects} from './CmsProjects.jsx'
import {CmsWorkspaceModules,useWorkspaceModules,moduleViewVisible} from './CmsWorkspaceModules.jsx'
import './CmsPage.css'
import './CmsWorkspace.css'

const base='/painel/?workspace=sites'
const siteUrl=(id,view='overview')=>base+'&site='+encodeURIComponent(String(id))+'&view='+encodeURIComponent(view)
const labels={owner:'Proprietário',admin:'Administrador',editor:'Editor',viewer:'Leitor'}
const views={overview:'Visão geral',design:'Design do site',pages:'Páginas e seções',works:'Biblioteca',media:'Mídias',categories:'Categorias',content:'Conteúdo complementar',profile:'Perfil e presença',analytics:'Estatísticas',apps:'Aplicativos',collections:'Coleções',proposals:'Propostas',clients:'Clientes',agenda:'Agenda',catalog:'Catálogo comercial',forms:'Formulários',contracts:'Contratos',exhibitions:'Exposições',projects:'Projetos'}
const initials=name=>String(name||'Site').trim().split(/\s+/).slice(0,2).map(word=>word[0]).join('').toUpperCase()
const format=value=>typeof value==='number'?new Intl.NumberFormat('pt-BR').format(value):'—'
async function load(url,signal){
 const response=await fetch(url,{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'},signal})
 if(!response.ok)throw Object.assign(new Error('Não foi possível acessar este espaço.'),{status:response.status})
 return response.json()
}
function SiteMark({site,size='normal'}){return <span className={'cms-site-mark '+size} aria-hidden="true">{initials(site.name)}</span>}
function DomainState({site}){
 const domain=site.domains?.find(d=>d.hostname&&d.status==='active')||site.domains?.find(d=>d.hostname)
 return <div className="cms-site-domain"><WorkspaceIcon name="globe" size={15}/><span>{site.publicHostname||domain?.hostname||(site.publicUrl?'Endereço atual do site':'Domínio ainda não configurado')}</span></div>
}
function SiteSwitcher({site,sites}){
 const ref=useRef(null)
 useEffect(()=>{const close=event=>{if(ref.current&&!ref.current.contains(event.target))ref.current.open=false};const escape=event=>{if(event.key==='Escape'&&ref.current?.open){ref.current.open=false;ref.current.querySelector('summary')?.focus()}};document.addEventListener('pointerdown',close);document.addEventListener('keydown',escape);return()=>{document.removeEventListener('pointerdown',close);document.removeEventListener('keydown',escape)}},[])
 return <details className="cms-site-switcher" ref={ref}><summary aria-label="Trocar site"><SiteMark site={site}/><span className="cms-site-switcher-name"><strong>{site.name}</strong><small>{site.account}</small></span><WorkspaceIcon name="chevron" size={16}/></summary><div className="cms-site-switcher-popover"><p className="cms-eyebrow">SEUS ESPAÇOS</p>{sites.map(item=><a key={item.id} href={siteUrl(item.id)} aria-current={item.id===site.id?'true':undefined}><SiteMark site={item} size="small"/><span><strong>{item.name}</strong><small>{labels[item.role]||item.role}</small></span>{item.id===site.id&&<WorkspaceIcon name="check" size={16}/>}</a>)}<a className="cms-switcher-all" href={base}><WorkspaceIcon name="switch" size={17}/> Ver todos os sites</a></div></details>
}
function Overview({site,overview,modules}){
 const permissions=overview.permissions||{}
 const editable=permissions.canEditLayout===true&&site.role!=='viewer'
 const work=overview.works||{}
 const portfolioEnabled=modules.enabled.includes('portfolio')
 const canCreate=portfolioEnabled&&site.role!=='viewer'&&permissions.canCreateWork===true
 const canEditWork=portfolioEnabled&&site.role!=='viewer'&&permissions.canEditWork===true
 const next=canCreate&&work.total===0
  ? {id:'works',title:'Adicione seu primeiro trabalho',description:'Comece pela biblioteca e apresente o que você faz.',action:'Abrir biblioteca para começar'}
  : canEditWork&&typeof work.drafts==='number'&&work.drafts>0
  ? {id:'works',title:'Revise seus rascunhos',description:'Confira os trabalhos em preparação antes de disponibilizá-los.',action:'Revisar trabalhos'}
  : editable
  ? {id:'design',title:'Revise a aparência do seu site',description:'Confira o layout e a experiência de quem visita seu trabalho.',action:'Abrir editor visual'}
  : null
 const cards=[{id:'works',icon:'works',label:'Trabalhos',value:work.total,detail:'Abra sua biblioteca'},{id:'works',icon:'check',label:'Publicados',value:work.published,detail:'Marcados para publicação'},{id:'works',icon:'content',label:'Rascunhos',value:work.drafts,detail:'Em preparação'},{id:'categories',icon:'categories',label:'Categorias',value:overview.categories,detail:'Organize seu acervo'}]
 return <div className="cms-workspace-overview"><header className="cms-workspace-welcome"><div><p className="cms-eyebrow">SEU ESPAÇO DE TRABALHO</p><h1>{site.name}<span>.</span></h1><p>Acompanhe seu conteúdo e cuide da presença digital do seu site.</p></div><span className="cms-site-role">{labels[site.role]||site.role}</span></header>
 {modules.selection===null&&site.role!=='viewer'&&<CmsWorkspaceModules firstAccess selection={modules.selection} onSave={modules.save} loadError={modules.loadError}/>}
 <section className="cms-workspace-hero"><div className="cms-workspace-hero-copy"><p className="cms-eyebrow">CONSTRUTOR DO SITE</p><h2>Seu site, do seu jeito.</h2><p>Organize a estrutura, explore os modelos e revise a experiência de quem visita seu trabalho.</p><a className="cms-primary-button" href={siteUrl(site.id,'design')}>{editable?'Editar design':'Consultar design'} <WorkspaceIcon name="external" size={16}/></a></div><div className="cms-workspace-hero-art" aria-hidden="true"><div className="cms-hero-browser"><div className="cms-hero-browser-bar"><i/><i/><i/></div><div className="cms-hero-browser-body"><span/><strong>{site.name}</strong><div/><div className="cms-hero-browser-blocks"><i/><i/><i/></div></div></div><span className="cms-hero-art-caption">ESPAÇO DE CRIAÇÃO</span></div></section>
 {next&&<section className="cms-workspace-section" aria-label="Próximo passo"><header className="cms-workspace-section-heading"><h2>Próximo passo</h2></header><div className="cms-workspace-shortcuts"><a href={siteUrl(site.id,next.id)}><span className="cms-shortcut-icon"><WorkspaceIcon name={next.id} size={22}/></span><span><strong>{next.title}</strong><small>{next.description}</small><span>{next.action}</span></span><WorkspaceIcon name="external" size={16}/></a>{editable&&canCreate&&work.total===0&&<a href={siteUrl(site.id,'design')}><span className="cms-shortcut-icon"><WorkspaceIcon name="design" size={22}/></span><span><strong>Prefere começar pelo visual?</strong><small>Escolha um modelo ou organize o site do zero, sem precisar adicionar obras primeiro.</small><span>Explorar o editor</span></span><WorkspaceIcon name="external" size={16}/></a>}</div></section>}
 {portfolioEnabled&&<section className="cms-workspace-section"><header className="cms-workspace-section-heading"><h2>Seu conteúdo</h2><a href={siteUrl(site.id,'works')}>Abrir biblioteca <WorkspaceIcon name="external" size={15}/></a></header><div className="cms-workspace-stats">{cards.map(card=><a className="cms-workspace-stat" key={card.label} href={siteUrl(site.id,card.id)}><span>{card.label}<WorkspaceIcon name={card.icon}/></span><strong>{format(card.value)}</strong><small>{card.detail}</small></a>)}</div></section>}
 <section className="cms-workspace-section"><header className="cms-workspace-section-heading"><h2>Acesso rápido</h2></header><div className="cms-workspace-shortcuts">{[{id:'pages',icon:'pages',title:'Páginas e seções',detail:'Organize a estrutura e a navegação.'},{id:'profile',icon:'profile',title:'Perfil e presença',detail:'Atualize sua apresentação e informações.'},{id:'content',icon:'content',title:'Conteúdo complementar',detail:'Gerencie redes sociais e referências.'}].filter(item=>moduleViewVisible(item.id,modules.enabled)).map(item=><a key={item.id} href={siteUrl(site.id,item.id)}><span className="cms-shortcut-icon"><WorkspaceIcon name={item.icon} size={22}/></span><span><strong>{item.title}</strong><small>{item.detail}</small></span><WorkspaceIcon name="external" size={16}/></a>)}</div></section>
 <section className="cms-workspace-domain-panel"><div><h2>Endereço do site</h2><DomainState site={site}/><p>{site.publicUrl?'Confira o endereço atual do seu site.':'O endereço público ainda não está disponível. Você pode conferir a versão publicada em uma prévia privada.'}</p></div><div className="cms-workspace-preview-links"><a href={`/?layout_preview=1&layout_preview_live=1&tenant_preview=${encodeURIComponent(site.id)}`} target="_blank" rel="noreferrer">Prévia do rascunho <WorkspaceIcon name="external" size={16}/></a><a href={site.publicUrl||(`/?layout_preview=1&layout_preview_live=1&published_preview=1&tenant_preview=${encodeURIComponent(site.id)}`)} target="_blank" rel="noreferrer">{site.publicUrl?"Ver site":"Ver versão publicada"} <WorkspaceIcon name="external" size={16}/></a></div></section></div>
}
function SiteAnalytics({site}){
 const [data,setData]=useState(null),[version,setVersion]=useState(0)
 useEffect(()=>{const controller=new AbortController();setData(null);load('/api/cms/sites/'+site.id+'/analytics/',controller.signal).then(value=>{if(!controller.signal.aborted)setData(value)}).catch(()=>{if(!controller.signal.aborted)setData({status:'error'})});return()=>controller.abort()},[site.id,version])
 return <><section className="cms-library-heading"><div><p className="cms-eyebrow">DESEMPENHO DO SITE</p><h1>Estatísticas<span>.</span></h1><p>Visitas e interações exclusivas deste site.</p></div></section><CmsAnalytics data={data} onRetry={()=>setVersion(v=>v+1)}/></>
}
function SelectedWorkspace({site,sites,view,canUseLegacy,navigate,userId}){
 const modules=useWorkspaceModules(userId,site.id)
 const uploads=useImageQueue('/api/cms/sites/'+site.id+'/media/library/',site)
 useEffect(()=>{
  if(!uploads.queued||!uploads.running)return
  const warn=event=>{event.preventDefault();event.returnValue=''}
  window.addEventListener('beforeunload',warn)
  return()=>window.removeEventListener('beforeunload',warn)
 },[uploads.queued,uploads.running])
 const [overview,setOverview]=useState(null),[error,setError]=useState(''),[revision,setRevision]=useState(0),[menuOpen,setMenuOpen]=useState(()=>!window.matchMedia('(max-width: 760px)').matches)
 const draftRegistry=useRef(new Map())
 const {confirm,dialogNode}=useCmsConfirm()
 const refresh=useCallback(()=>setRevision(value=>value+1),[])
 useEffect(()=>{const controller=new AbortController();load('/api/cms/sites/'+site.id+'/overview/',controller.signal).then(data=>{if(!controller.signal.aborted){setOverview(data);setError('')}}).catch(err=>{if(!controller.signal.aborted)setError(err.message)});return()=>controller.abort()},[site.id,revision])
 // Native beforeunload protects dirty forms even for direct links/reloads.
 // In-flight writes are blocked on workspace navigation rather than cancelled.
 const guardLinks=async event=>{const anchor=event.target.closest?.('a[href]');if(!anchor||anchor.target==='_blank'||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;const href=anchor.getAttribute('href');if(!(href?.startsWith(base)||href==='/conta/'||href==='/painel/'))return;if([...draftRegistry.current.values()].some(item=>item.busy)){event.preventDefault();event.stopPropagation();await confirm({title:'Operação em andamento',message:'Aguarde o salvamento terminar antes de mudar de espaço.',confirmLabel:'Entendi'});return}
  if(!site.queuedMediaUploads||[...draftRegistry.current.values()].some(item=>item.dirty))return
  const url=new URL(anchor.href)
  if(url.origin===location.origin&&url.pathname===location.pathname&&url.searchParams.get('site')===String(site.id)&&
    url.searchParams.get('workspace')==='sites'&&[...url.searchParams.keys()].every(key=>['workspace','site','view'].includes(key))){
   event.preventDefault();navigate(url)
  }
 }
 const groups=[{id:'overview',items:[{id:'overview',label:'Visão geral'}]},{id:'site',label:'Construção do site',items:[{id:'design',label:'Design do site'},{id:'pages',label:'Páginas e seções'}]},{id:'content',label:'Acervo e conteúdo',items:[{id:'works',label:'Biblioteca',count:overview?.works?.total},{id:'categories',label:'Categorias'},{id:'collections',label:'Coleções',icon:'categories'},{id:'exhibitions',label:'Exposições'},...(overview?.permissions?.mediaLibraryEnabled?[{id:'media',label:'Mídias'}]:[]),{id:'content',label:'Conteúdo complementar'}]},{id:'business',label:'Gestão',items:[{id:'clients',label:'Clientes',icon:'profile'},{id:'projects',label:'Projetos'},{id:'proposals',label:'Propostas e orçamentos'},{id:'agenda',label:'Agenda'},{id:'catalog',label:'Catálogo comercial'},{id:'forms',label:'Formulários'},{id:'contracts',label:'Contratos'}]},{id:'settings',label:'Configurações',items:[{id:'profile',label:'Perfil e presença'},{id:'apps',label:'Aplicativos',icon:'future'}]},{id:'insights',label:'Desempenho',items:[{id:'analytics',label:'Estatísticas'}]}].map(group=>({...group,items:group.items.filter(item=>moduleViewVisible(item.id,modules.enabled))}))
 return <CmsSiteContext.Provider value={site}><BackgroundUploads.Provider value={uploads}><CmsDraftContext.Provider value={draftRegistry}><div className="cms-shell cms-tenant-shell cms-workspace-shell" onClickCapture={guardLinks}><a className="cms-skip-link" href="#cms-main">Ir para o conteúdo do painel</a><aside className="cms-sidebar"><div className="cms-workspace-brand"><a href={base} className="cms-brand"><span className="cms-brand-mark">S<span>.</span></span><span className="cms-brand-caption">STUDIO</span></a><button className="cms-workspace-mobile-toggle" type="button" aria-label="Menu do espaço" aria-expanded={menuOpen} onClick={()=>setMenuOpen(v=>!v)}><WorkspaceIcon name="menu"/></button></div><SiteSwitcher site={site} sites={sites}/><div className={'cms-workspace-navigation'+(menuOpen?'':' cms-workspace-menu-closed')}><CmsWorkspaceNav groups={groups} active={moduleViewVisible(view,modules.enabled)?view:'apps'} hrefFor={id=>siteUrl(site.id,id)} label="Ferramentas do site"/><div className="cms-workspace-sidebar-footer"><a href="/conta/"><WorkspaceIcon name="profile"/> Minha conta</a><a href={base}><WorkspaceIcon name="switch"/> Todos os meus sites</a>{canUseLegacy&&<a href="/painel/">Painel legado</a>}</div></div></aside><main id="cms-main" className="cms-main" tabIndex={-1}><header className="cms-topbar cms-workspace-topbar"><div className="cms-workspace-breadcrumb"><a href={base}>Meus sites</a><span aria-hidden="true">/</span><span>{site.name}</span><span aria-hidden="true">/</span><strong>{views[view]}</strong></div><div className="cms-workspace-top-actions"><div className="cms-workspace-preview-links"><a href={`/?layout_preview=1&layout_preview_live=1&tenant_preview=${encodeURIComponent(site.id)}`} target="_blank" rel="noreferrer">Prévia do rascunho <WorkspaceIcon name="external" size={16}/></a><a href={site.publicUrl||(`/?layout_preview=1&layout_preview_live=1&published_preview=1&tenant_preview=${encodeURIComponent(site.id)}`)} target="_blank" rel="noreferrer">{site.publicUrl?"Ver site":"Ver versão publicada"} <WorkspaceIcon name="external" size={16}/></a></div><span className="cms-site-role">{labels[site.role]||site.role}</span></div></header><div className="cms-content cms-workspace-content">{uploads.queued&&uploads.running&&!['media','works'].includes(view)&&<ImageQueueStatus queue={uploads}/>} {site.queuedMediaUploads&&<UploadNotifications key={site.id} site={site.id}/>}{error?<div className="cms-error" role="alert">{error}<button onClick={refresh}>Tentar novamente</button></div>:(!overview||modules.loading)?<p className="cms-loading" role="status">Carregando site…</p>:!moduleViewVisible(view,modules.enabled)?<section className="cms-workspace-modules"><h2>Aplicativo oculto</h2><p>Reative esta ferramenta para voltar a usá-la no painel. Seu conteúdo continua preservado.</p><a className="cms-primary-button" href={siteUrl(site.id,'apps')}>Gerenciar aplicativos</a></section>:view==='apps'?<CmsWorkspaceModules selection={modules.selection} onSave={modules.save} readOnly={site.role==='viewer'} loadError={modules.loadError}/>:view==='collections'?<CmsCollections key={site.id} site={site} canEdit={Boolean(overview.permissions?.canEditWork)}/>:view==='proposals'?<CmsProposals key={site.id} site={site} canEdit={Boolean(overview.permissions?.canEditWork)}/>:view==='clients'?<CmsClients key={site.id} site={site} canEdit={Boolean(overview.permissions?.canEditWork)}/>:view==='agenda'?<CmsAgenda key={site.id} site={site} canEdit={Boolean(overview.permissions?.canEditWork)}/>:view==='catalog'?<CmsCommercialCatalog key={site.id} site={site} canEdit={Boolean(overview.permissions?.canEditWork)}/>:view==='forms'?<CmsFormBuilder key={site.id} site={site} canEdit={Boolean(overview.permissions?.canEditWork)}/>:view==='contracts'?<CmsContracts key={site.id} site={site} canEdit={Boolean(overview.permissions?.canEditWork)}/>:view==='exhibitions'?<CmsExhibitions key={site.id} site={site} canEdit={Boolean(overview.permissions?.canEditWork)}/>:view==='projects'?<CmsProjects key={site.id} site={site} canEdit={Boolean(overview.permissions?.canEditWork)}/>:view==='analytics'?<SiteAnalytics site={site}/>:view==='design'||view==='pages'?<CmsLayoutManager key={site.id+view} initialWorkspace={view==='pages'?'content':'models'}/>:view==='profile'?<CmsProfileManager key={site.id}/>:view==='content'?<CmsContentManager key={site.id}/>:view==='media'?(overview.permissions?.mediaLibraryEnabled?<CmsTenantMedia key={site.id} site={site}/>:<div className="cms-error" role="alert"><p>A biblioteca de mídias não está disponível neste site.</p><a href={siteUrl(site.id)}>Voltar à visão geral</a></div>):view==='works'?<CmsTenantWorks key={site.id} overview={overview} onChanged={refresh} categoriesHref={siteUrl(site.id,'categories')}/>:view==='categories'?<CmsCategoryManager key={site.id} onChanged={refresh} canEditWorks={Boolean(overview.permissions?.canEditWork)} canCreateCategory={Boolean(overview.permissions?.canCreateCategory)} canEditCategory={Boolean(overview.permissions?.canEditCategory)} canDeleteCategory={false}/>:<Overview site={site} overview={overview} modules={modules}/>}</div></main>{dialogNode}</div></CmsDraftContext.Provider></BackgroundUploads.Provider></CmsSiteContext.Provider>
}
export function CmsTenantWorkspace(){
 const [sites,setSites]=useState(null),[error,setError]=useState(null),[query,setQuery]=useState(''),[canUseLegacy,setCanUseLegacy]=useState(false),[retry,setRetry]=useState(0)
 const [userId,setUserId]=useState(null)
 const [search,setSearch]=useState(()=>window.location.search)
 useEffect(()=>{
  const sync=()=>setSearch(window.location.search)
  window.addEventListener('popstate',sync)
  return()=>window.removeEventListener('popstate',sync)
 },[])
 function navigate(url){window.history.pushState(null,'',url);setSearch(url.search)}
 const params=new URLSearchParams(search)
 const selected=params.get('site')
 const view=Object.prototype.hasOwnProperty.call(views,params.get('view'))?params.get('view'):'overview'
 useEffect(()=>{const controller=new AbortController();setError(null);setSites(null);load('/api/cms/sites/',controller.signal).then(data=>{if(!controller.signal.aborted){setSites(Array.isArray(data.sites)?data.sites:[]);setCanUseLegacy(data.canUseLegacy===true);setUserId(data.workspaceUserId??null)}}).catch(err=>{if(!controller.signal.aborted)setError(err)});return()=>controller.abort()},[retry])
 const site=sites?.find(item=>String(item.id)===selected)
 if(site)return <SelectedWorkspace key={String(userId)+':'+site.id} userId={userId} site={site} sites={sites} view={view} navigate={navigate} canUseLegacy={canUseLegacy}/>
 const visible=(sites||[]).filter(item=>[item.name,item.account,item.publicHostname,...(item.domains||[]).map(d=>d.hostname)].filter(Boolean).join(' ').toLocaleLowerCase('pt-BR').includes(query.trim().toLocaleLowerCase('pt-BR')))
 return <main className="cms-tenant-picker cms-workspace-picker"><header className="cms-picker-top"><a href={base} className="cms-picker-brand"><span>S<span>.</span></span><strong>Studio</strong></a><a className="cms-picker-account" href="/conta/"><WorkspaceIcon name="profile"/> Minha conta <WorkspaceIcon name="external" size={15}/></a></header><div className="cms-picker-body"><section className="cms-picker-intro"><div><p className="cms-eyebrow">SEU ESTÚDIO</p><h1>Meus sites<span>.</span></h1><p>Todos os seus espaços digitais, organizados em um só lugar.</p></div>{sites&&<span className="cms-picker-total"><strong>{sites.length}</strong> {sites.length===1?'site vinculado':'sites vinculados'}</span>}</section>{error?<div className="cms-picker-empty"><p role="alert">{error.message}</p>{error.status===401&&<a className="cms-primary-button" href={'/entrar/?next='+encodeURIComponent(base)}>Entrar</a>}{error.status!==401&&<button type="button" className="cms-primary-button" onClick={()=>{setError(null);setRetry(value=>value+1)}}>Tentar novamente</button>}</div>:!sites?<p role="status">Carregando sites…</p>:selected?<div className="cms-picker-empty" role="alert">Site indisponível ou sem permissão. <a href={base}>Voltar aos meus sites</a></div>:!sites.length?<div className="cms-picker-empty"><WorkspaceIcon name="design" size={32}/><h2>Seu primeiro site começa aqui.</h2><p>Nenhum site vinculado à sua conta. Solicite um convite à equipe da plataforma.</p></div>:<><div className="cms-picker-tools"><h2>Seus espaços</h2><label className="cms-picker-search"><WorkspaceIcon name="search"/><input aria-label="Buscar sites" placeholder="Buscar por nome ou domínio" value={query} onChange={e=>setQuery(e.target.value)}/></label></div><div className="cms-tenant-site-list cms-workspace-site-grid">{visible.map(item=><a key={item.id} className="cms-workspace-site-card" href={siteUrl(item.id)}><div className="cms-site-card-cover"><SiteMark site={item} size="large"/><span className="cms-site-role">{labels[item.role]||item.role}</span><span className="cms-site-cover-decoration" aria-hidden="true"/></div><div className="cms-site-card-body"><small>{item.account}</small><strong>{item.name}</strong><DomainState site={item}/><span className="cms-site-card-action">Abrir espaço <WorkspaceIcon name="external" size={18}/></span></div></a>)}</div>{!visible.length&&<p role="status">Nenhum site encontrado para essa busca.</p>}</>}<footer className="cms-picker-footer"><span>Studio / Espaço de trabalho</span>{canUseLegacy&&<a href="/painel/">Painel legado</a>}</footer></div></main>
}
