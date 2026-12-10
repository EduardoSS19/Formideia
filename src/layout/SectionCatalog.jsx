import {useEffect,useRef,useState} from 'react'
import {Section} from './PageRenderer.jsx'
import {ADAPTIVE_VARIANTS} from './adaptiveLibrary.js'
import {SITE_BLOCKS,BLOCK_LAYOUT_LABELS} from './siteLibrary.js'
import {SECTION_DESIGNS,SECTION_TEMPLATES,TYPE_FIELDS,GALLERY_VIEW_OPTIONS} from './visualDesignOptions.js'
import {catalogSeed,supportsCatalogExamples} from './catalogSeed.js'

const SEARCH_ALIASES={
 comparison:'antes depois antes/depois comparador comparação slider transformação',
 gallery:'galeria fotos imagens portfólio obras coleção',
 image:'foto fotografia imagem mídia',
 hero:'capa início banner apresentação',
 'rich-text':'texto editorial parágrafo descrição',
 about:'sobre biografia perfil',
 'tattoo-booking':'agenda agendar reserva horário tatuagem',
 contact:'contato formulário email telefone mensagem',
 'featured-work':'projeto obra destaque',
 'healed-work':'cicatrização resultado tatuagem'
}
const searchWords=value=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR').replace(/[^\p{L}\p{N}]+/gu,' ').trim()
export function matchesCatalogSearch(item,query){
 const terms=searchWords(query).split(' ').filter(Boolean)
 const text=searchWords([item.type,item.title,item.description,SEARCH_ALIASES[item.type]].filter(Boolean).join(' '))
 return terms.every(term=>text.includes(term))
}

export function catalogVariants(type,modular){
 if(!modular)return []
 if(type==='hero')return TYPE_FIELDS.hero[0].options.filter(([id])=>id)
 if(['gallery','tattoo-flash'].includes(type))return GALLERY_VIEW_OPTIONS.map(([id,label])=>[id,label])
 return ADAPTIVE_VARIANTS[type]||SITE_BLOCKS[type]?.layouts.map(id=>[id,BLOCK_LAYOUT_LABELS[id]||id])||SECTION_DESIGNS[type]||[]
}
function PreviewCard({type,variant,title,layout,theme,modular,renderCustomSection,data:source,examples}){
 const host=useRef(null),[scale,setScale]=useState(.4)
 useEffect(()=>{const el=host.current;if(!el)return;const resize=()=>setScale(el.clientWidth/720);resize();const observer=new ResizeObserver(resize);observer.observe(el);return()=>observer.disconnect()},[])
 const custom=SECTION_TEMPLATES.find(item=>item.type===type)&&type!=='tattoo-flash'
 const id='catalog-preview-'+type+'-'+(variant||'default')
 const seed=catalogSeed(type,examples)
 const settings={...seed.settings,...(['gallery','tattoo-flash'].includes(type)?{gallery_mode:variant||layout.presentation_mode}:type==='hero'?{variant:variant||'masthead'}:variant?{layout:variant}:{})}
 const section=custom?{id,type:'custom',settings:{custom_section_id:id}}:{id,type,settings,...(seed.items?{items:seed.items}:{})}
 const customSections=custom?[{id,type,title,intro:'',design:{layout:variant||SECTION_DESIGNS[type]?.[0]?.[0]||'cards',columns:'2',image_ratio:'landscape',density:'comfortable'},items:[]}]:[]
 const data={...source,layout:{...layout,custom_sections:customSections,page_schema:{version:1,...(modular?{engine:'modular'}:{}),pages:[{id:'catalog',slug:'catalog',title:'Exemplo',sections:[section]}]}},sobre:source?.sobre||{},categorias:source?.categorias||[],referencias:source?.referencias||[],redes:source?.redes||[],frames:[],previewContentMode:'real'}
 return <div className="visual-catalog-preview" ref={host} aria-hidden="true" inert="" style={theme}><div className="visual-catalog-preview-stage" style={{transform:'scale('+scale+')'}}><div className={'composer-site '+(modular?'modular-site ':'')+'spacing-compact width-standard mode-'+(variant||layout.presentation_mode)}><Section section={section} data={data} preview galleryMode={settings.gallery_mode||layout.presentation_mode||'grade'} onGalleryModeChange={()=>{}} renderCustomSection={renderCustomSection}/></div></div></div>
}

