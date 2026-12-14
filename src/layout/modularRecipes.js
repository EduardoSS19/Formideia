import {SITE_BLOCKS} from './siteLibrary.js'
import {RECIPE_ADAPTATION} from './adaptiveLibrary.js'
export const RECIPE_DEFINITIONS={"atlas-explorer":["atlas",["hero","gallery","milestones","resources","about","contact"]],"signal-console":["console",["hero","features","credentials","client-stories","gallery","contact"]],"market-window":["market",["hero","menu","features","locations","faq","contact"]],"paper-trail":["newspaper",["hero","articles","resources","events","about","contact"]],"orbit-community":["orbit",["hero","features","team","events","opportunities","partners","contact"]],"cinema-archive":["projection",["hero","gallery","articles","featured-work","contact"]],"blueprint-practice":["blueprint",["hero","service-list","gallery","client-stories","credentials","contact"]],"course-path":["pathway",["hero","programs","resources","events","faq","contact"]],"campaign-stage":["stage",["hero","features","pricing","cta","faq","contact"]],"editorial-current":["masthead",["hero","rich-text","gallery","about","references","contact"]],"visual-artist":["split-media",["hero","gallery","featured-work","about","references","contact"]],"illustrator":["chapter",["hero","featured-work","gallery","rich-text","about","contact"]],"photographer":["image-cover",["hero","gallery","image","about","contact"]],"photo-filmstrip":["minimal",["hero","gallery","rich-text","image","contact"]],"designer":["split-media",["hero","features","gallery","featured-work","service-list","about","contact"]],"tattoo-artist":["split-media",["hero","gallery","service-list","faq","contact"]],"tattoo-flashbook":["catalog",["hero","tattoo-flash","faq","contact"]],"tattoo-studio":["image-cover",["hero","team","service-list","gallery","events","contact"]],"museum-gallery":["chapter",["hero","featured-work","gallery","references","rich-text","contact"]],"brutalist-type":["poster",["hero","gallery","rich-text","featured-work","contact"]],"architecture-journal":["split-media",["hero","featured-work","gallery","service-list","credentials","contact"]],"motion-screen":["image-cover",["hero","featured-work","gallery","articles","contact"]],"craft-object":["catalog",["hero","gallery","featured-work","rich-text","about","contact"]],"professional-profile":["profile",["hero","credentials","features","gallery","contact"]],"consulting-practice":["service",["hero","service-list","features","team","faq","contact"]],"local-business":["storefront",["hero","menu","service-list","faq","contact"]],"product-launch":["product",["hero","features","pricing","faq","cta","contact"]],"learning-hub":["chapter",["hero","service-list","events","team","faq","contact"]],"editorial-journal":["masthead",["hero","articles","events","credentials","contact"]],"community-center":["mission",["hero","rich-text","features","events","team","cta","contact"]]}
RECIPE_DEFINITIONS["atmosphere"]=["split-media",["hero","gallery","about","contact"]]
RECIPE_DEFINITIONS["act"]=["poster",["hero","gallery","about","contact"]]
RECIPE_DEFINITIONS["folio"]=["chapter",["hero","about","gallery","contact"]]
RECIPE_DEFINITIONS["strata"]=["minimal",["hero","featured-work","gallery","about","contact"]]
RECIPE_DEFINITIONS["fragments"]=["split-media",["hero","gallery","about","contact"]]
RECIPE_DEFINITIONS["horizon"]=["image-cover",["hero","gallery","about","contact"]]
RECIPE_DEFINITIONS["perspective"]=["blueprint",["hero","gallery","about","contact"]]
RECIPE_DEFINITIONS["drummer-live"]=["projection",["hero","gallery","service-list","about","contact"]]
RECIPE_DEFINITIONS["musician-session"]=["profile",["hero","service-list","gallery","credentials","about","contact"]]
export const HERO_VARIANTS=[["atlas","Atlas / exploração"],["console","Console / missão"],["market","Mercado / vitrine"],["newspaper","Jornal / edição"],["orbit","Órbita / comunidade"],["projection","Arquivo / projeção"],["blueprint","Planta / estúdio"],["pathway","Percurso / aprendizado"],["stage","Palco / lançamento"],['masthead','Editorial / manchete'],['split-media','Texto e imagem'],['chapter','Abertura de capítulo'],['image-cover','Imagem de capa'],['minimal','Minimalista'],['catalog','Índice de catálogo'],['poster','Cartaz tipográfico'],['profile','Perfil profissional'],['service','Serviços em destaque'],['storefront','Vitrine'],['product','Apresentação de produto'],['mission','Manifesto']]
const MODEL_BACKDROPS={'atmosphere':'ambient','horizon':'immersive','act':'poster','visual-artist':'ambient','photographer':'immersive','photo-filmstrip':'ambient','motion-screen':'immersive','museum-gallery':'ambient','cinema-archive':'immersive','atlas-explorer':'ambient','brutalist-type':'poster','drummer-live':'immersive'}
const stableIds={hero:'apresentacao',about:'sobre',gallery:'obras',references:'referencias',contact:'contato'}
const EXPERIMENTAL_TITLES={atmosphere:{gallery:"Ensaios",about:"Por trás da lente",contact:"Correspondência"},act:{gallery:"Em cartaz",about:"A companhia",contact:"Nos bastidores"},folio:{gallery:"O livro aberto",about:"Prólogo",contact:"Última página"},strata:{gallery:"Projetos em camadas",about:"Método e matéria",contact:"Vamos construir?"},fragments:{gallery:"Recortes",about:"O arquivo pessoal",contact:"Deixe um recado"},horizon:{gallery:"Diário de travessias",about:"Quem está atrás da câmera",contact:"Próximo destino"},perspective:{gallery:"Obras e espaços",about:"Abordagem",contact:"Planeje seu espaço"}}
const titles={gallery:'Trabalhos',references:'Referências','tattoo-flash':'Flashes disponíveis'}
const MUSIC_TITLES={'drummer-live':{gallery:'Registros demonstrativos',contact:'Contato profissional'},'musician-session':{gallery:'Projetos demonstrativos',contact:'Contato profissional'}}
export function recipeSchema(preset){
 const recipe=RECIPE_DEFINITIONS[preset?.id]
 if(!recipe)return null
 const [variant,types]=recipe
 const [about,contact,footer]=RECIPE_ADAPTATION[preset.id]||['image-left','stacked','minimal']
 return {version:1,engine:'modular',recipe:preset.id,pages:[{id:'inicio',slug:'inicio',title:'Início',published:true,sections:[...types,'footer'].map(type=>({
   id:stableIds[type]||'block-'+type,type,seeded:true,settings:{...(type==='hero'?{variant,show_description:true,...(MODEL_BACKDROPS[preset.id]?{background_style:MODEL_BACKDROPS[preset.id]}:{})}:SITE_BLOCKS[type]?{title:SITE_BLOCKS[type].title,layout:SITE_BLOCKS[type].layout}:titles[type]?{title:titles[type]}:{}),...(EXPERIMENTAL_TITLES[preset.id]?.[type]?{title:EXPERIMENTAL_TITLES[preset.id][type]}:{}),...(MUSIC_TITLES[preset.id]?.[type]?{title:MUSIC_TITLES[preset.id][type]}:{}),...(type==='about'?{layout:about}:type==='contact'?{layout:contact}:type==='footer'?{layout:footer}:{})}
 }))}]}
}
// Existing pages, IDs, text and items are never discarded. A recipe reorders
// existing blocks by type and supplies missing structural blocks without fake data.
export function mergeRecipe(existing,preset){
 const next=recipeSchema(preset)
 if(!next)return existing
 if(!existing?.pages?.length)return next
 const home=existing.pages.find(page=>page.slug==='inicio')||existing.pages[0]
 const used=new Set()
 const sections=[]
 const oldRecipe=recipeSchema({id:existing.recipe})
 const otherPageTypes=new Set(existing.pages.filter(p=>p.id!==home.id).flatMap(p=>p.sections.map(s=>s.type)))
 const sameSettings=(a,b)=>Object.keys(a||{}).length===Object.keys(b||{}).length&&Object.keys(a||{}).every(key=>a[key]===b?.[key])
 const isUntouchedScaffold=section=>section.seeded===true&&!section.items?.length&&oldRecipe?.pages[0].sections.some(block=>block.type===section.type&&sameSettings(block.settings,section.settings))
 const requiredTypes=new Set(next.pages[0].sections.map(block=>block.type))
 const retained=home.sections.filter(section=>requiredTypes.has(section.type)||!isUntouchedScaffold(section))
 const takeId=type=>{const base='block-'+type;let id=base,n=1;while(home.sections.some(s=>s.id===id)||sections.some(s=>s.id===id))id=base+'-'+n++;return id}
 for(const block of next.pages[0].sections){
  const previous=home.sections.find(s=>s.type===block.type&&!used.has(s.id))
  if(previous){
   used.add(previous.id)
   // Recipe changes structural variants, but authored fields and content remain.
   sections.push({...previous,settings:{...block.settings,...previous.settings,...(block.type==='hero'?{variant:block.settings.variant,background_style:block.settings.background_style||'none'}:['about','contact','footer'].includes(block.type)?{layout:block.settings.layout}:{})}})
  }else if(!otherPageTypes.has(block.type)&&retained.length+sections.filter(s=>!retained.some(old=>old.id===s.id)).length<40){
   sections.push({...block,id:home.sections.some(s=>s.id===block.id)?takeId(block.type):block.id})
  }
 }
 return {...existing,engine:'modular',recipe:preset.id,pages:existing.pages.map(page=>page.id===home.id?{...page,sections:[...sections.filter(s=>s.type!=='footer'),...retained.filter(s=>!used.has(s.id)&&s.type!=='footer'),...sections.filter(s=>s.type==='footer'),...retained.filter(s=>!used.has(s.id)&&s.type==='footer')]}:page)}
}
