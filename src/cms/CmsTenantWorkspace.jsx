import {useCallback,useEffect,useState} from 'react'
import {CmsTenantWorks} from './CmsTenantWorks.jsx'
import {CmsCategoryManager} from './CmsCategoryManager.jsx'
import {CmsSiteContext} from './CmsSiteContext.js'
import {CmsLayoutManager} from './CmsLayoutManager.jsx'
import {CmsProfileManager} from './CmsProfileManager.jsx'
import {CmsContentManager} from './CmsContentManager.jsx'
import './CmsPage.css'

const base='/painel/?workspace=sites'
const siteUrl=(id,view='overview')=>base+'&site='+encodeURIComponent(String(id))+'&view='+view
const labels={owner:'Proprietário',admin:'Administrador',editor:'Editor',viewer:'Leitor'}
async function load(url,signal){
 const response=await fetch(url,{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'},signal})
 if(!response.ok)throw Object.assign(new Error('Não foi possível acessar este espaço.'),{status:response.status})
 return response.json()
}

function SelectedWorkspace({site,view}){
 const [overview,setOverview]=useState(null),[error,setError]=useState(''),[revision,setRevision]=useState(0)
 const refresh=useCallback(()=>setRevision(value=>value+1),[])
 useEffect(()=>{const controller=new AbortController();load('/api/cms/sites/'+site.id+'/overview/',controller.signal).then(data=>{if(!controller.signal.aborted)setOverview(data)}).catch(err=>{if(!controller.signal.aborted)setError(err.message)});return()=>controller.abort()},[site.id,revision])
 return <CmsSiteContext.Provider value={site}><div className="cms-shell cms-tenant-shell"><aside className="cms-sidebar"><a className="cms-brand" href={base}><span className="cms-brand-mark">S<span>.</span></span><span className="cms-brand-caption">STUDIO / MEUS SITES</span></a><p className="cms-sidebar-label">{site.name}</p><nav className="cms-tenant-nav" aria-label="Ferramentas do site">{[['overview','Visão geral'],['profile','Perfil'],['design','Design do site'],['works','Biblioteca'],['categories','Categorias'],['content','Conteúdo']].map(([id,label])=><a key={id} href={siteUrl(site.id,id)} aria-current={view===id?'page':undefined}>{label}</a>)}</nav><a className="cms-secondary-link" href={base}>← Todos os meus sites</a><a className="cms-secondary-link" href="/conta/">Minha conta</a></aside><main className="cms-main"><header className="cms-topbar"><span className="cms-breadcrumb">{site.account} / {site.name}</span><a href={base}>Trocar site</a></header>{error?<p role="alert">{error}</p>:!overview?<p role="status">Carregando site…</p>:view==='design'?<CmsLayoutManager key={site.id}/>:view==='profile'?<CmsProfileManager key={site.id}/>:view==='content'?<CmsContentManager key={site.id}/>:view==='works'?<CmsTenantWorks key={site.id} overview={overview} onChanged={refresh} categoriesHref={siteUrl(site.id,'categories')}/>:view==='categories'?<CmsCategoryManager key={site.id} onChanged={refresh} canEditWorks={Boolean(overview.permissions?.canEditWork)} canCreateCategory={Boolean(overview.permissions?.canCreateCategory)} canEditCategory={Boolean(overview.permissions?.canEditCategory)} canDeleteCategory={false}/>:<section className="cms-library-heading"><div><p className="cms-eyebrow">SEU ESPAÇO</p><h1>{site.name}<span>.</span></h1><p>{labels[site.role]||site.role} · {site.account}</p></div><div className="cms-tenant-metrics"><article><strong>{overview.works.total}</strong><span>Trabalhos</span></article><article><strong>{overview.works.published}</strong><span>Publicados</span></article><article><strong>{overview.works.drafts}</strong><span>Rascunhos</span></article></div><p>O perfil, o editor visual, as obras, categorias, vídeos, redes sociais e referências já estão disponíveis. Envio de arquivos e ativação de domínios aguardam a próxima etapa.</p><div className="cms-tenant-actions"><a className="cms-primary-button" href={siteUrl(site.id,'design')}>Editar design ↗</a><a className="cms-secondary-link" href={siteUrl(site.id,'profile')}>Editar perfil</a><a className="cms-secondary-link" href={siteUrl(site.id,'works')}>Abrir biblioteca</a></div></section>}</main></div></CmsSiteContext.Provider>
}

export function CmsTenantWorkspace(){
 const [sites,setSites]=useState(null),[error,setError]=useState(null)
 const params=new URLSearchParams(window.location.search)
 const selected=params.get('site')
 const view=['overview','design','profile','content','works','categories'].includes(params.get('view'))?params.get('view'):'overview'
 useEffect(()=>{const controller=new AbortController();load('/api/cms/sites/',controller.signal).then(data=>{if(!controller.signal.aborted)setSites(Array.isArray(data.sites)?data.sites:[])}).catch(err=>{if(!controller.signal.aborted)setError(err)});return()=>controller.abort()},[])
 const site=sites?.find(item=>String(item.id)===selected)
 if(site)return <SelectedWorkspace key={site.id} site={site} view={view}/>
 return <main className="cms-tenant-picker"><header><p className="cms-eyebrow">STUDIO / SEU ESPAÇO DE TRABALHO</p><h1>Meus sites<span>.</span></h1><p>Escolha qual site você deseja administrar.</p></header>{error?<><p role="alert">{error.message}</p>{error.status===401&&<a className="cms-primary-button" href={'/entrar/?next='+encodeURIComponent(base)}>Entrar</a>}</>:!sites?<p role="status">Carregando sites…</p>:selected?<p role="alert">Site indisponível ou sem permissão. <a href={base}>Voltar aos meus sites</a></p>:!sites.length?<p>Nenhum site vinculado à sua conta. Solicite um convite à equipe da plataforma.</p>:<div className="cms-tenant-site-list">{sites.map(item=><a key={item.id} href={siteUrl(item.id)}><span className="cms-eyebrow">{item.account} · {labels[item.role]||item.role}</span><strong>{item.name}</strong><small>{item.domains?.map(d=>d.hostname).filter(Boolean).join(' · ')||'Domínio ainda não configurado'}</small><span>Abrir espaço ↗</span></a>)}</div>}<footer><a href="/painel/">Painel legado</a><a href="/conta/">Minha conta</a></footer></main>
}
