import {useEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import './CmsPortfolioDossier.css'

const PAGE_SIZE=24, MAX_WORKS=30
async function get(url,signal){
 const response=await fetch(url,{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'},signal})
 if(!response.ok)throw Error('Não foi possível consultar o acervo deste site.')
 return response.json()
}
const field=value=>value===null||value===undefined?'':String(value).trim()
const dimensions=work=>[work.height,work.width,work.depth].map(field).filter(Boolean).join(' × ')+(work.height||work.width||work.depth?' '+(work.dimension_unit||'cm'):'')
const caption=work=>[field(work.year),field(work.technique),field(work.material),field(work.support),dimensions(work),field(work.series)].filter(Boolean).join(' · ')
function DossierPage({work,showDescription}){
 return <article className="cms-dossier-work">
  {work.cover?<img src={work.cover} alt={work.image_alt||work.title} referrerPolicy="no-referrer"/>:<p className="cms-dossier-no-image">Sem imagem de capa</p>}
  <div><h2>{work.title}</h2>{caption(work)&&<p className="cms-dossier-caption">{caption(work)}</p>}{showDescription&&work.description&&<p className="cms-dossier-copy">{work.description}</p>}</div>
 </article>
}
export function CmsPortfolioDossier({site,base,onClose}){
 const dialog=useRef(null),request=useRef(null)
 const [query,setQuery]=useState(''),[offset,setOffset]=useState(0),[rows,setRows]=useState([]),[pagination,setPagination]=useState({}),[loading,setLoading]=useState(true),[error,setError]=useState('')
 const [selected,setSelected]=useState([]),[title,setTitle]=useState('Portfólio'),[intro,setIntro]=useState(''),[showDescription,setShowDescription]=useState(true),[style,setStyle]=useState('editorial'),[prepared,setPrepared]=useState(null),[busy,setBusy]=useState(false),[printError,setPrintError]=useState('')
 useEffect(()=>{dialog.current?.showModal();return()=>{request.current?.abort()}},[])
 useEffect(()=>{const controller=new AbortController();setLoading(true);setError('')
  const timer=setTimeout(()=>get(base+'?'+new URLSearchParams({q:query,status:'all',offset,limit:PAGE_SIZE}),controller.signal).then(data=>{if(!controller.signal.aborted){setRows(data.results||[]);setPagination(data.pagination||{})}}).catch(err=>{if(!controller.signal.aborted)setError(err.message)}).finally(()=>{if(!controller.signal.aborted)setLoading(false)}),150)
  return()=>{clearTimeout(timer);controller.abort()}
 },[base,query,offset])
 const toggle=work=>setSelected(current=>current.some(item=>item.id===work.id)?current.filter(item=>item.id!==work.id):current.length<MAX_WORKS?[...current,work]:current)
 const move=(index,delta)=>setSelected(current=>{const next=[...current],target=index+delta;if(target<0||target>=next.length)return current;[next[index],next[target]]=[next[target],next[index]];return next})
 const prepare=async()=>{
  if(!selected.length||busy)return
  const controller=new AbortController();request.current=controller;setBusy(true);setError('')
  try{
   const result=[]
   for(let i=0;i<selected.length;i+=4){
    const group=await Promise.all(selected.slice(i,i+4).map(async item=>{
     const work=await get(base+encodeURIComponent(String(item.id))+'/',controller.signal)
     if(work.id!==item.id)throw Error('Uma obra não pôde ser confirmada.')
     return {...work,cover:item.image||''}
    }))
    result.push(...group)
   }
   if(!controller.signal.aborted){setPrepared(result);setPrintError('')}
  }catch(err){if(!controller.signal.aborted)setError(err.message)}finally{if(!controller.signal.aborted)setBusy(false)}
 }
 const print=async()=>{
  setPrintError('')
  const images=[...dialog.current.querySelectorAll('.cms-dossier-print img')]
  if(images.some(image=>!image.complete||!image.naturalWidth)){setPrintError('Uma ou mais imagens não carregaram. Confira a prévia ou volte e remova a obra antes de exportar.');return}
  window.print()
 }
 return createPortal(<dialog ref={dialog} className="cms-dossier-dialog" aria-labelledby="cms-dossier-heading" onCancel={event=>{event.preventDefault();onClose()}}>
  <header className="cms-dossier-toolbar"><div><p className="cms-eyebrow">ACERVO · EXPORTAÇÃO</p><h1 id="cms-dossier-heading">Dossiê e portfólio PDF</h1></div><button type="button" className="cms-secondary-link" onClick={onClose}>Fechar</button></header>
  {prepared?<><div className="cms-dossier-actions"><button type="button" className="cms-secondary-link" onClick={()=>setPrepared(null)}>Voltar à seleção</button><button type="button" className="cms-primary-button" onClick={print}>Imprimir / salvar PDF</button></div><p className="cms-dossier-note">No diálogo do navegador, escolha Salvar como PDF. Confira as imagens e a paginação antes de compartilhar.</p>{printError&&<p role="alert">{printError}</p>}
  <div className={'cms-dossier-print style-'+style}><header className="cms-dossier-cover"><p>{site.name}</p><h1>{title.trim()||'Portfólio'}</h1>{intro.trim()&&<p className="cms-dossier-copy">{intro}</p>}<small>{prepared.length} trabalhos</small></header>{prepared.map(work=><DossierPage key={work.id} work={work} showDescription={showDescription}/>)}</div></>:<>
  <p className="cms-dossier-note">Monte uma seleção independente da publicação do site. Rascunhos podem ser incluídos; o documento exportado poderá ser compartilhado por quem o receber.</p>
  <div className="cms-dossier-config"><label>Título<input value={title} maxLength={120} onChange={event=>setTitle(event.target.value)}/></label><label>Apresentação<textarea value={intro} maxLength={2000} onChange={event=>setIntro(event.target.value)} rows={3}/></label><label>Apresentação visual<select value={style} onChange={event=>setStyle(event.target.value)}><option value="editorial">Editorial</option><option value="compact">Compacta</option></select></label><label className="cms-dossier-check"><input type="checkbox" checked={showDescription} onChange={event=>setShowDescription(event.target.checked)}/> Incluir descrição das obras</label></div>
  <div className="cms-dossier-columns"><section><h2>Escolher trabalhos</h2><label>Buscar no acervo<input value={query} onChange={event=>{setQuery(event.target.value);setOffset(0)}}/></label>{loading?<p role="status">Carregando…</p>:rows.map(work=><label key={work.id} className="cms-dossier-option"><input type="checkbox" checked={selected.some(item=>item.id===work.id)} disabled={busy||selected.length>=MAX_WORKS&&!selected.some(item=>item.id===work.id)} onChange={()=>toggle(work)}/><span>{work.title}<small>{work.published?'Publicada':'Rascunho'}</small></span></label>)}<div className="cms-dossier-actions"><button type="button" disabled={offset===0||loading||busy} onClick={()=>setOffset(Math.max(0,offset-PAGE_SIZE))}>Anterior</button><button type="button" disabled={!pagination.hasMore||loading||busy} onClick={()=>setOffset(offset+PAGE_SIZE)}>Próxima</button></div></section>
  <section><h2>Ordem da seleção ({selected.length}/{MAX_WORKS})</h2>{!selected.length&&<p>Nenhum trabalho selecionado.</p>}<ol>{selected.map((work,index)=><li key={work.id}><span>{work.title}</span><button type="button" disabled={busy||index===0} aria-label={'Subir '+work.title} onClick={()=>move(index,-1)}>↑</button><button type="button" disabled={busy||index===selected.length-1} aria-label={'Descer '+work.title} onClick={()=>move(index,1)}>↓</button><button type="button" disabled={busy} aria-label={'Remover '+work.title} onClick={()=>toggle(work)}>×</button></li>)}</ol></section></div>
  {error&&<p role="alert" className="cms-error">{error}</p>}<button type="button" className="cms-primary-button" disabled={!selected.length||busy} onClick={prepare}>{busy?'Preparando…':'Visualizar dossiê'}</button></>}
 </dialog>,document.body)
}
