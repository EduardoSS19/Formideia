// Deterministic, shared insertion/preview data. Never invent portfolio works or customer records.
import {SITE_BLOCKS} from './siteLibrary.js'
export const CATALOG_IMAGE='/static/catalog-example.svg'
export const supportsCatalogExamples=type=>['image','hero','rich-text'].includes(type)||Boolean(SITE_BLOCKS[type]&&type!=='cta')
export function catalogSeed(type,examples=false){
 const settings=SITE_BLOCKS[type]?{title:SITE_BLOCKS[type].title,layout:SITE_BLOCKS[type].layout}:type==='rich-text'?{title:'Novo texto',body:''}:type==='image'?{caption:'Nova imagem'}:{}
 if(!examples||!supportsCatalogExamples(type))return {settings}
 if(type==='image')return {settings:{image_url:CATALOG_IMAGE,alt:'Ilustração abstrata de exemplo',caption:'Imagem de exemplo — substitua pela sua'}}
 if(type==='hero')return {settings:{image_url:CATALOG_IMAGE}}
 if(type==='rich-text')return {settings:{title:'Novo texto',body:'Texto de exemplo. Substitua pelo seu conteúdo.'}}
 const illustrated=['menu','articles','team','programs','client-stories','features','service-list'].includes(type)
 return {settings,items:[1,2,3].map(n=>({title:'Item de exemplo '+n,description:'Conteúdo de exemplo. Substitua pelas suas informações.',...(illustrated?{image_url:CATALOG_IMAGE}:{})}))}
}
