import {useEffect,useState} from 'react'
export const modelPreviewBase=import.meta.env.BASE_URL+'model-previews/'
let pending
function load(){
 if(!pending)pending=fetch(modelPreviewBase+'manifest.json',{credentials:'same-origin',cache:'no-cache'}).then(response=>{if(!response.ok)throw Error('Captures unavailable');return response.json()}).then(value=>value&&typeof value==='object'?value:{}).catch(()=>{pending=null;return {}})
 return pending
}
export function useModelCaptures(id){
 const [captures,setCaptures]=useState([])
 useEffect(()=>{let active=true;load().then(manifest=>{if(active)setCaptures((Array.isArray(manifest[id])?manifest[id]:[]).filter(slide=>typeof slide?.title==='string'&&typeof slide?.file==='string'&&/^[a-z0-9-]+\.jpg$/.test(slide.file)))});return()=>{active=false}},[id])
 return [captures,setCaptures]
}
