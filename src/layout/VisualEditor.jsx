import {useEffect,useState,useRef} from 'react'
import {createPortal} from 'react-dom'
import {FIELDS,supportsGalleryMode,COLUMN_GALLERY_MODES,SIDE_CAPTION_MODES,LOCAL_FIELDS,TYPE_FIELDS,GLOBAL_FIELDS_BY_SECTION,VISUAL_SECTION_TYPES,SECTION_TEMPLATES,SECTION_DESIGNS} from './visualDesignOptions.js'
import './visual-editor.css'
import { SectionCatalog, catalogVariants, matchesCatalogSearch } from './SectionCatalog.jsx'
import {supportsCatalogExamples} from './catalogSeed.js'
import { SITE_BLOCKS, BLOCK_LAYOUT_LABELS } from './siteLibrary.js'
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
const LIBRARY_GROUPS=[['all','Todas',[]],['intro','Texto e apresentação',['hero','about','rich-text','articles','press','resources','link-hub']],['media','Imagens e galerias',['image','gallery','featured-work','tattoo-flash','healed-work','comparison']],['business','Produtos e serviços',['service-list','services','pricing','features','menu','programs','roadmap']],['work','Projetos e processos',['process']],['trust','Confiança e trajetória',['references','credentials','exhibitions','testimonials','faq','client-stories','partners','milestones','impact','recognition']],['contact','Contato e conversão',['contact','cta','tattoo-booking','footer','locations']],['people','Equipe e eventos',['team','studio-team','events','guest-spots','opportunities']]]
const titleFor=section=>section?.settings?.title||VISUAL_SECTION_TYPES[section?.type]||'Navegação'
const targetFor=section=>section?.selector?document.querySelector(section.selector):document.getElementById(section?.id)
const contentFieldFor=(target,root,section)=>{
 if(!target?.closest||!root||!section||section.type==='custom')return null
 const fields=SECTION_CONTENT_FIELDS[section.type]||['title','eyebrow','body']
 const declared=target.closest('[data-visual-field]')
 if(declared&&root.contains(declared)&&fields.includes(declared.dataset.visualField))return declared.dataset.visualField
 const heading=target.closest('h1,h2')
 if(heading&&root.querySelector('h1,h2')===heading&&fields.includes('title'))return 'title'
 if(target.closest('.modular-kicker')&&root.querySelector('.modular-kicker')===target.closest('.modular-kicker')&&fields.includes('eyebrow'))return 'eyebrow'
 if(target.closest('p')&&root.querySelector('p')===target.closest('p')&&!target.closest('article,.modular-work,.modular-collection article,.adaptive-location,.adaptive-channels')&&fields.includes('body'))return 'body'
 if((section.type==='image'||target.closest('img')&&section.type==='hero')&&fields.includes('image_url'))return 'image_url'
 return null
}
// The inspector must reflect the current rendered value, including inherited work/profile data.
// Only use a matching field within this section; never use arbitrary text from a child card.
function renderedContentValue(section,name){
 const root=targetFor(section);if(!root)return section?.settings?.[name]||''
 const nodes=[...root.querySelectorAll('[data-visual-field],h1,h2,p,.modular-kicker,img,figcaption')]
 const element=nodes.find(el=>el.dataset.visualField===name)||nodes.find(el=>contentFieldFor(el,root,section)===name)
 if(name==='cta_url'){
  const link=root.querySelector('a[data-visual-field="cta_label"]')
  return section.settings?.[name]??link?.getAttribute('href')??''
 }
 if(['image_url','alt'].includes(name)){
  const image=root.querySelector('img')
  return section.settings?.[name]??image?.getAttribute(name==='alt'?'alt':'src')??''
 }
 if(['booking_url','map_url'].includes(name))return section.settings?.[name]??element?.getAttribute('href')??''
 if(element){
  if(element.hasAttribute('data-visual-multiline'))return [...element.querySelectorAll('p')].map(p=>p.textContent||'').join('\n')
  return (element.textContent||'').trim()
 }
 return section.settings?.[name]||''
}
function ComparisonInspector({section,command}){
 const [removeIndex,setRemoveIndex]=useState(null)
 const items=section.items||[]
 return <details className="visual-option-group" open><summary>Fotos de antes e depois</summary>
 <p>Escolha duas imagens já publicadas na biblioteca. Revise o resultado antes de salvar.</p>
 {items.map((item,index)=><fieldset className="visual-comparison-item" key={index}><legend>Comparação {index+1}</legend>
 <label className="visual-content-field">Título da comparação<input key={item.title} aria-label={'Título da comparação '+(index+1)} defaultValue={item.title} maxLength={120} onBlur={e=>{const value=e.target.value.trim();if(!value)e.target.value=item.title;else if(value!==item.title)command('comparison-title',{itemIndex:index,value})}}/></label>
 <div className="visual-comparison-images">{[['image_before','Antes'],['image_after','Depois']].map(([name,label])=><div key={name}>
 <button className="visual-comparison-pick" type="button" aria-label={'Escolher imagem de '+label.toLowerCase()+' da comparação '+(index+1)} onClick={()=>command('comparison-choose',{itemIndex:index,name})}>
 {item[name]?<img src={item[name]} alt="" loading="lazy"/>:<span className="visual-comparison-placeholder" aria-hidden="true">＋</span>}<strong>{label}</strong><small>{item[name]?'Trocar imagem':'Selecionar imagem'}</small>
 </button>{item[name]&&<button type="button" aria-label={'Limpar imagem de '+label.toLowerCase()+' da comparação '+(index+1)} onClick={()=>command('comparison-clear',{itemIndex:index,name})}>Limpar</button>}
 </div>)}</div>
 {!(item.image_before&&item.image_after)&&<p>Escolha as duas imagens para ativar o comparador.</p>}
 {removeIndex===index?<div className="visual-editor-actions"><button type="button" onClick={()=>{command('comparison-remove',{itemIndex:index});setRemoveIndex(null)}}>Confirmar remoção</button><button type="button" onClick={()=>setRemoveIndex(null)}>Cancelar</button></div>:<button type="button" onClick={()=>setRemoveIndex(index)}>Remover comparação {index+1}</button>}
 </fieldset>)}
 <button type="button" disabled={items.length>=20} onClick={()=>{setRemoveIndex(null);command('comparison-add')}}>＋ Adicionar comparação</button>
 </details>
}
function SectionItemsInspector({section,kind,command}){
 const items=section?.items||[]
 if(!items.length)return null
 const field=kind==='page'?'image_url':'image'
 return <details className="visual-option-group visual-items-group" open>
  <summary>Imagens desta coleção<small>{items.length}</small></summary>
  <p>Troque ou reordene as imagens sem alterar os textos nem as outras peças.</p>
  <ol className="visual-item-list">
   {items.map((item,index)=>{
    const url=item[field]||(field==='image'?item.image_url:'')||''
    const name=item.title||'Item '+(index+1)
    return <li className="visual-item-row" key={name+index}>
     <span className="visual-item-thumb">{url?<img src={url} alt="" loading="lazy"/>:<span aria-hidden="true">＋</span>}</span>
     <span className="visual-item-copy"><strong>{name}</strong><small>{url?'Imagem definida':'Sem imagem'}</small></span>
     <span className="visual-item-actions">
      <button type="button" aria-label={(url?'Trocar':'Escolher')+' imagem de '+name} onClick={()=>command('choose-image',{itemIndex:index,itemField:field,itemTitle:item.title||'',currentUrl:url})}>{url?'Trocar':'Escolher'}</button>
      <button type="button" aria-label={'Mover '+name+' para cima'} title="Mover para cima" disabled={index===0} onClick={()=>command('item-move',{itemIndex:index,value:-1})}>↑</button>
      <button type="button" aria-label={'Mover '+name+' para baixo'} title="Mover para baixo" disabled={index===items.length-1} onClick={()=>command('item-move',{itemIndex:index,value:1})}>↓</button>
     </span>
    </li>
   })}
  </ol>
 </details>
}
export function VisualEditor({layout,focusedCanvas=false,contentMode='real',catalogTheme,catalogData,renderCatalogCustom}){
 const slug=window.location.pathname.replace(/^\/+|\/+$/g,'')||'inicio'
 const previewPageId=new URLSearchParams(window.location.search).get('layout_preview_page')
 const page=layout.page_schema?.pages?.find(item=>item.id===previewPageId)||layout.page_schema?.pages?.find(item=>item.slug===slug)||layout.page_schema?.pages?.find(item=>item.slug==='inicio')||layout.page_schema?.pages?.[0]
 const sections=page?[{id:'navigation',type:'navigation',selector:'.composer-navigation'},...page.sections]:legacyTargets
 const [selected,setSelected]=useState(null),[hovered,setHovered]=useState(null),[geometry,setGeometry]=useState(null),[adding,setAdding]=useState(false),[removeConfirm,setRemoveConfirm]=useState(null),[newType,setNewType]=useState('rich-text')
 const [newVariant,setNewVariant]=useState(''),[sectionSearch,setSectionSearch]=useState(''),[catalogExamples,setCatalogExamples]=useState(true)
 const [selectedField,setSelectedField]=useState(null)
 const [toolbarOpen,setToolbarOpen]=useState(true)
 const [inspectorFaded,setInspectorFaded]=useState(false)
 const [insertTarget,setInsertTarget]=useState(null),[insertionPoints,setInsertionPoints]=useState([]),[libraryGroup,setLibraryGroup]=useState('all')
 const dragging=useRef(null)
 const [quickMenu,setQuickMenu]=useState(null)
 const [dropTarget,setDropTarget]=useState(null)
 const dragSource=useRef(null),menuRef=useRef(null),menuReturn=useRef(null)
 const editingText=useRef(null),pointerDrag=useRef(null),resizeDrag=useRef(null)
 const active=sections.find(section=>section.id===selected)
 const activeIndex=page?.sections.findIndex(section=>section.id===active?.id)??-1
 useEffect(()=>setInspectorFaded(false),[selected,adding])
 // This is UI state only, separate from the authorized draft-edit commands.
 // Notify the parent even when this editor unmounts or the catalog is dismissed with Escape.
 useEffect(()=>{
  const notify=open=>window.parent.postMessage({type:'cms-section-catalog:visibility',open},window.location.origin)
  notify(adding)
  return()=>{if(adding)notify(false)}
 },[adding])

 const modular=layout.page_schema?.engine==='modular'
 const hoveredSection=sections.find(section=>section.id===hovered)
 const focused=active||hoveredSection
 const sectionCommand=(action,detail={})=>send(action,{pageId:page?.id,sectionId:active?.id,...detail})
 const availableSections=[...Object.entries(VISUAL_SECTION_TYPES).filter(([type])=>type!=='custom'&&(modular||type!=='footer')).map(([type,title])=>({type,title,description:SITE_BLOCKS[type]?.description||''})),...SECTION_TEMPLATES.filter(item=>item.type!=='tattoo-flash').map(item=>({type:item.type,title:item.title,description:item.intro}))].filter(item=>(libraryGroup==='all'||LIBRARY_GROUPS.find(([id])=>id===libraryGroup)?.[2].includes(item.type))&&matchesCatalogSearch(item,sectionSearch))
 const libraryType=availableSections.some(item=>item.type===newType)?newType:availableSections[0]?.type||''
 const libraryVariants=catalogVariants(libraryType,modular)
 const openLibrary=(target=null)=>{setInsertTarget(target);setAdding(true);setCatalogExamples(true);setSectionSearch('');setLibraryGroup('intro');setNewType('rich-text');setNewVariant('');if(target){setRemoveConfirm(null)}send('canvas-select')}
 useEffect(()=>{
  if(!page||page.sections.length>=40){setInsertionPoints([]);return}
  let frame=0
  const update=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{
   const visible=page.sections.map(section=>({section,element:targetFor(section)})).filter(({element})=>element?.getClientRects().length)
   const points=visible.flatMap(({section,element},index)=>{const rect=element.getBoundingClientRect();const x=Math.max(30,Math.min(innerWidth-30,rect.left+rect.width/2));const candidates=[{id:section.id,position:'after',x,y:rect.bottom,label:'Inserir seção após '+titleFor(section)}];if(index===0)candidates.unshift({id:section.id,position:'before',x,y:rect.top,label:'Inserir seção antes de '+titleFor(section)});return candidates}).filter(point=>point.y>=70&&point.y<=innerHeight-24)
   setInsertionPoints(points)
  })}
  const observer=new ResizeObserver(update);observer.observe(document.body);page.sections.forEach(section=>{const element=targetFor(section);if(element)observer.observe(element)})
  update();window.addEventListener('scroll',update,{passive:true});window.addEventListener('resize',update)
  return()=>{cancelAnimationFrame(frame);observer.disconnect();window.removeEventListener('scroll',update);window.removeEventListener('resize',update)}
 },[page,layout])
 useEffect(()=>{
  if(!modular||!page||contentMode==='example')return undefined
  const edit=event=>{
   const target=event.target.closest?.('h1,h2,p,.modular-kicker,[data-visual-field]');if(!target||target.closest('.visual-editor-ui'))return
   const root=target.closest('[data-visual-section]'),section=page.sections.find(item=>item.id===root?.dataset.visualSection)
   const name=contentFieldFor(target,root,section)
   if(!['title','body','eyebrow'].includes(name)||editingText.current||target.children.length||target.closest('[data-visual-multiline]'))return
   const original=target.textContent
   event.preventDefault();event.stopPropagation();target.contentEditable='plaintext-only';target.classList.add('visual-inline-editing');target.focus();editingText.current=target
   let canceled=false
   const finish=()=>{const value=target.innerText;target.removeAttribute('contenteditable');target.classList.remove('visual-inline-editing');target.removeEventListener('keydown',keys);editingText.current=null;target.textContent=original;if(!canceled&&value!==original)send('content',{pageId:page.id,sectionId:section.id,name,value})}
   const keys=e=>{if(e.key==='Escape'||(e.key==='Enter'&&name!=='body')){e.preventDefault();e.stopPropagation();canceled=e.key==='Escape';target.blur()}}
   target.addEventListener('keydown',keys);target.addEventListener('blur',finish,{once:true})
  }
  document.addEventListener('dblclick',edit)
  return()=>{document.removeEventListener('dblclick',edit);if(editingText.current)editingText.current.blur()}
 },[modular,page,contentMode])
 const select=id=>{send('canvas-select');setInsertTarget(null);setSelectedField(null);setSelected(id);setAdding(false);setRemoveConfirm(null);const section=sections.find(item=>item.id===id),element=targetFor(section);if(element&&element.getClientRects().length){const rect=element.getBoundingClientRect();if(rect.top<60||rect.top>window.innerHeight*.65)window.scrollTo({top:Math.max(0,window.scrollY+rect.top-95),behavior:'instant'})}}
 const showQuickMenu=(event,explicit)=>{const target=event.target;if(!explicit&&(!target?.closest||target.closest('.visual-editor-ui,input,textarea,select,[contenteditable],video,audio,iframe')))return;const hit=explicit||sections.find(item=>targetFor(item)?.contains(target));if(!hit)return;event.preventDefault();const root=targetFor(hit),heading=target.closest?.('h1,h2'),image=target.closest?.('img'),field=modular&&contentMode!=='example'?contentFieldFor(target,root,hit):null;menuReturn.current=explicit?event.currentTarget:document.activeElement;setSelected(hit.id);setSelectedField(field);setAdding(false);setQuickMenu({id:hit.id,x:Math.min(event.clientX||24,Math.max(4,innerWidth-244)),y:Math.min(event.clientY||80,Math.max(4,innerHeight-280)),field,image:Boolean(image)});send('canvas-select')}
 const closeQuickMenu=()=>{setQuickMenu(null);menuReturn.current?.focus?.({preventScroll:true})}
 const clearSelection=()=>{restoreResize(resizeDrag.current);resizeDrag.current=null;pointerDrag.current=null;setSelected(null);setHovered(null);setSelectedField(null);setAdding(false);setInsertTarget(null);setRemoveConfirm(null);setQuickMenu(null);setDropTarget(null);dragSource.current=null;send('close-hover')}
 useEffect(()=>{const context=e=>showQuickMenu(e);document.addEventListener('contextmenu',context);return()=>document.removeEventListener('contextmenu',context)},[page,layout,modular,contentMode])
 useEffect(()=>{
  if(!quickMenu)return
  const outside=e=>{if(!e.target.closest?.('.visual-quick-menu'))setQuickMenu(null)}
  const position=()=>{const menu=menuRef.current;if(!menu)return;const r=menu.getBoundingClientRect();menu.style.left=Math.max(4,Math.min(quickMenu.x,innerWidth-r.width-4))+'px';menu.style.top=Math.max(4,Math.min(quickMenu.y,innerHeight-r.height-4))+'px'}
  position();document.addEventListener('pointerdown',outside);window.addEventListener('resize',position);menuRef.current?.querySelector('button')?.focus({preventScroll:true})
  return()=>{document.removeEventListener('pointerdown',outside);window.removeEventListener('resize',position)}
 },[quickMenu])
 // Live, local resize feedback; one parent draft transaction on pointer release.
 const restoreResize=drag=>{
  if(!drag)return
  const {element,property,attribute,oldProperty,oldAttribute}=drag
  if(oldProperty)element.style.setProperty(property,oldProperty);else element.style.removeProperty(property)
  if(oldAttribute===null)element.removeAttribute(attribute);else element.setAttribute(attribute,oldAttribute)
 }
 const beginResize=(event,axis)=>{
  if(!modular||!page||!active||active.type==='navigation'||event.button!==0||innerWidth<761)return
  const element=targetFor(active)
  if(!element||!element.parentElement)return
  const rect=element.getBoundingClientRect(),property=axis==='width'?'--designer-section-width':'--designer-section-height',attribute=axis==='width'?'data-designer-width':'data-designer-height'
  const parentWidth=element.parentElement.clientWidth
  if(!parentWidth)return
  event.preventDefault();event.stopPropagation();event.currentTarget.setPointerCapture(event.pointerId)
  resizeDrag.current={id:active.id,pageId:page.id,pointerId:event.pointerId,axis,element,property,attribute,oldProperty:element.style.getPropertyValue(property),oldAttribute:element.getAttribute(attribute),startX:event.clientX,startY:event.clientY,width:rect.width,height:rect.height,parentWidth,value:null}
  setQuickMenu(null)
 }
 const moveResize=event=>{
  const drag=resizeDrag.current
  if(!drag||drag.pointerId!==event.pointerId)return
  event.preventDefault();event.stopPropagation()
  const delta=drag.axis==='width'?event.clientX-drag.startX:event.clientY-drag.startY
  if(drag.value===null&&Math.abs(delta)<4)return
  const value=drag.axis==='width'?Math.max(35,Math.min(100,Math.round((drag.width+delta)/drag.parentWidth*100))):Math.max(120,Math.min(1600,Math.round(drag.height+delta)))
  drag.value=String(value)
  drag.element.style.setProperty(drag.property,drag.value+(drag.axis==='width'?'%':'px'))
  drag.element.setAttribute(drag.attribute,drag.value)
 }
 const finishResize=(event,cancel=false)=>{
  const drag=resizeDrag.current
  if(!drag||drag.pointerId!==event.pointerId)return
  if(!cancel)moveResize(event)
  resizeDrag.current=null;restoreResize(drag)
  if(!cancel&&drag.value!==null)send('resize-section',{pageId:drag.pageId,sectionId:drag.id,name:drag.axis==='width'?'width_percent':'min_height',value:drag.value})
 }
 const pointerDestination=(x,y,source)=>{
  const hits=document.elementsFromPoint(x,y)
  const hit=page?.sections.find(section=>section.id!==source&&hits.some(el=>!el.closest('.visual-editor-ui')&&targetFor(section)?.contains(el)))
  if(!hit)return null
  const r=targetFor(hit).getBoundingClientRect(),before=y<r.top+r.height/2
  return {id:hit.id,position:before?'before':'after',left:Math.max(4,r.left),width:Math.max(0,Math.min(r.right,innerWidth-4)-Math.max(4,r.left)),top:Math.max(4,Math.min(innerHeight-4,before?r.top:r.bottom))}
 }
 const beginPointerDrag=e=>{
  if(!page||!active||active.type==='navigation'||e.button!==0)return
  e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);pointerDrag.current={id:active.id,x:e.clientX,y:e.clientY,moved:false};setQuickMenu(null)
 }
 const movePointerDrag=e=>{
  const drag=pointerDrag.current;if(!drag)return
  if(!drag.moved&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<5)return
  drag.moved=true
  if(e.clientY<72)window.scrollBy(0,-24);else if(e.clientY>innerHeight-72)window.scrollBy(0,24)
  setDropTarget(pointerDestination(e.clientX,e.clientY,drag.id))
 }
 const finishPointerDrag=(e,cancel=false)=>{
  const drag=pointerDrag.current;pointerDrag.current=null;setDropTarget(null)
  if(!drag||cancel||!drag.moved)return
  const next=pointerDestination(e.clientX,e.clientY,drag.id)
  if(next)send('reorder-position',{pageId:page.id,sectionId:drag.id,value:next.id,position:next.position})
 }
 const startSectionDrag=e=>{if(!page||!active||active.type==='navigation')return;dragSource.current=active.id;e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',active.id);setQuickMenu(null)}
 useEffect(()=>{
  if(!page)return
  const destination=e=>{
   if(e.target?.closest?.('.visual-editor-ui'))return null
   const hit=page.sections.find(s=>targetFor(s)?.contains(e.target))
   if(!hit||hit.id===dragSource.current)return null
   const r=targetFor(hit).getBoundingClientRect(),before=e.clientY<r.top+r.height/2
   return {id:hit.id,position:before?'before':'after',left:Math.max(4,r.left),width:Math.max(0,Math.min(r.right,innerWidth-4)-Math.max(4,r.left)),top:Math.max(4,Math.min(innerHeight-4,before?r.top:r.bottom))}
  }
  const over=e=>{if(!dragSource.current)return;const next=destination(e);setDropTarget(next);if(next){e.preventDefault();if(e.dataTransfer)e.dataTransfer.dropEffect='move'}}
  const end=()=>{dragSource.current=null;dragging.current=null;setDropTarget(null)}
  const drop=e=>{const source=dragSource.current;if(!source)return;const next=destination(e);e.preventDefault();end();if(next&&page.sections.some(s=>s.id===source))send('reorder-position',{pageId:page.id,sectionId:source,value:next.id,position:next.position})}
  document.addEventListener('dragover',over);document.addEventListener('drop',drop);document.addEventListener('dragend',end)
  return()=>{document.removeEventListener('dragover',over);document.removeEventListener('drop',drop);document.removeEventListener('dragend',end)}
 },[page])
 useEffect(()=>{const key=e=>{if(e.defaultPrevented||e.target?.closest?.('input,textarea,select,[contenteditable]')||editingText.current)return;const mod=e.ctrlKey||e.metaKey,k=e.key.toLowerCase();if(e.key==='Escape'&&(quickMenu||active||adding||dragSource.current)){e.preventDefault();e.stopImmediatePropagation();if(quickMenu)closeQuickMenu();else if(adding){setAdding(false);setInsertTarget(null)}else if(removeConfirm)setRemoveConfirm(null);else clearSelection();return}if(mod&&['z','y','k'].includes(k)){e.preventDefault();send(k==='k'?'quick-find':k==='y'||e.shiftKey?'redo':'undo');return}if(!page||!active||active.type==='navigation')return;if(mod&&k==='d'&&page.sections.length<40){e.preventDefault();sectionCommand('duplicate')}else if(e.altKey&&['ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();sectionCommand('move',{value:e.key==='ArrowUp'?-1:1})}else if(e.key==='Delete'&&!e.repeat&&!e.target.closest?.('button,a')){e.preventDefault();setRemoveConfirm(active.id)}else if(e.shiftKey&&e.key==='F10'){e.preventDefault();const r=targetFor(active)?.getBoundingClientRect();showQuickMenu({target:targetFor(active),currentTarget:e.target,clientX:r?.left||24,clientY:r?.top||80,preventDefault:()=>{}},active)}};document.addEventListener('keydown',key,true);return()=>document.removeEventListener('keydown',key,true)},[page,active,quickMenu,layout,adding,removeConfirm])
 // Select the actual section on a canvas click, including touch. Keep native
 // controls, links, media and inline text editing usable inside the preview.
 useEffect(()=>{
  const pick=event=>{
   if(event.defaultPrevented||event.button!==0||event.detail>1||editingText.current)return
   const target=event.target
   if(!target?.closest||target.closest('.visual-editor-ui'))return
   const actionLink=target.closest('a[data-visual-field]')
   if(actionLink&&modular&&contentMode!=='example'&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey){
    const hit=sections.find(section=>targetFor(section)?.contains(actionLink))
    const field=actionLink.dataset.visualField
    if(hit&&['cta_label','booking_url','map_url'].includes(field)&&SECTION_CONTENT_FIELDS[hit.type]?.includes(field)){
     event.preventDefault();setSelectedField(field);setSelected(hit.id);setAdding(false);setRemoveConfirm(null);send('canvas-select');return
    }
   }
   const image=target.closest('img')
   if(image&&modular&&contentMode!=='example'&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey){
    const itemNode=image.closest('[data-visual-item]')
    if(itemNode&&image.dataset.visualItemField){
     const itemSection=page?.sections.find(item=>(item.type==='custom'||item.type==='tattoo-flash'||item.type==='references')&&targetFor(item)?.contains(itemNode))
     if(itemSection){
      event.preventDefault();setSelectedField(null);setSelected(itemSection.id);setAdding(false);setRemoveConfirm(null)
      send('canvas-select');send('choose-image',{pageId:page.id,sectionId:itemSection.id,itemIndex:Number(itemNode.dataset.visualItem),itemField:image.dataset.visualItemField,currentUrl:image.currentSrc||image.src,itemTitle:itemNode.dataset.visualItemTitle||''});return
     }
    }
    const section=page?.sections.find(item=>['hero','image'].includes(item.type)&&targetFor(item)?.contains(image))
    if(section){
     event.preventDefault();setSelectedField('image_url');setSelected(section.id);setAdding(false);setRemoveConfirm(null)
     send('canvas-select');send('choose-image',{pageId:page.id,sectionId:section.id,currentUrl:image.currentSrc||image.src,imageTitle:image.alt||''});return
    }
   }
   if(target.closest('a,button,input,textarea,select,label,video,audio,iframe,[contenteditable],[role="button"],[role="link"]'))return
   if(window.getSelection()?.toString())return
   const hit=sections.find(section=>targetFor(section)?.contains(target))
   if(!hit){setSelected(null);setSelectedField(null);setAdding(false);send('canvas-select');return}
   const root=targetFor(hit)
   const heading=target.closest('h1,h2')
   const field=modular&&contentMode!=='example'?contentFieldFor(target,root,hit):null
   setSelectedField(field);setSelected(hit.id);setAdding(false);setRemoveConfirm(null);send('canvas-select')
  }
  document.addEventListener('click',pick)
  return()=>document.removeEventListener('click',pick)
 },[page,layout,modular,contentMode])

 useEffect(()=>{
  const handle=event=>{
   if(event.pointerType==='touch'||event.target.closest?.('.visual-editor-ui'))return
   const hit=sections.find(section=>targetFor(section)?.contains(event.target))
   setHovered(hit?.id||null)
  }
  const leave=event=>{if(!event.relatedTarget)setHovered(null)}
  document.addEventListener('pointerover',handle);document.addEventListener('pointerout',leave)
  return()=>{document.removeEventListener('pointerover',handle);document.removeEventListener('pointerout',leave)}
 },[page,layout])
 useEffect(()=>{
  if(!focused){setGeometry(null);return}
  const update=()=>{
   const target=targetFor(focused)
   if(!target||!target.getClientRects().length){setGeometry(null);return}
   const r=target.getBoundingClientRect()
   const left=Math.max(4,r.left),top=Math.max(8,r.top)
   const panel=selected&&innerWidth>760?document.querySelector('.visual-editor-panel:not([data-library-open])'):null
   const panelRect=panel?.getBoundingClientRect()
   const right=panelRect&&panelRect.left-left>100?Math.min(innerWidth-8,r.right,panelRect.left-8):Math.min(innerWidth-8,r.right)
   const height=Math.max(0,Math.min(innerHeight-8,r.bottom)-top)
   // The floating toolbar covers the top of the canvas. Slide the label below it so the
   // selected section keeps a visible, clickable name instead of hiding under the toolbar.
   const toolbar=document.querySelector('.visual-editor-toolbar')
   const toolbarRect=toolbar&&getComputedStyle(toolbar).visibility!=='hidden'?toolbar.getBoundingClientRect():null
   const covered=Boolean(toolbarRect&&toolbarRect.width>0&&top<toolbarRect.bottom&&right>toolbarRect.left)
   const labelTop=covered?Math.round(toolbarRect.bottom-top+4):null
   const labelHidden=labelTop!==null&&labelTop>height-30
   setGeometry({left,top,width:Math.max(0,right-left),height,labelTop:labelTop!==null&&!labelHidden?labelTop:null,labelHidden})
  }
  update();window.addEventListener('scroll',update,{passive:true});window.addEventListener('resize',update)
  const observer=new ResizeObserver(update),target=targetFor(focused);if(target)observer.observe(target)
  return()=>{window.removeEventListener('scroll',update);window.removeEventListener('resize',update);observer.disconnect()}
 },[focused?.id,selected,adding,layout,toolbarOpen])
 useEffect(()=>{if(selected&&!active)setSelected(null)},[selected,active])
 useEffect(()=>{
  if(!active||!selectedField)return
  const root=targetFor(active);if(!root)return
  const element=[...root.querySelectorAll('[data-visual-field],h1,h2,p,.modular-kicker,img')].find(el=>contentFieldFor(el,root,active)===selectedField)
  if(!element)return
  element.setAttribute('data-visual-selected-element','true')
  return()=>element.removeAttribute('data-visual-selected-element')
 },[active,selectedField,layout])
 const globals=FIELDS.filter(field=>(GLOBAL_FIELDS_BY_SECTION[active?.type]||[]).includes(field.name)).filter(field=>field.name!=='gallery_secondary_mode'||layout.gallery_view_count==='2').filter(field=>field.name!=='gallery_columns'||COLUMN_GALLERY_MODES.has(layout.presentation_mode)||(layout.gallery_view_count==='2'&&COLUMN_GALLERY_MODES.has(layout.gallery_secondary_mode)))
 const custom=layout.custom_sections?.find(item=>item.id===active?.settings?.custom_section_id)
 const locals=page&&active?.type!=='navigation'&&active?[...LOCAL_FIELDS,...(custom?[]:(TYPE_FIELDS[active.type]||[]).filter(field=>!['variant','gallery_mode','gallery_columns'].includes(field.name)||(layout.page_schema?.engine==='modular'&&(field.name!=='gallery_columns'||COLUMN_GALLERY_MODES.has(active.settings?.gallery_mode||layout.presentation_mode)))))]:[]
 const specialist=custom?[{name:'layout',title:'Formato da seção',options:SECTION_DESIGNS[custom.type]||[]},{name:'image_ratio',title:'Proporção das imagens',options:[['landscape','Horizontal'],['portrait','Vertical'],['square','Quadrada']]},{name:'density',title:'Densidade dos cartões',options:[['compact','Compacta'],['comfortable','Confortável'],['spacious','Generosa']]},...(['timeline','steps','agenda','list','accordion','quotes'].includes(custom.design?.layout)?[]:[{name:'columns',title:'Colunas dos cartões',options:[['1','Uma'],['2','Duas'],['3','Três']]}])]:[]
 function options(field,scope){
  const current=scope==='global'?layout[field.name]:scope==='custom'?custom?.design?.[field.name]:active?.settings?.[field.name]??(field.name==='ratio'?'landscape':'')
  return <details className="visual-option-group" data-design-scope={scope} data-design-field={field.name} key={active?.id+scope+field.name} name={'visual-field-'+scope+'-'+active?.id}><summary>{field.title}<small>{field.options.find(([value])=>value===current)?.[1]||'Padrão'}</small></summary><fieldset aria-label={field.title}><div className="visual-option-grid">{field.options.filter(([value])=>(modular||scope!=='local'||field.name!=='layout'||!ADAPTIVE_VARIANTS[active?.type]||['','image-left','image-right','stacked','split','list','cards','timeline'].includes(value))&&(field.name!=='navigation_mode'||value!=='topbar'||Boolean(page))&&(!['presentation_mode','gallery_secondary_mode','gallery_mode'].includes(field.name)||supportsGalleryMode(value,layout.page_schema))&&(field.name!=='gallery_secondary_mode'||value!==layout.presentation_mode)&&(field.name!=='caption_style'||value!=='side'||SIDE_CAPTION_MODES.has(layout.presentation_mode))).map(([value,label])=><button key={String(value)} type="button" aria-pressed={current===value} onPointerEnter={event=>{if(event.pointerType!=='mouse'||current===value||scope==='custom')return;const r=event.currentTarget.getBoundingClientRect();sectionCommand('hover',{scope,name:field.name,value,label,rect:{x:r.x,y:r.y,width:r.width,height:r.height}})}} onPointerLeave={()=>send('close-hover')} onClick={()=>sectionCommand(scope==='global'?'global':scope==='custom'?'custom-design':'section',{name:field.name,value})}>{label}</button>)}</div></fieldset></details>
 }
 return createPortal(<div className={"visual-editor-ui"+(focusedCanvas?" visual-editor-focused-canvas":"")}>
  <div className={"visual-editor-toolbar"+(toolbarOpen?" is-expanded":" is-minimized")} role="toolbar" aria-label="Editor visual do portfólio"><button className="visual-toolbar-toggle" type="button" aria-expanded={toolbarOpen} aria-label={toolbarOpen?"Recolher ferramentas de edição":"Mostrar ferramentas de edição"} title={toolbarOpen?"Recolher ferramentas de edição":"Mostrar ferramentas de edição"} onClick={()=>setToolbarOpen(v=>!v)}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">{toolbarOpen?<path d="m5 5 7 7-7 7m7-14 7 7-7 7"/>:<><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M9 3v18M12 8h6M12 12h6M12 16h4"/></>}</svg></button>{!focusedCanvas&&<strong>Editor visual</strong>}<select aria-label="Selecionar seção" value={selected||''} onChange={event=>select(event.target.value||null)}><option value="">Toque no site ou escolha uma seção…</option>{sections.map(section=><option value={section.id} key={section.id}>{titleFor(section)}</option>)}</select>{!page&&<button type="button" className="visual-enable-structure" title="Ativar organização visual" aria-label="Ativar organização visual" onClick={()=>sectionCommand('enable-structure')}>Organizar</button>}{page&&<button type="button" aria-label="Abrir biblioteca de seções" onClick={()=>openLibrary()}>＋</button>}{!focusedCanvas&&<><button type="button" aria-label="Modo visitante" title="Modo visitante" onClick={()=>send('visitor')}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg></button><button type="button" className="visual-save" aria-label="Salvar" title="Salvar" onClick={()=>send('save')}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M5 3h12l4 4v14H3V3zM7 3v6h10V3M7 21v-8h10v8"/></svg></button></>}</div>
  {dropTarget&&<div className="visual-drop-line" style={{left:dropTarget.left,top:dropTarget.top,width:dropTarget.width}}/>}
  {quickMenu&&<div className="visual-quick-menu" ref={menuRef} role="group" aria-label="Ações rápidas da seção" style={{left:quickMenu.x,top:quickMenu.y}}><strong>{titleFor(sections.find(s=>s.id===quickMenu.id))}</strong><button type="button" onClick={()=>{setQuickMenu(null);setSelectedField(quickMenu.field);setToolbarOpen(true)}}>✎ {['title','body','eyebrow'].includes(quickMenu.field)?'Editar texto':quickMenu.field==='image_url'?'Editar imagem':'Personalizar'}</button>{!page&&<button type="button" onClick={()=>{sectionCommand('enable-structure');closeQuickMenu()}}>Ativar organização visual</button>}{modular&&active&&active.type!=='navigation'&&active.type!=='custom'&&contentMode!=='example'&&<><button type="button" onClick={()=>{setQuickMenu(null);setSelectedField('body');setToolbarOpen(true)}}>Editar conteúdo da seção</button>{['hero','image'].includes(active.type)&&<button type="button" onClick={()=>{sectionCommand('choose-image');closeQuickMenu()}}>Escolher imagem da biblioteca</button>}</>}{page&&active&&active.type!=='navigation'&&<><button type="button" disabled={page.sections.length>=40} onClick={()=>{sectionCommand('duplicate');closeQuickMenu()}}>Duplicar seção <kbd>Ctrl+D</kbd></button><button type="button" disabled={activeIndex<=0} onClick={()=>{sectionCommand('move',{value:-1});closeQuickMenu()}}>Mover acima <kbd>Alt+↑</kbd></button><button type="button" disabled={activeIndex<0||activeIndex>=page.sections.length-1} onClick={()=>{sectionCommand('move',{value:1});closeQuickMenu()}}>Mover abaixo <kbd>Alt+↓</kbd></button><button type="button" disabled={page.sections.length>=40} onClick={()=>{openLibrary({id:active.id,position:'after',label:'Inserir após '+titleFor(active)});setQuickMenu(null)}}>＋ Inserir seção</button><button type="button" className="visual-danger" onClick={()=>{setRemoveConfirm(active.id);setQuickMenu(null)}}>Remover seção</button></>}</div>}
  {geometry&&geometry.height>16&&geometry.width>16&&focused&&<div className={'visual-editor-outline'+(selected===focused.id?' is-selected':' is-hovered')+(adding?' is-library-open':'')+(geometry.labelHidden?' is-label-hidden':'')} data-section-id={focused.id} style={{left:geometry.left,top:geometry.top,width:geometry.width,height:geometry.height}}><button type="button" className="visual-outline-label" style={geometry.labelTop?{top:geometry.labelTop}:undefined} aria-pressed={selected===focused.id} onClick={()=>select(focused.id)}>{selected===focused.id?'Selecionada: ':'Editar '}{titleFor(focused)}{selected===focused.id?'':' ✎'}</button>{page&&active?.id===focused.id&&active.type!=='navigation'&&<><button type="button" className="visual-drag-handle" draggable onPointerDown={beginPointerDrag} onPointerMove={movePointerDrag} onPointerUp={finishPointerDrag} onPointerCancel={e=>finishPointerDrag(e,true)} onLostPointerCapture={e=>finishPointerDrag(e,true)} onDragStart={startSectionDrag} onDragEnd={()=>{dragSource.current=null;setDropTarget(null)}} title="Arrastar seção" aria-label="Arrastar seção">⋮⋮</button><button type="button" className="visual-context-trigger" aria-label="Ações rápidas" title="Ações rápidas" onClick={e=>showQuickMenu(e,active)}>···</button>{modular&&<><button type="button" className="visual-resize-width" aria-label="Redimensionar largura da seção" title="Arraste para ajustar a largura" onPointerDown={e=>beginResize(e,'width')} onPointerMove={moveResize} onPointerUp={e=>finishResize(e)} onPointerCancel={e=>finishResize(e,true)} onLostPointerCapture={e=>finishResize(e,true)} onClick={e=>e.stopPropagation()}>↔</button><button type="button" className="visual-resize-height" aria-label="Redimensionar altura da seção" title="Arraste para ajustar a altura mínima" onPointerDown={e=>beginResize(e,'height')} onPointerMove={moveResize} onPointerUp={e=>finishResize(e)} onPointerCancel={e=>finishResize(e,true)} onLostPointerCapture={e=>finishResize(e,true)} onClick={e=>e.stopPropagation()}>↕</button></>}</>}</div>}
  {!adding&&page&&page.sections.length===0&&<div className="visual-empty-canvas"><strong>Seu site começa aqui</strong><p>Adicione sua primeira seção. Você pode escolher o formato e personalizar o conteúdo.</p><button type="button" onClick={()=>openLibrary()}>＋ Adicionar primeira seção</button></div>}
  {!adding&&page&&active&&insertionPoints.filter(point=>point.id===active.id).map(point=><button type="button" key={point.id+point.position} className="visual-insert-point" style={{left:point.x,top:point.y}} aria-label={point.label} title={point.label} onClick={()=>openLibrary({id:point.id,position:point.position,label:point.label})}>＋</button>)}
  {(active||adding)&&<aside className="visual-editor-panel" aria-label="Design da seção" data-library-open={adding||undefined} data-faded={!adding&&inspectorFaded||undefined} onPointerEnter={()=>setInspectorFaded(false)} onPointerLeave={event=>{const r=event.currentTarget.getBoundingClientRect();setInspectorFaded(event.pointerType==='mouse'&&!event.currentTarget.matches(':has(:focus-visible,input:focus,textarea:focus,select:focus,[contenteditable=true]:focus)')&&event.clientX>=r.right-2&&event.clientY>=r.top&&event.clientY<=r.bottom)}}><header><div><small>{['cta_label','booking_url','map_url'].includes(selectedField)?'BOTÃO SELECIONADO':selectedField==='image_url'?'IMAGEM SELECIONADA':selectedField==='title'?'TÍTULO SELECIONADO':selectedField?'ELEMENTO SELECIONADO':'SEÇÃO SELECIONADA'}</small><h2>{adding?'Adicionar seção':titleFor(active)}</h2></div><div className="visual-inspector-header-actions">{page&&active&&active.type!=='navigation'&&!adding&&<button type="button" aria-label="Ações rápidas" title="Ações rápidas" onClick={e=>showQuickMenu(e,active)}>···</button>}<button type="button" aria-label="Fechar edição" onClick={clearSelection}>×</button></div></header>
   {adding?<SectionCatalog layout={layout} theme={catalogTheme} data={catalogData} examples={catalogExamples&&supportsCatalogExamples(libraryType)} onExamples={setCatalogExamples} modular={modular} groups={LIBRARY_GROUPS} group={libraryGroup} onGroup={value=>{setLibraryGroup(value);setNewVariant('')}} search={sectionSearch} onSearch={value=>{setSectionSearch(value);setNewVariant('')}} sections={availableSections} type={libraryType} onType={value=>{setNewType(value);setNewVariant('')}} variants={libraryVariants} variant={newVariant} onVariant={setNewVariant} target={insertTarget?.label} renderCustomSection={renderCatalogCustom} onCancel={()=>{setAdding(false);setInsertTarget(null)}} onConfirm={()=>{if(!libraryType||page.sections.length>=40)return;sectionCommand('add',{value:libraryType,examples:catalogExamples&&supportsCatalogExamples(libraryType),variant:libraryVariants.some(([id])=>id===newVariant)?newVariant:undefined,...(insertTarget?{sectionId:insertTarget.id,position:insertTarget.position}:{})});setAdding(false);setInsertTarget(null)}}/>:<>
   {!adding&&selectedField&&<p className="visual-context-hint">{selectedField==='image_url'?'Escolha uma imagem ou ajuste sua descrição.':['title','body','eyebrow'].includes(selectedField)?'Edite aqui ou dê dois cliques no texto do site.':'Edite o campo selecionado nesta seção.'}</p>}
   {page&&<details className="visual-structure-disclosure" open={adding||Boolean(removeConfirm)||undefined}><summary>Organização e ações</summary><div className="visual-editor-structure-actions">   {active&&active.type!=='navigation'&&<div className="visual-editor-actions"><button type="button" disabled={page.sections.length>=40} onClick={()=>sectionCommand('duplicate')}>Duplicar seção</button><button type="button" onClick={()=>setRemoveConfirm(active.id)}>Remover seção</button>{removeConfirm===active.id&&<><span>Remover esta seção do rascunho?</span><button type="button" onClick={()=>{sectionCommand('remove');setRemoveConfirm(null);setSelected(null)}}>Confirmar remoção</button><button type="button" onClick={()=>setRemoveConfirm(null)}>Cancelar</button></>}</div>}
   <button type="button" disabled={page.sections.length>=40} onClick={()=>{if(adding){setAdding(false);setInsertTarget(null)}else openLibrary()}}>＋ Adicionar seção</button>
   </div></details>}
   {modular&&contentMode!=='example'&&custom?.type==='comparison'&&<ComparisonInspector key={custom.id} section={custom} command={sectionCommand}/>}
   {modular&&contentMode!=='example'&&custom&&custom.type!=='comparison'&&custom.items?.length>0&&<SectionItemsInspector key={custom.id} section={custom} kind="custom" command={sectionCommand}/>}
   {modular&&contentMode!=='example'&&active?.type==='tattoo-flash'&&active.items?.length>0&&<SectionItemsInspector key={active.id} section={active} kind="page" command={sectionCommand}/>}
   {modular&&contentMode!=='example'&&active&&active.type!=='navigation'&&custom?.type!=='comparison'&&<details key={active.id+'-content-'+(selectedField||'section')} className="visual-option-group" open={!adding}><summary>Editar conteúdo</summary>{['hero','image'].includes(active.type)&&<button type="button" onClick={()=>sectionCommand('choose-image')}>Escolher imagem da biblioteca</button>}{(SECTION_CONTENT_FIELDS[active.type]||['title','eyebrow','body']).map(name=><label className={"visual-content-field"+(selectedField===name?" is-selected":"")} key={active.id+name}>{CONTENT_FIELDS[name]}{name==='body'?<textarea aria-label={CONTENT_FIELDS[name]} key={active.id+'-'+name+'-'+renderedContentValue(active,name)} defaultValue={renderedContentValue(active,name)} rows={4} onBlur={e=>{if(e.target.value!==renderedContentValue(active,name))sectionCommand('content',{name,value:e.target.value})}}/>:<input aria-label={CONTENT_FIELDS[name]} key={active.id+'-'+name+'-'+renderedContentValue(active,name)} defaultValue={renderedContentValue(active,name)} placeholder={name==='image_url'?'https://…':undefined} onBlur={e=>{if(e.target.value!==renderedContentValue(active,name))sectionCommand('content',{name,value:e.target.value})}}/>}</label>)}</details>}
   {locals.length>0&&<details className="visual-option-group" open={!selectedField&&!adding||undefined}><summary>Personalização desta seção</summary>{locals.map(field=>options(field,'local'))}</details>}{modular&&!adding&&active&&active.type!=='navigation'&&contentMode!=='example'&&<details className="visual-option-group visual-section-size"><summary>Tamanho da seção<small>Largura {Math.min(100,Math.max(35,Number(active.settings?.width_percent)||100))}%{active.settings?.min_height?' · Altura mínima '+active.settings.min_height+' px':' · Altura automática'}</small></summary><fieldset aria-label="Largura da seção"><legend>Largura</legend><div className="visual-option-grid">{[100,75,50].map(value=><button key={value} type="button" aria-pressed={Math.min(100,Math.max(35,Number(active.settings?.width_percent)||100))===value} onClick={()=>sectionCommand('resize-section',{name:'width_percent',value:String(value)})}>{value}%</button>)}</div></fieldset><fieldset aria-label="Altura mínima da seção"><legend>Altura mínima</legend><div className="visual-option-grid">{[240,400,560].map(value=><button key={value} type="button" aria-pressed={Number(active.settings?.min_height)===value} onClick={()=>sectionCommand('resize-section',{name:'min_height',value:String(value)})}>{value} px</button>)}</div></fieldset>{Boolean(active.settings?.width_percent||active.settings?.min_height)&&<button type="button" className="visual-size-reset" onClick={()=>sectionCommand('resize-section',{name:'reset',value:''})}>Restaurar tamanho original</button>}</details>}
   {specialist.length>0&&<details className="visual-option-group"><summary>Design especializado</summary>{specialist.map(field=>options(field,'custom'))}</details>}
   {globals.length>0&&<details className="visual-option-group" data-design-group="global"><summary>Configurações gerais do site</summary>{globals.map(field=>options(field,'global'))}</details>}
   {!page?<div className="visual-structure-note"><p>Para reorganizar, duplicar e adicionar seções, ative a estrutura editável. Seu conteúdo autoral será mantido.</p><button type="button" onClick={()=>sectionCommand('enable-structure')}>Ativar organização visual</button></div>:<details className="visual-option-group"><summary>Organizar seções</summary><p>Arraste para reordenar ou use as setas.</p><ol className="visual-section-order">{page.sections.map((section,index)=><li key={section.id} draggable onDragStart={event=>{dragging.current=section.id;event.dataTransfer.setData('text/plain',section.id);event.dataTransfer.effectAllowed='move'}} onDragEnd={()=>{dragging.current=null}} onDragOver={event=>{if(dragging.current)event.preventDefault()}} onDrop={event=>{event.preventDefault();if(dragging.current&&dragging.current!==section.id)send('reorder',{pageId:page.id,sectionId:dragging.current,value:section.id});dragging.current=null}}><button type="button" onClick={()=>select(section.id)} aria-pressed={selected===section.id}>⋮⋮ {titleFor(section)}</button><button type="button" disabled={index===0} aria-label={'Mover '+titleFor(section)+' para cima'} onClick={()=>send('move',{pageId:page.id,sectionId:section.id,value:-1})}>↑</button><button type="button" disabled={index===page.sections.length-1} aria-label={'Mover '+titleFor(section)+' para baixo'} onClick={()=>send('move',{pageId:page.id,sectionId:section.id,value:1})}>↓</button></li>)}</ol>
   </details>}
   </>}
  </aside>}
 </div>,document.body)
}
