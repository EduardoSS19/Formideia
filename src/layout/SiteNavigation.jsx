import {useEffect,useId,useRef,useState} from 'react'
import {SITE_BLOCKS} from './siteLibrary.js'

const MODES=new Set(['topbar','curtain','dropdown','sidebar','rail','dock','index'])
const SECTION_LABELS={gallery:'Projetos',about:'Sobre',references:'Referências',contact:'Contato','tattoo-flash':'Flashes','featured-work':'Destaque'}
const overlayModes=new Set(['curtain','sidebar','index'])
const currentHash=()=>{try{return decodeURIComponent(window.location.hash.slice(1))}catch{return ''}}
const labelFor=mode=>({curtain:'Abrir navegação',sidebar:'Abrir índice lateral',index:'Abrir índice de capítulos'}[mode]||'Abrir menu')
function visibleSection(section,data,preview){
 const layout=data.layout||{},settings=section.settings||{}
 if(section.type==='hero'||section.type==='cta'||section.type==='image'||section.type==='footer')return false
 if(section.type==='contact'&&layout.show_contact===false)return false
 if(section.type==='references'&&layout.show_references===false)return false
 if(section.type==='about'&&layout.show_bio===false&&layout.show_bio_image===false)return false
 if(section.type==='featured-work'&&!(data.categorias||[]).some(category=>category.obras?.length)&&!preview)return false
 if(SITE_BLOCKS[section.type]&&!preview&&!section.items?.length&&!settings.body)return false
 return Boolean(SECTION_LABELS[section.type]||SITE_BLOCKS[section.type]||settings.title)
}
export function SiteNavigation({pages,activePage,profile,mode,preview,data}){
 mode=MODES.has(mode)?mode:'topbar'
 const id=useId(),nav=useRef(null),toggle=useRef(null),linksRef=useRef(null)
 const [open,setOpen]=useState(false),[narrow,setNarrow]=useState(()=>window.innerWidth<=1024)
 const [activeAnchor,setActiveAnchor]=useState(currentHash)
 const compact=preview&&new URLSearchParams(window.location.search).get('layout_preview_compact')==='1'
 const pageHref=slug=>{const path=slug==='inicio'?'/':'/'+slug;if(!preview)return path;const params=new URLSearchParams(window.location.search);const target=pages.find(page=>page.slug===slug);if(target){params.set('layout_preview_page',target.id);return '/?'+params.toString()}params.delete('layout_preview_page');return path+'?'+params.toString()}
 const home=pages.find(page=>page.slug==='inicio')||pages[0]
 // Build the same navigation on every page. Internal anchors always point to their owner.
 const entries=[]
 for(const page of pages){
  entries.push({key:'page-'+page.id,label:page.title,href:pageHref(page.slug),current:page.id===activePage.id})
  if(page.id!==home?.id)continue
  for(const section of page.sections||[]){
   if(!visibleSection(section,data,preview))continue
   const local=page.id===activePage.id
   entries.push({key:'section-'+page.id+'-'+section.id,label:section.settings?.title||SECTION_LABELS[section.type]||SITE_BLOCKS[section.type]?.title||'Seção',href:(local?'':pageHref(page.slug))+'#'+encodeURIComponent(section.id),...(local?{anchor:section.id}:{})})
  }
 }
 const collapsible=['curtain','dropdown','sidebar','index'].includes(mode)||mode==='topbar'&&(narrow||entries.length>6)
 const quickLinks=mode==='topbar'&&!narrow&&entries.length>6?[...entries.filter(item=>!item.current&&item.anchor!=='contato').slice(0,2),...entries.filter(item=>item.anchor==='contato').slice(0,1)]:[]
 const expanded=collapsible&&open
 const modal=expanded&&overlayModes.has(mode)
 const close=(restore=false)=>{setOpen(false);if(restore&&!compact)requestAnimationFrame(()=>toggle.current?.focus({preventScroll:true}))}
 useEffect(()=>{const media=window.matchMedia('(max-width:1024px)');const sync=()=>setNarrow(media.matches);sync();media.addEventListener('change',sync);return()=>media.removeEventListener('change',sync)},[])
 useEffect(()=>{setOpen(false)},[mode,activePage.id,collapsible])
 useEffect(()=>{
  if(!compact)return undefined
  const sync=event=>{if(event.detail?.mode===mode)setOpen(Boolean(event.detail?.open))}
  window.addEventListener('cms-layout-preview:navigation',sync)
  return()=>window.removeEventListener('cms-layout-preview:navigation',sync)
 },[compact,mode])
 useEffect(()=>{
  const update=()=>setActiveAnchor(currentHash())
  window.addEventListener('hashchange',update)
  return()=>window.removeEventListener('hashchange',update)
 },[])
 useEffect(()=>{
  if(!expanded||compact)return undefined
  const key=event=>{
   if(event.key==='Escape'){event.preventDefault();close(true)}
   if(event.key==='Tab'&&modal){
    const items=[toggle.current,...(linksRef.current?.querySelectorAll('a[href]')||[])].filter(Boolean)
    if(!items.length)return
    const first=items[0],last=items[items.length-1]
    if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus()}
    else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus()}
   }
  }
  const outside=event=>{if(!nav.current?.contains(event.target))close(false)}
  document.addEventListener('keydown',key)
  document.addEventListener('pointerdown',outside)
  return()=>{document.removeEventListener('keydown',key);document.removeEventListener('pointerdown',outside)}
 },[expanded,modal,compact])
 useEffect(()=>{
  if(!modal||compact)return undefined
  const previous=document.documentElement.style.overflow
  document.documentElement.style.overflow='hidden'
  const frame=requestAnimationFrame(()=>toggle.current?.focus({preventScroll:true}))
  return()=>{cancelAnimationFrame(frame);document.documentElement.style.overflow=previous}
 },[modal,compact])
 const recipe=data.layout?.page_schema?.recipe
 const modelMenuLabel=({photographer:'Ensaios','photo-filmstrip':'Fotogramas','motion-screen':'Projeções','craft-object':'Coleção','tattoo-artist':'Trabalhos',atmosphere:'Ensaios',act:'Em cena',folio:'Capítulos',strata:'Projetos',fragments:'Arquivo',horizon:'Roteiro',perspective:'Planta'})[recipe]
 const selected=entries.find(item=>item.anchor===activeAnchor)?.label||activePage.title
 return <nav ref={nav} className={'composer-navigation composer-nav-v2 nav-style-'+mode+(expanded?' is-open':'')+(collapsible?' is-collapsible':'')} aria-label="Navegação do portfólio" data-navigation-mode={mode}>
  <div className="composer-navigation-bar">
   <a className="composer-brand" href={pageHref('inicio')} onClick={()=>close(false)}>{profile.nome||'Meu site'}</a>
   {quickLinks.length>0&&<div className="composer-nav-quick" aria-label="Destinos principais">{quickLinks.map(entry=><a key={entry.key} href={entry.href} aria-current={entry.anchor&&entry.anchor&&entry.anchor===activeAnchor?'location':entry.current&&!activeAnchor?'page':undefined} onClick={()=>{if(entry.anchor)setActiveAnchor(entry.anchor);close(false)}}>{entry.label}</a>)}</div>}
   {collapsible&&<button ref={toggle} type="button" className="composer-navigation-toggle" aria-expanded={expanded} aria-controls={id} aria-label={expanded?'Fechar navegação':labelFor(mode)} onClick={()=>setOpen(value=>!value)}><span>{expanded?'Fechar':modelMenuLabel||(mode==='index'?'Índice':quickLinks.length?'Mais':'Menu')}</span><svg aria-hidden="true" viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">{expanded?<path d="m5 5 10 10M15 5 5 15"/>:<path d="M3 7h14M3 13h14"/>}</svg></button>}
  </div>
  {modal&&<div className="composer-nav-backdrop" aria-hidden="true" onClick={()=>close(true)}/>}
  <div ref={linksRef} id={id} className="composer-navigation-links" aria-hidden={collapsible&&!expanded} hidden={collapsible&&!expanded}>
   {modal&&<div className="composer-nav-panel-title"><small>{mode==='index'?'ÍNDICE / CAPÍTULOS':'NAVEGAÇÃO'}</small><strong>{profile.nome||'Meu site'}</strong></div>}
   {entries.map((entry,index)=><a key={entry.key} href={entry.href} aria-current={entry.anchor&&entry.anchor===activeAnchor?'location':entry.current&&!activeAnchor?'page':undefined} onClick={()=>{if(entry.anchor)setActiveAnchor(entry.anchor);close(false)}}><span className="composer-navigation-number" aria-hidden="true">{String(index+1).padStart(2,'0')}</span><span className="composer-nav-link-text">{entry.label}</span><span className="composer-nav-arrow" aria-hidden="true">↗</span></a>)}
   {modal&&<p className="composer-nav-panel-foot">{selected}</p>}
  </div>
 </nav>
}
