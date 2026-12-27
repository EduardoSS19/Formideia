import React, { useEffect, useState } from 'react'
import { Sobre } from '../components/Sobre.jsx'
import { SecaoCategoria } from '../components/SecaoCategoria.jsx'
import { Referencias } from '../components/Referencias.jsx'
import { Contato } from '../components/Contato.jsx'
import { Footer } from '../components/Footer.jsx'

import { SITE_BLOCKS, BLOCK_EXAMPLES } from './siteLibrary.js'
import { SiteNavigation } from './SiteNavigation.jsx'
import { AdaptiveContact, AdaptiveFooter } from './AdaptiveSections.jsx'
import { ModularHero, ModularGallery, ModularAbout, ModularReferences, ModularFooter } from './ModularBlocks.jsx'
const SECTION_TYPES = new Set([...Object.keys(SITE_BLOCKS),'hero','about','gallery','featured-work','rich-text','image','references','contact','footer','tattoo-flash','custom'])
const text = (value, fallback = '') => typeof value === 'string' ? value : fallback

export function Section({ section, data, preview, galleryMode, onGalleryModeChange, renderCustomSection }) {
  const rawSettings=section.settings||{}
  const settings={...rawSettings}
  if(preview&&data.previewContentMode!=='real'){
    const fill=(key,value)=>{if(data.previewContentMode==='example'||!String(settings[key]||'').trim())settings[key]=value}
    if(section.type==='rich-text'){fill('title','Notas de exemplo');fill('body','Texto fictício para experimentar a composição e a leitura desta seção. Substitua pelo seu conteúdo quando desejar.')}
    if(section.type==='image'){fill('image_url',data.categorias?.flatMap(category=>category.obras||[]).find(work=>work.imagem)?.imagem||'');fill('caption','Imagem de exemplo')}
    if(section.type==='gallery'&&data.previewContentMode==='example')delete settings.category_key
  }
  const categories = data.categorias || []
  const works = categories.flatMap(category => (category.obras || []).map(work => ({ ...work, categoria: category })))
  const category = categories.find(item => item.chave === settings.category_key)
  const custom = (data.layout?.custom_sections || []).find(item => item.id === settings.custom_section_id) || (section.type === 'tattoo-flash' ? (data.layout?.custom_sections || []).find(item => item.type === 'tattoo-flash') : null)
  const savedItems = Array.isArray(section.items) ? section.items : []
  const useExampleItems=preview&&data.previewContentMode!=='real'&&(data.previewContentMode==='example'||(!savedItems.length&&!custom?.items?.length))
  const items = useExampleItems ? (data.previewSectionExamples?.[custom?.type||section.type]||BLOCK_EXAMPLES[section.type]||[]) : savedItems.length?savedItems:custom?.items||[]
  const contentWidth=settings.width||data.layout?.content_width||'standard'
  const sectionAlignment=settings.align||(section.type==='hero'?data.layout?.hero_alignment:'left')||'left'
  const widths={compact:'760px',narrow:'760px',standard:'1180px',wide:'1600px',full:'100%',edge:'100%'}
  const style = { '--section-max':widths[contentWidth]||widths.standard, '--section-align':sectionAlignment, '--section-gutter':contentWidth==='edge'?'0px':undefined }
  const position=settings.position||data.layout?.content_position||'center'
  style.marginInlineStart=position==='left'?'var(--resolved-section-gutter)': 'auto'
  style.marginInlineEnd=position==='right'?'var(--resolved-section-gutter)': 'auto'
  if(settings.width)style['--section-max']=widths[settings.width]||widths.standard
  if(settings.align)style.textAlign=sectionAlignment
  if(settings.spacing)style.paddingBlock=({compact:'clamp(1rem,3vw,3rem)',comfortable:'clamp(3rem,7vw,7rem)',spacious:'clamp(5rem,12vw,12rem)'})[settings.spacing]
  if(section.type==='hero')style.alignItems=({left:'flex-start',center:'center',right:'flex-end'})[sectionAlignment]
  const sectionDesign={'data-mobile-align':settings.mobile_align,'data-mobile-spacing':settings.mobile_spacing,'data-section-layout':settings.layout||undefined,'data-visual-section':section.id,'data-section-artwork-ratio':settings.artwork_ratio,'data-section-artwork-fit':settings.artwork_fit}
  const modular=data.layout?.page_schema?.engine==='modular'
  if(modular&&/^(?:[3-9][0-9]|100)$/.test(settings.width_percent||'')&&Number(settings.width_percent)>=35){
    style['--designer-section-width']=settings.width_percent+'%'
    sectionDesign['data-designer-width']=settings.width_percent
  }
  if(modular&&/^[1-9][0-9]{2,3}$/.test(settings.min_height||'')&&Number(settings.min_height)>=120&&Number(settings.min_height)<=1600){
    style['--designer-section-height']=settings.min_height+'px'
    sectionDesign['data-designer-height']=settings.min_height
  }
  const title = text(settings.title, section.type === 'gallery' ? category?.titulo || 'Trabalhos' : '')
  if (!SECTION_TYPES.has(section.type)) return null
  if(SITE_BLOCKS[section.type]){
    const block=SITE_BLOCKS[section.type],design=block.layouts.includes(settings.layout)?settings.layout:block.layout
    const examples=preview&&['fill','example'].includes(data.previewContentMode)
    const sample=examples&&(data.previewContentMode==='example'||!savedItems.length)
    const content=sample?(data.previewSectionExamples?.[section.type]||BLOCK_EXAMPLES[section.type]||[]):savedItems
    if(section.type==='cta')return <section id={section.id} {...sectionDesign} className={'composer-section composer-business composer-cta-block layout-'+design} style={style}><div><h2>{settings.title||'Vamos conversar?'}</h2>{(settings.body||examples)&&<p>{settings.body||'Conheça nossas possibilidades e entre em contato.'}</p>}</div><a data-visual-field="cta_label" className="composer-cta" href={settings.cta_url||'#contato'}>{settings.cta_label||'Entre em contato'}</a></section>
    if(!preview&&!content.length&&!settings.body)return null
    return <section id={section.id} {...sectionDesign} className={'composer-section composer-business business-'+section.type+' layout-'+design} style={style}><header><h2>{settings.title||block.title}</h2>{settings.body&&<p>{settings.body}</p>}{sample&&content.length>0&&<small className="composer-example-label">Conteúdo de exemplo</small>}</header><div className="composer-business-items">{content.map((item,index)=>design==='accordion'?<details key={index}><summary>{item.title}</summary><p>{item.description}</p></details>:<article key={index}>{item.image_url&&<img src={item.image_url} alt={item.alt||item.title||''} loading="lazy"/>}<div>{item.period&&<small>{item.period}</small>}<h3>{item.title}</h3>{item.price&&<strong>{item.price}</strong>}{item.description&&<p>{item.description}</p>}{item.link_url&&<a href={item.link_url}>Saiba mais ↗</a>}</div></article>)}</div></section>
  }
  if(modular&&section.type==='hero')return <ModularHero section={section} settings={settings} data={data} style={style} attributes={sectionDesign}/>
  if(modular&&section.type==='about')return <ModularAbout section={section} settings={settings} data={data} style={style} attributes={sectionDesign}/>
  if(modular&&section.type==='references'&&data.layout?.show_references!==false)return <ModularReferences section={section} settings={settings} items={items} data={data} style={style} attributes={sectionDesign}/>
  if (section.type === 'hero') return <section id={section.id} {...sectionDesign} className={"composer-section composer-hero hero-size-" + (data.layout?.hero_size || "large")} style={style}><span>{text(settings.eyebrow, data.sobre?.frase)}</span><h1>{text(settings.title, data.sobre?.nome)}</h1>{settings.show_description !== false && <p>{text(settings.body, data.sobre?.bio)}</p>}{settings.cta_label && <a data-visual-field="cta_label" className="composer-cta" href={text(settings.cta_url, '#contato')}>{settings.cta_label}</a>}</section>
  if (section.type === 'about') {
    const showImage=data.layout?.show_bio_image??(settings.show_image!==false)
    const showBio=data.layout?.show_bio??(settings.show_bio!==false)
    if(!showImage&&!showBio)return null
    return <section id={section.id} {...sectionDesign} className="composer-section composer-about" style={style}><Sobre perfil={data.sobre || {}} mostrarImagem={showImage} mostrarBio={showBio}/></section>
  }
  if(section.type==='references'&&data.layout?.show_references===false)return null
  if(section.type==='contact'&&data.layout?.show_contact===false)return null
  if (section.type === 'gallery' || (modular&&section.type==='tattoo-flash')) {
    const secondaryMode=data.layout?.gallery_secondary_mode
    const hasAlternate=data.layout?.gallery_view_count==='2'&&secondaryMode&&secondaryMode!==data.layout?.presentation_mode
    const modeLabel=mode=>({
      editorial:'Editorial',lista:'Lista editorial',grade:'Grade visual',carousel:'Carrossel horizontal',immersive:'Imersivo',masonry:'Mosaico irregular',filmstrip:'Filme contínuo',timeline:'Linha do tempo',stack:'Cartas empilhadas',spotlight:'Obra em destaque',brutalist:'Brutalista',museum:'Museu contemporâneo',cinematic:'Cinematográfico',swiss:'Grid suíço','tattoo-book':'Catálogo de flashes','contact-sheet':'Mesa de seleção','accordion-gallery':'Arquivo expansível','diptych':'Dípticos','coverflow':'Carrossel de capas','reel':'Carrossel de projeção','shelf':'Carrossel de vitrine','page-turn':'Livro interativo','curtain-reveal':'Cortinas','scroll-layers':'Camadas','polaroid':'Polaroides',
    }[mode]||'Visualização')
    const viewMode=galleryMode||data.layout?.presentation_mode||'editorial'
    if(modular){
      const flashes=section.type==='tattoo-flash'
      const collection=flashes?[{chave:section.id,titulo:settings.title||custom?.title||'Flashes disponíveis',obras:items.map((item,index)=>({id:section.id+'-'+index,titulo:item.title,descricao:item.description,imagem:item.image_url||item.image,link_url:item.link_url||item.url,galleryMeta:[item.size,item.placement,item.status,item.price].filter(Boolean)}))}]:category?[category]:categories
      return <ModularGallery section={section} settings={flashes?{...settings,title:settings.title||custom?.title||'Flashes disponíveis'}:settings} data={data} style={style} attributes={sectionDesign} categories={collection} mode={settings.gallery_mode||viewMode} alternate={hasAlternate&&!settings.gallery_mode?[data.layout.presentation_mode,secondaryMode]:null} onModeChange={onGalleryModeChange} label={modeLabel} preview={preview}/>
    }
    const viewProps={modoVisualizacao:viewMode==='grade'?'grade':'lista',modoMosaico:false}
    return <section id={section.id} {...sectionDesign} className={`composer-section composer-gallery composer-gallery-${settings.layout||'editorial'}`} style={style}>
      <header>
        <span>{text(settings.eyebrow,'PORTFÓLIO')}</span>
        <h2>{title}</h2>
        {settings.body&&<p>{settings.body}</p>}
        {hasAlternate&&<div className="composer-gallery-view-switcher" role="group" aria-label="Forma de explorar as obras">
          {[data.layout.presentation_mode,secondaryMode].map(mode=><button key={mode} type="button" aria-pressed={viewMode===mode} onClick={()=>onGalleryModeChange(mode)}>{modeLabel(mode)}</button>)}
        </div>}
      </header>
      {category
        ? <SecaoCategoria titulo={category.titulo} chave={category.chave} animacao={category.animacao} obras={category.obras||[]} {...viewProps}/>
        : categories.map((item,index)=><SecaoCategoria key={item.chave||index} titulo={item.titulo} chave={item.chave} animacao={item.animacao} obras={item.obras||[]} indice={index} {...viewProps}/>)}
    </section>
  }
  if (section.type === 'featured-work') { const work = works.find(item => item.titulo === settings.work_title) || works[0]; if (!work) return preview&&modular?<section id={section.id} {...sectionDesign} className="composer-section modular-empty-media" style={style}><h2>{settings.title||'Projeto em destaque'}</h2><p>Adicione um projeto para preencher esta seção.</p></section>:null; return <section id={section.id} {...sectionDesign} className={"composer-section composer-featured"+(modular?" adaptive-featured layout-"+(settings.layout||"cover"):"")} style={style}><span data-visual-field="eyebrow">{text(settings.eyebrow, 'EM DESTAQUE')}</span><h2 data-visual-field="title">{text(settings.title, work.titulo)}</h2><p data-visual-field="body">{text(settings.body, work.descricao)}</p><div className="composer-featured-image">{work.imagem && <img src={work.imagem} alt={work.image_alt||work.titulo}/>}</div></section> }
  if (section.type === 'rich-text') return <section id={section.id} {...sectionDesign} className={"composer-section composer-rich-text"+(modular?" adaptive-text layout-"+(settings.layout||"editorial"):"")} style={style}><span data-visual-field="eyebrow">{text(settings.eyebrow, 'NOTAS')}</span>{title && <h2 data-visual-field="title">{title}</h2>}<div data-visual-field="body" data-visual-multiline>{text(settings.body).split('\n').map((line,index)=><p key={index}>{line}</p>)}</div></section>
  if (section.type === 'image'&&!settings.image_url&&!preview)return null
  if (section.type === 'image') return <figure id={section.id} {...sectionDesign} className={`composer-section composer-image composer-image-${settings.ratio || 'landscape'}${modular?" adaptive-image layout-"+(settings.layout||"plain"):""}`} style={style}>{settings.image_url?<img src={settings.image_url} alt={text(settings.alt, title)}/>:preview&&<div className="modular-empty-media">Adicione uma imagem para visualizar esta seção.</div>}{settings.caption && <figcaption data-visual-field="caption">{settings.caption}</figcaption>}</figure>
  if (section.type === 'references') return <section id={section.id} {...sectionDesign} className="composer-section composer-references" style={style}><header><span>{text(settings.eyebrow,'TRAJETÓRIA')}</span><h2>{text(settings.title,'Referências')}</h2>{settings.body&&<p>{settings.body}</p>}</header>{items.length?<div className="composer-custom-grid">{items.map((item,index)=><article key={item.title+index} data-visual-item={index} data-visual-item-title={item.title||'Item '+(index+1)}>{item.image_url&&<img src={item.image_url} alt={item.alt||item.title} data-visual-item-field="image_url"/>}<h3>{item.title}</h3>{item.period&&<small>{item.period}</small>}{item.venue&&<small>{item.venue}</small>}{item.location&&<small>{item.location}</small>}{item.description&&<p>{item.description}</p>}{item.link_url&&<a href={item.link_url} target="_blank" rel="noreferrer">Saiba mais ↗</a>}</article>)}</div>:<Referencias referencias={data.referencias || []}/>}</section>
  if(modular&&section.type==='contact')return <AdaptiveContact section={section} settings={settings} data={data} preview={preview} attributes={sectionDesign} style={style}/>
  if(section.type==='footer')return <AdaptiveFooter section={section} settings={settings} data={data} preview={preview} attributes={sectionDesign} style={style}/>
  if (section.type === 'contact') return <section id={section.id} {...sectionDesign} className="composer-section composer-contact" style={style}><Contato endpoint={data.sobre?.formulario} email={data.sobre?.email} demoMode={preview}/></section>
  if(section.type==='custom'&&custom&&renderCustomSection)return <section id={section.id} {...sectionDesign} className="composer-section composer-specialist" style={style}>{renderCustomSection(custom,section.id+'-content')}</section>
  if (section.type === 'tattoo-flash' || section.type === 'custom') return <section id={section.id} {...sectionDesign} className="composer-section composer-custom" style={style}><span>{text(settings.eyebrow, 'COLEÇÃO')}</span><h2>{text(settings.title, custom?.title || 'Coleção')}</h2>{text(settings.body, custom?.intro) && <p>{text(settings.body, custom?.intro)}</p>}<div className="composer-custom-grid">{items.map((item,index)=><article key={item.title + index} data-visual-item={index} data-visual-item-title={item.title||'Item '+(index+1)}>{(item.image_url||item.image)&&<img src={item.image_url||item.image} alt={item.alt||item.title} data-visual-item-field="image_url"/>}<h3>{item.title}</h3>{item.description&&<p>{item.description}</p>}{item.size&&<small>{item.size}</small>}{item.placement&&<small>{item.placement}</small>}{item.status&&<small>{item.status}</small>}{item.price&&<small>{item.price}</small>}{(item.link_url||item.url)&&<a href={item.link_url||item.url} target="_blank" rel="noreferrer">Consultar disponibilidade ↗</a>}</article>)}</div></section>
  return null
}

