import {useEffect,useRef,useState} from 'react'
import {HERO_VARIANTS} from './modularRecipes.js'
const val=(value,fallback='')=>typeof value==='string'&&value.trim()?value:fallback
const safeLink=value=>typeof value==='string'&&/^(https?:\/\/|mailto:|#|\/)/i.test(value)?value:undefined
const allWorks=data=>(data.categorias||[]).flatMap(category=>(category.obras||[]))
const imageOf=work=>work?.imagem||(typeof work?.imagens?.[0]==='string'?work.imagens[0]:work?.imagens?.[0]?.src)||work?.midias?.find(media=>media.tipo==='imagem')?.src||work?.midias?.find(media=>media.tipo==='youtube')?.miniatura||''
const videoOf=work=>work?.midias?.find(media=>media.tipo==='youtube'&&/^[A-Za-z0-9_-]{11}$/.test(media.videoId||''))?.videoId
function Media({work,src,alt='',interactive=true}){
 const [play,setPlay]=useState(false)
 const video=videoOf(work)
 const images=[...new Set([src||imageOf(work),...(work?.midias||[]).filter(media=>media.tipo==='imagem').map(media=>media.src),...(work?.imagens||[]).map(media=>typeof media==='string'?media:media?.src)].filter(Boolean))]
 const [index,setIndex]=useState(0)
 const image=images[index%Math.max(1,images.length)]
 const [failed,setFailed]=useState(false)
 useEffect(()=>setFailed(false),[image])
 return <div className="modular-media">{play&&video?<iframe title={work?.titulo||'Vídeo'} src={'https://www.youtube-nocookie.com/embed/'+video+'?autoplay=1'} allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen/>:image&&!failed?<img src={image} alt={alt||work?.titulo||''} loading="lazy" onError={()=>setFailed(true)}/>:<span className="modular-empty-media">{work?.titulo||alt||'Imagem indisponível'}</span>}{interactive&&video&&!play&&<button type="button" className="modular-media-play" onClick={()=>setPlay(true)}>▶ Reproduzir vídeo</button>}{interactive&&images.length>1&&!play&&<div className="modular-media-controls"><button type="button" aria-label="Imagem anterior" onClick={()=>setIndex(i=>(i-1+images.length)%images.length)}>←</button><span>{index%images.length+1} / {images.length}</span><button type="button" aria-label="Próxima imagem" onClick={()=>setIndex(i=>(i+1)%images.length)}>→</button></div>}</div>
}
export function ModularHero({section,settings,data,style,attributes}){
 const profile=data.sobre||{}
 const variant=HERO_VARIANTS.some(([id])=>id===settings.variant)?settings.variant:'masthead'
 const title=data.previewContentMode==='example'?profile.nome||'Seu site':val(settings.title,profile.nome||'Seu site')
 const description=data.previewContentMode==='example'?profile.bio||'':val(settings.body,profile.bio||'')
 const kicker=data.previewContentMode==='example'?profile.frase||'':val(settings.eyebrow,profile.frase||'')
 const sample=allWorks(data).find(work=>imageOf(work))
 const portrait=variant==='profile'
 const src=(data.previewContentMode!=='example'?settings.image_url:undefined)||(portrait?profile.foto:imageOf(sample)||profile.foto)
 const signature=['atlas','console','market','newspaper','orbit','projection','blueprint','pathway','stage'].includes(variant)
 const backdrop=['ambient','immersive','poster'].includes(settings.background_style)?settings.background_style:'none'
 const backdropSrc=backdrop!=='none'?(settings.image_url||data.frames?.find(frame=>typeof frame==='string'&&frame)||imageOf(sample)||profile.foto):''
 const hasMedia=(signature||['split-media','image-cover','profile','storefront','product'].includes(variant))&&Boolean(src)
 const links=(data.layout.page_schema?.pages?.find(page=>page.sections.some(item=>item.id===section.id))?.sections||[]).filter(item=>item.id!==section.id&&item.type!=='footer').slice(0,5).map(item=>({id:item.id,label:item.settings?.title||({gallery:'Projetos',about:'Sobre',contact:'Contato',features:'Diferenciais','service-list':'Serviços',articles:'Artigos',resources:'Recursos',programs:'Cursos',events:'Agenda',team:'Equipe',menu:'Catálogo',pricing:'Planos',cta:'Saiba mais'})[item.type]||item.type}))
 const [activeChapter,setActiveChapter]=useState(0)
 const samples=allWorks(data).filter(work=>imageOf(work)).slice(0,5)
 const chapter=samples[activeChapter%samples.length]||sample
 const indexLinks=<nav className="signature-index" aria-label="Explorar seções">{links.map((link,i)=><a key={link.id} href={'#'+link.id}><small>{String(i+1).padStart(2,'0')}</small><span>{link.label}</span><span aria-hidden="true">↗</span></a>)}</nav>
 const chapterControls=samples.length>1&&<div className="signature-chapters" role="group" aria-label="Imagens da apresentação">{samples.map((work,i)=><button key={i} type="button" aria-pressed={activeChapter%samples.length===i} aria-label={work.titulo||'Imagem '+(i+1)} onClick={()=>setActiveChapter(i)}>{String(i+1).padStart(2,'0')}</button>)}</div>
 const recipe=data.layout.page_schema?.recipe
 const entry=links.find(link=>link.id==='obras')||links[0]
 const experimentalEntry=({atmosphere:'Percorrer ensaios',act:'Abrir o espetáculo',folio:'Abrir o livro',strata:'Explorar projetos',fragments:'Abrir o arquivo',horizon:'Começar a travessia',perspective:'Ver projetos'})[recipe]
 const invitation=experimentalEntry&&entry&&<a className="recipe-entry" href={'#'+entry.id}><span>{experimentalEntry}</span><span aria-hidden="true">{recipe==='folio'?'→':recipe==='act'?'↓':'↘'}</span></a>
 const heading=<><span className="modular-kicker">{kicker}</span><h1>{title}</h1></>
 const copy=<div className="modular-hero-copy">{heading}{settings.show_description!==false&&description&&<p>{description}</p>}{settings.cta_label?<a data-visual-field="cta_label" className="modular-button" href={safeLink(settings.cta_url)||'#contato'}>{settings.cta_label}</a>:invitation}</div>
 return <section id={section.id} {...attributes} data-hero-variant={variant} data-hero-backdrop={backdropSrc?backdrop:"none"} className={'composer-section composer-hero modular-section modular-hero variant-'+variant+' hero-size-'+(data.layout.hero_size||'large')+(hasMedia?' has-media':'')} style={style}>
 {backdropSrc&&<div className="modular-hero-backdrop" aria-hidden="true"><img src={backdropSrc} alt="" loading="eager" onError={event=>{event.currentTarget.hidden=true}}/></div>}
 {recipe==='act'&&variant==='poster'?<div className="art-act"><div className="art-act-marquee"><span>{kicker}</span><span aria-hidden="true">◆</span></div><h1>{title}</h1>{src&&<div className="art-act-window"><Media src={src} alt={sample?.titulo||title} interactive={false}/></div>}<div className="art-act-bottom">{settings.show_description!==false&&<p>{description}</p>}{settings.cta_label?<a className="recipe-entry" href={safeLink(settings.cta_url)||'#contato'}>{settings.cta_label}</a>:invitation}</div></div>:recipe==='folio'&&variant==='chapter'?<div className="art-folio"><div className="art-folio-cover"><span>{kicker}</span><h1>{title}</h1>{src&&<Media src={src} alt={sample?.titulo||title} interactive={false}/>}<small>01 — PORTFÓLIO</small></div><div className="art-folio-contents"><span className="modular-kicker">Sumário</span>{settings.show_description!==false&&<p>{description}</p>}{indexLinks}{settings.cta_label?<a className="recipe-entry" href={safeLink(settings.cta_url)||'#contato'}>{settings.cta_label}</a>:invitation}</div></div>:recipe==='fragments'&&variant==='split-media'?<div className="art-fragments"><div className="art-fragments-board">{samples.slice(0,3).map((work,i)=><figure key={work.id||i}><Media src={imageOf(work)} alt={work.titulo} interactive={false}/><figcaption>{work.titulo}</figcaption></figure>)}</div>{copy}</div>:recipe==='strata'&&variant==='minimal'?<div className="art-strata"><div className="art-strata-title">{copy}</div><div className="art-strata-index">{links.map((link,i)=><a key={link.id} href={'#'+link.id}><span>{String(i+1).padStart(2,'0')}</span><strong>{link.label}</strong><span aria-hidden="true">↗</span></a>)}</div></div>:recipe==='horizon'&&variant==='image-cover'&&hasMedia?<div className="art-horizon"><Media src={src} alt={sample?.titulo||title} interactive={false}/><div className="art-horizon-caption">{copy}<span aria-hidden="true" className="art-horizon-coordinate">01 / {String(samples.length).padStart(2,'0')}</span></div></div>:recipe==='atmosphere'&&variant==='split-media'?<div className="art-atmosphere"><div className="art-atmosphere-image">{src&&<Media src={src} alt={sample?.titulo||title} interactive={false}/>}</div>{copy}</div>:signature?<><div className="signature-copy">{copy}{['console','newspaper','orbit','pathway'].includes(variant)&&indexLinks}</div>{['atlas','projection','blueprint','market','stage'].includes(variant)&&<div className="signature-visual">{hasMedia&&<Media key={chapter?.titulo||src} src={settings.image_url||imageOf(chapter)||src} alt={chapter?.titulo||title} interactive={false}/>} {['atlas','projection'].includes(variant)&&chapterControls}{indexLinks}</div>}{variant==='orbit'&&<div className="signature-orbit" aria-hidden="true"><i/><i/><i/><i/><i/></div>}{variant==='newspaper'&&hasMedia&&<div className="signature-visual"><Media src={src} alt={title} interactive={false}/></div>}</>:variant==='image-cover'&&hasMedia?<><Media src={src} alt="" interactive={false}/>{copy}</>:variant==='profile'&&hasMedia?<><Media src={src} alt={title} interactive={false}/>{copy}</>:hasMedia?<>{copy}<Media src={src} alt={sample?.titulo||title} interactive={false}/></>:variant==='chapter'?<><div className="modular-chapter-number" aria-hidden="true">01</div>{copy}</>:variant==='catalog'?<><div className="modular-catalog-index"><span>ÍNDICE</span><span>{allWorks(data).length} itens</span></div>{copy}</>:variant==='poster'?<>{heading}<div className="modular-poster-footer">{settings.show_description!==false&&<p>{description}</p>}{settings.cta_label?<a data-visual-field="cta_label" href={safeLink(settings.cta_url)||'#contato'}>{settings.cta_label}</a>:invitation}</div></>:copy}
 </section>
}
function Work({work,index,mode}){
 const hasMedia=Boolean(imageOf(work)||videoOf(work))
 const technical=work.fichaTecnica||{},dimensions=technical.dimensoes||{}
 const fields=[['Técnica',technical.tecnica],['Material',technical.material],['Suporte',technical.suporte],['Ano',technical.ano],['Série',technical.serie],['Edição',technical.edicao],['Tiragem',technical.tiragem],['Dimensões',[dimensions.altura,dimensions.largura,dimensions.profundidade].filter(Boolean).join(' × ')],['Disponibilidade',technical.disponibilidade],['Preço',technical.preco?String(technical.preco)+' '+(technical.moeda||'BRL'):''],['Assinatura',typeof technical.assinada==='boolean'?(technical.assinada?'Assinada':'Não assinada'):''],['Local de criação',technical.localCriacao],['Conservação',technical.conservacao],['Exposições',technical.exposicoes]].filter(([,value])=>value!==undefined&&value!==null&&value!=='')
 return <article className={'modular-work'+(hasMedia?'':' text-only')} data-work-index={index}>
 {mode==='timeline'&&<span className="modular-work-index">{String(index+1).padStart(2,'0')}</span>}
 {hasMedia&&<Media work={work}/>}
 <div className="modular-work-copy">{mode!=='timeline'&&['swiss','museum','editorial','lista','brutalist'].includes(mode)&&<span className="modular-kicker">{String(index+1).padStart(2,'0')}</span>}<h3>{work.titulo}</h3>{work.descricao&&<p>{work.descricao}</p>}{work.galleryMeta?.length>0&&<div className="modular-work-meta">{work.galleryMeta.map((value,index)=><small key={index}>{value}</small>)}</div>}{(work.detalhe||fields.length>0)&&<details><summary>Mais informações</summary>{work.detalhe&&<p>{work.detalhe}</p>}{fields.length>0&&<dl>{fields.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{String(value)}</dd></div>)}</dl>}</details>}{work.link_url&&safeLink(work.link_url)&&<a href={safeLink(work.link_url)}>Saiba mais ↗</a>}</div>
 </article>
}
function ImmersiveSequence({works,mode}){
 const root=useRef(null)
 const [active,setActive]=useState(0)
 const [direction,setDirection]=useState(1)
 const [revision,setRevision]=useState(0)
 const index=Math.min(active,works.length-1)
 const select=next=>{if(next<0||next>=works.length||next===index)return;setDirection(next>index?1:-1);setActive(next);setRevision(n=>n+1)}
 useEffect(()=>{
  if(mode!=='scroll-layers'||!root.current||!('IntersectionObserver' in window))return
  const observer=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting)setActive(Number(entry.target.dataset.layerIndex))},{rootMargin:'-40% 0px -40% 0px'})
  root.current.querySelectorAll('[data-layer-index]').forEach(el=>observer.observe(el))
  return()=>observer.disconnect()
 },[mode,works.length])
 if(mode==='scroll-layers')return <div className="experience-layers" ref={root}>{works.map((work,i)=><div className="experience-layer" data-layer-index={i} key={work.id||i} style={{'--layer-index':i}}><div className="experience-layer-number" aria-hidden="true">{String(i+1).padStart(2,'0')}</div><Work work={work} index={i} mode={mode}/></div>)}<div className="experience-progress" aria-label="Progresso da coleção">{index+1} / {works.length}</div></div>
 const book=mode==='page-turn'
 return <div className={'experience-stage '+(book?'experience-book':'experience-curtain')} ref={root} onKeyDown={event=>{if(event.target!==event.currentTarget)return;if(event.key==='ArrowRight'){event.preventDefault();select(index+1)}if(event.key==='ArrowLeft'){event.preventDefault();select(index-1)}}} tabIndex={0} aria-label={book?'Livro de trabalhos':'Palco de trabalhos'}>
 <div className="experience-stage-top"><span>{book?'CAPÍTULO':'ATO'} {String(index+1).padStart(2,'0')}</span><span>{String(works.length).padStart(2,'0')} {book?'PÁGINAS':'ATOS'}</span></div>
 <div className="experience-scene" key={revision} data-direction={direction}><Work work={works[index]} index={index} mode={mode}/>{!book&&<div className="experience-drape" aria-hidden="true"/>}</div>
 <div className="experience-navigation"><button type="button" disabled={index===0} onClick={()=>select(index-1)} aria-label="Anterior">←</button><div className="experience-thumbnails" role="group" aria-label="Escolher trabalho">{works.map((work,i)=><button type="button" key={work.id||i} aria-pressed={i===index} aria-label={work.titulo} onClick={()=>select(i)}>{imageOf(work)?<img src={imageOf(work)} alt="" loading="lazy"/>:<span>{i+1}</span>}</button>)}</div><button type="button" disabled={index===works.length-1} onClick={()=>select(index+1)} aria-label="Próximo">→</button></div><span className="experience-counter" aria-live="polite">{index+1} / {works.length} — {works[index].titulo}</span></div>
}
function GalleryGroup({category,mode,columns}){
 const works=category.obras||[]
 const track=useRef(null)
 const [active,setActive]=useState(0)
 useEffect(()=>{setActive(0);if(track.current)track.current.scrollLeft=0},[mode,category.chave])
 if(!works.length)return null
 const horizontal=['carousel','filmstrip','cinematic'].includes(mode)
 return <div className="modular-collection"><header className="modular-collection-header"><h3>{category.titulo}</h3><small>{works.length} {works.length===1?'item':'itens'}</small>{horizontal&&<div className="modular-track-controls"><button type="button" aria-label="Itens anteriores" onClick={()=>track.current?.scrollBy({left:-track.current.clientWidth*.8,behavior:'smooth'})}>←</button><button type="button" aria-label="Próximos itens" onClick={()=>track.current?.scrollBy({left:track.current.clientWidth*.8,behavior:'smooth'})}>→</button></div>}</header>
 {['page-turn','curtain-reveal','scroll-layers'].includes(mode)?<ImmersiveSequence key={mode+category.chave} works={works} mode={mode}/>:mode==='contact-sheet'?<div className="modular-works obras-lista modular-contact-sheet"><Work key={active} work={works[active%works.length]} index={active%works.length} mode={mode}/><div className="modular-sheet-index" role="group" aria-label="Selecionar item da coleção">{works.map((work,i)=><button key={work.id||i} type="button" aria-pressed={i===active%works.length} onClick={()=>setActive(i)}>{imageOf(work)&&<img src={imageOf(work)} alt="" loading="lazy"/>}<span>{String(i+1).padStart(2,'0')} · {work.titulo}</span></button>)}</div></div>:mode==='accordion-gallery'?<div className="modular-works obras-lista modular-archive">{works.map((work,index)=><details key={work.id||index} open={index===0?true:undefined}><summary><span>{String(index+1).padStart(2,'0')}</span><strong>{work.titulo}</strong><span aria-hidden="true">＋</span></summary><Work work={work} index={index} mode={mode}/></details>)}</div>:mode==='spotlight'?<div className="modular-works obras-lista modular-spotlight"><Work key={active} work={works[active%works.length]} index={active} mode={mode}/><div className="modular-spotlight-index">{works.map((work,i)=><button type="button" key={i} aria-pressed={i===active} onClick={()=>setActive(i)}>{String(i+1).padStart(2,'0')} / {work.titulo}</button>)}</div></div>:<div className="modular-works obras-lista" ref={track} data-columns={columns||'2'} style={{'--modular-columns':columns||'2'}}>{works.map((work,index)=><Work key={work.id||index} work={work} index={index} mode={mode}/>)}</div>}
 </div>
}
export function ModularGallery({section,settings,data,style,attributes,categories,mode,alternate,onModeChange,label,preview=false}){
 return <section id={section.id} {...attributes} data-gallery-experience={mode} className={'composer-section composer-gallery modular-section modular-gallery gallery-'+mode} style={style}><header className="modular-gallery-header"><div>{settings.eyebrow&&<span className="modular-kicker">{settings.eyebrow}</span>}<h2>{settings.title||'Projetos'}</h2>{settings.body&&<p>{settings.body}</p>}</div>{alternate&&<div role="group" aria-label="Forma de explorar as obras">{alternate.map(item=><button type="button" key={item} aria-pressed={item===mode} onClick={()=>onModeChange(item)}>{label(item)}</button>)}</div>}</header>{preview&&!categories.some(category=>category.obras?.length)&&<p className="modular-empty-media">Adicione itens a esta coleção ou use conteúdo de exemplo para visualizar os formatos.</p>}{categories.map((category,index)=><GalleryGroup key={category.chave||index} category={category} mode={mode} columns={settings.gallery_columns||data.layout.gallery_columns}/>)}</section>
}
export function ModularAbout({section,settings,data,style,attributes}){
 const profile=data.sobre||{},showBio=data.layout.show_bio!==false&&settings.show_bio!==false,showImage=data.layout.show_bio_image!==false&&settings.show_image!==false
 const variant=settings.layout||'image-left',title=settings.title||(variant==='story'?'Nossa história':variant==='mission'?'Nossa missão':variant==='profile'?'Minha trajetória':'Sobre'),body=settings.body||profile.bio
 if(!showBio&&!showImage)return null
 return <section id={section.id} {...attributes} className={'composer-section composer-about modular-section modular-about about-'+(settings.layout||'image-left')} style={style}>{showImage&&profile.foto&&variant!=='mission'&&<img src={profile.foto} alt={profile.nome||''} loading="lazy"/>}{showBio&&<div>{settings.eyebrow&&<span className="modular-kicker">{settings.eyebrow}</span>}{variant==='profile'&&<span className="modular-kicker">{profile.frase}</span>}<h2>{title}</h2><p>{body}</p></div>}</section>
}
export function ModularReferences({section,settings,items,data,style,attributes}){
 const entries=items.length?items:(data.referencias||[]).map(item=>({title:item.titulo||item.title,description:item.descricao||item.description,period:item.periodo||item.ano||item.period,link_url:item.url||item.link_url}))
 return <section id={section.id} {...attributes} className={'composer-section composer-references modular-section modular-references refs-'+(settings.layout||'list')} style={style}><h2>{settings.title||'Referências'}</h2><div className="modular-reference-items">{entries.map((item,index)=><article key={index}><small>{item.period}</small><h3>{item.title}</h3>{item.description&&(settings.layout==='quotes'?<blockquote>{item.description}</blockquote>:<p>{item.description}</p>)}{safeLink(item.link_url)&&<a href={item.link_url}>Saiba mais ↗</a>}</article>)}</div></section>
}
export function ModularFooter({profile,links}){
 return <footer className="modular-footer"><strong>{profile.nome}</strong><div>{profile.email&&<a href={'mailto:'+profile.email}>{profile.email}</a>}{profile.instagram&&!links.some(item=>/instagram/i.test(item.titulo||item.nome||''))&&safeLink(profile.instagram)&&<a href={profile.instagram} target="_blank" rel="noreferrer">Instagram</a>}{links.map((item,index)=>{const url=safeLink(item.url||item.link);return url?<a key={index} href={url} target="_blank" rel="noreferrer">{item.titulo||item.nome||item.plataforma||item.title||'Link'}</a>:null})}</div></footer>
}
