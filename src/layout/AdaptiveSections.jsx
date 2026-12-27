import {Contato} from '../components/Contato.jsx'
const str=value=>typeof value==='string'?value.trim():''
const safe=value=>typeof value==='string'&&/^(https?:\/\/|\/[^/]|#)/i.test(value)?value:undefined
const labels={links:'Vamos conversar?',stacked:'Entre em contato',split:'Vamos conversar?',quote:'Solicite uma proposta',location:'Venha nos visitar',booking:'Agende seu horário'}
const descriptions={links:'Escolha o canal de sua preferência.',stacked:'Envie uma mensagem pelo formulário.',split:'Conte um pouco sobre o que você precisa.',quote:'Compartilhe os detalhes para conversarmos sobre a sua proposta.',location:'Confira como chegar e os horários de atendimento.',booking:'Consulte os canais de atendimento para combinar um horário.'}
function channels(data,settings,preview){
  const profile=data.sobre||{}
  const musician=['drummer-live','musician-session'].includes(data.layout?.page_schema?.recipe)
 const demo=preview&&['fill','example'].includes(data.previewContentMode)
 const example=preview&&data.previewContentMode==='example'
 const get=(key,real,fake='')=>example?fake:str(settings[key])||str(real)||(demo?fake:'')
  return {email:get('email',profile.email,'contato@example.test'),phone:get('phone',profile.telefone,musician?'':'(00) 0000-0000'),address:get('address',profile.endereco,musician?'':'Endereço demonstrativo'),hours:get('hours',profile.horarios,musician?'':'Segunda a sexta · 9h–18h'),booking:example?undefined:safe(settings.booking_url),map:example?undefined:safe(settings.map_url),demo}
}
function Channels({info,data,preview,detailed=false}){
 const links=preview&&data.previewContentMode==='example'?[]:data.redes||[]
 const entries=[...(info.email?[{label:'E-mail',value:info.email,href:'mailto:'+info.email}]:[]),...(info.phone?[{label:'Telefone',value:info.phone,href:'tel:'+info.phone.replace(/[^+0-9]/g,'')}]:[]),...links.filter(link=>safe(link.url)).map(link=>({label:'Rede social',value:link.titulo||link.nome||'Rede social',href:link.url}))]
 return <div className="adaptive-channels">{entries.map((entry,i)=><a key={i} href={preview?undefined:entry.href} target={entry.href.startsWith('http')?'_blank':undefined} rel="noreferrer">{detailed?<><span><small>{entry.label}</small><strong>{entry.value}</strong></span><span aria-hidden="true">↗</span></>:entry.value}</a>)}</div>
}
export function AdaptiveContact({section,settings,data,preview,attributes,style}){
  const mode=Object.hasOwn(labels,settings.layout)?settings.layout:'stacked'
  const musician=['drummer-live','musician-session'].includes(data.layout?.page_schema?.recipe)
  const formLink=musician&&/^\/f\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/?$/i.test(settings.cta_url||'')?settings.cta_url:''
  const info=channels(data,settings,preview)
 const configured=Boolean(data.sobre?.email||data.sobre?.formulario)
 const form=['stacked','split','quote'].includes(mode)||(mode==='booking'&&!info.booking&&(configured||info.demo))
  const showForm=!musician&&form&&(configured||preview&&info.demo)
 const signature=data.layout?.page_schema?.recipe||''
 const styleGroup=({atmosphere:'quiet',act:'poster',folio:'editorial',strata:'technical',fragments:'round',horizon:'index',perspective:'technical','atlas-explorer':'index','signal-console':'technical','blueprint-practice':'technical','paper-trail':'editorial','editorial-journal':'editorial','orbit-community':'round','market-window':'round','course-path':'round','campaign-stage':'poster','brutalist-type':'poster','cinema-archive':'editorial','motion-screen':'editorial','tattoo-flashbook':'editorial'})[signature]||'quiet'
 const hasDetails=Boolean(info.address||info.hours||info.map)
 return <section id={section.id} {...attributes} data-contact-variant={mode} data-contact-style={styleGroup} className={'composer-section composer-contact adaptive-section adaptive-contact contact-'+mode+(showForm?' has-contact-form':'')} style={style}>
 <div className="adaptive-contact-intro"><header><span className="modular-kicker">{settings.eyebrow||'CONTATO'}</span><h2>{settings.title||labels[mode]}</h2><p data-visual-field="body">{settings.body||descriptions[mode]}</p></header>
 <Channels info={info} data={data} preview={preview} detailed/>
 {hasDetails&&<div className="adaptive-location">{info.address&&<div><h3>Endereço</h3><p data-visual-field="address">{info.address}</p></div>}{info.hours&&<div><h3>Horários</h3><p data-visual-field="hours">{info.hours}</p></div>}{info.map&&<a data-visual-field="map_url" className="adaptive-button" href={info.map} target="_blank" rel="noreferrer">Ver localização ↗</a>}</div>}
 {info.booking&&<a data-visual-field="booking_url" className="adaptive-button" href={info.booking} target="_blank" rel="noreferrer">{settings.cta_label||'Consultar horários'} ↗</a>}
  {musician&&formLink?<a data-visual-field="cta_label" className="adaptive-button" href={preview?undefined:formLink}>{settings.cta_label||'Enviar mensagem pelo formulário'} ↗</a>:!musician&&mode!=='booking'&&safe(settings.cta_url)&&<a data-visual-field="cta_label" className="adaptive-button" href={settings.cta_url}>{settings.cta_label||'Saiba mais'} ↗</a>}
  {musician&&preview&&!formLink&&<small>Para receber mensagens no painel, crie e publique um formulário em Formulários e cole o endereço /f/…/ nesta seção. Avisos por e-mail exigem destinatário verificado e ativação do envio.</small>}
 {preview&&!configured&&!info.demo&&<small>Configure o e-mail de recebimento no perfil para ativar o envio. O e-mail público desta seção é independente.</small>}
 </div>
 {showForm&&<div className="adaptive-contact-content"><Contato endpoint={data.sobre?.formulario} email={data.sobre?.email} demoMode={preview} embedded quote={mode==='quote'} booking={mode==='booking'}/></div>}
 </section>
}
export function AdaptiveFooter({section,settings,data,preview,attributes,style}){
 const variant=settings.layout||'minimal',info=channels(data,settings,preview),profile=data.sobre||{}
 const pages=(data.layout?.page_schema?.pages||[]).filter(page=>page.published!==false)
 return <footer id={section.id} {...attributes} data-footer-variant={variant} className={'composer-section adaptive-section adaptive-footer footer-'+variant} style={style}>
 <div><h2>{settings.title||profile.nome||'Meu site'}</h2>{settings.body&&<p>{settings.body}</p>}</div>
 {['columns','commercial'].includes(variant)&&<nav aria-label="Links do rodapé">{pages.map(page=><a key={page.id} href={(page.slug==='inicio'?'/':'/'+page.slug)+(preview?window.location.search:'')}>{page.title}</a>)}</nav>}
 <div><Channels info={info} data={data} preview={preview}/>{variant==='commercial'&&<>{info.address&&<p data-visual-field="address">{info.address}</p>}{info.hours&&<p data-visual-field="hours">{info.hours}</p>}</>}{safe(settings.cta_url)&&<a data-visual-field="cta_label" className="adaptive-button" href={settings.cta_url}>{settings.cta_label||'Saiba mais'}</a>}</div>
 <small>© {new Date().getFullYear()} {profile.nome||''}</small></footer>
}
