import {useCmsSite} from './CmsSiteContext.js'
import {modelPreviewBase,useModelCaptures} from '../layout/modelCaptures.js'
import { CmsImagePalette, useCmsPreference } from './CmsExperienceExtras.jsx'
import { CmsPageComposer } from './CmsPageComposer.jsx'
import { CmsPageSeo } from './CmsPageUtilities.jsx'
import { CmsDesignHistory } from './CmsDesignHistory.jsx'
import { CmsImageDialog } from './CmsImageBrowser.jsx'
import { useCmsDraftGuard } from './useCmsDraftGuard.js'
import { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { autoUpdate, flip, offset, shift, size, useFloating } from '@floating-ui/react'
import './CmsLayoutManager.css'
import { SITE_BLOCKS, SITE_FAMILIES } from '../layout/siteLibrary.js'
import { catalogSeed } from '../layout/catalogSeed.js'
import { LAYOUT_PRESETS, buildPresetPageSchema } from '../layout/layoutPresets.js'
import { mergeRecipe } from '../layout/modularRecipes.js'
import { adaptInitialTemplate } from '../layout/templateGoals.js'
import { ADAPTIVE_VARIANTS, GOALS, recommendModel, cleanContentField } from '../layout/adaptiveLibrary.js'
import { FIELDS, GALLERY_FIELDS, supportsGalleryMode, hasExplorableGallery, inheritGalleryModes, GALLERY_VIEW_OPTIONS, COLUMN_GALLERY_MODES, SIDE_CAPTION_MODES, VISUAL_SECTION_TYPES, LOCAL_FIELDS, TYPE_FIELDS, patchSectionDesign, SECTION_TEMPLATES, SECTION_DESIGNS } from '../layout/visualDesignOptions.js'

const comparisonFor=(settings,pageId,sectionId)=>{
 const schema=settings.page_schema
 if(schema?.engine!=='modular')return null
 const section=schema.pages?.find(page=>page.id===pageId)?.sections?.find(item=>item.id===sectionId)
 if(section?.type!=='custom')return null
 return settings.custom_sections?.find(item=>item.id===section.settings?.custom_section_id&&item.type==='comparison')||null
}
const pageSectionFor=(settings,pageId,sectionId)=>settings.page_schema?.pages?.find(page=>page.id===pageId)?.sections?.find(item=>item.id===sectionId)||null
const customSectionFor=(settings,section)=>section?.type==='custom'?settings.custom_sections?.find(item=>item.id===section.settings?.custom_section_id)||null:null
const itemImageField=(section,custom)=>custom?'image':section?.type==='tattoo-flash'||section?.type==='references'?'image_url':''
const COMPARISON_FIELDS=['image_before','image_after']
const updateComparison=(settings,target,edit)=>{
 const custom=comparisonFor(settings,target.pageId,target.sectionId)
 if(!custom)return settings
 const items=Array.isArray(custom.items)?custom.items:[]
 const next=edit(items)
 if(next===items)return settings
 return {...settings,custom_sections:settings.custom_sections.map(item=>item.id===custom.id?{...item,items:next}:item)}
}
const EDITOR_HINTS=[
 {title:'Edite direto no site',body:'Clique em um texto, imagem ou botão para encontrar as opções daquele elemento.'},
 {title:'Adicione o que precisar',body:'Use o + entre as seções para inserir conteúdo exatamente onde quiser.'},
 {title:'Veja como o visitante vê',body:'Use Modo visitante e os dispositivos na barra inferior para revisar o resultado.'},
 {title:'Experimente sem medo',body:'Desfaça mudanças ou consulte o histórico. Só Salvar design publica seu rascunho.'}
]
const WORKSPACE_HINTS={
 models:[['Escolha seu ponto de partida','Explore os modelos e veja uma demonstração antes de aplicar. Seu site publicado não muda até salvar.'],['Experimente sem perder o conteúdo','Confirme o modelo quando gostar do resultado. Use Voltar sem escolher para recuperar o rascunho anterior.']],
 identity:[['Dê personalidade ao seu site','Comece com uma paleta pronta ou extraia cores de uma imagem.'],['Ajuste os detalhes','Use as abas Cores e Fontes para ajustar os temas claro e escuro e a tipografia.']],
 composition:[['Organize a leitura','Abra um ajuste para escolher alinhamento, espaçamento e proporções. Passe o mouse pelas opções para comparar.'],['Personalize uma seção','Clique diretamente em uma seção na prévia para alterar apenas aquele elemento.']],
 experience:[['Defina como o visitante navega','Escolha o formato do menu e a experiência de exploração das galerias, quando disponíveis.'],['Confira a experiência','Use o modo visitante e os dispositivos da prévia para testar a navegação sem ferramentas de edição.']],
 content:[['Organize páginas e seções','Selecione uma página para editá-la na prévia. Arraste as seções para organizar a estrutura.'],['Crie páginas independentes','Transforme uma seção em página ou mova o conteúdo de volta ao Início. Revise a publicação antes de salvar.']],
 history:[['Experimente com segurança','Desfaça ou refaça alterações no rascunho.'],['Recupere uma versão','Carregue uma versão anterior para comparar antes de salvar. Nada é publicado automaticamente.']]
}
const WORKSPACE_ICONS={models:<><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 9h18M10 9v12"/></>,identity:<><circle cx="12" cy="12" r="9"/><path d="M12 3v18M12 8h5M12 16h5"/></>,composition:<><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M7 8h10M7 12h10M7 16h6"/></>,experience:<><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M3 9h18M9 14h6m-3-3 3 3-3 3"/></>,content:<><path d="m3 7 9-4 9 4-9 4-9-4Zm0 5 9 4 9-4M3 17l9 4 9-4"/></>,history:<><path d="M3 12a9 9 0 1 1 3 6.7M3 5v7h7m2-5v5l4 2"/></>}
function WorkspaceIcon({id}){return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{WORKSPACE_ICONS[id]}</svg>}

const CONTROL_ICONS={desktop:<><rect x="3" y="4" width="18" height="13" rx="2"/><path d="M12 17v4m-5 0h10"/></>,tablet:<><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M11 18h2"/></>,mobile:<><rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 19h2"/></>,edit:<><path d="m4 20 4-1 12-12-4-4L4 15zM14 5l4 4"/></>,visitor:<><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></>,expand:<path d="M9 3H3v6m12-6h6v6M3 15v6h6m12-6v6h-6"/>,collapse:<path d="m5 5 7 7-7 7m7-14 7 7-7 7"/>,tools:<><path d="M4 6h16M4 12h16M4 18h16"/><circle cx="8" cy="6" r="2" fill="currentColor"/><circle cx="16" cy="12" r="2" fill="currentColor"/><circle cx="10" cy="18" r="2" fill="currentColor"/></>,back:<path d="m11 5-7 7 7 7M4 12h16"/>,save:<><path d="M5 3h12l4 4v14H3V3zM7 3v6h10V3M7 21v-8h10v8"/></>,menu:<><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18"/></>,test:<><path d="M9 3h6m-5 0v7L4 19a1 1 0 0 0 1 2h14a1 1 0 0 0 1-2l-6-9V3M7 15h10"/></>,stop:<rect x="5" y="5" width="14" height="14" rx="2"/>,undo:<path d="M4 11h10a6 6 0 0 1 0 12M4 11l5-5M4 11l5 5"/>,redo:<path d="M20 11H10a6 6 0 0 0 0 12m10-12-5-5m5 5-5 5"/>}
function ControlIcon({id}){return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{CONTROL_ICONS[id]||CONTROL_ICONS.tools}</svg>}

// The catalog uses the actual synthetic site renderer, not approximate artwork.
function ModelCardPreview({preset,onOpen,paused=false}){
 const [captures,setCaptures]=useModelCaptures(preset.id),[captureIndex,setCaptureIndex]=useState(null)
 const [playing,setPlaying]=useState(false),[playbackKey,setPlaybackKey]=useState(0),[frameReady,setFrameReady]=useState(false)
 const selectCapture=index=>{setPlaying(false);setHovered(false);setSectionLabel('');setFrameReady(false);setCaptureIndex(index)}
 const playLive=()=>{setHovered(false);setSectionLabel('');if(playing){setPlaying(false);return}if(window.matchMedia('(prefers-reduced-motion: reduce)').matches){setCaptureIndex(null);return}setCaptureIndex(null);setPlaying(true);setPlaybackKey(key=>key+1)}
 const showingCapture=captureIndex!==null&&Boolean(captures[captureIndex])
 const stepCapture=direction=>{setPlaying(false);setHovered(false);setSectionLabel('');setFrameReady(false);setCaptureIndex(index=>((index??(direction>0?-1:0))+direction+captures.length)%captures.length)}

 const host=useRef(null),frame=useRef(null),[visible,setVisible]=useState(false),[scale,setScale]=useState(.3),[hovered,setHovered]=useState(false),[sectionLabel,setSectionLabel]=useState('')
 useLayoutEffect(()=>{const node=host.current;if(!node)return;const resize=()=>setScale(node.clientWidth/1100);resize();const ro=new ResizeObserver(resize);ro.observe(node);const io=new IntersectionObserver(([entry])=>setVisible(entry.isIntersecting),{rootMargin:'100px'});io.observe(node);return()=>{ro.disconnect();io.disconnect()}},[])
 useEffect(()=>{
  const win=frame.current?.contentWindow
  if(!win||!frameReady)return
  const motion=window.matchMedia('(prefers-reduced-motion: reduce)')
  let timer=0,raf=0,last=0,position=0
  const reset=()=>{clearTimeout(timer);cancelAnimationFrame(raf);try{win.scrollTo({top:0,behavior:'instant'})}catch{}}
  const advance=now=>{
   if(document.hidden||motion.matches){reset();setPlaying(false);setSectionLabel('');return}
   try{
    const doc=win.document,root=doc.scrollingElement
    if(!root||!doc.querySelector('.composer-site')){last=now;raf=requestAnimationFrame(advance);return}
    const max=Math.max(0,root.scrollHeight-win.innerHeight)
    const elapsed=last?Math.min(now-last,50):0;last=now
    position=Math.min(max,position+elapsed*.26)
    win.scrollTo({top:position,behavior:'instant'})
    if(max>0&&position>=max){setSectionLabel('Fim da página');if(playing){timer=window.setTimeout(()=>{position=0;last=0;win.scrollTo({top:0,behavior:'instant'});raf=requestAnimationFrame(advance)},1200)}return}
   }catch{}
   raf=requestAnimationFrame(advance)
  }
  const stop=()=>{if(document.hidden||motion.matches){reset();setPlaying(false);setHovered(false);setSectionLabel('')}}
  if(visible&&(playing||hovered&&window.matchMedia('(hover: hover) and (pointer: fine)').matches)&&!paused&&!showingCapture&&!motion.matches&&!document.hidden){timer=window.setTimeout(()=>{position=win.scrollY||0;raf=requestAnimationFrame(advance)},playing?100:350);motion.addEventListener('change',stop);document.addEventListener('visibilitychange',stop)}else{reset();setSectionLabel('')}
  return()=>{reset();motion.removeEventListener('change',stop);document.removeEventListener('visibilitychange',stop)}
 },[visible,hovered,paused,showingCapture,playing,playbackKey,frameReady])
 useEffect(()=>{if(!visible||paused){setPlaying(false);setFrameReady(false)}},[visible,paused])
 return <div className="cms-model-preview-shell"><div className="cms-model-preview-media"><button type="button" ref={host} className="cms-model-rendered-card" aria-label={'Abrir demonstração completa de '+preset.title} onPointerEnter={event=>{if(event.pointerType==='mouse'&&!showingCapture&&!playing)setHovered(true)}} onPointerLeave={()=>setHovered(false)} onPointerCancel={()=>setHovered(false)} onClick={()=>{setPlaying(false);setHovered(false);onOpen()}}>{showingCapture?<img className="cms-model-capture" src={modelPreviewBase+captures[captureIndex].file} alt={captures[captureIndex].title} loading="lazy" onError={()=>{setCaptureIndex(null);setCaptures([])}}/>:visible&&!paused?<iframe ref={frame} onLoad={()=>setFrameReady(true)} title={'Miniatura real de '+preset.title} src={'/?layout_preview=1&layout_preview_compact=1&studio_demo='+encodeURIComponent(preset.id)} sandbox="allow-scripts allow-same-origin" tabIndex={-1} aria-hidden="true" loading="lazy" scrolling="no" style={{transform:'scale('+scale+')'}}/>:<span className="cms-model-render-placeholder">Prévia do site</span>}{sectionLabel&&<span className="cms-model-hover-caption" aria-hidden="true">{sectionLabel}</span>}<span className="cms-model-render-action" aria-hidden="true">Explorar site ↗</span></button>{captures.length>0&&<div className="cms-model-capture-overlay" role="group" aria-label="Navegar entre capturas"><button type="button" aria-label="Captura anterior" disabled={captures.length<2} onClick={()=>stepCapture(-1)}>‹</button><button type="button" aria-label="Próxima captura" disabled={captures.length<2} onClick={()=>stepCapture(1)}>›</button></div>}</div>{captures.length>0&&<div className="cms-model-capture-controls" aria-label={'Capturas de '+preset.title}><button type="button" className="cms-model-live-play" aria-label={playing?"Pausar prévia":"Prévia viva"} aria-pressed={playing} onClick={playLive}>{playing?'Ⅱ Pausar prévia':'▷ Prévia viva'}</button><button type="button" aria-pressed={showingCapture} onClick={()=>selectCapture(0)}>Capturas ({captures.length})</button><div className="cms-model-capture-nav"><span aria-live="polite">{showingCapture?<><strong>{captureIndex+1}/{captures.length}</strong> · {captures[captureIndex].title}</>:"Use as setas para ver as seções"}</span><div className="cms-model-capture-thumbs" role="group" aria-label="Escolher seção">{captures.map((slide,i)=><button key={slide.file} type="button" title={slide.title} aria-label={"Ver captura "+(i+1)+": "+slide.title} aria-pressed={captureIndex===i} onClick={()=>selectCapture(i)}><img src={modelPreviewBase+slide.file} alt="" loading="lazy" decoding="async"/><span>{slide.title}</span></button>)}</div></div></div>}</div>
}
const STARTER_BY_FAMILY={creative:['gallery','featured-work','about','client-stories','recognition'],professional:['service-list','credentials','about','client-stories','partners','roadmap'],business:['menu','service-list','features','client-stories','partners','locations'],education:['programs','articles','events','resources','team'],institution:['rich-text','team','events','partners','milestones','opportunities','impact']}
const STARTER_BY_GOAL={showcase:['gallery','featured-work'],clients:['service-list','client-stories','references','cta'],sell:['menu','pricing','faq'],booking:['service-list','contact','faq','locations'],company:['about','team','features','milestones','partners'],publish:['articles','events','resources','link-hub']}
const STARTER_DETAILS={hero:'Apresente sua atividade logo na abertura.',about:'Conte quem você é e o que faz.',gallery:'Mostre seus projetos e trabalhos.',references:'Reúna referências e depoimentos reais.','featured-work':'Destaque um projeto importante.','rich-text':'Explique sua missão, história ou proposta.',contact:'Facilite o contato e inclua um link de agendamento, se precisar.',footer:'Organize links e informações finais.'}
function starterSuggestions(families,goals){
 const types=new Set(['hero',...families.flatMap(id=>STARTER_BY_FAMILY[id]||[]),...goals.flatMap(id=>STARTER_BY_GOAL[id]||[]),'contact'])
 return [...types].filter(type=>type!=='contact').concat('contact')
}
const toggleChoice=(current,id)=>current.includes(id)?current.filter(item=>item!==id):[...current,id]
function StartChoice({label,selected,onClick}){return <button type="button" aria-label={label} aria-pressed={selected} onClick={onClick}><span className="cms-start-check" aria-hidden="true">{selected?'✓':''}</span><strong>{label}</strong><small className="cms-start-choice-state">{selected?'Selecionado':'Selecionar'}</small></button>}
function draftHistory(state,action){
 if(action.type==='restore-session')return action.value
 if(action.type==='reset')return {present:action.value,past:[],future:[]}
 if(action.type==='undo')return !state.past.length?state:{present:state.past.at(-1),past:state.past.slice(0,-1),future:[state.present,...state.future]}
 if(action.type==='redo')return !state.future.length?state:{present:state.future[0],past:[...state.past,state.present],future:state.future.slice(1)}
 const next=typeof action.value==='function'?action.value(state.present):action.value
 return JSON.stringify(next)===JSON.stringify(state.present)?state:{present:next,past:[...state.past,state.present].slice(-40),future:[]}
}
const DEFAULTS = {
  content_position:'center',page_gutter:'normal',heading_scale:'normal',body_scale:'normal',artwork_ratio:'auto',artwork_fit:'auto',artwork_scale:'normal',artwork_gap:'normal',caption_style:'auto',
  content_width:'standard', hero_alignment:'center', hero_size:'large',
  section_spacing:'comfortable', gallery_columns:'2', presentation_mode:'editorial', gallery_view_count:'1', gallery_secondary_mode:'carousel', navigation_mode:'curtain', default_theme:'escuro',
  heading_font:'fraunces', body_font:'dm-sans', navigation_font:'space-grotesk',
  dark_color_background:'#061522', dark_color_surface:'#0b2943', dark_color_text:'#eff7ff', dark_color_muted:'#a9bdcc', dark_color_accent:'#93c8f2',
  light_color_background:'#f5f2eb', light_color_surface:'#ffffff', light_color_text:'#24231f', light_color_muted:'#77746c', light_color_accent:'#657c62',
  show_bio_image:true, show_bio:true, show_references:true, show_contact:true, custom_sections:[],
}


const SECTION_ITEM_FIELDS = {
 exhibitions:[['period','Ano / período','Ex.: 2025'],['venue','Instituição / espaço','Ex.: Museu de Arte'],['location','Cidade / local','Ex.: Porto Alegre, Brasil'],['format','Participação','Ex.: Individual · Coletiva']],
 process:[['stage','Etapa do processo','Ex.: Pesquisa inicial'],['technique','Técnica','Ex.: Aquarela e colagem'],['materials','Materiais','Ex.: Papel, pigmento, madeira']],
 services:[['format','Formato do serviço','Ex.: Projeto personalizado'],['price','Investimento','Ex.: A partir de R$ 800'],['duration','Prazo / duração','Ex.: 3 encontros']],
 press:[['publication','Veículo / publicação','Ex.: Revista Traço'],['author','Autoria','Ex.: Texto de Ana Lima'],['period','Data da publicação','Ex.: Outubro de 2025']],
 testimonials:[['author','Pessoa / cliente','Ex.: Marina Costa'],['role','Cargo / relação','Ex.: Curadora'],['project','Projeto relacionado','Ex.: Cartografias afetivas']],
 'tattoo-flash':[['size','Tamanho','Ex.: 8 cm'],['placement','Local sugerido','Ex.: Antebraço'],['price','Valor','Ex.: R$ 450'],['status','Disponibilidade','Ex.: Disponível · Peça única']],
 'tattoo-booking':[['step','Etapa','Ex.: 1 · Envie sua ideia'],['channel','Canal de contato','Ex.: Formulário ou Instagram'],['response_time','Prazo de retorno','Ex.: Até 3 dias úteis'],['policy','Orientação','Ex.: Envie referências e medidas']],
 comparison:[['image_before','Imagem antes (URL)','https://…'],['image_after','Imagem depois (URL)','https://…']],
 'healed-work':[['placement','Local tatuado','Ex.: Antebraço'],['healing_time','Tempo de cicatrização','Ex.: 6 meses'],['period','Data do registro','Ex.: Janeiro de 2026'],['image_before','Imagem antes (URL)','https://…'],['image_after','Imagem cicatrizada (URL)','https://…']],
 'guest-spots':[['city','Cidade','Ex.: São Paulo'],['studio','Estúdio anfitrião','Ex.: Casa Tinta'],['dates','Datas','Ex.: 12–16 de março'],['booking_url','Link para agendamento','https://…']],
 'studio-team':[['role','Função','Ex.: Artista residente'],['specialties','Especialidades','Ex.: Fine line · Botânica'],['instagram','Instagram','@artista']],
}

const SECTION_DESIGN_HELP = {
  exhibitions:'Escolha entre uma linha do tempo para trajetória, cartões para eventos ou uma lista editorial para instituições e participações.',
  process:'Defina se o processo será contado em etapas, por imagens em galeria ou em uma composição editorial de texto e imagem.',
  services:'Destaque um serviço principal, apresente opções em cartões ou mantenha uma lista objetiva de modalidades.',
  press:'Organize matérias como lista de leitura ou cartões com capas de publicações.',
  testimonials:'Dê protagonismo às falas em citações ou distribua os depoimentos em cartões.',
  'tattoo-flash':'Escolha uma grade direta de flashes, um mosaico irregular ou cartões com mais informações de reserva.',
  'tattoo-booking':'Mostre o agendamento como passo a passo, perguntas expansíveis ou cartões de orientação.',
  comparison:'Escolha entre o comparador interativo e a visualização lado a lado.',
  'healed-work':'Compare antes e depois, use uma galeria de resultados ou cartões com detalhes de cicatrização.',
  'guest-spots':'Organize as datas como agenda ou cartões por cidade e estúdio.',
  'studio-team':'Destaque a equipe em uma grade de retratos ou em uma lista de artistas e especialidades.',
}



const SECTION_ITEM_COPY = {
  default:{title:'Nome / título',description:'Descrição',image:'Imagem do conteúdo (URL)',action:'Link / ação (URL)',intro:'Texto de apresentação'},
  exhibitions:{title:'Nome da exposição / evento',description:'Sobre a participação',image:'Imagem da exposição (URL)',action:'Link da instituição ou evento (URL)',intro:'Contexto da trajetória'},
  process:{title:'Etapa / estudo do processo',description:'O que acontece nesta etapa',image:'Imagem do processo (URL)',action:'Link complementar (URL)',intro:'Apresente sua pesquisa e processo de criação'},
  services:{title:'Nome do serviço / modalidade',description:'O que está incluído',image:'Imagem ou exemplo do serviço (URL)',action:'Link para solicitar orçamento (URL)',intro:'Explique como funcionam seus serviços e encomendas'},
  press:{title:'Título da matéria / publicação',description:'Resumo ou chamada da publicação',image:'Capa da publicação (URL)',action:'Abrir matéria ou publicação (URL)',intro:'Selecione entrevistas, matérias e publicações relevantes'},
  testimonials:{title:'Depoimento',description:'Texto do depoimento',image:'Retrato ou imagem relacionada (URL)',action:'Link do projeto (URL)',intro:'Relatos de clientes, parceiros e instituições'},
  'tattoo-flash':{title:'Nome do flash / desenho',description:'Detalhes do desenho e condições',image:'Imagem do flash (URL)',action:'Link para reservar este flash (URL)',intro:'Mostre os desenhos disponíveis e suas condições de reserva'},
  'tattoo-booking':{title:'Etapa do agendamento',description:'Orientação para esta etapa',image:'Imagem de referência (URL)',action:'Link para iniciar o agendamento (URL)',intro:'Explique como a pessoa deve se preparar e solicitar um horário'},
  comparison:{title:'Nome da comparação',description:'Contexto da transformação',image:'Imagem complementar (URL)',action:'Link complementar (URL)',intro:'Apresente o contexto da comparação'},
  'healed-work':{title:'Identificação do trabalho cicatrizado',description:'Contexto do resultado após a cicatrização',image:'Imagem complementar (URL)',action:'Link para mais informações (URL)',intro:'Mostre resultados cicatrizados com transparência sobre o tempo'},
  'guest-spots':{title:'Cidade / participação',description:'Informações sobre datas e disponibilidade',image:'Imagem do estúdio ou cidade (URL)',action:'Link de agendamento (URL)',intro:'Divulgue próximas datas, cidades e estúdios anfitriões'},
  'studio-team':{title:'Nome do artista / integrante',description:'Apresentação e estilo de trabalho',image:'Retrato do artista (URL)',action:'Portfólio ou contato do artista (URL)',intro:'Apresente as pessoas e especialidades que fazem parte do estúdio'},
}



const FIELD_GROUPS = [
  {id:'composition',title:'Composição',description:'Defina a estrutura visual e o ritmo de leitura do portfólio.'},
  {id:'typography',title:'Tipografia',description:'Monte a personalidade do portfólio combinando títulos, textos e navegação.'},
  {id:'content',title:'Conteúdo e seções',description:'Escolha quais partes da apresentação ficam visíveis para o visitante.'},
  {id:'experience',title:'Experiência do visitante',description:'Defina como o portfólio será apresentado na primeira visita.'},
]
const COLOR_FIELDS = [
  ['color_background','Fundo','Plano de fundo geral'],['color_surface','Superfícies','Cartões e áreas elevadas'],
  ['color_text','Texto principal','Títulos e informações principais'],['color_muted','Texto secundário','Legendas e informações auxiliares'],
  ['color_accent','Destaque','Links e elementos ativos'],
]
const PALETTES = [
{"name":"Atlas","darkColors":["#101f32","#203851","#f1f7ff","#b9cce0","#78deee"],"lightColors":["#eaf7fb","#ffffff","#122d43","#48667a","#00677f"]},
{"name":"Console","darkColors":["#101018","#222139","#f7f4ff","#c4bddb","#b9a4ff"],"lightColors":["#f4efff","#ffffff","#221b36","#5f5277","#5b35a2"]},
{"name":"Mercado","darkColors":["#2c160d","#472719","#fff1d7","#e5bc9a","#ffd36a"],"lightColors":["#fff3cb","#fffbed","#38210e","#78543b","#a6400c"]},
{"name":"Órbita","darkColors":["#1b1232","#30204a","#fcf4ff","#d5bce8","#e4a4ff"],"lightColors":["#f9edff","#ffffff","#331c48","#725080","#8436a3"]},
{"name":"Planta","darkColors":["#092b39","#153e4d","#ecfbff","#accdd6","#90ebd4"],"lightColors":["#e9faf6","#ffffff","#153a37","#4b6f68","#006c58"]},
{"name":"Palco","darkColors":["#30132d","#4b2247","#fff0fc","#e8b8db","#ff9cd5"],"lightColors":["#fff0f8","#ffffff","#421d39","#79546f","#aa216b"]},
  {name:'Azul profundo',darkColors:['#061522','#0b2943','#eff7ff','#a9bdcc','#93c8f2'],lightColors:['#edf4f8','#ffffff','#1b2b36','#617482','#3c7196']},
  {name:'Oliva e papel',darkColors:['#171912','#292d20','#f1efdf','#b9b99f','#c5cf91'],lightColors:['#f4f3e9','#ffffff','#292d20','#777866','#657c62']},
  {name:'Terracota',darkColors:['#211815','#382720','#fff0e5','#cdb8aa','#d98d68'],lightColors:['#fbf1eb','#fffaf7','#382720','#806f67','#ad6246']},
  {name:'Galeria clara',darkColors:['#1e2420','#303b34','#f4f2e9','#b7c0b5','#9db58a'],lightColors:['#f5f2eb','#ffffff','#24231f','#77746c','#657c62']},
]
const PREVIEW_DEVICES = { desktop: { label:'Desktop', width:1440, height:900 }, tablet: { label:'Tablet', width:768, height:1024 }, mobile: { label:'Celular', width:390, height:844 } }

function buildPresetSettings(base,preset,goals=[]){
  // A escolha de um modelo substitui toda a configuração visual anterior.
  // Conteúdo autoral (páginas e seções já criadas) permanece intacto.
  const next={
    ...DEFAULTS,
    ...preset.settings,
    custom_sections:base.custom_sections||[],
    ...(base.home_seo?{home_seo:base.home_seo}:{}),
    page_schema:base.page_schema?(mergeRecipe(base.page_schema,preset)??buildPresetPageSchema(preset)):adaptInitialTemplate(buildPresetPageSchema(preset),goals),
    home_seo:base.home_seo||{},
    gallery_view_count:preset.settings.gallery_view_count==='2'?'2':'1',
    ...(preset.settings.gallery_view_count==='2'?{gallery_secondary_mode:preset.settings.gallery_secondary_mode||'lista'}:{}),
  }
  if(!GALLERY_VIEW_OPTIONS.some(([value])=>value===next.gallery_secondary_mode)||next.gallery_secondary_mode===next.presentation_mode){
    next.gallery_secondary_mode=next.presentation_mode==='lista'?'grade':'lista'
  }
  return next
}

function normalizeLayoutSettings(raw={}) {
  const next={...DEFAULTS,...raw}
  // Explicit null clears a previous composed-page preview instead of retaining its schema.
  next.page_schema=raw.page_schema??null
  next.gallery_view_count=next.gallery_view_count==='2'?'2':'1'
  if(!GALLERY_VIEW_OPTIONS.some(([value])=>value===next.gallery_secondary_mode)||next.gallery_secondary_mode===next.presentation_mode){
    next.gallery_secondary_mode=GALLERY_VIEW_OPTIONS.find(([value])=>value!==next.presentation_mode)?.[0]||'carousel'
  }
  next.custom_sections=(Array.isArray(next.custom_sections)?next.custom_sections:[]).map(section=>({
    ...section,
    design:{
      layout:section.design?.layout||SECTION_DESIGNS[section.type]?.[0]?.[0]||'cards',
      columns:section.design?.columns||'2',
      image_ratio:section.design?.image_ratio||'landscape',
      density:section.design?.density||'comfortable',
    },
  }))
  return next
}
function readCookie(name){const prefix=name+'=';const item=document.cookie.split('; ').find(cookie=>cookie.startsWith(prefix));return item?decodeURIComponent(item.slice(prefix.length)):''}
function luminance(hex){const channels=hex.replace('#','').match(/.{2}/g).map(value=>parseInt(value,16)/255).map(value=>value<=.04045?value/12.92:((value+.055)/1.055)**2.4);return channels[0]*.2126+channels[1]*.7152+channels[2]*.0722}
function contrastRatio(a,b){const values=[luminance(a),luminance(b)].sort((x,y)=>y-x);return(values[0]+.05)/(values[1]+.05)}
function blendColor(from,to,amount){const a=from.match(/[0-9a-f]{2}/gi).map(value=>parseInt(value,16));const b=to.match(/[0-9a-f]{2}/gi).map(value=>parseInt(value,16));return '#'+a.map((value,index)=>Math.round(value+(b[index]-value)*amount).toString(16).padStart(2,'0')).join('')}
function accessibleColor(foreground,background,minimum=4.5){
  if(contrastRatio(foreground,background)>=minimum)return foreground
  const target=contrastRatio('#000000',background)>=contrastRatio('#ffffff',background)?'#000000':'#ffffff'
  let low=0,high=1
  for(let step=0;step<22;step++){const middle=(low+high)/2;if(contrastRatio(blendColor(foreground,target,middle),background)>=minimum)high=middle;else low=middle}
  return blendColor(foreground,target,high)
}

export function CmsLayoutManager({initialWorkspace='models'}){
  const {site,endpoint,previewEndpoint,previewSuffix}=useCmsSite()
  const [activeWorkspace,setActiveWorkspace]=useState(initialWorkspace)
  const [previewPageId,setPreviewPageId]=useState(null)
  const [modelFamily,setModelFamily]=useState('all')
  const [goal,setGoal]=useState('all')
  const [modelSearch,setModelSearch]=useState('')
  const [favorites,setFavorites]=useCmsPreference('favorite-models',[])
  const [onlyFavorites,setOnlyFavorites]=useState(false)
  const favoriteIds=Array.isArray(favorites)?favorites:[]
  const toggleFavorite=id=>setFavorites(current=>{const values=Array.isArray(current)?current:[];return values.includes(id)?values.filter(value=>value!==id):[...values,id]})
  const [history,dispatchHistory]=useReducer(draftHistory,{present:DEFAULTS,past:[],future:[]})
  const settings=history.present,setSettings=value=>dispatchHistory({type:'edit',value})
  const [saved,setSaved]=useState(DEFAULTS),[canChange,setCanChange]=useState(false)
  const [loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('')
  const [previewOpen,setPreviewOpen]=useState(false)
  const [visualEditing,setVisualEditing]=useState(true)
  const [showPublished,setShowPublished]=useState(false)
  const [presentationError,setPresentationError]=useState('')
  const present=async()=>{setPresentationError('');try{const frame=inlinePreviewIframeRef.current;if(!frame?.requestFullscreen)throw Error('unsupported');setVisualEditing(false);await frame.requestFullscreen()}catch{setPresentationError('Tela cheia indisponível neste navegador. Você ainda pode abrir o site publicado em outra aba.')}}
  const [focusMode,setFocusMode]=useState(true)
  const [focusSidebarOpen,setFocusSidebarOpen]=useState(()=>Boolean(site&&initialWorkspace==='content'))
  const [mobileToolsOpen,setMobileToolsOpen]=useState(false)
  const [canvasControlsOpen,setCanvasControlsOpen]=useState(()=>{
    try{return !window.matchMedia('(max-width:900px)').matches}catch{return true}
  })
  const [sectionLibraryOpen,setSectionLibraryOpen]=useState(false)
  const [previewOptionsOpen,setPreviewOptionsOpen]=useState(false)
  const [onboardingOpen,setOnboardingOpen]=useState(false),[onboardingStep,setOnboardingStep]=useState(0),[onboardingFamily,setOnboardingFamily]=useState([]),[onboardingGoal,setOnboardingGoal]=useState([])
  const [onboardingPath,setOnboardingPath]=useState('template'),[starterTypes,setStarterTypes]=useState([])
  const [guidedModels,setGuidedModels]=useState(false),[guideOpen,setGuideOpen]=useState(true),[realModelPreview,setRealModelPreview]=useState(null)
  const [hintProgress,setHintProgress]=useCmsPreference('editor-hints-v2',0)
  const hintIndex=Number.isInteger(hintProgress)?Math.max(0,Math.min(EDITOR_HINTS.length,hintProgress)):0
  const dismissHints=()=>{setGuideOpen(false);setHintProgress(EDITOR_HINTS.length)}
  const restartHints=()=>{setHintProgress(0);setGuideOpen(true);setFocusSidebarOpen(false);setPreviewOptionsOpen(false)}
  const [modelDemoDevice,setModelDemoDevice]=useState('desktop')
  const [demoHintSeen,setDemoHintSeen]=useCmsPreference('model-demo-navigation-hint-v1',false)
  const [demoHintOpen,setDemoHintOpen]=useState(false)
  const openModelDemo=id=>{setModelDemoDevice('desktop');setRealModelPreview(id);setDemoHintOpen(demoHintSeen!==true)}
  const dismissDemoHint=()=>{setDemoHintOpen(false);setDemoHintSeen(true)}
  const modelDemoDialogRef=useRef(null),modelDemoFrameRef=useRef(null)
  const demoPreset=LAYOUT_PRESETS.find(model=>model.id===realModelPreview)||null
  useEffect(()=>{const dialog=modelDemoDialogRef.current;if(demoPreset&&dialog&&!dialog.open)dialog.showModal();else if(!demoPreset&&dialog?.open)dialog.close()},[demoPreset])
  const [emptySiteEligible,setEmptySiteEligible]=useState(false)
  const [onboardingTest,setOnboardingTest]=useState(false),onboardingSnapshot=useRef(null)
  const onboardingChecked=useRef(false),onboardingDialogRef=useRef(null)
  useEffect(()=>{const dialog=onboardingDialogRef.current;if(onboardingOpen&&dialog&&!dialog.open)dialog.showModal();else if(!onboardingOpen&&dialog?.open)dialog.close()},[onboardingOpen])
  const [imageTarget,setImageTarget]=useState(null)
  const focusExitRef=useRef(null)
  const focusDialogRef=useRef(null)
  const focusReturnRef=useRef(null)
  const focusWorkspaceRef=useRef(null)
  const [previewingPresetId,setPreviewingPresetId]=useState(null)
  const [commandOpen,setCommandOpen]=useState(false),[commandQuery,setCommandQuery]=useState('')
  const [isComparingPreset,setIsComparingPreset]=useState(false)
  const [contentMode,setContentMode]=useState('real')
  useEffect(()=>{if(showPublished||!visualEditing||!canChange||saving||contentMode==='example')setImageTarget(null)},[showPublished,visualEditing,canChange,saving,contentMode])
  const [expandedFields,setExpandedFields]=useState({})
  const [identityTab,setIdentityTab]=useState('palette')
  const [sidebarFaded,setSidebarFaded]=useState(false)
  const [seenWorkspaceHints,setSeenWorkspaceHints]=useCmsPreference('workspace-hints-v1',{})
  const [workspaceHint,setWorkspaceHint]=useState(null)
  const showWorkspaceHint=(id,force=false)=>{if(!WORKSPACE_HINTS[id]||(!force&&seenWorkspaceHints?.[id]))return;setWorkspaceHint({id,index:0});setSeenWorkspaceHints(current=>({...current,[id]:true}));setGuideOpen(false)}
  const currentWorkspaceHint=workspaceHint?.id===activeWorkspace?WORKSPACE_HINTS[activeWorkspace]?.[workspaceHint.index]:null
  useEffect(()=>{setSidebarFaded(false)},[activeWorkspace,focusSidebarOpen,focusMode])
  const [advancedModels,setAdvancedModels]=useState(false)
  const presetExperimentRef=useRef(null)
  const presetSectionRef=useRef(null)
  const postPresetMenuRef=useRef(null)
  const inlinePreviewSectionRef=useRef(null)
  const [previewMaximized,setPreviewMaximized]=useState(false)
  const [previewPosition,setPreviewPosition]=useState({x:24,y:108})
  const [previewSize,setPreviewSize]=useState({width:820,height:720})
  const previewDragRef=useRef(null)
  const previewResizeRef=useRef(null)
  const inlinePreviewIframeRef=useRef(null)
  const inlinePreviewViewportRef=useRef(null)
  const [previewDevice,setPreviewDevice]=useState(()=>window.matchMedia('(max-width: 900px)').matches?'mobile':'desktop')
  const [previewCanvasBackground,setPreviewCanvasBackground]=useState(DEFAULTS.dark_color_background)
  const [previewFocus,setPreviewFocus]=useState('page')
  const [previewSecondary,setPreviewSecondary]=useState(false)
  const previewMode=previewSecondary&&settings.gallery_view_count==='2'?settings.gallery_secondary_mode:settings.presentation_mode
  const columnGalleryMode=COLUMN_GALLERY_MODES.has(previewMode)?previewMode:COLUMN_GALLERY_MODES.has(settings.presentation_mode)?settings.presentation_mode:settings.gallery_view_count==='2'&&COLUMN_GALLERY_MODES.has(settings.gallery_secondary_mode)?settings.gallery_secondary_mode:null
  const hasColumnControl=Boolean(columnGalleryMode)
  const [editingTheme,setEditingTheme]=useState('dark')
  const [previewContainerSize,setPreviewContainerSize]=useState({width:0,height:0})
  const [previewDocumentHeight,setPreviewDocumentHeight]=useState(PREVIEW_DEVICES.desktop.height)
  const previewDocumentObserversRef=useRef(new Map())
  const [inlinePreviewSize,setInlinePreviewSize]=useState({width:0,height:0})
  const [hoverPreviewMounted,setHoverPreviewMounted]=useState(false)
  const [hoverPreviewWarm,setHoverPreviewWarm]=useState(false)
  const [inlinePreviewLoaded,setInlinePreviewLoaded]=useState(false)
  const [hoveredOption,setHoveredOption]=useState(null)
  const [lastHoveredOption,setLastHoveredOption]=useState(null)
  const hoverCloseTimerRef=useRef(null)
  const hoverReferenceRef=useRef(null)
  const hoverPreviewIframeRef=useRef(null)
  const hoverDeliveryRef=useRef(null)
  const hoverComparisonIdRef=useRef(0)
  const [hoverComparisonPhase,setHoverComparisonPhase]=useState('loading')
  // O hover simula o viewport do dispositivo atual; a escala afeta apenas a moldura,
  // nunca o viewport CSS do site dentro do iframe.
  const hoverDevice=PREVIEW_DEVICES[previewDevice]
  const hoverModalWidth=Math.min(600,Math.max(220,window.innerWidth-32))
  const hoverPreviewScale=Math.min(1,Math.max(.2,(hoverModalWidth-24)/hoverDevice.width))
  const hoverStageWidth=hoverDevice.width*hoverPreviewScale
  const hoverStageHeight=hoverDevice.height*hoverPreviewScale
  const hoverFloating=useFloating({
    open:hoverPreviewMounted,
    onOpenChange:setHoverPreviewMounted,
    placement:'right-start',
    strategy:'fixed',
    middleware:[
      offset(12),
      flip({padding:16,fallbackPlacements:['left-start','bottom-start','top-start']}),
      shift({padding:16,crossAxis:true}),
      size({padding:16,apply({availableWidth,availableHeight,elements}){
        Object.assign(elements.floating.style,{maxWidth:`${Math.max(220,availableWidth)}px`,maxHeight:`${Math.max(180,availableHeight)}px`})
      }})
    ],
    whileElementsMounted:autoUpdate
  })
  const ignoreWorkspaceScrollRef=useRef(false)
  const selectingOptionRef=useRef(false)
  const previewViewportRef=useRef(null)
  const previewIframeRef=useRef(null)
  const previewWidth=PREVIEW_DEVICES[previewDevice].width
  const previewHeight=PREVIEW_DEVICES[previewDevice].height
  // A escala é limitada pela largura disponível; a altura permanece rolável.
  const previewScale=previewContainerSize.width>0?Math.min(1,previewContainerSize.width/previewWidth):1
  const previewStageWidth=previewWidth*previewScale
  const previewStageHeight=previewDocumentHeight*previewScale
  // Mantém o viewport lógico do dispositivo e reduz a página inteira pela largura disponível.
  const adaptiveDesktop=focusMode&&previewDevice==='desktop'
  const inlineLogicalWidth=adaptiveDesktop&&inlinePreviewSize.width>0?Math.max(1,Math.floor(inlinePreviewSize.width)):previewWidth
  const inlineWidthScale=inlinePreviewSize.width>0?Math.min(1,inlinePreviewSize.width/inlineLogicalWidth):1
  const inlinePreviewScale=adaptiveDesktop?1:focusMode&&inlinePreviewSize.height>0?Math.min(inlineWidthScale,inlinePreviewSize.height/previewHeight):inlineWidthScale
  const inlineLogicalHeight=adaptiveDesktop&&inlinePreviewSize.height>0?Math.max(1,Math.floor(inlinePreviewSize.height)):previewHeight
  const inlinePreviewStageWidth=inlineLogicalWidth*inlinePreviewScale
  const inlinePreviewStageHeight=inlineLogicalHeight*inlinePreviewScale
  const startPreviewDrag=event=>{
    if(event.button!==0||event.target.closest('button'))return
    const rect=event.currentTarget.closest('.cms-layout-preview-panel').getBoundingClientRect()
    previewDragRef.current={pointerId:event.pointerId,offsetX:event.clientX-rect.left,offsetY:event.clientY-rect.top}
    event.currentTarget.setPointerCapture?.(event.pointerId)
  }
  const movePreviewDrag=event=>{
    const drag=previewDragRef.current
    if(!drag||drag.pointerId!==event.pointerId||previewMaximized)return
    const width=event.currentTarget.closest('.cms-layout-preview-panel').offsetWidth
    const height=event.currentTarget.closest('.cms-layout-preview-panel').offsetHeight
    setPreviewPosition({x:Math.max(8,Math.min(window.innerWidth-width-8,event.clientX-drag.offsetX)),y:Math.max(8,Math.min(window.innerHeight-height-8,event.clientY-drag.offsetY))})
  }
  const stopPreviewDrag=event=>{if(previewDragRef.current?.pointerId===event.pointerId)previewDragRef.current=null}
  const startPreviewResize=event=>{
    if(event.button!==0)return
    event.preventDefault()
    previewResizeRef.current={pointerId:event.pointerId,startX:event.clientX,startY:event.clientY,width:previewSize.width,height:previewSize.height}
    event.currentTarget.setPointerCapture?.(event.pointerId)
  }
  const movePreviewResize=event=>{
    const start=previewResizeRef.current
    if(!start||start.pointerId!==event.pointerId)return
    setPreviewSize({
      width:Math.max(320,Math.min(window.innerWidth-previewPosition.x-8,start.width+event.clientX-start.startX)),
      height:Math.max(360,Math.min(window.innerHeight-previewPosition.y-8,start.height+event.clientY-start.startY))
    })
  }
  const stopPreviewResize=event=>{if(previewResizeRef.current?.pointerId===event.pointerId)previewResizeRef.current=null}
  // Mantém a janela e seu puxador dentro do viewport, inclusive na abertura e após resize.
  useLayoutEffect(()=>{
    if(!previewOpen||previewMaximized)return
    const clampPreviewPosition=()=>{
      const maxWidth=Math.min(previewSize.width,window.innerWidth-16)
      const maxHeight=Math.min(previewSize.height,window.innerHeight-16)
      setPreviewPosition(current=>{
        const next={
          x:Math.max(8,Math.min(current.x,window.innerWidth-maxWidth-8)),
          y:Math.max(8,Math.min(current.y,window.innerHeight-maxHeight-8)),
        }
        return next.x===current.x&&next.y===current.y?current:next
      })
    }
    clampPreviewPosition()
    window.addEventListener('resize',clampPreviewPosition)
    return()=>window.removeEventListener('resize',clampPreviewPosition)
  },[previewOpen,previewMaximized,previewPosition.x,previewPosition.y,previewSize.width,previewSize.height])

  const observePreviewDocument=frame=>{
    if(!frame?.contentDocument||frame===inlinePreviewIframeRef.current)return
    const doc=frame.contentDocument
    const update=()=>{
      const footer=doc.querySelector('.rodape, footer')
      const shell=doc.querySelector('.site-shell')
      const footerBottom=footer
        ? Math.ceil(footer.getBoundingClientRect().bottom+(doc.defaultView?.scrollY||0))
        : 0
      const shellBottom=shell
        ? Math.ceil(shell.getBoundingClientRect().bottom+(doc.defaultView?.scrollY||0))
        : 0
      // Prefer the actual end of portfolio content. Root/body offsetHeight can
      // include min-height and leave a large empty tail after the contact section.
      const contentBottom=footerBottom||shellBottom
      const height=Math.ceil(contentBottom>0
        ? contentBottom+12
        : Math.max(doc.documentElement?.scrollHeight||0,doc.body?.scrollHeight||0,PREVIEW_DEVICES[previewDevice]?.height||0)
      )
      if(height>0){
        setPreviewDocumentHeight(current=>current===height?current:height)
      }
    }
    const previous=previewDocumentObserversRef.current.get(frame)
    previous?.resize?.disconnect()
    previous?.mutation?.disconnect()
    update()
    if(typeof ResizeObserver!=='undefined'){
      const resize=new ResizeObserver(update)
      if(doc.documentElement)resize.observe(doc.documentElement)
      if(doc.body)resize.observe(doc.body)
      const mutation=typeof MutationObserver!=='undefined'?new MutationObserver(update):null
      if(mutation&&doc.body)mutation.observe(doc.body,{childList:true,subtree:true,attributes:true,characterData:true})
      previewDocumentObserversRef.current.set(frame,{resize,mutation})
    }
  }
  const handlePreviewFrameLoad=event=>{
    if(!restorePreviewRoute(event.currentTarget))return
    observePreviewDocument(event.currentTarget)
    // Assim como a prévia inferior, a janela flutuante recebe o estado atual
    // também no load; não depende apenas de um handshake que pode ter ocorrido
    // antes de o listener do portfólio estar pronto.
    sendPreviewUpdate(event.currentTarget.contentWindow,inlinePreviewPayloadRef.current)
  }
  useEffect(()=>{setPreviewDocumentHeight(previewHeight)},[previewDevice])
  useEffect(()=>()=>{previewDocumentObserversRef.current.forEach(observers=>{observers.resize?.disconnect();observers.mutation?.disconnect()});previewDocumentObserversRef.current.clear()},[])
  useLayoutEffect(()=>{
    const element=previewViewportRef.current
    if(!element)return
    const update=()=>setPreviewContainerSize({width:element.clientWidth,height:element.clientHeight})
    update()
    if(typeof ResizeObserver==='undefined'){window.addEventListener('resize',update);return()=>window.removeEventListener('resize',update)}
    const observer=new ResizeObserver(update)
    observer.observe(element)
    return()=>observer.disconnect()
  },[previewOpen])
  useLayoutEffect(()=>{
    const element=inlinePreviewViewportRef.current
    if(!element)return
    const update=()=>setInlinePreviewSize({width:element.clientWidth,height:element.clientHeight})
    update()
    if(typeof ResizeObserver==='undefined'){window.addEventListener('resize',update);return()=>window.removeEventListener('resize',update)}
    const observer=new ResizeObserver(update)
    observer.observe(element)
    return()=>observer.disconnect()
  },[loading,focusMode,focusSidebarOpen])
  useEffect(()=>{
    let active=true
    fetch(endpoint('layout/'),{credentials:'same-origin',headers:{Accept:'application/json'},cache:'no-store'})
      .then(async response=>{const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(response.status===403?'Sua conta não tem permissão para acessar o layout.':'Não foi possível carregar as opções de layout.');return data})
      .then(data=>{if(!active)return;const next=normalizeLayoutSettings(data.settings||{});dispatchHistory({type:'reset',value:next});setSaved(next);setEditingTheme(next.default_theme==='claro'?'light':'dark');setPreviewingPresetId(next.page_schema?.recipe||null);setPreviewSecondary(false);setCanChange(Boolean(data.permissions?.canChange))})
      .catch(err=>{if(active)setError(err.message)}).finally(()=>{if(active)setLoading(false)})
    return()=>{active=false}
  },[])
  const hasChanges=JSON.stringify(settings)!==JSON.stringify(saved)
  useEffect(()=>{
    if(loading||!canChange||saved.page_schema||hasChanges||onboardingChecked.current)return
    const controller=new AbortController()
    fetch(previewEndpoint,{credentials:'same-origin',cache:'no-store',signal:controller.signal}).then(r=>r.ok?r.json():null).then(data=>{
      if(!data||controller.signal.aborted)return
      onboardingChecked.current=true
      if(!Object.hasOwn(data,'sobre')||!['categorias','referencias','frames','redes'].every(key=>Array.isArray(data[key])&&!data[key].length)||data.layout?.page_schema||data.marca)return
      const profile=data.sobre
      if(profile&&Object.values(profile).some(value=>typeof value==='string'&&value.trim()))return
      const defaults=normalizeLayoutSettings({})
      if(Object.keys(defaults).some(key=>JSON.stringify(saved[key])!==JSON.stringify(defaults[key])))return
      setEmptySiteEligible(true);setOnboardingStep(0);setOnboardingOpen(focusMode&&(!site||initialWorkspace==='models'));setGuideOpen(focusMode)
    }).catch(()=>{})
    return()=>controller.abort()
  },[loading,canChange,saved,hasChanges,focusMode,previewEndpoint,initialWorkspace,site])
  useCmsDraftGuard(onboardingTest?JSON.stringify(onboardingSnapshot.current?.history?.present)!==JSON.stringify(saved):hasChanges,saving)
  useEffect(()=>{setShowPublished(false)},[settings])
  const previewPages=(showPublished?saved:settings).page_schema?.pages||[]
  const selectedPreviewPage=previewPages.find(page=>page.id===previewPageId)||previewPages.find(page=>page.slug==='inicio')||previewPages[0]
  const previewUrl='/?layout_preview=1&layout_preview_live=1'+previewSuffix+(selectedPreviewPage?'&layout_preview_page='+encodeURIComponent(selectedPreviewPage.id):'')
  useEffect(()=>{if(previewPageId&&!previewPages.some(page=>page.id===previewPageId))setPreviewPageId(null)},[previewPageId,previewPages])
  const buildHoverPreviewState=(option)=>{
    if(!option)return {settings,focus:previewFocus,previewMode,animatePreview:false}
    const nextSettings={...settings,...(['palette','section-design'].includes(option.name)?{}:{[option.name]:option.value}),...(option.patch||{})}
    if(['presentation_mode','gallery_secondary_mode','gallery_view_count'].includes(option.name)&&nextSettings.page_schema?.engine==='modular')nextSettings.page_schema=inheritGalleryModes(nextSettings.page_schema)
    const nextMode=option.name==='gallery_columns'?(columnGalleryMode||previewMode):['presentation_mode','default_gallery_view','gallery_secondary_mode'].includes(option.name)?option.value:option.name==='gallery_view_count'&&option.value==='1'?nextSettings.presentation_mode:previewMode
    const focus=['gallery_columns','presentation_mode','gallery_view_count','gallery_secondary_mode','content_width','content_position','page_gutter','artwork_ratio','artwork_fit','artwork_scale','artwork_gap','caption_style','section_spacing','heading_font'].includes(option.name)?'gallery':['hero_alignment','hero_size','heading_scale'].includes(option.name)?'hero':['show_bio','show_bio_image','body_font','body_scale'].includes(option.name)?'bio':option.name==='show_references'?'references':option.name==='show_contact'?'contact':['navigation_mode','navigation_font'].includes(option.name)?'navigation':'page'
    return {settings:nextSettings,focus:option.sectionId?'section':focus,focusSectionId:option.sectionId,previewMode:nextMode,previewTheme:(editingTheme==='light'?'claro':'escuro'),previewPresetId:previewingPresetId,previewContentMode:contentMode,previewDemo:contentMode==='example',previewIsolated:onboardingTest,animatePreview:true}
  }
  const hoverBeforeLabel=hoveredOption
    ?(FIELDS.find(field=>field.name===hoveredOption.name)?.options.find(([value])=>value===settings[hoveredOption.name])?.[1]
      ||(hoveredOption.name==='palette'?(PALETTES.find(palette=>palette.darkColors.every((value,index)=>settings[['dark_color_background','dark_color_surface','dark_color_text','dark_color_muted','dark_color_accent'][index]]===value)&&palette.lightColors.every((value,index)=>settings[['light_color_background','light_color_surface','light_color_text','light_color_muted','light_color_accent'][index]]===value))?.name||'Paleta atual'):String(settings[hoveredOption.name]??'Configuração atual')))
    :'Configuração atual'
  const sendPreviewUpdate=(target,override)=>{
    const payload=override||{settings,focus:previewFocus,previewMode,animatePreview:false}
    // O rascunho é comum aos previews; exemplos são exclusivos da visualização.
    target?.postMessage({type:'cms-layout-preview:update',...payload,visualEditing:payload.visualEditing===true&&target===inlinePreviewIframeRef.current?.contentWindow,visualFocus:payload.visualFocus===true&&target===inlinePreviewIframeRef.current?.contentWindow,revision:payload.revision??previewRevisionRef.current,previewDemo:payload.previewDemo===true},window.location.origin)
  }
  const previewingPreset=LAYOUT_PRESETS.find(preset=>preset.id===previewingPresetId)||null
  const filteredModels=LAYOUT_PRESETS.filter(model=>(!onlyFavorites||favoriteIds.includes(model.id))&&recommendModel(model,goal)&&(modelFamily==='all'||(model.family||'creative')===modelFamily)&&[model.title,model.kind,model.description].join(' ').toLowerCase().includes(modelSearch.trim().toLowerCase()))
  const rankedModels=LAYOUT_PRESETS.map(model=>({model,score:(onboardingFamily.includes(model.family||'creative')?4:0)+onboardingGoal.filter(id=>recommendModel(model,id)).length})).filter(item=>item.score>0).sort((a,b)=>b.score-a.score)
  const recommendedModels=rankedModels.length?rankedModels.filter(item=>!onboardingFamily.length||onboardingFamily.includes(item.model.family||'creative')).map(item=>item.model):LAYOUT_PRESETS
  const suggestedTypes=starterSuggestions(onboardingFamily,onboardingGoal)
  const [showAllStarter,setShowAllStarter]=useState(false),[starterSearch,setStarterSearch]=useState('')
  const starterDrag=useRef(null)
  const starterCatalog=[...new Set([...suggestedTypes,...Object.keys(VISUAL_SECTION_TYPES).filter(type=>type!=='custom')])]
  const shownStarterTypes=(showAllStarter||starterSearch.trim()?starterCatalog:[...new Set([...suggestedTypes,...starterTypes])]).filter(type=>[VISUAL_SECTION_TYPES[type],STARTER_DETAILS[type],SITE_BLOCKS[type]?.description].join(' ').toLocaleLowerCase().includes(starterSearch.trim().toLocaleLowerCase()))
  const moveStarter=(type,direction)=>setStarterTypes(current=>{const from=current.indexOf(type),to=from+direction;if(from<0||to<0||to>=current.length)return current;const next=[...current];next.splice(to,0,next.splice(from,1)[0]);return next})
  const dropStarter=target=>{const fromType=starterDrag.current;starterDrag.current=null;if(!fromType||fromType===target)return;setStarterTypes(current=>{const from=current.indexOf(fromType),to=current.indexOf(target);if(from<0||to<0)return current;const next=[...current];next.splice(to,0,next.splice(from,1)[0]);return next})}
  const visibleModels=guidedModels&&!onlyFavorites&&!modelSearch.trim()?recommendedModels.length?recommendedModels:rankedModels.map(item=>item.model):filteredModels
  const stepDemo=direction=>{dismissDemoHint();const models=visibleModels.length?visibleModels:LAYOUT_PRESETS;const index=models.findIndex(model=>model.id===realModelPreview);setRealModelPreview(models[(Math.max(0,index)+direction+models.length)%models.length].id)}
  const startBlankSite=(types=[])=>{if(!canChange||saving||(!onboardingSnapshot.current&&(!emptySiteEligible||saved.page_schema||settings.page_schema||hasChanges))||settings.page_schema)return;setSettings(current=>({...current,page_schema:{version:1,engine:'modular',pages:[{id:'inicio',slug:'inicio',title:'Início',published:true,sections:types.filter(type=>Object.hasOwn(VISUAL_SECTION_TYPES,type)&&type!=='custom').map(type=>({id:'starter-'+type,type,settings:SITE_BLOCKS[type]?{title:SITE_BLOCKS[type].title,layout:SITE_BLOCKS[type].layout}:type==='hero'?{show_description:true}:type==='contact'?{title:'Contato',...(onboardingGoal.includes('booking')?{layout:'booking'}:{})}:{} }))}]}}));setOnboardingOpen(false);setFocusSidebarOpen(false);setShowPublished(false);setVisualEditing(true);setContentMode(types.length?'fill':'real');setPreviewingPresetId(null);setIsComparingPreset(false);setGuideOpen(true);setNotice(types.length?'Seções escolhidas adicionadas ao rascunho. Personalize o conteúdo na prévia.':'Seu site em branco está pronto para receber a primeira seção. Nada foi publicado.')} 
  const beginOnboardingTest=()=>{
    if(!canChange||saving||onboardingSnapshot.current)return
    onboardingSnapshot.current={history,previewingPresetId,contentMode,previewSecondary,editingTheme,activeWorkspace,focusSidebarOpen,showPublished,visualEditing,isComparingPreset,experiment:presetExperimentRef.current}
    setOnboardingTest(true);dispatchHistory({type:'reset',value:normalizeLayoutSettings({})});presetExperimentRef.current=null;setPreviewingPresetId(null);setIsComparingPreset(false);setPreviewSecondary(false);setEditingTheme('dark');setContentMode('real');setShowPublished(false);setVisualEditing(true);setFocusMode(true);setFocusSidebarOpen(false);setPreviewOptionsOpen(false);setOnboardingFamily([]);setOnboardingGoal([]);setOnboardingPath('template');setStarterTypes([]);setShowAllStarter(false);setStarterSearch('');setOnboardingStep(0);setOnboardingOpen(true);closeOptionPreview();setNotice('Modo de teste do primeiro acesso. Nenhuma alteração pode ser publicada.')
  }
  const endOnboardingTest=()=>{
    const snapshot=onboardingSnapshot.current
    if(!snapshot)return
    onboardingSnapshot.current=null;setOnboardingTest(false);dispatchHistory({type:'restore-session',value:snapshot.history});presetExperimentRef.current=snapshot.experiment;setPreviewingPresetId(snapshot.previewingPresetId);setContentMode(snapshot.contentMode);setPreviewSecondary(snapshot.previewSecondary);setEditingTheme(snapshot.editingTheme);setActiveWorkspace(snapshot.activeWorkspace);setFocusSidebarOpen(snapshot.focusSidebarOpen);setShowPublished(snapshot.showPublished);setVisualEditing(snapshot.visualEditing);setIsComparingPreset(snapshot.isComparingPreset);setOnboardingOpen(false);setRealModelPreview(null);setImageTarget(null);setError('');setNotice('Teste encerrado. Seu rascunho original foi recuperado.');closeOptionPreview()
  }
  const reopenOnboarding=()=>{if(onboardingSnapshot.current){setOnboardingStep(0);setOnboardingFamily([]);setOnboardingGoal([]);setOnboardingPath('template');setStarterTypes([]);setShowAllStarter(false);setStarterSearch('');dispatchHistory({type:'reset',value:normalizeLayoutSettings({})});setPreviewingPresetId(null);setIsComparingPreset(false);presetExperimentRef.current=null;setFocusSidebarOpen(false);setOnboardingOpen(true);return}beginOnboardingTest()}
  const canResumeOnboarding=emptySiteEligible&&canChange&&!saving&&!onboardingTest&&!hasChanges&&!settings.page_schema&&!saved.page_schema
  const resumeOnboarding=event=>{if(!canResumeOnboarding)return;if(!focusMode)enterFocus(event);setOnboardingOpen(true)}
  const openGuidedModels=()=>{setModelFamily('all');setGoal('all');setModelSearch('');setOnlyFavorites(false);setGuidedModels(true);setOnboardingOpen(false);setActiveWorkspace('models');setFocusSidebarOpen(true);setGuideOpen(true)}
  const addRecommendedSections=()=>{
    if(!previewingPreset?.order)return
    setSettings(current=>{const schema=current.page_schema||buildPresetPageSchema(previewingPreset);return {...current,page_schema:{...schema,pages:schema.pages.map((page,index)=>index!==0?page:{...page,sections:[...page.sections,...previewingPreset.order.filter(type=>SITE_BLOCKS[type]&&!page.sections.some(section=>section.type===type)).slice(0,Math.max(0,40-page.sections.length)).map(type=>({id:'section-'+crypto.randomUUID().replaceAll('-','').slice(0,24),type,settings:{title:SITE_BLOCKS[type].title,layout:SITE_BLOCKS[type].layout}}))]})}}})
  }
  const previewRevisionRef=useRef(0)
  const inlinePreviewPayloadRef=useRef(null)
  const inlinePreviewPayload=showPublished?{settings:saved,visualEditing:false,visualFocus:false,focus:'page',previewMode:saved.presentation_mode,previewTheme:saved.default_theme,previewPresetId:saved.page_schema?.recipe||null,previewContentMode:'real',previewDemo:false,animatePreview:false,snapshot:true}:{settings,visualEditing:visualEditing&&canChange,visualFocus:focusMode,focus:previewFocus,previewMode,previewTheme:(editingTheme==='light'?'claro':'escuro'),previewPresetId:previewingPresetId,previewContentMode:contentMode,previewDemo:contentMode==='example',previewIsolated:onboardingTest,animatePreview:false,snapshot:true}
  // Mantém o último payload efetivamente publicado, com revisão atribuída
  // somente após o commit do React (nunca durante uma renderização interrompida).
  const restorePreviewRoute=frame=>{
    try{
      const url=new URL(frame.contentWindow.location.href)
      if(url.protocol==='about:')return false
      if(url.origin===window.location.origin&&url.searchParams.has('layout_preview')&&(!site||url.searchParams.get('tenant_preview')===String(site.id)))return true
    }catch{/* A navigated external document cannot participate in the preview protocol. */}
    frame.src=previewUrl
    return false
  }
  // The iframe owns the catalog; parent-level controls cannot cover its footer.
  useEffect(()=>{
    const receiveCatalog=event=>{
      if(event.origin!==window.location.origin||event.source!==inlinePreviewIframeRef.current?.contentWindow||event.data?.type!=='cms-section-catalog:visibility'||typeof event.data.open!=='boolean')return
      setSectionLibraryOpen(event.data.open)
    }
    window.addEventListener('message',receiveCatalog)
    return()=>window.removeEventListener('message',receiveCatalog)
  },[])
  useEffect(()=>{if(!visualEditing||showPublished||!canChange)setSectionLibraryOpen(false)},[visualEditing,showPublished,canChange])
  const handleInlinePreviewFrameLoad=event=>{
    setSectionLibraryOpen(false)
    setInlinePreviewLoaded(true)
    if(restorePreviewRoute(event.currentTarget))sendPreviewUpdate(event.currentTarget.contentWindow,inlinePreviewPayloadRef.current)
  }
  // Aquece a moldura do hover depois que a prévia principal carregou. Sem isso,
  // o primeiro ajuste comparado precisa baixar e montar outra instância do site
  // antes de mostrar qualquer coisa. Depois de aquecida, a moldura permanece
  // montada (oculta) para que idas e voltas entre opções sejam instantâneas.
  useEffect(()=>{
    if(!inlinePreviewLoaded||loading||!canChange)return
    if(!window.matchMedia('(hover: hover) and (pointer: fine)').matches)return
    setHoverPreviewWarm(true)
  },[inlinePreviewLoaded,loading,canChange])
  const inlinePreviewTheme=inlinePreviewPayload.previewTheme||inlinePreviewPayload.settings.default_theme||'escuro'
  const inlinePreviewThemeBackground=inlinePreviewPayload.settings[`${inlinePreviewTheme==='claro'?'light':'dark'}_color_background`]||DEFAULTS.dark_color_background
  useEffect(()=>{setPreviewCanvasBackground(inlinePreviewThemeBackground)},[inlinePreviewThemeBackground,inlinePreviewTheme,previewingPresetId])
  useEffect(()=>{const receiveTheme=event=>{if(event.origin!==window.location.origin||event.data?.type!=='cms-layout-preview:theme'||event.source!==inlinePreviewIframeRef.current?.contentWindow||typeof event.data.background!=='string')return;setPreviewCanvasBackground(event.data.background)};window.addEventListener('message',receiveTheme);return()=>window.removeEventListener('message',receiveTheme)},[])
  const scrollToElement=(element)=>element?.scrollIntoView({behavior:'smooth',block:'start'})
  // Um modelo é a base do mesmo rascunho que alimenta todos os controles.
  // O conteúdo demonstrativo é uma escolha de visualização, não um segundo layout.
  const startPresetExperiment=preset=>{
    if(!presetExperimentRef.current)presetExperimentRef.current={settings,previewingPresetId,contentMode,previewSecondary,editingTheme}
    const changingModel=preset.id!==previewingPresetId||settings.page_schema?.recipe!==preset.id
    if(changingModel){
      setPreviewPageId(null)
      setSettings(current=>buildPresetSettings(current,preset,onboardingGoal))
      setPreviewSecondary(false)
      setEditingTheme(preset.settings.default_theme==='claro'?'light':'dark')
    }
    setPreviewingPresetId(preset.id)
    if(changingModel&&!settings.page_schema)setContentMode('fill')
    setIsComparingPreset(true)
    setPreviewFocus('page')
    closeOptionPreview()
    setNotice('Estrutura de “'+preset.title+'” aplicada ao rascunho. Seu conteúdo é preservado. Em novos sites, exemplos completam a prévia; não serão publicados.')
  }
  const previewLayoutPreset=preset=>{
    startPresetExperiment(preset)
    if(focusMode){setFocusSidebarOpen(false);setPreviewOptionsOpen(false)}
    if(!focusMode)window.requestAnimationFrame(()=>{const target=inlinePreviewSectionRef.current;if(target){const top=target.getBoundingClientRect().top+window.scrollY;window.scrollTo({top,behavior:'instant'})}})
  }
  const stepPreviewPreset=direction=>{
    const currentIndex=Math.max(0,LAYOUT_PRESETS.findIndex(preset=>preset.id===previewingPresetId))
    const nextIndex=(currentIndex+direction+LAYOUT_PRESETS.length)%LAYOUT_PRESETS.length
    startPresetExperiment(LAYOUT_PRESETS[nextIndex])
  }
  const confirmPreviewPreset=()=>{
    if(!previewingPreset)return
    // Confirmar mantém exatamente o rascunho personalizado, sem reaplicar o preset.
    presetExperimentRef.current=null
    setIsComparingPreset(false)
    setNotice('Modelo “'+previewingPreset.title+'” confirmado com suas personalizações. Você pode alternar entre exemplo e conteúdo real; nada foi publicado ainda.')
  }
  const cancelPreviewPreset=()=>{
    const previous=presetExperimentRef.current
    if(previous){
      setSettings(previous.settings)
      setPreviewingPresetId(previous.previewingPresetId)
      setContentMode(previous.contentMode)
      setPreviewSecondary(previous.previewSecondary)
      setEditingTheme(previous.editingTheme)
    }
    presetExperimentRef.current=null
    setIsComparingPreset(false)
    setNotice('Escolha de modelo cancelada. Suas configurações anteriores foram mantidas.')
    if(!focusMode)window.requestAnimationFrame(()=>{const target=presetSectionRef.current;if(target){const top=target.getBoundingClientRect().top+window.scrollY;window.scrollTo({top,behavior:'instant'})}})
  }
  // Os dois previews persistentes recebem exatamente o mesmo estado editado.
  // O handshake cobre carregamentos normais; reenvios curtos cobrem a corrida
  // entre a montagem do iframe, a hidratação do React e as mudanças do CMS.
  useLayoutEffect(()=>{
    const payload={...inlinePreviewPayload,revision:++previewRevisionRef.current}
    inlinePreviewPayloadRef.current=payload
    const deliver=()=>{
      const latest=inlinePreviewPayloadRef.current
      sendPreviewUpdate(previewIframeRef.current?.contentWindow,latest)
      sendPreviewUpdate(inlinePreviewIframeRef.current?.contentWindow,latest)
    }
    deliver()
    const retries=[100,300,700].map(delay=>window.setTimeout(deliver,delay))
    return()=>retries.forEach(timer=>window.clearTimeout(timer))
  },[settings,saved,showPublished,previewFocus,previewMode,previewOpen,previewingPresetId,contentMode,loading,activeWorkspace,editingTheme,visualEditing,canChange,saving,focusMode])
  useLayoutEffect(()=>{
    const ready=event=>{
      if(event.origin!==window.location.origin||event.data?.type!=='cms-layout-preview:ready')return
      if(event.source===inlinePreviewIframeRef.current?.contentWindow||event.source===previewIframeRef.current?.contentWindow){
        if(event.source===inlinePreviewIframeRef.current?.contentWindow){try{const id=new URL(event.source.location.href).searchParams.get('layout_preview_page');if(id&&previewPages.some(p=>p.id===id)&&id!==selectedPreviewPage?.id)setPreviewPageId(id)}catch{}}
        sendPreviewUpdate(event.source,inlinePreviewPayloadRef.current)
      }
    }
    window.addEventListener('message',ready)
    return()=>window.removeEventListener('message',ready)
  },[previewPages,selectedPreviewPage?.id])

  // Compare the actual draft and the proposed change inside one passive iframe.
  // Start the dwell time only after the iframe has applied the before state.
  useEffect(()=>{
    if(!hoverPreviewMounted||!hoveredOption)return
    const hoverWindow=hoverPreviewIframeRef.current?.contentWindow
    if(!hoverWindow)return
    const comparisonId=++hoverComparisonIdRef.current
    const after=buildHoverPreviewState(hoveredOption)
    const beforeMode=hoveredOption.name==='gallery_columns'?(columnGalleryMode||previewMode):hoveredOption.name==='gallery_secondary_mode'&&settings.gallery_view_count==='2'?settings.gallery_secondary_mode:previewMode
    const before={...after,settings,previewMode:beforeMode,previewTheme:(editingTheme==='light'?'claro':'escuro')}
    const reducedMotion=window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const changed=Object.entries(after.settings).some(([name,value])=>name!=='palette'&&value!==before.settings[name])||before.previewMode!==after.previewMode
    let phase=changed?'before':'after'
    let revision=++previewRevisionRef.current
    let dwellTimer=null
    let fallbackTimer=null
    let acknowledged=false
    let cancelled=false
    setHoverComparisonPhase('loading')
    const deliver=()=>{
      if(cancelled)return
      const frame=hoverPreviewIframeRef.current
      const visibleFrame=frame?.closest('.cms-layout-hover-preview-frame')
      const scale=frame?frame.getBoundingClientRect().width/hoverDevice.width:hoverPreviewScale
      const hoverVisibleHeight=visibleFrame&&scale>0?visibleFrame.clientHeight/scale:hoverDevice.height
      sendPreviewUpdate(hoverWindow,{...(phase==='before'?before:after),snapshot:true,revision,hoverComparisonId:comparisonId,hoverComparisonPhase:phase,hoverVisibleHeight})
    }
    const switchPhase=next=>{
      if(cancelled||phase===next)return
      phase=next
      revision=++previewRevisionRef.current
      acknowledged=false
      setHoverComparisonPhase(reducedMotion?'loading':'transition')
      deliver()
    }
    const showAfter=()=>switchPhase('after')
    const receive=event=>{
      if(cancelled||event.origin!==window.location.origin||event.source!==hoverWindow)return
      if(event.data?.type==='cms-layout-preview:ready'){deliver();return}
      if(event.data?.type!=='cms-layout-preview:applied'||event.data.comparisonId!==comparisonId||event.data.phase!==phase||event.data.revision!==revision||acknowledged)return
      acknowledged=true
      if(phase==='before'){
        setHoverComparisonPhase('before')
        window.clearTimeout(fallbackTimer)
        dwellTimer=window.setTimeout(showAfter,reducedMotion?350:1100)
      }else{
        setHoverComparisonPhase('after')
        // Keep the after state for two seconds; never loop a no-op
        // or force repeated movement when reduced motion is requested.
        if(changed&&!reducedMotion)dwellTimer=window.setTimeout(()=>switchPhase('before'),2000)
      }
    }
    hoverDeliveryRef.current=deliver
    window.addEventListener('message',receive)
    const frame=window.requestAnimationFrame(deliver)
    const retries=[100,250,500,900,1500,2500,4000].map(delay=>window.setTimeout(deliver,delay))
    // If an old/slow document never acknowledges, still recover the final preview.
    fallbackTimer=window.setTimeout(showAfter,2200)
    return()=>{
      cancelled=true
      if(hoverDeliveryRef.current===deliver)hoverDeliveryRef.current=null
      window.cancelAnimationFrame(frame)
      window.clearTimeout(dwellTimer)
      window.clearTimeout(fallbackTimer)
      retries.forEach(timer=>window.clearTimeout(timer))
      window.removeEventListener('message',receive)
    }
  },[settings,previewMode,hoveredOption,hoverPreviewMounted,previewingPresetId,contentMode,activeWorkspace,editingTheme,previewDevice])

  const enterFocus=event=>{
    focusReturnRef.current=event?.currentTarget||document.activeElement
    closeOptionPreview();setPreviewOpen(false);setFocusSidebarOpen(false);setVisualEditing(canChange);setMobileToolsOpen(false);if(window.matchMedia('(max-width: 900px)').matches)setPreviewDevice('mobile');setFocusMode(true)
  }
  const exitFocus=()=>{if(onboardingSnapshot.current){endOnboardingTest();return}closeOptionPreview();setVisualEditing(false);setFocusMode(false)}
  useEffect(()=>{
    if(!focusMode||loading)return undefined
    const previous={body:document.body.style.overflow,html:document.documentElement.style.overflow}
    // Keep the dashboard behind the modal out of the keyboard and screen-reader order.
    const background=[]
    for(let node=focusDialogRef.current;node?.parentElement&&node!==document.body;node=node.parentElement){
      for(const sibling of node.parentElement.children){if(sibling!==node&&sibling instanceof HTMLElement){background.push([sibling,sibling.inert]);sibling.inert=true}}
    }
    document.body.style.overflow='hidden';document.documentElement.style.overflow='hidden'
    const frame=window.requestAnimationFrame(()=>focusExitRef.current?.focus({preventScroll:true}))
    const key=event=>{if(event.key==='Escape'&&!event.defaultPrevented){if(focusDialogRef.current?.querySelector('dialog[open]'))return;event.preventDefault();if(focusDialogRef.current?.querySelector('.cms-preview-options.is-open')){setPreviewOptionsOpen(false);return}if(focusDialogRef.current?.querySelector('.cms-layout-workspace')?.getClientRects().length){setFocusSidebarOpen(false);closeOptionPreview();return}exitFocus()}}
    const message=event=>{if(event.origin===window.location.origin&&event.source===inlinePreviewIframeRef.current?.contentWindow&&event.data?.type==='cms-visual-editor:focus-exit')exitFocus()}
    window.addEventListener('keydown',key);window.addEventListener('message',message)
    return()=>{background.forEach(([node,wasInert])=>{node.inert=wasInert});window.cancelAnimationFrame(frame);document.body.style.overflow=previous.body;document.documentElement.style.overflow=previous.html;window.removeEventListener('keydown',key);window.removeEventListener('message',message);(focusReturnRef.current?.isConnected?focusReturnRef.current:document.querySelector('.cms-layout-heading-actions .cms-primary-button'))?.focus?.({preventScroll:true})}
  },[focusMode,loading,onboardingTest])
  useEffect(()=>{if(focusMode&&focusSidebarOpen)focusWorkspaceRef.current?.scrollTo({top:0,behavior:'instant'})},[activeWorkspace,focusMode,focusSidebarOpen])
  const closeOptionPreview=()=>{if(hoverCloseTimerRef.current)window.clearTimeout(hoverCloseTimerRef.current);hoverCloseTimerRef.current=null;hoverReferenceRef.current=null;setHoverPreviewMounted(false);setHoveredOption(null)}
  const scheduleOptionPreviewClose=(event)=>{
    // Sempre cancela qualquer fechamento pendente antes de decidir se a
    // próxima opção mantém a prévia aberta. Sem isso, um timer antigo pode
    // desmontar o iframe depois que outra opção já começou a ser exibida.
    if(hoverCloseTimerRef.current)window.clearTimeout(hoverCloseTimerRef.current)
    hoverCloseTimerRef.current=null
    if(event?.relatedTarget?.closest?.('.cms-layout-option'))return
    // Em transições para iframes/portais, relatedTarget pode vir vazio.
    // Confirma o hover real antes de desmontar a prévia.
    hoverCloseTimerRef.current=window.setTimeout(()=>{
      hoverCloseTimerRef.current=null
      // A referência pode ficar desatualizada durante a troca rápida entre opções.
      // Mantém a prévia aberta se o ponteiro ou o foco já estiver em outra opção.
      if(hoverReferenceRef.current?.matches?.(':hover'))return
      hoverReferenceRef.current=null
      setHoverPreviewMounted(false)
      setHoveredOption(null)
    },80)
  }
  useEffect(()=>{
    if(!hoverPreviewMounted)return undefined
    const leave=event=>{
      const reference=hoverReferenceRef.current
      if(!reference)return
      const rect=reference.getBoundingClientRect()
      if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom){
        if(!event.target?.closest?.('.cms-layout-option, .cms-layout-palette, .cms-layout-color-field'))closeOptionPreview()
      }
    }
    document.addEventListener('pointermove',leave,{passive:true})
    return()=>document.removeEventListener('pointermove',leave)
  },[hoverPreviewMounted])
  const hideOptionPreview=(event)=>{
    if(hoverCloseTimerRef.current)window.clearTimeout(hoverCloseTimerRef.current)
    hoverCloseTimerRef.current=null
    const floating=document.querySelector('.cms-layout-hover-preview')
    if(event?.relatedTarget&&(event.currentTarget?.contains?.(event.relatedTarget)||floating?.contains(event.relatedTarget)))return
    hoverReferenceRef.current=null
    setHoverPreviewMounted(false)
    setHoveredOption(null)
  }
  const showOptionPreview=(name,value,label,detail,event,patch={})=>{
    // Touch selections use the live preview; a hardware keyboard can still compare.
    if(event?.pointerType&&event.pointerType!=='mouse')return
    if(event?.type==='focus'&&window.matchMedia('(hover: none) and (pointer: coarse)').matches&&!event.target.matches(':focus-visible'))return
    if(hoverCloseTimerRef.current)window.clearTimeout(hoverCloseTimerRef.current)
    hoverCloseTimerRef.current=null
    if(event?.currentTarget){
      hoverReferenceRef.current=event.currentTarget;hoverFloating.refs.setReference(event.currentTarget)
    }
    const nextOption={name,value,label,detail,patch}
    // Pointer, mouse and keyboard focus can describe the same option.
    // Deduplicate them so the comparison does not restart mid-animation.
    setHoveredOption(current=>current?.name===name&&current.value===value&&JSON.stringify(current.patch)===JSON.stringify(patch)?current:nextOption)
    setLastHoveredOption(nextOption)
    setHoverPreviewMounted(true)
    setHoverPreviewWarm(true)
  }
  const colorKey=name=>`${editingTheme}_${name}`
  const contrastMetrics=useMemo(()=>{
    const background=settings[colorKey('color_background')],surface=settings[colorKey('color_surface')]
    const text=accessibleColor(settings[colorKey('color_text')],background)
    const surfaceText=accessibleColor(settings[colorKey('color_text')],surface)
    const muted=accessibleColor(settings[colorKey('color_muted')],background)
    const surfaceMuted=accessibleColor(settings[colorKey('color_muted')],surface)
    const accent=accessibleColor(settings[colorKey('color_accent')],background)
    return [
      ['Texto principal / fundo',contrastRatio(text,background)],
      ['Texto principal / cartões',contrastRatio(surfaceText,surface)],
      ['Texto secundário / fundo',contrastRatio(muted,background)],
      ['Texto secundário / cartões',contrastRatio(surfaceMuted,surface)],
      ['Destaques / fundo',contrastRatio(accent,background)],
    ]
  },[settings,editingTheme])
  const contrast=Math.min(...contrastMetrics.map(([,ratio])=>ratio))
  const updateCustomSection=(id,patch)=>setSettings(current=>({...current,custom_sections:(current.custom_sections||[]).map(section=>section.id===id?{...section,...patch}:section)}))
  const addCustomSection=template=>{
    const id=template.type+'-'+Date.now().toString(36)
    setSettings(current=>({...current,custom_sections:[...(current.custom_sections||[]),{id,type:template.type,title:template.title,intro:template.intro,design:{layout:SECTION_DESIGNS[template.type]?.[0]?.[0]||'cards',columns:'2',image_ratio:'landscape',density:'comfortable'},items:[]}]}))
    setNotice('Seção adicionada. Abra “Conteúdo” para preencher os campos específicos e “Design” para escolher sua apresentação.')
  }
  const moveCustomSection=(id,delta)=>setSettings(current=>{const sections=[...(current.custom_sections||[])];const index=sections.findIndex(section=>section.id===id);const target=index+delta;if(index<0||target<0||target>=sections.length)return current;[sections[index],sections[target]]=[sections[target],sections[index]];return {...current,custom_sections:sections}})
  const removeCustomSection=id=>setSettings(current=>({...current,custom_sections:(current.custom_sections||[]).filter(section=>section.id!==id)}))
  const addCustomSectionItem=id=>{
    const section=(settings.custom_sections||[]).find(item=>item.id===id)
    const defaults=Object.fromEntries((SECTION_ITEM_FIELDS[section?.type]||[]).map(([key])=>[key,'']))
    const defaultTitles={exhibitions:'Nova exposição',process:'Nova etapa do processo',services:'Novo serviço',press:'Nova publicação',testimonials:'Novo depoimento','tattoo-flash':'Novo flash','tattoo-booking':'Nova etapa do agendamento','healed-work':'Novo trabalho cicatrizado','guest-spots':'Nova data / guest spot','studio-team':'Novo integrante'}
    updateCustomSection(id,{items:[...(section?.items||[]),{title:defaultTitles[section?.type]||'Novo item',description:'',url:'',image:'',...defaults}]})
  }
  const updateCustomSectionItem=(sectionId,index,patch)=>setSettings(current=>({...current,custom_sections:(current.custom_sections||[]).map(section=>section.id===sectionId?{...section,items:section.items.map((item,itemIndex)=>itemIndex===index?{...item,...patch}:item)}:section)}))
  const removeCustomSectionItem=(sectionId,index)=>setSettings(current=>({...current,custom_sections:(current.custom_sections||[]).map(section=>section.id===sectionId?{...section,items:section.items.filter((_,itemIndex)=>itemIndex!==index)}:section)}))
  const change=(name,value)=>{
    if(name==='default_theme')setEditingTheme(value==='claro'?'light':'dark')
    const key=COLOR_FIELDS.some(([field])=>field===name)?colorKey(name):name
    setSettings(current=>{
      const next={...current,[key]:value}
      if(['presentation_mode','gallery_secondary_mode','gallery_view_count'].includes(name)&&current.page_schema?.engine==='modular')next.page_schema=inheritGalleryModes(current.page_schema)
      if(next.gallery_secondary_mode===next.presentation_mode)next.gallery_secondary_mode=GALLERY_VIEW_OPTIONS.find(([mode])=>mode!==next.presentation_mode)?.[0]||'carousel'
      if(name==='presentation_mode'&&['lista','grade'].includes(value))next.default_gallery_view=value
      // A visibility control can restore a built-in section previously omitted by an old preset.
      if(value===true&&next.page_schema?.pages?.length){
        const type=({show_bio:'about',show_bio_image:'about',show_references:'references',show_contact:'contact'})[name]
        if(type){
          const home=next.page_schema.pages.find(page=>page.slug==='inicio')||next.page_schema.pages[0]
          if(!home.sections.some(section=>section.type===type)){
            const ids=new Set(home.sections.map(section=>section.id))
            let id=({about:'sobre',references:'referencias',contact:'contato'})[type]
            while(ids.has(id))id+='-1'
            const sections=[...home.sections]
            const section={id,type,settings:{}}
            const galleryIndex=sections.findIndex(item=>item.type==='gallery')
            if(type==='about'&&galleryIndex>=0)sections.splice(galleryIndex,0,section)
            else sections.push(section)
            next.page_schema={...next.page_schema,pages:next.page_schema.pages.map(page=>page.id===home.id?{...page,sections}:page)}
          }
        }
      }
      return next
    })
    if(name==='gallery_columns')setPreviewSecondary(columnGalleryMode===settings.gallery_secondary_mode&&columnGalleryMode!==settings.presentation_mode)
    else if(['gallery_secondary_mode','presentation_mode','gallery_view_count'].includes(name))setPreviewSecondary(name==='gallery_secondary_mode')
    setPreviewFocus(['gallery_columns','presentation_mode','gallery_view_count','gallery_secondary_mode','content_width','content_position','page_gutter','artwork_ratio','artwork_fit','artwork_scale','artwork_gap','caption_style','section_spacing'].includes(name)?'gallery':['hero_alignment','hero_size','heading_scale'].includes(name)?'hero':['show_bio','show_bio_image'].includes(name)?'bio':name==='show_references'?'references':name==='show_contact'?'contact':name==='navigation_mode'?'navigation':'page')
    closeOptionPreview()
    setError('');setNotice('')
  }
  const paletteIsActive=palette=>{
    const keys=['color_background','color_surface','color_text','color_muted','color_accent']
    return palette.darkColors.every((value,index)=>settings[`dark_${keys[index]}`]===value)
      && palette.lightColors.every((value,index)=>settings[`light_${keys[index]}`]===value)
  }
  const paletteSettingsPatch=palette=>{
    const keys=['color_background','color_surface','color_text','color_muted','color_accent']
    return Object.fromEntries([
      ...palette.darkColors.map((value,index)=>['dark_'+keys[index],value]),
      ...palette.lightColors.map((value,index)=>['light_'+keys[index],value]),
    ])
  }
  const previewPalette=(palette,event)=>showOptionPreview('palette',palette.name,palette.name,'Prévia das duas variações desta paleta',event,paletteSettingsPatch(palette))
  const applyPalette=palette=>{
    closeOptionPreview()
    setSettings(current=>({...current,...paletteSettingsPatch(palette)}))
    setPreviewFocus('page')
    setError('');setNotice('')
  }
  const save=async event=>{
    event?.preventDefault();if(onboardingSnapshot.current){setNotice('Modo de teste: encerre o teste para voltar ao seu rascunho.');return}if(showPublished||!canChange||saving)return;setSaving(true);setError('');setNotice('')
    try{
      const response=await fetch(endpoint('layout/'),{method:'PATCH',credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json','Content-Type':'application/json','X-CSRFToken':readCookie('csrftoken')},body:JSON.stringify(settings)})
      const data=await response.json().catch(()=>({}))
      if(!response.ok)throw new Error(data.error==='layout_edit_permission_required'?'Sua conta não tem permissão para alterar o layout.':'Não foi possível salvar. Tente novamente.')
      const next=normalizeLayoutSettings(data.settings||{});dispatchHistory({type:'reset',value:next});setSaved(next);setPreviewingPresetId(next.page_schema?.recipe||null);setPreviewSecondary(false);presetExperimentRef.current=null;setIsComparingPreset(false);setContentMode('real');setNotice('Personalização salva. As configurações foram aplicadas ao portfólio.')
    }catch(err){setError(err.message||'Não foi possível salvar.')}finally{setSaving(false)}
  }
  const discard=()=>{if(onboardingSnapshot.current){reopenOnboarding();return}setSettings(saved);setPreviewSecondary(false);setPreviewingPresetId(saved.page_schema?.recipe||null);setContentMode('real');setIsComparingPreset(false);presetExperimentRef.current=null;setError('');setNotice('Alterações descartadas.')}
  const reset=()=>{setSettings(current=>({...DEFAULTS,custom_sections:current.custom_sections,page_schema:current.page_schema}));setPreviewSecondary(false);setError('');setNotice('')}

  // Only the actual full preview iframe may request edits. No direct API
  // requests originate in the iframe; the existing validated CMS save owns persistence.
  useEffect(()=>{
    const handleVisualEdit=event=>{
      if(event.origin!==window.location.origin||event.source!==inlinePreviewIframeRef.current?.contentWindow||showPublished||!visualEditing||!canChange||saving)return
      const message=event.data
      if(message?.type!=='cms-visual-editor:command')return
      const {action,pageId,sectionId,name,value}=message
      if(action==='global'){
        const field=FIELDS.find(item=>item.name===name)
        if(!field?.options.some(([candidate])=>candidate===value))return
        if(GALLERY_FIELDS.has(name)&&!hasExplorableGallery(settings.page_schema))return
        if(['presentation_mode','gallery_secondary_mode'].includes(name)&&!supportsGalleryMode(value,settings.page_schema))return
        if(name==='gallery_columns'&&!hasColumnControl)return
        if(name==='gallery_secondary_mode'&&(settings.gallery_view_count!=='2'||value===settings.presentation_mode))return
        change(name,value);return
      }
      if(action==='save'){save();return}
      if(action==='undo'||action==='redo'){restoreDraft(action);return}
      if(action==='quick-find'){setCommandQuery('');setCommandOpen(true);if(!focusMode)enterFocus();return}
      if(action==='visitor'){setVisualEditing(false);return}
      if(action==='close-hover'){closeOptionPreview();return}
      if(action==='canvas-select'){setFocusSidebarOpen(false);setSidebarFaded(false);setGuideOpen(false);setPreviewOptionsOpen(false);closeOptionPreview();setHintProgress(current=>current===0?1:current);return}
      if(action==='enable-structure'){
        setSettings(current=>{if(current.page_schema)return current;const schema=buildPresetPageSchema(null);const sections=schema.pages[0].sections;const custom=(current.custom_sections||[]).map(item=>({id:'custom-'+item.id.slice(0,40),type:'custom',settings:{custom_section_id:item.id}}));schema.pages[0].sections=[...sections.slice(0,-1),...custom,...sections.slice(-1)];return {...current,page_schema:schema}})
        return
      }
      const page=settings.page_schema?.pages?.find(item=>item.id===pageId)
      const section=page?.sections.find(item=>item.id===sectionId)
      if(action==='hover'){
        if(!message.rect||![message.rect.x,message.rect.y,message.rect.width,message.rect.height].every(Number.isFinite))return
        const frame=inlinePreviewIframeRef.current
        const bounds=frame.getBoundingClientRect(),scale=bounds.width/frame.contentWindow.innerWidth
        const {x,y,width,height}=message.rect
        if(x<0||y<0||x>frame.contentWindow.innerWidth||y>frame.contentWindow.innerHeight||width<=0||height<=0)return
        const rect={x:bounds.left+x*scale,y:bounds.top+y*scale,width:width*scale,height:height*scale}
        const virtual={getBoundingClientRect:()=>({...rect,left:rect.x,top:rect.y,right:rect.x+rect.width,bottom:rect.y+rect.height})}
        let option
        if(message.scope==='global'){
          const field=FIELDS.find(item=>item.name===name),choice=field?.options.find(([candidate])=>candidate===value)
          if(!choice)return
          option={name,value,label:choice[1],detail:field.title,patch:{},pageSlug:page?.slug}
        }else{
          if(!section)return
          const next=patchSectionDesign(settings.page_schema,pageId,sectionId,name,value)
          if(next===settings.page_schema)return
          option={name:'section-design',value,label:String(message.label||'Alteração').slice(0,80),detail:'Design desta seção',patch:{page_schema:next},sectionId,pageSlug:page.slug}
        }
        hoverReferenceRef.current=virtual;hoverFloating.refs.setReference(virtual);setHoveredOption(option);setLastHoveredOption(option);setHoverPreviewMounted(true);setHoverPreviewWarm(true);return
      }
      if(!page)return
      if(action==='choose-image'&&contentMode!=='example'&&settings.page_schema?.engine==='modular'){
        const custom=customSectionFor(settings,section)
        const itemIndex=message.itemIndex
        if(Number.isInteger(itemIndex)&&itemIndex>=0){
          const source=custom?custom.items?.[itemIndex]:section?.items?.[itemIndex]
          const field=message.itemField
          if(!source||!field||field!==itemImageField(section,custom)||!['image','image_url'].includes(field))return
          closeOptionPreview()
          setImageTarget({pageId,sectionId,itemIndex,field,customId:custom?.id||null,snapshot:JSON.stringify(source),currentUrl:message.currentUrl||source[field]||source.image_url||source.image||'',currentTitle:message.itemTitle||source.title||'',contextLabel:custom?'COLEÇÃO · IMAGEM DO ITEM':'SEÇÃO · IMAGEM DO ITEM'})
          return
        }
        if(['image','hero'].includes(section?.type)){
          closeOptionPreview()
          setImageTarget({pageId,sectionId,currentUrl:message.currentUrl||section.settings?.image_url||'',currentTitle:message.imageTitle||section.settings?.alt||'',contextLabel:section.type==='hero'?'ABERTURA · IMAGEM DA SEÇÃO':'SEÇÃO · IMAGEM'})
          return
        }
        return
      }
      if(action==='item-move'&&section){
        const custom=customSectionFor(settings,section)
        if(custom?.type==='comparison')return
        const items=custom?custom.items:(section.items||[]),index=message.itemIndex,delta=message.value
        if(!Array.isArray(items)||!Number.isInteger(index)||!Number.isInteger(delta)||![-1,1].includes(delta)||!items[index])return
        const target=index+delta
        if(target<0||target>=items.length)return
        setSettings(current=>{
          const currentSection=pageSectionFor(current,pageId,sectionId),currentCustom=customSectionFor(current,currentSection)
          const source=currentCustom?currentCustom.items:(currentSection?.items||[])
          if(!Array.isArray(source)||!source[index]||!source[target])return current
          const next=[...source]
          ;[next[index],next[target]]=[next[target],next[index]]
          if(currentCustom)return {...current,custom_sections:(current.custom_sections||[]).map(item=>item.id===currentCustom.id?{...item,items:next}:item)}
          return {...current,page_schema:{...current.page_schema,pages:current.page_schema.pages.map(item=>item.id!==pageId?item:{...item,sections:item.sections.map(entry=>entry.id!==sectionId?entry:{...entry,items:next})})}}
        })
        closeOptionPreview();return
      }
      if(['comparison-add','comparison-title','comparison-remove','comparison-clear','comparison-choose'].includes(action)){
        if(contentMode==='example')return
        const target={pageId,sectionId},custom=comparisonFor(settings,pageId,sectionId),index=message.itemIndex
        if(!custom)return
        if(action==='comparison-add'){
          setSettings(current=>updateComparison(current,target,items=>items.length>=20?items:[...items,{title:'Nova comparação',description:'',image_before:'',image_after:''}]))
          return
        }
        if(!Number.isInteger(index)||index<0||!custom.items?.[index])return
        if(['comparison-choose','comparison-clear'].includes(action)&&!COMPARISON_FIELDS.includes(name))return
        if(action==='comparison-title'&&(typeof value!=='string'||!value.trim()||value.length>120))return
        if(action==='comparison-choose'){
          closeOptionPreview();setImageTarget({...target,itemIndex:index,field:name,snapshot:JSON.stringify(custom.items[index]),currentUrl:message.currentUrl||custom.items[index]?.[name]||'',currentTitle:custom.items[index]?.title||'',contextLabel:name==='image_before'?'COMPARAÇÃO · ANTES':'COMPARAÇÃO · DEPOIS'});return
        }
        setSettings(current=>updateComparison(current,target,items=>{
          if(!items[index])return items
          if(action==='comparison-remove')return items.filter((_,i)=>i!==index)
          return items.map((item,i)=>i!==index?item:action==='comparison-title'?{...item,title:value.trim()}:{...item,[name]:''})
        }))
        return
      }
      if(action==='custom-design'&&section){
        const custom=settings.custom_sections?.find(item=>item.id===section.settings?.custom_section_id)
        if(!custom)return
        const choices=name==='layout'?SECTION_DESIGNS[custom.type]?.map(([key])=>key):name==='columns'?['1','2','3']:name==='image_ratio'?['landscape','portrait','square']:name==='density'?['compact','comfortable','spacious']:[]
        if(!choices?.includes(value))return
        setSettings(current=>({...current,custom_sections:current.custom_sections.map(item=>item.id===custom.id?{...item,design:{...item.design,[name]:value}}:item)}))
        closeOptionPreview();return
      }
      if(action==='content'&&section&&contentMode!=='example'){
        const clean=cleanContentField(section.type,name,value);if(clean===null)return
        setSettings(current=>({...current,page_schema:{...current.page_schema,pages:current.page_schema.pages.map(p=>p.id!==pageId?p:{...p,sections:p.sections.map(s=>s.id!==sectionId?s:{...s,settings:{...s.settings,[name]:clean}})})}}));return
      }
      if(action==='resize-section'&&section&&settings.page_schema?.engine==='modular'){
        const isReset=name==='reset'&&value===''
        if(!isReset&&(!['width_percent','min_height'].includes(name)||typeof value!=='string'||!/^[1-9][0-9]{1,3}$/.test(value)||(name==='width_percent'?(Number(value)<35||Number(value)>100):(Number(value)<120||Number(value)>1600))))return
        setSettings(current=>({...current,page_schema:{...current.page_schema,pages:current.page_schema.pages.map(p=>p.id!==pageId?p:{...p,sections:p.sections.map(s=>{
          if(s.id!==sectionId)return s
          const next={...s.settings}
          if(isReset){delete next.width_percent;delete next.min_height}else next[name]=value
          return {...s,settings:next}
        })})}}))
        closeOptionPreview();return
      }
      if(action==='section'&&section){
        setSettings(current=>({...current,page_schema:patchSectionDesign(current.page_schema,pageId,sectionId,name,value)}))
        closeOptionPreview();return
      }
      if(!['add','duplicate','remove','move','reorder','reorder-position'].includes(action))return
      if(action==='add'&&(!Object.hasOwn(VISUAL_SECTION_TYPES,value)||value==='custom')&&!SECTION_TEMPLATES.some(item=>item.type===value))return
      if(action!=='add'&&!section)return
      const newId='section-'+crypto.randomUUID().replaceAll('-','').slice(0,24)
      setSettings(current=>{
        const schema=current.page_schema
        if(!schema?.pages)return current
        const customSections=[...(current.custom_sections||[])]
        const nextSchema={...schema,pages:schema.pages.map(item=>{
          if(item.id!==pageId)return item
          const sections=[...item.sections],index=sections.findIndex(s=>s.id===sectionId)
          if(action==='add'&&sections.length<40){
            if(['before','after'].includes(message.position)&&index<0)return item
            const insertAt=index<0?sections.length:index+(message.position==='before'?0:1)
            const seed=catalogSeed(value,message.examples===true),initial=seed.settings
            const template=SECTION_TEMPLATES.find(item=>item.type===value)
            if(template&&value!=='tattoo-flash'){
              if(customSections.length>=10)return item
              customSections.push({id:newId,type:template.type,title:template.title,intro:'',design:{layout:SECTION_DESIGNS[template.type]?.some(([id])=>id===message.variant)?message.variant:SECTION_DESIGNS[template.type]?.[0]?.[0]||'cards',columns:'2',image_ratio:'landscape',density:'comfortable'},items:[]})
              sections.splice(insertAt,0,{id:newId,type:'custom',settings:{custom_section_id:newId}})
            }else sections.splice(insertAt,0,{id:newId,type:value,...(seed.items?{items:seed.items}:{}),settings:{...initial,...((ADAPTIVE_VARIANTS[value]?.some(([id])=>id===message.variant)||SITE_BLOCKS[value]?.layouts.includes(message.variant))?{layout:message.variant}:{}),...(value==='hero'&&TYPE_FIELDS.hero.find(field=>field.name==='variant')?.options.some(([id])=>id===message.variant)?{variant:message.variant}:{}),...(['gallery','tattoo-flash'].includes(value)&&GALLERY_VIEW_OPTIONS.some(([id])=>id===message.variant)&&supportsGalleryMode(message.variant,schema)?{gallery_mode:message.variant}:{})}})
          }else if(action==='duplicate'&&index>=0&&sections.length<40){
            const copy={...structuredClone(sections[index]),id:newId}
            const original=customSections.find(item=>item.id===copy.settings?.custom_section_id)
            if(original){if(customSections.length>=10)return item;customSections.push({...structuredClone(original),id:newId});copy.settings.custom_section_id=newId}
            sections.splice(index+1,0,copy)
          }else if(action==='remove'&&index>=0){
            const removed=sections[index]
            sections.splice(index,1)
            const customId=removed.settings?.custom_section_id
            if(customId&&!sections.some(s=>s.settings?.custom_section_id===customId)&&!schema.pages.some(p=>p.id!==pageId&&p.sections.some(s=>s.settings?.custom_section_id===customId))){const customIndex=customSections.findIndex(s=>s.id===customId);if(customIndex>=0)customSections.splice(customIndex,1)}
          }else if(action==='reorder-position'&&index>=0&&['before','after'].includes(message.position)&&value!==sectionId){
            const target=sections.findIndex(s=>s.id===value);if(target>=0){const [part]=sections.splice(index,1);const to=sections.findIndex(s=>s.id===value);sections.splice(to+(message.position==='after'?1:0),0,part)}
          }else if((action==='move'||action==='reorder')&&index>=0){
            const target=action==='move'?index+(value===-1?-1:value===1?1:0):sections.findIndex(s=>s.id===value)
            if(target>=0&&target<sections.length&&target!==index)sections.splice(target,0,sections.splice(index,1)[0])
          }
          return {...item,sections}
        })}
        return {...current,page_schema:nextSchema,custom_sections:customSections}
      })
      closeOptionPreview()
    }
    window.addEventListener('message',handleVisualEdit)
    return()=>window.removeEventListener('message',handleVisualEdit)
  },[showPublished,visualEditing,canChange,saving,settings,previewMode,hasColumnControl,activeWorkspace,editingTheme,contentMode])

  const previewRevision=raw=>{const next=normalizeLayoutSettings(raw);setSettings(next);setPreviewingPresetId(next.page_schema?.recipe||null);setPreviewSecondary(false);setContentMode('real');setIsComparingPreset(false);presetExperimentRef.current=null;closeOptionPreview();setError('');setNotice('Versão anterior carregada na prévia. Use Desfazer para voltar ao rascunho anterior. O site publicado não mudou.')}
  const restoreDraft=direction=>{const next=direction==='undo'?history.past.at(-1):history.future[0];if(!next)return;dispatchHistory({type:direction});setPreviewingPresetId(next.page_schema?.recipe||null);setPreviewSecondary(false);setIsComparingPreset(false);presetExperimentRef.current=null;closeOptionPreview()}
  useEffect(()=>{const key=event=>{if(!focusMode||event.target?.closest?.('input,textarea,select,[contenteditable]:not([contenteditable=false])'))return;if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'){event.preventDefault();setCommandOpen(true)}else if(canChange&&!saving&&(event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='z'){event.preventDefault();restoreDraft(event.shiftKey?'redo':'undo')}};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key)},[focusMode,canChange,saving,history])
  const workspaceNames=[['models','Modelos','Escolha a base','▦'],['identity','Identidade','Cores e fontes','◉'],['composition','Composição','Tamanho e posição','▤'],['experience','Experiência','Navegação e galerias','↔'],['content','Páginas e seções','Estrutura e conteúdo','☷'],['history','Histórico','Versões e restauração','↶']]
  const workspaceNavigation=<div role="navigation" className={'cms-layout-workspace-nav'+(focusMode?' cms-focus-rail':'')} aria-label="Seções de aparência">{workspaceNames.map(([id,label,description,symbol])=><button key={id} type="button" className={activeWorkspace===id&&(!focusMode||focusSidebarOpen)?'active':''} aria-label={label} data-tool-label={label} aria-current={activeWorkspace===id?'page':undefined} aria-expanded={focusMode?activeWorkspace===id&&focusSidebarOpen&&!sidebarFaded:undefined} title={label} onPointerEnter={event=>{if(event.pointerType==='mouse'&&id===activeWorkspace&&focusSidebarOpen&&sidebarFaded)setSidebarFaded(false)}} onFocus={event=>{if(event.currentTarget.matches(':focus-visible')&&id===activeWorkspace&&focusSidebarOpen)setSidebarFaded(false)}} onClick={()=>{const opening=!focusMode||activeWorkspace!==id||!focusSidebarOpen||sidebarFaded;if(focusMode)setFocusSidebarOpen(opening);if(opening)showWorkspaceHint(id);setActiveWorkspace(id);setSidebarFaded(false);setExpandedFields({});setPreviewOptionsOpen(false);closeOptionPreview()}}><span className="cms-focus-rail-symbol" aria-hidden="true"><WorkspaceIcon id={id}/></span><span className="cms-workspace-nav-copy"><strong>{label}</strong><small>{description}</small></span></button>)}</div>
  const imageDialogSection=imageTarget?pageSectionFor(settings,imageTarget.pageId,imageTarget.sectionId):null
  const imageDialogCustom=imageTarget?.customId?settings.custom_sections?.find(item=>item.id===imageTarget.customId):customSectionFor(settings,imageDialogSection)
  const imageDialogItem=imageTarget&&Number.isInteger(imageTarget.itemIndex)?(imageDialogCustom?imageDialogCustom.items?.[imageTarget.itemIndex]:imageDialogSection?.items?.[imageTarget.itemIndex]):null
  const imageDialogField=imageTarget?.field||'',imageDialogItemUrl=imageDialogItem?.[imageDialogField]||(imageDialogField==='image'?imageDialogItem?.image_url:'')||''
  const imageDialogCurrentUrl=Number.isInteger(imageTarget?.itemIndex)?imageDialogItemUrl:['image_before','image_after'].includes(imageDialogField)?imageTarget?.currentUrl||'':imageDialogSection?.settings?.image_url||''
  const imageDialogRatio=Number.isInteger(imageTarget?.itemIndex)?(imageDialogCustom?.design?.image_ratio||'landscape'):['image_before','image_after'].includes(imageDialogField)?'landscape':imageDialogSection?.type==='image'?imageDialogSection.settings?.ratio||'landscape':imageDialogSection?.type==='hero'?'':'landscape'
  const imageDialogFit=Number.isInteger(imageTarget?.itemIndex)||['image_before','image_after'].includes(imageDialogField)?'cover':imageDialogSection?.settings?.artwork_fit||'cover'
  const imageDialogHeading=imageTarget?.currentUrl||imageDialogCurrentUrl?'Trocar imagem':'Escolher imagem'
  const imageDialogContext=imageTarget?.contextLabel||(imageDialogSection?.type==='hero'?'ABERTURA · IMAGEM DA SEÇÃO':'BIBLIOTECA DO SITE')
  const applyImageChoice=value=>{
    const url=value?cleanContentField('image','image_url',value):''
    if(value&&!url)return
    if(!imageTarget||showPublished||!visualEditing||!canChange||saving||contentMode==='example')return
    if(imageTarget.customId&&!['image_before','image_after'].includes(imageTarget.field)){
      setSettings(current=>{
        const custom=current.custom_sections?.find(item=>item.id===imageTarget.customId),item=custom?.items?.[imageTarget.itemIndex]
        if(!item||JSON.stringify(item)!==imageTarget.snapshot)return current
        return {...current,custom_sections:(current.custom_sections||[]).map(entry=>entry.id!==custom.id?entry:{...entry,items:entry.items.map((value,index)=>index!==imageTarget.itemIndex?value:{...value,[imageTarget.field]:url,...(imageTarget.field==='image'?{image_url:''}:{})})})}
      })
    }else if(['image_before','image_after'].includes(imageTarget.field)){
      setSettings(current=>updateComparison(current,imageTarget,items=>{
        const item=items[imageTarget.itemIndex]
        if(!item||JSON.stringify(item)!==imageTarget.snapshot)return items
        return items.map((value,index)=>index!==imageTarget.itemIndex?value:{...value,[imageTarget.field]:url})
      }))
    }else if(Number.isInteger(imageTarget.itemIndex)){
      setSettings(current=>{
        const section=pageSectionFor(current,imageTarget.pageId,imageTarget.sectionId),item=section?.items?.[imageTarget.itemIndex]
        if(!item||JSON.stringify(item)!==imageTarget.snapshot)return current
        const items=section.items.map((value,index)=>index!==imageTarget.itemIndex?value:{...value,[imageTarget.field]:url})
        return {...current,page_schema:{...current.page_schema,pages:current.page_schema.pages.map(page=>page.id!==imageTarget.pageId?page:{...page,sections:page.sections.map(entry=>entry.id!==imageTarget.sectionId?entry:{...entry,items})})}}
      })
    }else{
      setSettings(current=>{
        const section=pageSectionFor(current,imageTarget.pageId,imageTarget.sectionId)
        if(!['image','hero'].includes(section?.type))return current
        return {...current,page_schema:{...current.page_schema,pages:current.page_schema.pages.map(page=>page.id!==imageTarget.pageId?page:{...page,sections:page.sections.map(entry=>{if(entry.id!==imageTarget.sectionId)return entry;const settings={...entry.settings};if(url)settings.image_url=url;else delete settings.image_url;return {...entry,settings}})})}}
      })
    }
    setImageTarget(null);inlinePreviewIframeRef.current?.focus()
  }
  const removeImageChoice=()=>applyImageChoice('')
  const hoverPreviewOption=hoveredOption||lastHoveredOption
  if(loading)return <div className="cms-loading">Carregando opções de layout…</div>
  return <section ref={focusDialogRef} className={"cms-layout-page"+(focusMode?" cms-layout-focus-mode":"")+(focusMode&&!focusSidebarOpen?" cms-layout-focus-collapsed":"")+(focusMode&&focusSidebarOpen&&activeWorkspace==='models'?" cms-model-gallery-open":"")} role={focusMode?"dialog":undefined} aria-modal={focusMode?true:undefined} aria-label={focusMode?"Editor em foco":undefined}>
    {focusMode&&<header className="cms-layout-focus-header"><div className="cms-layout-focus-title"><button type="button" ref={focusExitRef} className="cms-secondary-link" aria-label="Voltar ao dashboard" title="Voltar ao dashboard" onClick={exitFocus}><ControlIcon id="back"/></button><div><strong>Editor em foco</strong><small role="status" aria-live="polite">{onboardingTest?"Modo de teste · publicação bloqueada":saving?"Salvando…":hasChanges?"Alterações não salvas":"Tudo salvo"}</small>{error&&<p className="cms-focus-feedback error" role="alert">{error}</p>}{notice&&<p className="cms-focus-feedback" role="status">{notice}</p>}</div></div><div className="cms-layout-focus-actions">{onboardingTest?<button type="button" className="cms-onboarding-test-exit cms-secondary-link" aria-label="Encerrar teste" title="Encerrar teste" onClick={endOnboardingTest}><ControlIcon id="stop"/></button>:<button type="button" className="cms-onboarding-test-launch cms-secondary-link" disabled={!canChange||saving} aria-label={canResumeOnboarding?'Retomar criação guiada':'Testar primeiro acesso'} title={canResumeOnboarding?'Retomar criação guiada':'Testar primeiro acesso'} onClick={canResumeOnboarding?resumeOnboarding:reopenOnboarding}><ControlIcon id="test"/></button>}<button type="button" className="cms-mobile-tools-toggle cms-secondary-link" aria-expanded={mobileToolsOpen} aria-controls="cms-mobile-editor-tools" onClick={()=>setMobileToolsOpen(v=>!v)}>Mais</button><div id="cms-mobile-editor-tools" className={"cms-mobile-editor-tools"+(mobileToolsOpen?" is-open":"")}><button type="button" className="cms-secondary-link" aria-label="Buscar ferramentas" onClick={()=>{setCommandQuery('');setCommandOpen(true)}}>⌕</button><button type="button" className="cms-secondary-link" aria-label="Desfazer alteração" disabled={!canChange||saving||!history.past.length} onClick={()=>restoreDraft('undo')}>↶</button><button type="button" className="cms-secondary-link" aria-label="Refazer alteração" disabled={!canChange||saving||!history.future.length} onClick={()=>restoreDraft('redo')}>↷</button><button type="button" className="cms-secondary-link" aria-controls="cms-layout-focus-sidebar" aria-expanded={focusSidebarOpen} aria-label={focusSidebarOpen?"Recolher menu":"Mostrar menu"} title={focusSidebarOpen?"Recolher menu":"Mostrar menu"} onClick={()=>{closeOptionPreview();setFocusSidebarOpen(value=>!value)}}><ControlIcon id="menu"/></button></div><button type="button" className="cms-primary-button" disabled={onboardingTest||showPublished||!canChange||saving||!hasChanges} aria-label={saving?"Salvando":"Salvar design"} title={saving?"Salvando":"Salvar design"} onClick={save}><ControlIcon id="save"/><span className="cms-save-label">{saving?"Salvando…":"Salvar"}</span></button></div></header>}
    {focusMode&&commandOpen&&<div className="cms-command-overlay" onClick={event=>{if(event.target===event.currentTarget)setCommandOpen(false)}}><section className="cms-command-panel" role="dialog" aria-label="Buscar ferramentas" onKeyDown={event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();setCommandOpen(false);requestAnimationFrame(()=>focusDialogRef.current?.querySelector('button[aria-label="Buscar ferramentas"]')?.focus())}}}><header><strong>Buscar ferramentas</strong><button type="button" onClick={()=>setCommandOpen(false)} aria-label="Fechar busca">×</button></header><input autoFocus aria-label="Buscar ferramenta de design" placeholder="Ex.: cores, fontes, modelos, largura" value={commandQuery} onChange={event=>setCommandQuery(event.target.value)}/>{[...workspaceNames.map(([id,label,description])=>({label,description,id})),...FIELDS.map(field=>({label:field.title,description:field.description,id:field.group==='typography'?'identity':field.group,field:field.name}))].filter(item=>[item.label,item.description].join(' ').toLowerCase().includes(commandQuery.toLowerCase())).slice(0,12).map((item,index)=><button type="button" key={index} onClick={()=>{setActiveWorkspace(item.id);if(item.id==='identity')setIdentityTab('type');setFocusSidebarOpen(true);if(item.field){setExpandedFields(current=>({...current,[item.field]:true}));requestAnimationFrame(()=>document.getElementById('design-field-'+item.field)?.scrollIntoView({block:'nearest'}))}setCommandOpen(false)}}>{item.label}<small>{item.description}</small></button>)}</section></div>}
    {imageTarget&&<CmsImageDialog open heading={imageDialogHeading} contextLabel={imageDialogContext} currentUrl={imageDialogCurrentUrl} currentTitle={imageDialogItem?.title||imageDialogSection?.settings?.title||''} initialUrl={imageTarget.currentUrl||''} inherited={!Number.isInteger(imageTarget.itemIndex)&&!imageTarget.field&&Boolean(imageTarget.currentUrl)&&!imageDialogCurrentUrl} ratio={imageDialogRatio} fit={imageDialogFit} allowRemove={Boolean(imageDialogCurrentUrl)&&canChange&&!showPublished&&visualEditing&&!saving} onChoose={applyImageChoice} onRemove={removeImageChoice} onCancel={()=>{setImageTarget(null);inlinePreviewIframeRef.current?.focus()}}/>}
    <dialog ref={onboardingDialogRef} className="cms-start-dialog" aria-labelledby="cms-start-title" onCancel={event=>{event.preventDefault();setOnboardingOpen(false)}}>
      <header><span className="cms-eyebrow">{onboardingTest?'SIMULAÇÃO · ':''}{onboardingStep===0?'SEU SITE COMEÇA AQUI':'COMECE DO SEU JEITO · '+onboardingStep+' DE '+(onboardingPath==='blank'?4:2)}</span><button type="button" className="cms-secondary-link" aria-label="Pular criação guiada" onClick={()=>setOnboardingOpen(false)}>×</button></header>
      {onboardingStep===0?<><h2 id="cms-start-title">Como você quer criar seu site?</h2><p>{onboardingTest?'Você está testando a experiência inicial em um rascunho temporário. Seu site atual e suas alterações anteriores ficam preservados.':'Escolha seu ponto de partida. Você poderá personalizar tudo, sem precisar publicar agora.'}</p><div className="cms-start-paths"><button type="button" className="cms-start-path" onClick={()=>{setOnboardingPath('template');setOnboardingStep(1)}}><span className="cms-start-path-illustration cms-start-path-template" aria-hidden="true"><i/><i/><i/><i/></span><strong>Começar com um modelo</strong><small>Encontre um estilo para sua área, navegue por sites completos e adapte ao seu trabalho.</small><span className="cms-start-path-link">Encontrar meu modelo →</span></button><button type="button" className="cms-start-path" onClick={()=>{setOnboardingPath('blank');setOnboardingStep(1);setOnboardingOpen(true)}}><span className="cms-start-path-illustration cms-start-path-blank" aria-hidden="true">＋</span><strong>Criar do zero</strong><small>Escolha uma página vazia ou receba sugestões de seções para sua atividade.</small><span className="cms-start-path-link">Começar a criar →</span></button></div><button type="button" className="cms-secondary-link cms-start-skip" onClick={()=>{setOnboardingOpen(false);setGuidedModels(false);setModelFamily('all');setGoal('all');setActiveWorkspace('models');setFocusSidebarOpen(true)}}>Explorar todos os modelos sem responder</button></>:<>
      <h2 id="cms-start-title">{onboardingStep===1?'O que você faz?':onboardingStep===2?'O que seu site precisa fazer?':onboardingStep===3?'Quais seções fazem sentido para você?':'Organize a ordem do seu site'}</h2>
      <p>{onboardingStep===1?'Marque todas as áreas que combinam com seu trabalho.':onboardingStep===2?'Escolha um ou mais objetivos.':onboardingStep===3?'Estas sugestões consideram suas respostas. Marque o que quiser ou explore a biblioteca completa.':'Arraste as seções ou use as setas para organizar a página de cima para baixo. Você poderá mudar a ordem depois.'}</p>
      {onboardingStep===1?<div className="cms-start-choices">{SITE_FAMILIES.filter(([id])=>id!=='all').map(([id,label])=><StartChoice key={id} label={label} selected={onboardingFamily.includes(id)} onClick={()=>setOnboardingFamily(current=>toggleChoice(current,id))}/>)}</div>:onboardingStep===2?<div className="cms-start-choices">{GOALS.filter(([id])=>id!=='all').map(([id,label])=><StartChoice key={id} label={label} selected={onboardingGoal.includes(id)} onClick={()=>setOnboardingGoal(current=>toggleChoice(current,id))}/>)}</div>:onboardingStep===3?<><div className="cms-starter-library-tools"><input aria-label="Buscar seções" placeholder="Buscar seções…" value={starterSearch} onChange={event=>setStarterSearch(event.target.value)}/><button type="button" className="cms-secondary-link" aria-pressed={showAllStarter} onClick={()=>setShowAllStarter(value=>!value)}>{showAllStarter?'Ver recomendações':'Explorar todas as seções'} ({starterCatalog.length})</button></div><div className="cms-starter-sections">{shownStarterTypes.map(type=><label key={type} className="cms-starter-section"><input type="checkbox" checked={starterTypes.includes(type)} onChange={()=>setStarterTypes(current=>toggleChoice(current,type))}/><span><strong>{VISUAL_SECTION_TYPES[type]}</strong><small>{STARTER_DETAILS[type]||SITE_BLOCKS[type]?.description||'Adicione e personalize esta seção.'}</small></span>{suggestedTypes.includes(type)&&<span className="cms-starter-recommended">Sugerida</span>}</label>)}</div></>:<ol className="cms-starter-order" aria-label="Ordem inicial das seções">{starterTypes.map((type,index)=><li key={type} draggable onDragStart={event=>{starterDrag.current=type;event.dataTransfer.setData('text/plain',type);event.dataTransfer.effectAllowed='move'}} onDragEnd={()=>{starterDrag.current=null}} onDragOver={event=>event.preventDefault()} onDrop={event=>{event.preventDefault();dropStarter(type)}}><span className="cms-starter-grip" aria-hidden="true">⠿</span><span className="cms-starter-number">{index+1}</span><strong>{VISUAL_SECTION_TYPES[type]}</strong><button type="button" className="cms-secondary-link" aria-label={'Subir '+VISUAL_SECTION_TYPES[type]} disabled={index===0} onClick={()=>moveStarter(type,-1)}>↑</button><button type="button" className="cms-secondary-link" aria-label={'Descer '+VISUAL_SECTION_TYPES[type]} disabled={index===starterTypes.length-1} onClick={()=>moveStarter(type,1)}>↓</button></li>)}</ol>}
      <div className="cms-start-selection-summary" role="status">{(onboardingStep===1?onboardingFamily:onboardingStep===2?onboardingGoal:starterTypes).length} selecionadas · {onboardingStep===1?onboardingFamily.map(id=>SITE_FAMILIES.find(item=>item[0]===id)?.[1]).join(' · '):onboardingStep===2?onboardingGoal.map(id=>GOALS.find(item=>item[0]===id)?.[1]).join(' · '):starterTypes.map(type=>VISUAL_SECTION_TYPES[type]).join(' · ')}</div>
      <footer><button type="button" className="cms-secondary-link" onClick={()=>setOnboardingStep(step=>step-1)}>Voltar</button><button type="button" className="cms-primary-button" disabled={onboardingStep===1?!onboardingFamily.length:onboardingStep===2?!onboardingGoal.length:!starterTypes.length} onClick={()=>{if(onboardingStep===1)setOnboardingStep(2);else if(onboardingStep===2){if(onboardingPath==='blank'){setStarterTypes(current=>current.length?current:suggestedTypes);setStarterSearch('');setOnboardingStep(3)}else openGuidedModels()}else if(onboardingStep===3)setOnboardingStep(4);else startBlankSite(starterTypes)}}>{onboardingStep===1?'Continuar':onboardingStep===2?onboardingPath==='blank'?'Sugerir seções':'Ver recomendações' :onboardingStep===3?'Organizar seções':'Criar meu site'}</button></footer>
      {onboardingPath==='blank'&&<button type="button" className="cms-secondary-link cms-start-skip" onClick={()=>startBlankSite([])}>Começar sem sugestões</button>}</>}

    </dialog>
    <dialog ref={modelDemoDialogRef} className="cms-model-demo-dialog" aria-labelledby="cms-model-demo-title" onCancel={event=>{event.preventDefault();setRealModelPreview(null)}} onKeyDown={event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();setRealModelPreview(null)}}}>
      {demoPreset&&<><header className="cms-model-demo-header"><div className="cms-model-demo-title"><button type="button" className="cms-secondary-link" onClick={()=>setRealModelPreview(null)}>← Voltar à galeria</button><div><h2 id="cms-model-demo-title">{demoPreset.title}</h2><small>Site demonstrativo · conteúdo fictício</small></div></div><div className="cms-model-demo-actions"><button type="button" className="cms-primary-button" disabled={!canChange||saving} onClick={()=>{setRealModelPreview(null);previewLayoutPreset(demoPreset)}}>Experimentar no meu site →</button></div></header>
      <div className="cms-model-demo-controls"><div role="group" aria-label="Dispositivo da demonstração">{[['desktop','Computador'],['tablet','Tablet'],['mobile','Celular']].map(([id,label])=><button key={id} type="button" className="cms-secondary-link" aria-pressed={modelDemoDevice===id} onClick={()=>setModelDemoDevice(id)}>{label}</button>)}</div><small>Role para explorar todas as seções e use a navegação do site.</small></div>
      <div className="cms-model-demo-stage" data-device={modelDemoDevice}><iframe key={demoPreset.id} ref={modelDemoFrameRef} title={'Demonstração completa de '+demoPreset.title} src={'/?layout_preview=1&studio_demo='+encodeURIComponent(demoPreset.id)} sandbox="allow-scripts allow-same-origin" scrolling="yes"/></div><div className="cms-model-demo-floating" role="group" aria-label="Navegar entre demonstrações"><button type="button" aria-label="Demonstração anterior" title="Modelo anterior" disabled={visibleModels.length<2} onClick={()=>stepDemo(-1)}>←</button><span><strong>{Math.max(0,visibleModels.findIndex(model=>model.id===demoPreset.id))+1} de {visibleModels.length}</strong><small>{demoPreset.title}</small></span><button type="button" aria-label="Próxima demonstração" title="Próximo modelo" disabled={visibleModels.length<2} onClick={()=>stepDemo(1)}>→</button><button type="button" className="cms-demo-hint-toggle" aria-label="Ajuda da demonstração" title="Ajuda" aria-expanded={demoHintOpen} onClick={()=>demoHintOpen?dismissDemoHint():setDemoHintOpen(true)}>?</button>{demoHintOpen&&<aside className="cms-demo-navigation-hint" aria-label="Dica de navegação dos modelos"><strong>Explore antes de escolher</strong><p>Role o site para conhecer as seções. Use as setas para experimentar outros modelos, sem alterar seu rascunho.</p><button type="button" onClick={dismissDemoHint}>Entendi</button></aside>}</div></>}
    </dialog>
    {focusMode&&workspaceNavigation}
    <header className="cms-library-heading"><div><p className="cms-eyebrow">APARÊNCIA DO PORTFÓLIO</p><h1>Layout<span>.</span></h1><p>Personalize a composição e as cores vendo o resultado antes de salvar.</p></div>
      <div className="cms-layout-heading-actions">{site&&<a className="cms-secondary-link" href={'/painel/?workspace=sites&site='+encodeURIComponent(String(site.id))+'&view=overview'}>Visão geral do site</a>}<button type="button" className="cms-secondary-link" disabled={!canChange||saving} onClick={canResumeOnboarding?resumeOnboarding:reopenOnboarding}>{canResumeOnboarding?'Retomar criação guiada':'Testar primeiro acesso'}</button><button type="button" className="cms-primary-button" onClick={enterFocus}>⛶ Modo foco</button><button type="button" className="cms-secondary-link cms-layout-preview-toggle" onClick={()=>setPreviewOpen(value=>!value)}>{previewOpen?'Ocultar janela flutuante':'◉ Abrir janela flutuante'}</button>{!site&&<a className="cms-secondary-link" href="/" target="_blank" rel="noreferrer">Site publicado ↗</a>}</div>
    </header>
    <div className="cms-layout-intro"><span className="cms-layout-intro-mark" aria-hidden="true">✳</span><div><strong>Experimente sem medo</strong><p>As mudanças aparecem na prévia e ficam apenas neste editor até você salvar. Testar combinações não altera o site publicado.</p></div></div>
    <div id="cms-layout-focus-sidebar" ref={focusWorkspaceRef} data-auto-hidden={sidebarFaded||undefined} onPointerEnter={()=>setSidebarFaded(false)} onPointerLeave={event=>{if(!focusMode||!focusSidebarOpen||activeWorkspace==='models'||event.pointerType!=='mouse'||!window.matchMedia('(hover:hover) and (pointer:fine)').matches)return;const panel=event.currentTarget,r=panel.getBoundingClientRect();if(panel.matches(':has(:focus-visible,input:not([type=radio]):not([type=checkbox]):focus,textarea:focus,select:focus,[contenteditable=true]:focus,[data-drag-over=true],.drag-over)'))return;if(event.clientX>=r.right-2&&event.clientY>=r.top&&event.clientY<=r.bottom){setSidebarFaded(true);closeOptionPreview()}}} className={"cms-layout-workspace"+(hoverPreviewMounted&&hoveredOption?" has-hover-preview":"")}>
      <form className="cms-layout-form" onSubmit={save}>
        {!focusMode&&workspaceNavigation}
        {focusMode&&<div className="cms-focus-panel-heading"><div><strong>{workspaceNames.find(item=>item[0]===activeWorkspace)?.[1]}</strong><small>{workspaceNames.find(item=>item[0]===activeWorkspace)?.[2]}</small></div><button type="button" className="cms-workspace-help-toggle" aria-label="Dicas deste menu" title="Dicas deste menu" aria-expanded={Boolean(currentWorkspaceHint)} onClick={()=>currentWorkspaceHint?setWorkspaceHint(null):showWorkspaceHint(activeWorkspace,true)}>?</button><button type="button" aria-label="Fechar painel de ajustes" onClick={()=>{closeOptionPreview();setFocusSidebarOpen(false)}}>×</button></div>}
        {currentWorkspaceHint&&<aside className="cms-workspace-hint" aria-label="Dica deste menu"><header><small>DICA {workspaceHint.index+1} DE {WORKSPACE_HINTS[activeWorkspace].length}</small><button type="button" aria-label="Dispensar dica deste menu" onClick={()=>setWorkspaceHint(null)}>×</button></header><strong>{currentWorkspaceHint[0]}</strong><p>{currentWorkspaceHint[1]}</p><button type="button" className="cms-secondary-link" onClick={()=>workspaceHint.index+1<WORKSPACE_HINTS[activeWorkspace].length?setWorkspaceHint({...workspaceHint,index:workspaceHint.index+1}):setWorkspaceHint(null)}>{workspaceHint.index+1<WORKSPACE_HINTS[activeWorkspace].length?"Próxima dica →":"Entendi"}</button></aside>}
        <div className="cms-save-state" role="status" aria-live="polite"><span className="cms-save-state-dot"/>{hasChanges?'Alterações ainda não salvas':'Tudo salvo'}</div>
        {previewingPreset&&!focusMode&&<p className="cms-layout-help" role="status">Modelo base: <strong>{previewingPreset.title}</strong> · {({real:'Meu conteúdo',fill:'Meu conteúdo + exemplos',example:'Conteúdo de exemplo'})[contentMode]}. As alterações continuam ativas ao trocar de aba.</p>}
        {activeWorkspace === 'models' && <section className="cms-layout-presets" ref={presetSectionRef} aria-label="Galeria de modelos de site">
          <div className="cms-layout-section-heading"><div><p className="cms-eyebrow">PONTO DE PARTIDA</p><h2>{guidedModels?'Modelos recomendados':'Modelos de site'}</h2></div><span className="cms-layout-preset-count">{visibleModels.length} modelos</span></div>
          <p className="cms-layout-help">{guidedModels?'Selecionamos pontos de partida para suas áreas e objetivos.':'Escolha uma direção visual, experimente a prévia e personalize tudo depois.'} Abra o site completo para navegar antes de experimentar no seu rascunho.</p>{guidedModels&&<button type="button" className="cms-secondary-link" onClick={()=>{setGuidedModels(false);setGoal('all');setModelFamily('all')}}>Explorar todos os modelos</button>}
          <details className="cms-panel-secondary"><summary>Outras opções de início</summary>{canResumeOnboarding&&<button type="button" className="cms-secondary-link" onClick={resumeOnboarding}>Continuar criação guiada</button>}<button type="button" className="cms-secondary-link" disabled={!canChange||saving} onClick={reopenOnboarding}>{onboardingTest?'Reiniciar teste de primeiro acesso':'Testar primeiro acesso'}</button>
          {(onboardingTest||emptySiteEligible&&!hasChanges)&&!settings.page_schema&&<button type="button" className="cms-secondary-link" onClick={()=>{setOnboardingPath('blank');setOnboardingStep(1);setOnboardingOpen(true)}}>＋ Criar do zero</button>}</details>
          <div className="cms-model-filter-bar"><label>Buscar modelos<input value={modelSearch} onChange={event=>{setGuidedModels(false);setModelSearch(event.target.value)}} placeholder="Buscar por nome ou atividade"/></label><button type="button" className="cms-secondary-link" aria-expanded={advancedModels} onClick={()=>setAdvancedModels(v=>!v)}><ControlIcon id="tools"/> Filtros</button><button type="button" className="cms-secondary-link" title="Favoritos" aria-label="Meus favoritos" aria-pressed={onlyFavorites} onClick={()=>setOnlyFavorites(v=>!v)}>{onlyFavorites?'★':'☆'} {favoriteIds.length}</button></div><div className="cms-model-filters" hidden={!advancedModels}><label>O que você quer alcançar?<select value={goal} onChange={event=>{setGuidedModels(false);setGoal(event.target.value);setModelFamily('all')}}>{GOALS.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label><label>Tipo de site<select value={modelFamily} onChange={event=>{setGuidedModels(false);setModelFamily(event.target.value)}}>{SITE_FAMILIES.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label></div>
          {!visibleModels.length&&<p>Nenhum modelo encontrado. Experimente outra busca ou salve seus favoritos.</p>}
          <div className="cms-layout-preset-grid">
            {visibleModels.map(preset=><article className="cms-layout-preset-card" key={preset.id}>
              <ModelCardPreview preset={preset} paused={Boolean(demoPreset)||isComparingPreset} onOpen={()=>openModelDemo(preset.id)}/>
              <div className="cms-model-card-details"><div className="cms-layout-preset-copy"><small>{preset.signature?'Coleção assinatura · ':''}{preset.kind}</small><strong>{preset.title}</strong><p>{preset.description}</p><div className="cms-layout-preset-tags"><span>{({editorial:'Editorial',carousel:'Carrossel',immersive:'Imersivo',masonry:'Mosaico',filmstrip:'Película',timeline:'Linha do tempo',stack:'Camadas',spotlight:'Destaque',brutalist:'Brutalista',museum:'Museu',cinematic:'Cinemático',swiss:'Grid suíço','tattoo-book':'Flashbook','contact-sheet':'Mesa de seleção','accordion-gallery':'Arquivo expansível','diptych':'Dípticos'})[preset.settings.presentation_mode]}</span><span>{({curtain:'Cortina',dropdown:'Dropdown',sidebar:'Lateral',rail:'Trilho',dock:'Dock',index:'Índice',topbar:'Menu superior'})[preset.settings.navigation_mode]}</span></div></div><div className="cms-model-card-actions">
              <button type="button" className="cms-primary-button cms-model-live-toggle" onClick={()=>openModelDemo(preset.id)}>Ver site completo <span aria-hidden="true">↗</span></button><button type="button" className="cms-model-favorite" aria-pressed={favoriteIds.includes(preset.id)} aria-label={(favoriteIds.includes(preset.id)?'Remover dos favoritos: ':'Favoritar modelo: ')+preset.title} onClick={()=>toggleFavorite(preset.id)}>{favoriteIds.includes(preset.id)?'★':'☆'}</button><button type="button" className="cms-layout-preset-apply" aria-pressed={previewingPresetId===preset.id} onClick={()=>previewLayoutPreset(preset)} disabled={!canChange||saving} aria-label={'Visualizar modelo no meu site'}>Experimentar no meu site <span>→</span></button></div></div>
            </article>)}
          </div>
        </section>}
        {activeWorkspace === 'history' && <section className="cms-layout-version-tools">
          <div className="cms-layout-section-heading"><div><p className="cms-eyebrow">VERSÕES E RASCUNHO</p><h2>Histórico de alterações</h2></div></div>
          <p className="cms-layout-help">Experimente versões anteriores ou desfaça mudanças sem precisar escolher outro modelo. O site só muda ao salvar.</p>
          {!saved.page_schema&&<div className="cms-layout-help"><strong>Design original do seu site</strong><p>Seu site publicado permanece na estrutura original até você salvar um novo modelo.</p>{settings.page_schema&&<button type="button" className="cms-secondary-link" onClick={()=>{if(window.confirm('Voltar ao design original e descartar alterações ainda não salvas?'))discard()}}>Voltar ao design original</button>}</div>}
          <CmsDesignHistory onPreview={previewRevision} disabled={!canChange||saving||showPublished} versionKey={saved}/>
          <div className="cms-layout-version-actions"><button type="button" className="cms-secondary-link" disabled={!canChange||saving||!history.past.length} onClick={()=>restoreDraft('undo')}>Desfazer</button><button type="button" className="cms-secondary-link" disabled={!canChange||saving||!history.future.length} onClick={()=>restoreDraft('redo')}>Refazer</button><button type="button" className="cms-secondary-link" disabled={!hasChanges||saving} onClick={()=>{if(window.confirm('Descartar as alterações não salvas?'))discard()}}>Descartar rascunho</button><button type="button" className="cms-secondary-link" disabled={!canChange||saving||showPublished} onClick={()=>{if(window.confirm('Restaurar os ajustes visuais padrão, mantendo as seções?'))reset()}}>Restaurar ajustes padrão</button></div>
        </section>}
        {activeWorkspace === 'content' && <section className="cms-layout-content-tools"><div className="cms-layout-section-heading"><div><p className="cms-eyebrow">ESTRUTURA</p><h2>Páginas e seções</h2></div></div><p className="cms-layout-help">Selecione uma página para vê-la na prévia. Organize o conteúdo aqui ou edite a seção diretamente no site. Tudo faz parte do mesmo rascunho.</p><fieldset disabled={showPublished||!canChange||saving} style={{border:0,padding:0,margin:0,minWidth:0}}><CmsPageComposer integrated value={settings.page_schema} selectedPageId={selectedPreviewPage?.id} onSelectPage={id=>{setPreviewPageId(id);setPreviewFocus('page');setVisualEditing(true);closeOptionPreview()}} onEnable={()=>{setSettings(current=>{if(current.page_schema)return current;const schema=buildPresetPageSchema(null);const sections=schema.pages[0].sections;schema.pages[0].sections=[...sections.slice(0,-1),...(current.custom_sections||[]).map(item=>({id:'custom-'+item.id.slice(0,40),type:'custom',settings:{custom_section_id:item.id}})),...sections.slice(-1)];return {...current,page_schema:schema}})}} onChange={page_schema=>setSettings(current=>({...current,page_schema}))}/><details className="cms-integrated-seo"><summary>SEO da página inicial</summary><CmsPageSeo page={{title:'Página inicial',seo:settings.home_seo}} onChange={home_seo=>setSettings(current=>({...current,home_seo}))}/></details></fieldset><button type="button" className="cms-secondary-link" disabled={showPublished||!canChange||saving} onClick={()=>{setVisualEditing(true);closeOptionPreview();if(focusMode)setFocusSidebarOpen(false);else inlinePreviewSectionRef.current?.scrollIntoView({block:'start'})}}>Editar na prévia ↗</button></section>}
        {activeWorkspace==='identity'&&<div className="cms-panel-tabs" role="group" aria-label="Área da identidade">{[['palette','Paletas'],['colors','Cores'],['type','Fontes']].map(([id,label])=><button type="button" key={id} aria-pressed={identityTab===id} onClick={()=>{setIdentityTab(id);setExpandedFields({});closeOptionPreview()}}>{label}</button>)}</div>}
        {activeWorkspace === 'identity' && identityTab!=='type' && <section className="cms-layout-color-panel">
          <div className="cms-layout-section-heading"><div><p className="cms-eyebrow">IDENTIDADE VISUAL</p><h2>{identityTab==='palette'?'Escolha uma paleta':'Ajuste as cores'}</h2></div><span className="cms-layout-color-chip" style={{background:settings[colorKey('color_accent')]}}/></div>
          <p className="cms-layout-help">Cada tema tem sua própria identidade. Alterar o claro não modifica o escuro, e vice-versa.</p>
          <div className="cms-layout-theme-tabs" role="group" aria-label="Tema que está sendo editado"><button type="button" className={editingTheme==='dark'?'active':''} aria-pressed={editingTheme==='dark'} onClick={()=>setEditingTheme('dark')}>Tema escuro</button><button type="button" className={editingTheme==='light'?'active':''} aria-pressed={editingTheme==='light'} onClick={()=>setEditingTheme('light')}>Tema claro</button></div>
          <p className="cms-layout-active-theme">Editando as cores do tema {editingTheme==='dark'?'escuro':'claro'}.</p>
          {identityTab==='palette'&&<><CmsImagePalette disabled={!canChange||saving} onApply={applyPalette} accessibleColor={accessibleColor}/><div className="cms-layout-palettes">{PALETTES.map(palette=><button type="button" className={'cms-layout-palette'+(paletteIsActive(palette)?' selected':'')} key={palette.name} onPointerEnter={event=>previewPalette(palette,event)} onMouseEnter={event=>previewPalette(palette,event)} onFocus={event=>previewPalette(palette,event)} onClick={()=>applyPalette(palette)} aria-pressed={paletteIsActive(palette)} aria-label={'Aplicar paleta '+palette.name}><span className="cms-layout-palette-swatches">{(editingTheme==='dark'?palette.darkColors:palette.lightColors).map(color=><i key={color} style={{background:color}}/>)}</span><strong>{palette.name}</strong></button>)}</div></>}
          {identityTab==='colors'&&<><div className="cms-layout-colors">{COLOR_FIELDS.map(([name,label,detail])=><label className="cms-layout-color-field" key={name} onPointerEnter={event=>showOptionPreview(colorKey(name),settings[colorKey(name)],label,detail,event)} onMouseEnter={event=>showOptionPreview(colorKey(name),settings[colorKey(name)],label,detail,event)} onFocus={event=>showOptionPreview(colorKey(name),settings[colorKey(name)],label,detail,event)}><span><strong>{label}</strong><small>{detail}</small></span><span className="cms-layout-color-input"><input type="color" value={settings[colorKey(name)]} onChange={event=>change(name,event.target.value)} disabled={!canChange||saving} aria-label={label+' — tema '+(editingTheme==='dark'?'escuro':'claro')}/><code>{settings[colorKey(name)].toUpperCase()}</code></span></label>)}</div>
          <div className={'cms-layout-contrast '+(contrast>=4.5?'good':'warning')} role="status"><span>{contrast>=4.5?'✓':'!'}</span><div><strong>{contrast>=4.5?'Contraste automático ativo':'Verifique a combinação de cores'}</strong><small>{'Menor contraste após o ajuste automático: '+contrast.toFixed(2)+':1. Texto principal, secundário e destaques são corrigidos separadamente para cada superfície.'}</small></div></div></>}
        </section>}
        <div className="cms-layout-fields">{activeWorkspace==='experience'&&!hasExplorableGallery(settings.page_schema)&&<p className="cms-layout-help">Este site ainda não contém uma galeria ou coleção de obras. Adicione uma seção de galeria para personalizar as formas de exploração. Os demais blocos possuem seus próprios formatos.</p>}{FIELD_GROUPS.filter(group => activeWorkspace === 'identity' ? identityTab==='type'&&group.id === 'typography' : group.id === activeWorkspace).map(group=><details open className="cms-layout-field-group" key={group.id}><summary className="cms-layout-group-heading"><div><p className="cms-eyebrow">PERSONALIZAÇÃO</p><h2>{group.title}</h2><p>{group.description}</p></div></summary><div className="cms-layout-group-fields">{FIELDS.filter(field=>field.group===group.id && (!GALLERY_FIELDS.has(field.name)||hasExplorableGallery(settings.page_schema)) && (field.name!=='gallery_secondary_mode'||settings.gallery_view_count==='2') && (field.name!=='gallery_columns'||hasColumnControl)).map(field=><fieldset className="cms-layout-field" key={field.name} disabled={!canChange||saving}><legend>{<button type="button" className="cms-layout-field-toggle" aria-expanded={expandedFields[field.name]??false} aria-controls={'design-field-'+field.name} onClick={()=>setExpandedFields(current=>({[field.name]:!current[field.name]}))}><span>{field.title}<small>{field.options.find(([value])=>value===settings[field.name])?.[1]||''}</small></span><span aria-hidden="true">{(expandedFields[field.name]??false)?'−':'+'}</span></button>}</legend><div id={'design-field-'+field.name} hidden={!(expandedFields[field.name]??false)}><p>{field.description}{field.name==='gallery_columns'&&columnGalleryMode!==settings.presentation_mode&&' A prévia mostrará a experiência alternativa.'}</p><div className="cms-layout-options">{field.options.filter(([value])=>(field.name!=='navigation_mode'||value!=='topbar'||Boolean(settings.page_schema))&&(!['presentation_mode','gallery_secondary_mode'].includes(field.name)||supportsGalleryMode(value,settings.page_schema))&&(field.name!=='gallery_secondary_mode'||value!==settings.presentation_mode)&&(field.name!=='caption_style'||value!=='side'||SIDE_CAPTION_MODES.has(settings.presentation_mode))).map(([value,label,detail])=><label className={'cms-layout-option'+(settings[field.name]===value?' selected':'')} key={value} onPointerEnter={event=>showOptionPreview(field.name,value,label,detail,event)} onPointerDown={()=>{selectingOptionRef.current=true;closeOptionPreview()}} onPointerUp={()=>{selectingOptionRef.current=false}} onPointerCancel={()=>{selectingOptionRef.current=false}} onFocus={event=>{if(!selectingOptionRef.current){ignoreWorkspaceScrollRef.current=true;window.requestAnimationFrame(()=>{ignoreWorkspaceScrollRef.current=false});showOptionPreview(field.name,value,label,detail,event)}}} onPointerLeave={event=>{selectingOptionRef.current=false;scheduleOptionPreviewClose(event)}}><input type="radio" name={field.name} value={value} checked={settings[field.name]===value} onClick={()=>{if(settings[field.name]!==value||(['presentation_mode','gallery_secondary_mode','gallery_view_count'].includes(field.name)&&settings.page_schema?.pages?.some(page=>page.sections.some(section=>section.settings?.gallery_mode))))change(field.name,value);else closeOptionPreview()}} onChange={()=>{if(settings[field.name]!==value)change(field.name,value)}}/><span className="cms-layout-option-copy"><strong>{label}</strong><small>{detail}</small></span><span className="cms-layout-option-check" aria-hidden="true">✓</span></label>)}</div></div></fieldset>)}</div></details>)}
        </div>
        {!focusMode&&error&&<div className="cms-editor-message error" role="alert">{error}</div>}{!focusMode&&notice&&<div className="cms-editor-message success" role="status">{notice}</div>}
        <div className="cms-editor-actions"><span>{canChange?'Salvar aplica as escolhas ao portfólio público.':'Você tem acesso de leitura às opções de layout.'}</span><div className="cms-editor-save-actions"><button className="cms-editor-cancel" type="button" onClick={discard} disabled={!hasChanges||saving}>Descartar</button><button className="cms-editor-cancel" type="button" onClick={reset} disabled={!canChange||saving||!hasChanges}>Restaurar padrão</button><button className="cms-primary-button" type="submit" disabled={onboardingTest||showPublished||!canChange||saving||!hasChanges}>{saving?'Salvando…':'Salvar personalização'} <span>↗</span></button></div></div>
      </form>
      {hoverPreviewWarm&&createPortal(
        <aside ref={hoverFloating.refs.setFloating}
          className={'cms-layout-hover-preview cms-layout-hover-preview-floating'+(hoveredOption?'':' is-warming')}
          aria-label="Prévia temporária da opção"
          aria-hidden={hoveredOption?undefined:true}
          data-device={hoverDevice.label.toLowerCase()}
          data-comparison-phase={hoveredOption?hoverComparisonPhase:'idle'}
          style={{...hoverFloating.floatingStyles,width:`min(600px, calc(100vw - 32px))`,boxSizing:'border-box',zIndex:2147483000,pointerEvents:'none'}}>
          <header className="cms-layout-hover-preview-heading">
            <div><p className="cms-eyebrow">PRÉVIA DA ALTERAÇÃO · {hoverDevice.label.toUpperCase()}</p><strong>{hoverPreviewOption?.label}</strong><small>{hoverPreviewOption?.detail}</small></div>
            <button type="button" aria-label="Fechar prévia temporária" onClick={closeOptionPreview}>×</button>
          </header>
          <div className="cms-hover-comparison" aria-label="Comparação antes e depois">
            <span className={hoverComparisonPhase==='before'?'is-active':''}><b>Antes</b><small>{hoverBeforeLabel}</small></span>
            <span aria-hidden="true" className="cms-hover-comparison-arrow">→</span>
            <span className={hoverComparisonPhase==='after'?'is-active':''}><b>Depois</b><small>{hoverPreviewOption?.label}</small></span>
          </div>
          <div className="cms-layout-hover-preview-frame" style={{height:Math.min(640,hoverStageHeight),maxHeight:'calc(100vh - 155px)'}}>
            <div className="cms-layout-hover-preview-stage" style={{width:hoverStageWidth,height:hoverStageHeight}}>
              <iframe ref={hoverPreviewIframeRef} title={`Prévia interativa do portfólio em ${hoverDevice.label}`} src={(hoverPreviewOption?.pageSlug&&hoverPreviewOption.pageSlug!=='inicio'?'/'+hoverPreviewOption.pageSlug:'/')+'?layout_preview=1&layout_preview_compact=1'+previewSuffix} onLoad={()=>hoverDeliveryRef.current?.()} loading="eager" scrolling="auto" tabIndex={-1} style={{width:hoverDevice.width,height:hoverDevice.height,display:'block',border:0,transform:`scale(${hoverPreviewScale})`,transformOrigin:'top left',pointerEvents:'none'}}/>
            </div>
          </div>

      <p className="cms-layout-preview-caption">Viewport real de {hoverDevice.width}px · escala visual {Math.round(hoverPreviewScale*100)}%. Esta prévia é apenas visual; use o iframe completo abaixo para interagir.</p>
        </aside>,
        document.body
      )}
      {previewOpen&&<aside className={'cms-layout-preview-panel floating'+(previewMaximized?' maximized':'')} aria-label="Janela flutuante de prévia" style={previewMaximized?undefined:{left:previewPosition.x,top:previewPosition.y,width:previewSize.width,height:previewSize.height}}><div className="cms-layout-preview-heading" onPointerDown={startPreviewDrag} onPointerMove={movePreviewDrag} onPointerUp={stopPreviewDrag} onPointerCancel={stopPreviewDrag}><div><p className="cms-eyebrow">PRÉVIA AO VIVO</p><strong>Seu portfólio</strong><small className="cms-layout-preview-drag-hint">Arraste para mover</small></div><div className="cms-layout-preview-window-actions"><span>{showPublished?'Design publicado':'Não publicado'}</span><button className="cms-preview-window-button" type="button" aria-label={previewMaximized?'Restaurar janela':'Maximizar janela'} title={previewMaximized?'Restaurar':'Maximizar'} onClick={()=>setPreviewMaximized(value=>!value)}><svg viewBox="0 0 20 20" aria-hidden="true">{previewMaximized?<path d="M7 3v2H5v10h10v-2h2v4H3V3h4zm3 0h7v7h-2V6.4l-6.3 6.3-1.4-1.4L13.6 5H10V3z"/>:<path d="M3 3h14v14H3V3zm2 2v10h10V5H5z"/>}</svg></button><button className="cms-preview-window-button close" type="button" aria-label="Fechar janela flutuante" title="Fechar" onClick={()=>setPreviewOpen(false)}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15"/></svg></button></div></div><div className="cms-layout-preview-devices" role="group" aria-label="Tamanho da prévia">{Object.entries(PREVIEW_DEVICES).map(([key,device])=><button key={key} type="button" className={previewDevice===key?'active':''} aria-pressed={previewDevice===key} aria-label={device.label} title={device.label} onClick={()=>setPreviewDevice(key)}><ControlIcon id={key}/></button>)}</div><div className="cms-layout-preview-frame cms-layout-preview-frame-scaled" ref={previewViewportRef} data-device={previewDevice} data-preview-scale={previewScale.toFixed(3)}><div className="cms-layout-preview-stage cms-layout-preview-stage-scaled" style={{width:previewStageWidth,height:previewStageHeight}}><iframe ref={previewIframeRef} title={`Prévia flutuante em ${PREVIEW_DEVICES[previewDevice].label}`} src={previewUrl} onLoad={handlePreviewFrameLoad} loading="eager" scrolling="no" style={{width:previewWidth,height:previewDocumentHeight,transform:`scale(${previewScale})`,transformOrigin:'top left'}}/></div></div><p className="cms-layout-preview-caption">A página é reduzida para caber inteira na largura do modal. Role verticalmente para percorrer o conteúdo; nada será publicado até salvar.</p>{!previewMaximized&&<button className="cms-preview-resize-handle" type="button" aria-label="Redimensionar janela de prévia" title="Arraste para redimensionar" onPointerDown={startPreviewResize} onPointerMove={movePreviewResize} onPointerUp={stopPreviewResize} onPointerCancel={stopPreviewResize}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 15 15 5M10 15l5-5"/></svg></button>}</aside>}
    </div>
    <section className={'cms-layout-inline-preview'+(previewingPreset?' is-preset-preview':'')} ref={inlinePreviewSectionRef} aria-label="Prévia completa do portfólio">
      <div className="cms-layout-preview-heading"><div><p className="cms-eyebrow">{'PRÉVIA DO PORTFÓLIO'}</p><strong>{previewingPreset?previewingPreset.title:'Portfólio em tamanho real'}</strong></div><span>Prévia privada</span></div>
      {isComparingPreset&&previewingPreset&&<div className="cms-layout-preset-preview-controls" aria-label="Navegar pelos modelos de portfólio">
        <div className="cms-layout-preset-preview-nav"><button type="button" onClick={()=>stepPreviewPreset(-1)} aria-label="Modelo anterior">←</button><span>{LAYOUT_PRESETS.findIndex(preset=>preset.id===previewingPreset.id)+1} de {LAYOUT_PRESETS.length}</span><button type="button" onClick={()=>stepPreviewPreset(1)} aria-label="Próximo modelo">→</button></div>
        <div className="cms-layout-preset-preview-actions"><button type="button" className="cms-editor-cancel" onClick={cancelPreviewPreset}>Voltar sem escolher</button><button type="button" className="cms-primary-button" onClick={confirmPreviewPreset}>Confirmar este layout <span>✓</span></button></div>
      </div>}
      <div className={'cms-layout-canvas-toolbar'+(canvasControlsOpen?' canvas-controls-open':' canvas-controls-minimized')} data-section-library-open={sectionLibraryOpen||undefined}><button type="button" className="cms-canvas-tools-toggle cms-icon-control" aria-expanded={canvasControlsOpen} aria-label={canvasControlsOpen?'Recolher controles da prévia':'Mostrar controles da prévia'} title={canvasControlsOpen?'Recolher controles da prévia':'Mostrar controles da prévia'} onClick={()=>{setCanvasControlsOpen(v=>!v);setPreviewOptionsOpen(false);setGuideOpen(false)}}><ControlIcon id={canvasControlsOpen?'collapse':'tools'}/></button><button type="button" className="cms-secondary-link cms-editor-hint-toggle" aria-label="Dicas do editor" title="Dicas do editor" aria-expanded={guideOpen&&hintIndex<EDITOR_HINTS.length&&!focusSidebarOpen&&!previewOptionsOpen} onClick={()=>{if(guideOpen&&hintIndex<EDITOR_HINTS.length&&!focusSidebarOpen&&!previewOptionsOpen)setGuideOpen(false);else restartHints()}}>?</button>{focusMode&&guideOpen&&hintIndex<EDITOR_HINTS.length&&!focusSidebarOpen&&!previewOptionsOpen&&!onboardingOpen&&!demoPreset&&<aside className="cms-editor-hint" aria-label="Dica do editor"><header><small>DICA {hintIndex+1} DE {EDITOR_HINTS.length}</small><button type="button" className="cms-secondary-link" aria-label="Dispensar dicas" onClick={dismissHints}>×</button></header><strong>{EDITOR_HINTS[hintIndex].title}</strong><p>{EDITOR_HINTS[hintIndex].body}</p><footer><button type="button" className="cms-secondary-link" onClick={dismissHints}>Não mostrar mais</button><button type="button" className="cms-secondary-link" onClick={()=>hintIndex===EDITOR_HINTS.length-1?dismissHints():setHintProgress(hintIndex+1)}>{hintIndex===EDITOR_HINTS.length-1?'Entendi':'Próxima →'}</button></footer></aside>}<button type="button" className="cms-secondary-link cms-preview-options-toggle" aria-expanded={previewOptionsOpen} aria-controls="cms-preview-options" aria-label="Opções da prévia ···" title="Configurar visualização" onClick={()=>{setPreviewOptionsOpen(value=>!value);setGuideOpen(false);setFocusSidebarOpen(false)}}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="3" fill="var(--cms-panel,#191a17)"/><circle cx="15" cy="17" r="3" fill="var(--cms-panel,#191a17)"/></svg></button><div id="cms-preview-options" className={"cms-preview-options"+(previewOptionsOpen?" is-open":"")}><button type="button" className="cms-secondary-link" onClick={present}>⛶ Apresentar em tela cheia</button>{presentationError&&<p role="status" className="cms-canvas-help">{presentationError}</p>}<div className="cms-layout-preview-devices cms-compare-control" role="group" aria-label="Comparar versões do design"><button type="button" className={!showPublished?'active':''} aria-pressed={!showPublished} onClick={()=>{setShowPublished(false);closeOptionPreview()}}>Meu rascunho</button><button type="button" className={showPublished?'active':''} aria-pressed={showPublished} onClick={()=>{setShowPublished(true);closeOptionPreview()}}>Design publicado</button></div>{showPublished&&<p className="cms-canvas-help" role="status">Você está vendo o último design salvo com conteúdo real. O rascunho está preservado. Volte ao rascunho para continuar editando.</p>}<div className="cms-layout-content-switch"><div className="cms-layout-preview-devices" role="group" aria-label="Conteúdo da prévia">{[['real','Meu conteúdo'],['fill','Completar com exemplos'],['example','Conteúdo de exemplo']].map(([mode,label])=><button key={mode} type="button" disabled={showPublished} aria-pressed={contentMode===mode} className={contentMode===mode?'active':''} onClick={()=>{closeOptionPreview();setContentMode(mode)}}>{label}</button>)}</div>{contentMode!=='real'&&<small role="status">{contentMode==='fill'?'Exemplos apenas nas lacunas.':'Conteúdo fictício.'} Só na prévia.</small>}</div></div>
      <div className="cms-layout-preview-devices" role="group" aria-label="Modo da prévia completa"><button type="button" aria-pressed={visualEditing&&!showPublished} className={visualEditing&&!showPublished?'active':''} disabled={showPublished||!canChange||saving} aria-label="Editar visualmente" title="Editar visualmente" onClick={()=>setVisualEditing(true)}><ControlIcon id="edit"/></button><button type="button" aria-pressed={!visualEditing||showPublished} className={!visualEditing||showPublished?'active':''} aria-label="Modo visitante" title="Modo visitante" onClick={()=>{setVisualEditing(false);closeOptionPreview()}}><ControlIcon id="visitor"/></button><button type="button" title="Apresentar em tela cheia" aria-label="Apresentar em tela cheia" onClick={present}><ControlIcon id="expand"/></button>{!focusMode&&<button type="button" aria-label="Editar em foco" title="Editar em foco" onClick={enterFocus}><ControlIcon id="expand"/></button>}</div>
      <div className="cms-layout-preview-devices" role="group" aria-label="Dispositivo da prévia completa">{Object.entries(PREVIEW_DEVICES).map(([key,device])=><button key={key} type="button" className={previewDevice===key?'active':''} aria-pressed={previewDevice===key} aria-label={device.label} title={device.label} onClick={()=>setPreviewDevice(key)}><ControlIcon id={key}/></button>)}</div></div>
      <div className="cms-layout-preview-frame cms-layout-preview-frame-inline cms-layout-preview-frame-scaled" ref={inlinePreviewViewportRef} data-device={previewDevice} data-preview-scale={inlinePreviewScale.toFixed(3)} style={{height:focusMode?undefined:inlinePreviewStageHeight,background:previewCanvasBackground}}><div className="cms-layout-preview-stage cms-layout-preview-stage-inline cms-layout-preview-stage-scaled" style={{width:inlinePreviewStageWidth,height:inlinePreviewStageHeight,background:previewCanvasBackground,marginInline:"auto"}}><iframe ref={inlinePreviewIframeRef} title={`Prévia completa do portfólio em ${PREVIEW_DEVICES[previewDevice].label}`} src={previewUrl} onLoad={handleInlinePreviewFrameLoad} loading="eager" scrolling="yes" style={{width:inlineLogicalWidth,height:inlineLogicalHeight,transform:adaptiveDesktop?'none':`scale(${inlinePreviewScale})`,transformOrigin:'top left'}}/></div></div>
      <p className="cms-layout-preview-caption">Largura ajustada automaticamente ({Math.round(inlinePreviewScale*100)}%). Role para cima e para baixo para percorrer todo o portfólio.</p>
    </section>
    
  </section>
}
