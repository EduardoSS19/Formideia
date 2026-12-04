import {useEffect,useState,useRef} from 'react'
import {createPortal} from 'react-dom'
import {FIELDS,COLUMN_GALLERY_MODES,SIDE_CAPTION_MODES,LOCAL_FIELDS,TYPE_FIELDS,GLOBAL_FIELDS_BY_SECTION,VISUAL_SECTION_TYPES,SECTION_TEMPLATES,SECTION_DESIGNS} from './visualDesignOptions.js'
import './visual-editor.css'
import { ADAPTIVE_VARIANTS, SECTION_CONTENT_FIELDS, CONTENT_FIELDS } from './adaptiveLibrary.js'

const send=(action,detail={})=>window.parent.postMessage({type:'cms-visual-editor:command',action,...detail},window.location.origin)
const legacyTargets=[
 {id:'navigation',type:'navigation',selector:'.site-nav'},
 {id:'hero',type:'hero',selector:'.hero'},
 {id:'about',type:'about',selector:'.sobre-secao'},
 {id:'gallery',type:'gallery',selector:'.galeria-grade-global, .secao:has(.obras-lista)'},
 {id:'references',type:'references',selector:'#Referências'},
 {id:'contact',type:'contact',selector:'#Contato'},
]
const titleFor=section=>section?.settings?.title||VISUAL_SECTION_TYPES[section?.type]||'Navegação'
const targetFor=section=>section?.selector?document.querySelector(section.selector):document.getElementById(section?.id)
export function VisualEditor({layout,focusedCanvas=false,contentMode='real'}){
 const slug=window.location.pathname.replace(/^\/+|\/+$/g,'')||'inicio'
 const page=layout.page_schema?.pages?.find(item=>item.slug===slug)||layout.page_schema?.pages?.[0]
 const sections=page?[{id:'navigation',type:'navigation',selector:'.composer-navigation'},...page.sections]:legacyTargets
 const [selected,setSelected]=useState(null),[hovered,setHovered]=useState(null),[geometry,setGeometry]=useState(null),[adding,setAdding]=useState(false),[removeConfirm,setRemoveConfirm]=useState(null),[newType,setNewType]=useState('rich-text')
 const [newVariant,setNewVariant]=useState(''),[sectionSearch,setSectionSearch]=useState('')
 const [selectedField,setSelectedField]=useState(null)
 const dragging=useRef(null)
 const editingText=useRef(null)
 const active=sections.find(section=>section.id===selected)
 const modular=layout.page_schema?.engine==='modular'
 const hoveredSection=sections.find(section=>section.id===hovered)
 const focused=active||hoveredSection
 const sectionCommand=(action,detail={})=>send(action,{pageId:page?.id,sectionId:active?.id,...detail})
 useEffect(()=>{
  if(!modular||!page||contentMode!=='real')return undefined
  const edit=event=>{
   const target=event.target.closest?.('h1,h2,.modular-hero-copy p,.modular-about>div>p');if(!target||target.closest('.visual-editor-ui'))return
   const root=target.closest('[data-visual-section]'),section=page.sections.find(item=>item.id===root?.dataset.visualSection)
   if(!section||section.type==='custom'||(target.matches('h1,h2')&&root.querySelector('h1,h2')!==target))return
   if(editingText.current)return
   const name=target.matches('h1,h2')?'title':'body',original=target.textContent
   event.preventDefault();event.stopPropagation();target.contentEditable='plaintext-only';target.classList.add('visual-inline-editing');target.focus();editingText.current=target
   let canceled=false
   const finish=()=>{const value=target.innerText;target.removeAttribute('contenteditable');target.classList.remove('visual-inline-editing');target.removeEventListener('keydown',keys);editingText.current=null;target.textContent=original;if(!canceled&&value!==original)send('content',{pageId:page.id,sectionId:section.id,name,value})}
   const keys=e=>{if(e.key==='Escape'||(e.key==='Enter'&&name==='title')){e.preventDefault();e.stopPropagation();canceled=e.key==='Escape';target.blur()}}
   target.addEventListener('keydown',keys);target.addEventListener('blur',finish,{once:true})
  }
  document.addEventListener('dblclick',edit)
  return()=>{document.removeEventListener('dblclick',edit);if(editingText.current)editingText.current.blur()}
 },[modular,page,contentMode])
 const select=id=>{setSelectedField(null);setSelected(id);setAdding(false);setRemoveConfirm(null);const section=sections.find(item=>item.id===id),element=targetFor(section);if(element&&element.getClientRects().length){const rect=element.getBoundingClientRect();if(rect.top<60||rect.top>window.innerHeight*.65)window.scrollTo({top:Math.max(0,window.scrollY+rect.top-95),behavior:'instant'})}}
 // Select the actual section on a canvas click, including touch. Keep native
 // controls, links, media and inline text editing usable inside the preview.
 useEffect(()=>{
  const pick=event=>{
   if(event.defaultPrevented||event.button!==0||event.detail>1||editingText.current)return
   const target=event.target
   if(!target?.closest||target.closest('.visual-editor-ui'))return
   const actionLink=target.closest('a[data-visual-field]')
   if(actionLink&&modular&&contentMode==='real'&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey){
    const hit=sections.find(section=>targetFor(section)?.contains(actionLink))
    const field=actionLink.dataset.visualField
    if(hit&&['cta_label','booking_url','map_url'].includes(field)&&SECTION_CONTENT_FIELDS[hit.type]?.includes(field)){
     event.preventDefault();setSelectedField(field);setSelected(hit.id);setAdding(false);setRemoveConfirm(null);send('close-hover');return
    }
   }
   if(target.closest('a,button,input,textarea,select,label,video,audio,iframe,[contenteditable],[role="button"],[role="link"]'))return
   if(window.getSelection()?.toString())return
   const hit=sections.find(section=>targetFor(section)?.contains(target))
   if(!hit)return
   const root=targetFor(hit)
   const heading=target.closest('h1,h2')
   const field=modular&&contentMode==='real'&&hit.type==='image'?'image_url':modular&&contentMode==='real'&&hit.type!=='custom'&&heading&&root?.querySelector('h1,h2')===heading?'title':null
   setSelectedField(field);setSelected(hit.id);setAdding(false);setRemoveConfirm(null);send('close-hover')
  }
  document.addEventListener('click',pick)
  return()=>document.removeEventListener('click',pick)
 },[page,layout,modular,contentMode])

 useEffect(()=>{
  const handle=event=>{
   if(event.target.closest?.('.visual-editor-ui'))return
   const hit=sections.find(section=>targetFor(section)?.contains(event.target))
   setHovered(hit?.id||null)
  }
  document.addEventListener('pointerover',handle)
  return()=>document.removeEventListener('pointerover',handle)
 },[page,layout])
 useEffect(()=>{
  if(!focused){setGeometry(null);return}
  const update=()=>{
   const target=targetFor(focused)
   if(!target||!target.getClientRects().length){setGeometry(null);return}
   const r=target.getBoundingClientRect()
   setGeometry({left:Math.max(4,r.left),top:Math.max(68,r.top),width:Math.max(0,Math.min(innerWidth-8,r.right)-Math.max(4,r.left)),height:Math.max(0,Math.min(innerHeight-8,r.bottom)-Math.max(68,r.top))})
  }
  update();window.addEventListener('scroll',update,{passive:true});window.addEventListener('resize',update)
  const observer=new ResizeObserver(update),target=targetFor(focused);if(target)observer.observe(target)
  return()=>{window.removeEventListener('scroll',update);window.removeEventListener('resize',update);observer.disconnect()}
 },[focused?.id,layout])
 useEffect(()=>{const escape=e=>{if(e.key==='Escape'){setSelected(null);setSelectedField(null);setAdding(false);send('close-hover')}};window.addEventListener('keydown',escape);return()=>window.removeEventListener('keydown',escape)},[])
 useEffect(()=>{if(selected&&!active)setSelected(null)},[selected,active])
 const globals=FIELDS.filter(field=>(GLOBAL_FIELDS_BY_SECTION[active?.type]||[]).includes(field.name)).filter(field=>field.name!=='gallery_secondary_mode'||layout.gallery_view_count==='2').filter(field=>field.name!=='gallery_columns'||COLUMN_GALLERY_MODES.has(layout.presentation_mode)||(layout.gallery_view_count==='2'&&COLUMN_GALLERY_MODES.has(layout.gallery_secondary_mode)))
 const custom=layout.custom_sections?.find(item=>item.id===active?.settings?.custom_section_id)
 const locals=page&&active?.type!=='navigation'&&active?[...LOCAL_FIELDS,...(custom?[]:(TYPE_FIELDS[active.type]||[]).filter(field=>!['variant','gallery_mode','gallery_columns'].includes(field.name)||(layout.page_schema?.engine==='modular'&&(field.name!=='gallery_columns'||COLUMN_GALLERY_MODES.has(active.settings?.gallery_mode||layout.presentation_mode)))))]:[]
 const specialist=custom?[{name:'layout',title:'Formato da seção',options:SECTION_DESIGNS[custom.type]||[]},{name:'image_ratio',title:'Proporção das imagens',options:[['landscape','Horizontal'],['portrait','Vertical'],['square','Quadrada']]},{name:'density',title:'Densidade dos cartões',options:[['compact','Compacta'],['comfortable','Confortável'],['spacious','Generosa']]},...(['timeline','steps','agenda','list','accordion','quotes'].includes(custom.design?.layout)?[]:[{name:'columns',title:'Colunas dos cartões',options:[['1','Uma'],['2','Duas'],['3','Três']]}])]:[]
 function options(field,scope){
  const current=scope==='global'?layout[field.name]:scope==='custom'?custom?.design?.[field.name]:active?.settings?.[field.name]??(field.name==='ratio'?'landscape':'')
  return <details className="visual-option-group" key={active?.id+scope+field.name} open={['layout','presentation_mode','width','align'].includes(field.name)}><summary>{field.title}<small>{field.options.find(([value])=>value===current)?.[1]||'Padrão'}</small></summary><fieldset aria-label={field.title}><div className="visual-option-grid">{field.options.filter(([value])=>(modular||scope!=='local'||field.name!=='layout'||!ADAPTIVE_VARIANTS[active?.type]||['','image-left','image-right','stacked','split','list','cards','timeline'].includes(value))&&(field.name!=='navigation_mode'||value!=='topbar'||Boolean(page))&&(field.name!=='gallery_secondary_mode'||value!==layout.presentation_mode)&&(field.name!=='caption_style'||value!=='side'||SIDE_CAPTION_MODES.has(layout.presentation_mode))).map(([value,label])=><button key={String(value)} type="button" aria-pressed={current===value} onPointerEnter={event=>{if(event.pointerType!=='mouse'||current===value||scope==='custom')return;const r=event.currentTarget.getBoundingClientRect();sectionCommand('hover',{scope,name:field.name,value,label,rect:{x:r.x,y:r.y,width:r.width,height:r.height}})}} onPointerLeave={()=>send('close-hover')} onClick={()=>sectionCommand(scope==='global'?'global':scope==='custom'?'custom-design':'section',{name:field.name,value})}>{label}</button>)}</div></fieldset></details>
 }
 return createPortal(<div className={"visual-editor-ui"+(focusedCanvas?" visual-editor-focused-canvas":"")}>
  <div className="visual-editor-toolbar" role="toolbar" aria-label="Editor visual do portfólio">{!focusedCanvas&&<strong>Editor visual</strong>}<select aria-label="Selecionar seção" value={selected||''} onChange={event=>select(event.target.value||null)}><option value="">Toque no site ou escolha uma seção…</option>{sections.map(section=><option value={section.id} key={section.id}>{titleFor(section)}</option>)}</select>{page&&<button type="button" aria-label="Abrir biblioteca de seções" onClick={()=>{setAdding(true);setSectionSearch('')}}>＋</button>}{!focusedCanvas&&<><button type="button" onClick={()=>send('visitor')}>Modo visitante</button><button type="button" className="visual-save" onClick={()=>send('save')}>Salvar</button></>}</div>
  {geometry&&geometry.height>16&&geometry.width>16&&focused&&<div className="visual-editor-outline" style={geometry}><button type="button" onClick={()=>select(focused.id)}>Editar {titleFor(focused)} ✎</button></div>}
  {(active||adding)&&<aside className="visual-editor-panel" aria-label="Design da seção"><header><div><small>{['cta_label','booking_url','map_url'].includes(selectedField)?'BOTÃO SELECIONADO':selectedField==='image_url'?'IMAGEM SELECIONADA':selectedField==='title'?'TÍTULO SELECIONADO':'SEÇÃO SELECIONADA'}</small><h2>{titleFor(active)}</h2></div><button type="button" aria-label="Fechar edição" onClick={()=>{setSelected(null);setSelectedField(null);setAdding(false);send('close-hover')}}>×</button></header>
   {page&&<div className="visual-editor-structure-actions">   {active&&active.type!=='navigation'&&<div className="visual-editor-actions"><button type="button" disabled={page.sections.length>=40} onClick={()=>sectionCommand('duplicate')}>Duplicar seção</button><button type="button" onClick={()=>setRemoveConfirm(active.id)}>Remover seção</button>{removeConfirm===active.id&&<><span>Remover esta seção do rascunho?</span><button type="button" onClick={()=>{sectionCommand('remove');setRemoveConfirm(null);setSelected(null)}}>Confirmar remoção</button><button type="button" onClick={()=>setRemoveConfirm(null)}>Cancelar</button></>}</div>}
   <button type="button" disabled={page.sections.length>=40} onClick={()=>setAdding(value=>!value)}>＋ Adicionar seção</button>
   {adding&&<div className="visual-editor-actions"><input aria-label="Buscar seção" placeholder="Buscar seção…" value={sectionSearch} onChange={e=>{const query=e.target.value;setSectionSearch(query);const first=Object.entries(VISUAL_SECTION_TYPES).find(([type,label])=>type!=='custom'&&(modular||type!=='footer')&&label.toLowerCase().includes(query.toLowerCase()));if(first){setNewType(first[0]);setNewVariant('')}}}/><select aria-label="Tipo de seção" value={newType} onChange={event=>{setNewType(event.target.value);setNewVariant('')}}>{Object.entries(VISUAL_SECTION_TYPES).filter(([type,label])=>type!=='custom'&&(modular||type!=='footer')&&label.toLowerCase().includes(sectionSearch.toLowerCase())).map(([type,label])=><option key={type} value={type}>{label}</option>)}{SECTION_TEMPLATES.filter(item=>item.type!=='tattoo-flash'&&item.title.toLowerCase().includes(sectionSearch.toLowerCase())).map(item=><option key={item.type} value={item.type}>{item.title}</option>)}</select>{modular&&ADAPTIVE_VARIANTS[newType]&&<div className="visual-variant-library">{ADAPTIVE_VARIANTS[newType].map(([id,label],i)=><button key={id} type="button" aria-pressed={newVariant===id} onClick={()=>setNewVariant(id)}><span aria-hidden="true" className={'visual-variant-thumb shape-'+i}><i/><i/><i/></span>{label}</button>)}</div>}<button type="button" onClick={()=>{sectionCommand('add',{value:newType,variant:newVariant});setAdding(false)}}>Adicionar ao rascunho</button></div>}</div>}
   {modular&&contentMode==='real'&&active&&active.type!=='navigation'&&<details key={active.id+'-content-'+(selectedField||'section')} className="visual-option-group" open={Boolean(selectedField)||undefined}><summary>Editar conteúdo</summary>{active.type==='image'&&<button type="button" onClick={()=>sectionCommand('choose-image')}>Escolher imagem da biblioteca</button>}{(SECTION_CONTENT_FIELDS[active.type]||['title','eyebrow','body']).map(name=><label className={"visual-content-field"+(selectedField===name?" is-selected":"")} key={active.id+name}>{CONTENT_FIELDS[name]}{name==='body'?<textarea key={active.settings?.[name]||''} defaultValue={active.settings?.[name]||''} rows={4} onBlur={e=>sectionCommand('content',{name,value:e.target.value})}/>:<input key={active.settings?.[name]||''} defaultValue={active.settings?.[name]||''} placeholder={name==='image_url'?'https://…':undefined} onBlur={e=>sectionCommand('content',{name,value:e.target.value})}/>}</label>)}</details>}
   {locals.length>0&&<><p>Personalização desta seção</p>{locals.map(field=>options(field,'local'))}</>}
   {specialist.length>0&&<><p>Design especializado</p>{specialist.map(field=>options(field,'custom'))}</>}
   {globals.length>0&&<><p>Configurações gerais do portfólio</p>{globals.map(field=>options(field,'global'))}</>}
   {!page?<div className="visual-structure-note"><p>Para reorganizar, duplicar e adicionar seções, ative a estrutura editável. Seu conteúdo autoral será mantido.</p><button type="button" onClick={()=>sectionCommand('enable-structure')}>Ativar organização visual</button></div>:<><h3>Organizar seções</h3><p>Arraste para reordenar ou use as setas.</p><ol className="visual-section-order">{page.sections.map((section,index)=><li key={section.id} draggable onDragStart={event=>{dragging.current=section.id;event.dataTransfer.setData('text/plain',section.id);event.dataTransfer.effectAllowed='move'}} onDragOver={event=>event.preventDefault()} onDrop={event=>{event.preventDefault();if(dragging.current)send('reorder',{pageId:page.id,sectionId:dragging.current,value:section.id});dragging.current=null}}><button type="button" onClick={()=>select(section.id)} aria-pressed={selected===section.id}>⋮⋮ {titleFor(section)}</button><button type="button" disabled={index===0} aria-label={'Mover '+titleFor(section)+' para cima'} onClick={()=>send('move',{pageId:page.id,sectionId:section.id,value:-1})}>↑</button><button type="button" disabled={index===page.sections.length-1} aria-label={'Mover '+titleFor(section)+' para baixo'} onClick={()=>send('move',{pageId:page.id,sectionId:section.id,value:1})}>↓</button></li>)}</ol>
   </>}
  </aside>}
 </div>,document.body)
}
