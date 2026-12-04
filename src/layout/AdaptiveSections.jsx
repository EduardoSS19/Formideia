import {Contato} from '../components/Contato.jsx'
const str=value=>typeof value==='string'?value.trim():''
const safe=value=>typeof value==='string'&&/^(https?:\/\/|\/[^/]|#)/i.test(value)?value:undefined
const labels={links:'Vamos conversar?',stacked:'Contato',split:'Entre em contato',quote:'Solicite uma proposta',location:'Venha nos visitar',booking:'Agende seu horário'}
function channels(data,settings,preview){
 const profile=data.sobre||{}
 const demo=preview&&['fill','example'].includes(data.previewContentMode)
 const example=preview&&data.previewContentMode==='example'
 const get=(key,real,fake='')=>example?fake:str(settings[key])||str(real)||(demo?fake:'')
 return {email:get('email',profile.email,'contato@example.test'),phone:get('phone',profile.telefone,'(00) 0000-0000'),address:get('address',profile.endereco,'Endereço demonstrativo'),hours:get('hours',profile.horarios,'Segunda a sexta · 9h–18h'),booking:example?undefined:safe(settings.booking_url),map:example?undefined:safe(settings.map_url),demo}
}
function Channels({info,data,preview}){
 const links=preview&&data.previewContentMode==='example'?[]:data.redes||[]
 return <div className="adaptive-channels">{info.email&&<a href={preview?undefined:'mailto:'+info.email}>{info.email}</a>}{info.phone&&<a href={preview?undefined:'tel:'+info.phone.replace(/[^+0-9]/g,'')}>{info.phone}</a>}{links.map((link,i)=>safe(link.url)?<a key={i} href={link.url} target="_blank" rel="noreferrer">{link.titulo||link.nome||'Rede social'} ↗</a>:null)}</div>
}
export function AdaptiveContact({section,settings,data,preview,attributes,style}){
 const mode=Object.hasOwn(labels,settings.layout)?settings.layout:'stacked'
 const info=channels(data,settings,preview)
 const form=['stacked','split','quote'].includes(mode)
 const configured=Boolean(data.sobre?.email||data.sobre?.formulario)
 return <section id={section.id} {...attributes} data-contact-variant={mode} className={'composer-section composer-contact adaptive-section adaptive-contact contact-'+mode} style={style}>
 <header>{settings.eyebrow&&<span className="modular-kicker">{settings.eyebrow}</span>}<h2>{settings.title||labels[mode]}</h2>{settings.body&&<p>{settings.body}</p>}</header>
 <div className="adaptive-contact-content"><Channels info={info} data={data} preview={preview}/>
 {mode==='location'&&<div className="adaptive-location">{info.address&&<div><h3>Endereço</h3><p>{info.address}</p></div>}{info.hours&&<div><h3>Horários</h3><p>{info.hours}</p></div>}{info.map&&<a data-visual-field="map_url" className="adaptive-button" href={info.map} target="_blank" rel="noreferrer">Ver localização ↗</a>}</div>}
 {mode==='booking'&&(info.booking?<a data-visual-field="booking_url" className="adaptive-button" href={info.booking} target="_blank" rel="noreferrer">{settings.cta_label||'Consultar horários'} ↗</a>:info.demo?<p>Exemplo: consulte os canais de atendimento para combinar um horário.</p>:null)}
 {form&&(configured||preview&&info.demo)&&<Contato endpoint={data.sobre?.formulario} email={data.sobre?.email} demoMode={preview} embedded quote={mode==='quote'}/>}
 {form&&!configured&&preview&&!info.demo&&<small>Configure um e-mail de recebimento no perfil para ativar o formulário.</small>}
 {mode!=='booking'&&safe(settings.cta_url)&&<a data-visual-field="cta_label" className="adaptive-button" href={settings.cta_url}>{settings.cta_label||'Saiba mais'}</a>}
 </div></section>
}
export function AdaptiveFooter({section,settings,data,preview,attributes,style}){
 const variant=settings.layout||'minimal',info=channels(data,settings,preview),profile=data.sobre||{}
 const pages=(data.layout?.page_schema?.pages||[]).filter(page=>page.published!==false)
 return <footer id={section.id} {...attributes} data-footer-variant={variant} className={'composer-section adaptive-section adaptive-footer footer-'+variant} style={style}>
 <div><h2>{settings.title||profile.nome||'Meu site'}</h2>{settings.body&&<p>{settings.body}</p>}</div>
 {['columns','commercial'].includes(variant)&&<nav aria-label="Links do rodapé">{pages.map(page=><a key={page.id} href={(page.slug==='inicio'?'/':'/'+page.slug)+(preview?window.location.search:'')}>{page.title}</a>)}</nav>}
 <div><Channels info={info} data={data} preview={preview}/>{variant==='commercial'&&<>{info.address&&<p>{info.address}</p>}{info.hours&&<p>{info.hours}</p>}</>}{safe(settings.cta_url)&&<a data-visual-field="cta_label" className="adaptive-button" href={settings.cta_url}>{settings.cta_label||'Saiba mais'}</a>}</div>
 <small>© {new Date().getFullYear()} {profile.nome||''}</small></footer>
}
