import {useEffect,useState} from 'react'

export const WORKSPACE_MODULES=[
 {id:'portfolio',label:'Portfólio',description:'Organize trabalhos, projetos, obras e categorias.',views:['works','categories','collections']},
 {id:'content',label:'Conteúdo complementar',description:'Gerencie referências, redes sociais e outros conteúdos.',views:['content']},
 {id:'proposals',label:'Propostas e orçamentos',description:'Crie propostas comerciais com itens e valores.',views:['proposals']},
 {id:'clients',label:'Clientes',description:'Cadastre contatos, acompanhe oportunidades e organize seu atendimento.',views:['clients']},
 {id:'agenda',label:'Agenda',description:'Organize seus horários e compromissos internos.',views:['agenda']},
 {id:'catalog',label:'Catálogo comercial',description:'Organize produtos físicos, digitais e serviços.',views:['catalog']},
 {id:'forms',label:'Formulários',description:'Crie modelos de questionários e briefings personalizados.',views:['forms']},
 {id:'contracts',label:'Contratos',description:'Organize modelos e rascunhos de documentos comerciais.',views:['contracts']},
 {id:'exhibitions',label:'Exposições',description:'Planeje apresentações e lançamentos de coleções.',views:['exhibitions']},
 {id:'projects',label:'Projetos',description:'Organize entregas, clientes, prazos e tarefas.',views:['projects']},
 {id:'analytics',label:'Estatísticas',description:'Acompanhe visitas e desempenho do site.',views:['analytics']},
]
const PROFILES=[
 ['artist','Artista'],['photo','Fotografia'],['design','Design e criação'],['service','Serviços e profissionais'],['business','Empresa'],['other','Outro'],
]
const suggestions={artist:['portfolio','content','analytics','exhibitions'],photo:['portfolio','content','analytics','projects'],design:['portfolio','content','analytics','projects'],service:['content','analytics','proposals','clients','agenda','catalog','forms','contracts','projects'],business:['content','analytics','proposals','clients','agenda','catalog','forms','contracts','projects'],other:['content']}
const planned=[['Reservas online','Solicitações externas de agendamento'],['Loja','Produtos, pedidos e pagamentos'],['Contatos','Formulários e caixa de entrada'],['Blog','Artigos e publicações'],['SEO','Gestão avançada de visibilidade']]
const defaults=WORKSPACE_MODULES.map(m=>m.id)
const clean=value=>Array.isArray(value)?defaults.filter(id=>value.includes(id)):defaults
const preferenceKey=(userId,siteId)=>'studio-ui-v2:modules:'+userId+':'+siteId
function localSelection(key){
 if(!key)return null
 try{const data=JSON.parse(localStorage.getItem(key));return data?.version===1&&Array.isArray(data.enabled)?{profile:PROFILES.some(p=>p[0]===data.profile)?data.profile:'other',enabled:clean(data.enabled)}:null}catch{return null}
}
export function useWorkspaceModules(userId,siteId){
 const key=userId!=null?preferenceKey(userId,siteId):null
 const url='/api/cms/sites/'+encodeURIComponent(siteId)+'/preferences/'
 const [selection,setSelection]=useState(()=>localSelection(key))
 const [loading,setLoading]=useState(Boolean(key))
 const [loadError,setLoadError]=useState('')
 useEffect(()=>{
  if(!key)return
  const controller=new AbortController()
  setLoading(true);setLoadError('')
  fetch(url,{credentials:'same-origin',cache:'no-store',signal:controller.signal,headers:{Accept:'application/json'}})
   .then(async response=>{if(!response.ok)throw Error();const data=await response.json();if(!Object.prototype.hasOwnProperty.call(data,'selection'))throw Error();if(!controller.signal.aborted){if(data.selection)setSelection({profile:data.selection.profile,enabled:clean(data.selection.enabled)});else setSelection(localSelection(key))}})
   .catch(()=>{if(!controller.signal.aborted)setLoadError('Não foi possível carregar as preferências salvas. Você pode tentar salvá-las novamente.')})
   .finally(()=>{if(!controller.signal.aborted)setLoading(false)})
  return()=>controller.abort()
 },[key,url])
 const save=async next=>{
  const value={profile:next.profile,enabled:clean(next.enabled)}
  const csrf=decodeURIComponent(document.cookie.split('; ').find(v=>v.startsWith('csrftoken='))?.slice(10)||'')
  const response=await fetch(url,{method:'PUT',credentials:'same-origin',headers:{Accept:'application/json','Content-Type':'application/json','X-CSRFToken':csrf},body:JSON.stringify(value)})
  if(!response.ok)throw Error('Não foi possível salvar as preferências.')
  const data=await response.json()
  if(!data.selection||!Array.isArray(data.selection.enabled))throw Error('Resposta de preferências inválida.')
  setSelection(data.selection);setLoadError('')
  if(key)try{localStorage.setItem(key,JSON.stringify({version:1,...data.selection}))}catch{}
 }
 return {selection,enabled:selection?.enabled??defaults,save,loading,loadError}
}
export function moduleViewVisible(view,enabled){
 const module=WORKSPACE_MODULES.find(m=>m.views.includes(view))
 return !module||enabled.includes(module.id)
}
export function CmsWorkspaceModules({selection,onSave,firstAccess=false,readOnly=false,loadError=''}){
 const [profile,setProfile]=useState(selection?.profile??'')
 const [enabled,setEnabled]=useState(selection?.enabled??defaults)
 const [saved,setSaved]=useState(false)
 const [saving,setSaving]=useState(false),[error,setError]=useState('')
 const choose=value=>{setProfile(value);setEnabled([...suggestions[value]]);setSaved(false)}
 const toggle=id=>{setEnabled(current=>current.includes(id)?current.filter(item=>item!==id):[...current,id]);setSaved(false)}
 return <section className="cms-workspace-modules" aria-labelledby="workspace-modules-heading">
  <header><p className="cms-eyebrow">{firstAccess?'PERSONALIZE SEU ESPAÇO':'FERRAMENTAS DO SITE'}</p><h2 id="workspace-modules-heading">{firstAccess?'O que você faz?':'Seus aplicativos'}</h2><p>Escolha as ferramentas que deseja ver no painel. Você pode mudar de ideia a qualquer momento, sem apagar conteúdo nem alterar seu site publicado.</p></header>
  <fieldset disabled={readOnly||saving}><legend>Área de atuação (opcional)</legend><div className="cms-module-profiles">{PROFILES.map(([id,label])=><button key={id} type="button" aria-pressed={profile===id} onClick={()=>choose(id)}>{label}</button>)}</div></fieldset>
  <fieldset disabled={readOnly||saving}><legend>Aplicativos disponíveis</legend><div className="cms-module-grid">{WORKSPACE_MODULES.map(m=><label key={m.id} className="cms-module-option"><input type="checkbox" checked={enabled.includes(m.id)} onChange={()=>toggle(m.id)}/><span><strong>{m.label}</strong><small>{m.description}</small></span></label>)}</div></fieldset>
  <p className="cms-module-note">Designer, páginas, perfil e mídias (quando disponíveis) permanecem acessíveis. Esta preferência é salva por usuário e site; não altera permissões ou publicação.</p>
  {loadError&&<p role="alert">{loadError}</p>}{error&&<p role="alert">{error}</p>}{!readOnly&&<button type="button" disabled={saving} className="cms-primary-button" onClick={async()=>{setSaving(true);setSaved(false);setError('');try{await onSave({profile:profile||'other',enabled});setSaved(true)}catch(e){setError(e.message||'Não foi possível salvar.')}finally{setSaving(false)}}}>{saving?'Salvando…':'Salvar meus aplicativos'}</button>}{saved&&<p role="status">Aplicativos atualizados.</p>}
  {!firstAccess&&<details><summary>Próximos aplicativos</summary><div className="cms-module-grid">{planned.map(([label,description])=><article key={label} className="cms-module-option"><span><strong>{label}</strong><small>{description}</small><small>Em planejamento — indisponível</small></span></article>)}</div></details>}
 </section>
}
