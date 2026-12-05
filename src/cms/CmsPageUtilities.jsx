import {useCmsSite} from './CmsSiteContext.js'
import {useEffect,useState} from 'react'

export function CmsImagePicker({onSelect,initiallyOpen=false}){
 const endpoint=useCmsSite().endpoint('media/reusable/')
 const [open,setOpen]=useState(initiallyOpen),[query,setQuery]=useState(''),[items,setItems]=useState([]),[loading,setLoading]=useState(false),[error,setError]=useState(''),[limited,setLimited]=useState(false)
 useEffect(()=>{
  if(!open)return
  const controller=new AbortController()
  setLoading(true);setError('')
  const timer=setTimeout(async()=>{
   try{const response=await fetch(endpoint+'?q='+encodeURIComponent(query),{credentials:'same-origin',cache:'no-store',signal:controller.signal});if(!response.ok)throw Error('Não foi possível carregar imagens.');const data=await response.json();if(!controller.signal.aborted){setItems(data.results||[]);setLimited(Boolean(data.limited))}}
   catch(err){if(!controller.signal.aborted)setError(err.message)}
   finally{if(!controller.signal.aborted)setLoading(false)}
  },180)
  return()=>{clearTimeout(timer);controller.abort()}
 },[open,query])
 return <div className="cms-reusable-picker"><button type="button" className="cms-secondary-link" aria-expanded={open} onClick={()=>setOpen(value=>!value)}>{open?'Fechar biblioteca':'Escolher imagem da biblioteca'}</button>{open&&<section aria-label="Imagens disponíveis para reutilização"><label>Buscar imagem<input value={query} onChange={event=>setQuery(event.target.value)} placeholder="Nome do trabalho"/></label><p>Imagens já publicadas. A escolha reutiliza o endereço do arquivo; se ele for excluído ou substituído, atualize esta seção.</p>{loading?<p role="status">Carregando…</p>:error?<p role="alert">{error}</p>:items.length?<div className="cms-reusable-grid">{items.map((item,index)=><button type="button" key={item.url+index} onClick={()=>{onSelect(item.url);setOpen(false)}}><img src={item.url} alt="" loading="lazy"/><span>{item.title}</span></button>)}</div>:<p>Nenhuma imagem publicada encontrada.</p>}{limited&&<p>Refine a busca para encontrar mais imagens.</p>}</section>}</div>
}

export function CmsPageSeo({page,onChange}){
 const seo=page?.seo||{}
 const change=(key,value)=>{const next={...seo,[key]:value};onChange(next)}
 const title=seo.title||page?.title||'Seu site'
 const description=seo.description||'Descrição do site'
 return <details className="cms-page-seo"><summary>Como esta página aparece nas buscas e redes sociais</summary><p>Personalize o título, descrição e imagem de compartilhamento. As alterações vão ao ar ao salvar a estrutura. Não garante posição no Google.</p><label>Título para buscas e compartilhamento<input value={seo.title||''} maxLength={70} onChange={e=>change('title',e.target.value)} placeholder={page?.title||'Título do site'}/><small>{(seo.title||'').length}/70</small></label><label>Descrição para buscas<textarea value={seo.description||''} maxLength={160} rows={3} onChange={e=>change('description',e.target.value)} placeholder="Explique brevemente o que esta página oferece."/><small>{(seo.description||'').length}/160</small></label><label>Imagem de compartilhamento<input value={seo.image_url||''} maxLength={500} onChange={e=>change('image_url',e.target.value)} placeholder="https://…"/></label><CmsImagePicker onSelect={url=>change('image_url',url)}/><div className="cms-social-preview"><small>Simulação de compartilhamento</small>{seo.image_url&&/^https?:\/\/|^\/(media|static)\//.test(seo.image_url)&&<img src={seo.image_url} alt="" loading="lazy"/>}<strong>{title}</strong><p>{description}</p><small>Prévia aproximada · redes sociais podem cortar textos e imagens.</small></div></details>
}