export function SectionCatalog({layout,theme,data,examples,onExamples,modular,groups,group,onGroup,search,onSearch,sections,type,onType,variants,variant,onVariant,target,onCancel,onConfirm,renderCustomSection}){
 const [limit,setLimit]=useState(9)
 const dialog=useRef(null),searchRef=useRef(null)
 useEffect(()=>setLimit(9),[type])
 useEffect(()=>{searchRef.current?.focus({preventScroll:true})},[])
 const selected=sections.find(item=>item.type===type)
 const options=variants.length?variants:[['','Composição padrão']]
 return <div ref={dialog} className="visual-catalog" role="dialog" aria-modal="true" aria-label="Biblioteca visual de seções" onKeyDown={event=>{
  if(event.key==='Escape'){event.preventDefault();event.stopPropagation();onCancel();return}
  if(event.key!=='Tab')return
  const nodes=[...dialog.current.querySelectorAll('button:not(:disabled),input,select')].filter(el=>el.getClientRects().length)
  if(!nodes.length)return
  if(event.shiftKey&&document.activeElement===nodes[0]){event.preventDefault();nodes.at(-1).focus()}
  else if(!event.shiftKey&&document.activeElement===nodes.at(-1)){event.preventDefault();nodes[0].focus()}
 }}>
 <div className="visual-catalog-header"><div><small>CONSTRUTOR DO SITE</small><h2>Adicionar seção</h2><p>{target||'Escolha uma composição para a página atual.'}</p></div><button type="button" aria-label="Fechar biblioteca" onClick={onCancel}>×</button></div>
 <div className="visual-catalog-body">
 <div className="visual-catalog-nav" role="navigation" aria-label="Tipos de seção">
 <label>Buscar<input ref={searchRef} type="search" aria-label="Buscar seção" placeholder="Ex.: galeria, antes/depois" value={search} onChange={event=>{const value=event.target.value;onGroup(value.trim()?'all':'intro');onSearch(value)}}/></label>
 {search&&<div className="visual-catalog-search-feedback"><small role="status">{sections.length} {sections.length===1?'tipo encontrado':'tipos encontrados'}</small><button type="button" onClick={()=>{onSearch('');onGroup('intro');searchRef.current?.focus()}}>Limpar busca</button></div>}
 <div className="visual-catalog-groups" role="group" aria-label="Finalidades das seções">{groups.map(([id,label])=><button type="button" key={id} aria-pressed={group===id} onClick={()=>{onSearch('');onGroup(id)}}><span>{label}</span><span aria-hidden="true">›</span></button>)}</div>
 </div>
 <div className="visual-catalog-results" role="region" aria-label="Composições disponíveis"><div className="visual-catalog-types" role="group" aria-label="Tipos de seção">{sections.map(item=><button type="button" key={item.type} aria-pressed={item.type===type} onClick={()=>onType(item.type)}>{item.title}</button>)}</div><div className="visual-catalog-results-heading"><div><h3>{selected?.title||'Nenhuma seção encontrada'}</h3><p>{!type?'Tente outro termo ou limpe a busca para explorar por categoria.':selected?.description||'Escolha a composição que combina com o seu site.'}</p></div><small>{type?options.length+' opções':''}</small></div>
 {type&&<><div className="visual-catalog-grid" role="group" aria-label="Modelos de seção">{options.slice(0,limit).map(([id,label])=><div key={id} className={'visual-catalog-card'+((variant||'')===id?' selected':'')} onClick={()=>onVariant(id)}><PreviewCard type={type} variant={id} title={selected?.title||label} layout={layout} theme={theme} data={data} examples={examples} modular={modular} renderCustomSection={renderCustomSection}/><button type="button" aria-pressed={(variant||'')===id} onClick={()=>onVariant(id)}><span>{label}</span><span aria-hidden="true">{variant===id?'✓':'＋'}</span></button></div>)}</div>{options.length>limit&&<button className="visual-catalog-more" type="button" onClick={()=>setLimit(value=>value+9)}>Ver mais composições</button>}</>}
 </div></div>
 <div className="visual-catalog-footer"><div className="visual-catalog-examples">{supportsCatalogExamples(type)?<label><input type="checkbox" checked={examples} onChange={event=>onExamples(event.target.checked)}/> Inserir com conteúdo de exemplo</label>:<small>Esta seção usa o conteúdo do seu site. Adicione os itens que faltarem.</small>}</div><div><button type="button" onClick={onCancel}>Voltar à edição</button><button type="button" className="visual-catalog-confirm" disabled={!type} onClick={onConfirm}>Adicionar ao rascunho</button></div></div>
 </div>
}
