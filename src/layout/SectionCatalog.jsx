import {useEffect,useRef,useState} from 'react'
import {Section} from './PageRenderer.jsx'
import {ADAPTIVE_VARIANTS} from './adaptiveLibrary.js'
import {SITE_BLOCKS,BLOCK_LAYOUT_LABELS} from './siteLibrary.js'
import {SECTION_DESIGNS,SECTION_TEMPLATES,TYPE_FIELDS,GALLERY_VIEW_OPTIONS} from './visualDesignOptions.js'

export function catalogVariants(type,modular){
 if(!modular)return []
 if(type==='hero')return TYPE_FIELDS.hero[0].options.filter(([id])=>id)
 if(['gallery','tattoo-flash'].includes(type))return GALLERY_VIEW_OPTIONS.map(([id,label])=>[id,label])
 return ADAPTIVE_VARIANTS[type]||SITE_BLOCKS[type]?.layouts.map(id=>[id,BLOCK_LAYOUT_LABELS[id]||id])||SECTION_DESIGNS[type]||[]
}
// Lightweight, entirely local illustrations: no uploads, real customer data or external requests.
const palettes=[['#d5c4ac','#5a685a','#a36848'],['#c8d4df','#526779','#e5b77d'],['#b8a8bd','#494c66','#d9bc8b']]
const illustration=index=>{
 const [bg,a,b]=palettes[index%palettes.length]
 return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480"><rect width="640" height="480" fill="'+bg+'"/><circle cx="460" cy="140" r="95" fill="'+b+'"/><path d="M0 420 220 120 470 480H0Z" fill="'+a+'"/><path d="M260 480 500 220 640 395V480Z" fill="'+b+'"/></svg>')
}
const workExamples=['Forma e matéria','Entre espaços','Linhas do tempo','Estudo de luz'].map((titulo,i)=>({id:9000+i,titulo,imagem:illustration(i),descricao:'Uma composição que explora forma, ritmo e contraste.',fichaTecnica:{tecnica:'Projeto autoral',ano:'2026'}}))
const itemExamples=['Primeiro projeto','Uma nova perspectiva','Detalhes que importam'].map((title,i)=>({title,description:'Uma breve descrição de exemplo para mostrar a composição.',image:illustration(i),image_url:illustration(i),period:'2026',price:'Sob consulta'}))
function PreviewCard({type,variant,title,layout,modular,renderCustomSection}){
 const host=useRef(null),[scale,setScale]=useState(.4)
 useEffect(()=>{const el=host.current;if(!el)return;const resize=()=>setScale(el.clientWidth/720);resize();const observer=new ResizeObserver(resize);observer.observe(el);return()=>observer.disconnect()},[])
 const custom=SECTION_TEMPLATES.find(item=>item.type===type)&&type!=='tattoo-flash'
 const id='catalog-preview-'+type+'-'+(variant||'default')
 const settings={title,eyebrow:'UM NOVO CAPÍTULO',body:'Apresente suas ideias, seu trabalho e o que torna sua história única.',image_url:illustration(0),caption:'Uma imagem de exemplo',cta_label:'Saiba mais',cta_url:'#',email:'contato@example.test',...(['gallery','tattoo-flash'].includes(type)?{gallery_mode:variant||layout.presentation_mode}:type==='hero'?{variant:variant||'masthead'}:variant?{layout:variant}:{})}
 const section=custom?{id,type:'custom',settings:{custom_section_id:id}}:{id,type,settings,items:itemExamples}
 const customSections=custom?[{id,type,title,intro:'Conteúdo de exemplo para visualizar a composição.',design:{layout:variant||SECTION_DESIGNS[type]?.[0]?.[0]||'cards',columns:'3',image_ratio:'landscape',density:'compact'},items:itemExamples}]:[]
 const data={layout:{...layout,custom_sections:customSections,page_schema:{version:1,...(modular?{engine:'modular'}:{}),pages:[{id:'catalog',slug:'catalog',title:'Exemplo',sections:[section]}]},show_bio:true,show_bio_image:true,show_contact:true,show_references:true},sobre:{nome:title,frase:'UM NOVO CAPÍTULO',bio:settings.body,foto:illustration(1),email:'contato@example.test'},categorias:[{chave:'catalog',titulo:'Projetos selecionados',obras:workExamples}],referencias:[],redes:[],frames:[],previewContentMode:'real'}
 return <div className="visual-catalog-preview" ref={host} aria-hidden="true" inert=""><div className="visual-catalog-preview-stage" style={{transform:'scale('+scale+')'}}><div className={'composer-site '+(modular?'modular-site ':'')+'spacing-compact width-standard mode-'+(variant||layout.presentation_mode)}><Section section={section} data={data} preview galleryMode={settings.gallery_mode||layout.presentation_mode||'grade'} onGalleryModeChange={()=>{}} renderCustomSection={renderCustomSection}/></div></div></div>
}

