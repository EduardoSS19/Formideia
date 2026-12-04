import { useState } from 'react'

// Preferences contain only interface choices and model IDs, never site content.
export function useCmsPreference(key,initial){
 const storageKey='studio-ui-v1:'+key
 const [value,setValue]=useState(()=>{try{const raw=localStorage.getItem(storageKey);return raw===null?initial:JSON.parse(raw)}catch{return initial}})
 const update=next=>setValue(current=>{const result=typeof next==='function'?next(current):next;try{localStorage.setItem(storageKey,JSON.stringify(result))}catch{}return result})
 return [value,update]
}

export function CmsImagePalette({onApply,accessibleColor,disabled}){
 const [colors,setColors]=useState([]),[error,setError]=useState(''),[busy,setBusy]=useState(false)
 const choose=async event=>{
  const file=event.target.files?.[0];event.target.value=''
  if(!file)return
  setError('');setColors([])
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>15*1024*1024){setError('Escolha uma imagem JPG, PNG ou WebP de até 15 MB.');return}
  setBusy(true)
  let bitmap
  try{
   bitmap=await createImageBitmap(file)
   const canvas=document.createElement('canvas');canvas.width=64;canvas.height=64
   const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(bitmap,0,0,64,64)
   const pixels=ctx.getImageData(0,0,64,64).data,bins=new Map()
   for(let i=0;i<pixels.length;i+=4){
    if(pixels[i+3]<200)continue
    const rgb=[pixels[i],pixels[i+1],pixels[i+2]]
    const key=rgb.map(v=>Math.floor(v/32)).join(',')
    const item=bins.get(key)||{count:0,sum:[0,0,0]}
    item.count++;rgb.forEach((v,j)=>item.sum[j]+=v);bins.set(key,item)
   }
   const result=[...bins.values()].sort((a,b)=>b.count-a.count).slice(0,5).map(item=>'#'+item.sum.map(n=>Math.round(n/item.count).toString(16).padStart(2,'0')).join(''))
   if(!result.length)throw Error('Não foi possível identificar cores nesta imagem.')
   setColors(result)
  }catch(err){setError('Não foi possível analisar a imagem neste navegador. Experimente outro arquivo.')}finally{bitmap?.close();setBusy(false)}
 }
 const apply=accent=>{const dark=['#171912','#242820','#f0eee6','#c0c4b6',accessibleColor(accent,'#242820')],light=['#f5f3ed','#ffffff','#23271e','#5b6054',accessibleColor(accent,'#ffffff')];onApply({name:'Inspirada na imagem',darkColors:dark,lightColors:light})}
 return <section className="cms-image-palette"><strong>Paleta inspirada em uma imagem</strong><p>Escolha uma foto do seu dispositivo. As cores são analisadas localmente, sem enviar o arquivo ao servidor. Escolha uma cor para gerar uma combinação clara e escura com contraste ajustado.</p><label>Escolher imagem<input type="file" accept="image/jpeg,image/png,image/webp" disabled={disabled||busy} onChange={choose}/></label>{busy&&<p role="status">Analisando cores…</p>}{error&&<p role="alert">{error}</p>}{colors.length>0&&<div className="cms-extracted-colors">{colors.map(color=><button type="button" disabled={disabled} key={color} onClick={()=>apply(color)}><i style={{background:color}} aria-hidden="true"/>{color}</button>)}</div>}</section>
}

export function CmsWhatsNew({onNavigate}){
 const [dismissed,setDismissed]=useCmsPreference('news-2026-12',false)
 if(dismissed===true)return <button type="button" className="cms-secondary-link" onClick={()=>setDismissed(false)}>Ver novidades do Studio</button>
 return <section className="cms-whats-new" aria-labelledby="cms-news-title"><header><div><p className="cms-eyebrow">NOVIDADES</p><h2 id="cms-news-title">Mais liberdade para o seu site.</h2></div><button type="button" aria-label="Dispensar novidades" onClick={()=>setDismissed(true)}>×</button></header><p>Experimente modelos, compare versões e personalize seu espaço sem alterar o site até salvar.</p><div className="cms-news-actions"><button type="button" className="cms-primary-button" onClick={()=>onNavigate('layout')}>Explorar o editor</button><button type="button" className="cms-secondary-link" onClick={()=>onNavigate('pages')}>Organizar páginas</button></div></section>
}
