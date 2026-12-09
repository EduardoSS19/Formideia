import {SITE_BLOCKS} from './siteLibrary.js'

// Initial composition only. Never use UI menu preferences to hide live content.
const conditional={
 gallery:'showcase','featured-work':'showcase','tattoo-flash':'showcase','healed-work':'showcase',
 menu:'sell',pricing:'sell','tattoo-booking':'booking','guest-spots':'booking',articles:'publish',
}
const wanted={showcase:['gallery'],sell:['menu'],booking:['contact'],clients:['service-list'],publish:['articles']}
function section(type){
 return {id:'goal-'+type,type,seeded:true,settings:SITE_BLOCKS[type]?{title:SITE_BLOCKS[type].title,layout:SITE_BLOCKS[type].layout}:type==='gallery'?{title:'Trabalhos'}:{}}
}
export function adaptInitialTemplate(schema,goals){
 if(!Array.isArray(goals)||!goals.length||goals.includes('all')||!schema?.pages?.length)return schema
 const selected=new Set(goals)
 const home=schema.pages[0]
 const sections=home.sections.filter(block=>!conditional[block.type]||selected.has(conditional[block.type])).map(block=>{
  if(block.type==='contact'&&block.settings?.layout==='booking'&&!selected.has('booking'))return {...block,settings:{...block.settings,layout:'links'}}
  return block
 })
 const present=new Set(sections.map(block=>block.type))
 for(const goal of selected){
  for(const type of wanted[goal]||[]){
   if(present.has(type))continue
   if(type==='gallery'&&present.has('tattoo-flash'))continue
   const index=sections.findIndex(block=>block.type==='contact'||block.type==='footer')
   sections.splice(index<0?sections.length:index,0,section(type))
   present.add(type)
  }
 }
 // Booking is an existing external-link presentation, not an appointment backend.
 if(selected.has('booking')){
  const contact=sections.findIndex(block=>block.type==='contact')
  if(contact>=0)sections[contact]={...sections[contact],settings:{...sections[contact].settings,layout:'booking'}}
 }
 return {...schema,pages:[{...home,sections},...schema.pages.slice(1)]}
}