export function SectionCatalog({layout,modular,groups,group,onGroup,search,onSearch,sections,type,onType,variants,variant,onVariant,target,onCancel,onConfirm,renderCustomSection}){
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
 <header className="visual-catalog-header"><div><small>CONSTRUTOR DO SITE</small><h2>Adicionar seção</h2><p>{target||'Escolha uma composição para a página atual.'}</p></div><button type="button" aria-label="Fechar biblioteca" onClick={onCancel}>×</button></header>
 <div className="visual-catalog-body">
 <nav className="visual-catalog-nav" aria-label="Tipos de seção">
 <label>Buscar<input ref={searchRef} aria-label="Buscar seção" placeholder="Buscar seção…" value={search} onChange={event=>onSearch(event.target.value)}/></label>
 <label>Finalidade<select aria-label="Finalidade da seção" value={group} onChange={event=>onGroup(event.target.value)}>{groups.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
 <label className="visual-catalog-type-select">Tipo de seção<select aria-label="Tipo de seção" value={type} onChange={event=>onType(event.target.value)}>{sections.map(item=><option key={item.type} value={item.type}>{item.title}</option>)}</select></label>
 <div className="visual-catalog-type-list">{sections.map(item=><button key={item.type} type="button" aria-pressed={item.type===type} onClick={()=>onType(item.type)}><span aria-hidden="true">▤</span>{item.title}</button>)}</div>
 </nav>
 <section className="visual-catalog-results" aria-label="Composições disponíveis"><header><div><h3>{selected?.title||'Nenhuma seção encontrada'}</h3><p>{selected?.description||'Escolha a composição que combina com o seu site.'}</p></div><small>{type?options.length+' opções':''}</small></header>
 {type&&<><div className="visual-catalog-grid" role="group" aria-label="Modelos de seção">{options.slice(0,limit).map(([id,label])=><div key={id} className={'visual-catalog-card'+((variant||'')===id?' selected':'')}><PreviewCard type={type} variant={id} title={selected?.title||label} layout={layout} modular={modular} renderCustomSection={renderCustomSection}/><button type="button" aria-pressed={(variant||'')===id} onClick={()=>onVariant(id)}><span>{label}</span><span aria-hidden="true">{variant===id?'✓':'＋'}</span></button></div>)}</div>{options.length>limit&&<button className="visual-catalog-more" type="button" onClick={()=>setLimit(value=>value+9)}>Ver mais composições</button>}</>}
 </section></div>
 <footer className="visual-catalog-footer"><small>Prévia ilustrativa com conteúdo de exemplo. Seu conteúdo não é alterado.</small><div><button type="button" onClick={onCancel}>Voltar à edição</button><button type="button" className="visual-catalog-confirm" disabled={!type} onClick={()=>{if(variants.length&&!variants.some(([id])=>id===variant)){/* Explicit default remains the model's inherited settings. */}onConfirm()}}>Adicionar ao rascunho</button></div></footer>
 </div>
}