export function PageRenderer({ pages = [], data, preview = false, renderCustomSection }) {
  const mode=data.layout?.preview_gallery_mode||data.layout?.presentation_mode||'editorial'
  const [activeGalleryMode,setActiveGalleryMode]=useState(mode)
  useEffect(()=>setActiveGalleryMode(mode),[mode])
  const navigationMode=data.layout?.navigation_mode||'curtain'
  const path = window.location.pathname.replace(/^\/+|\/+$/g, '')
  const publishedPages = pages.filter(page => page.published !== false)
  const params=new URLSearchParams(window.location.search)
  const previewPageId=preview?params.get('layout_preview_page'):null
  const editablePreview=preview&&params.has('layout_preview_live')&&window.parent!==window
  const previewPage=(editablePreview?pages:publishedPages).find(page=>page.id===previewPageId)
  const activePage = previewPage || publishedPages.find(page => page.slug === path) || (!path || editablePreview ? (editablePreview?pages:publishedPages).find(page => page.slug === 'inicio') || (editablePreview?pages:publishedPages)[0] : null)
  if (!activePage) return <main className="composer-site composer-not-found"><h1>Esta página não existe.</h1><a href={preview?'/'+window.location.search:'/'}>Voltar ao início</a></main>
  const profile = data.sobre || {}
  const modular=data.layout?.page_schema?.engine==='modular'
  return <main data-navigation-system="v2" data-site-engine={modular?'modular':undefined} data-site-recipe={modular?data.layout.page_schema.recipe:undefined} className={(modular?'composer-site modular-site mode-':'composer-site mode-')+activeGalleryMode+" nav-"+navigationMode+" spacing-"+(data.layout?.section_spacing||"comfortable")+" width-"+(data.layout?.content_width||"standard")} data-gallery-mode={activeGalleryMode} style={{"--composer-gallery-columns":data.layout?.gallery_columns||"3"}} id="topo">
    <SiteNavigation pages={editablePreview?pages:publishedPages} activePage={activePage} profile={profile} mode={navigationMode} preview={preview} data={data}/>
    {(activePage.sections || []).map(section=><Section key={section.id} section={section} data={data} preview={preview} galleryMode={activeGalleryMode} onGalleryModeChange={setActiveGalleryMode} renderCustomSection={renderCustomSection}/>)}
    {activePage.slug==='inicio'&&renderCustomSection&&(data.layout?.custom_sections||[]).filter(item=>!pages.some(page=>page.sections.some(section=>section.settings?.custom_section_id===item.id))).map(item=>renderCustomSection(item,item.id))}
    {!(activePage.sections||[]).some(section=>section.type==='footer')&&(modular?<ModularFooter profile={profile} links={data.redes||[]}/>:<Footer nome={profile.nome} instagram={profile.instagram} email={profile.email} redes={data.redes || []}/>)}
  </main>
}
