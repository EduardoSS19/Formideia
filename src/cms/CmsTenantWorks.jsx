import {useCallback,useEffect,useState} from 'react'
import {CmsWorkImport} from './CmsWorkImport.jsx'
import {CmsPortfolioDossier} from './CmsPortfolioDossier.jsx'
import {CmsWorkEditor} from './CmsWorkEditor.jsx'
import {CmsTenantWorkCover} from './CmsTenantMedia.jsx'
import {useCmsSite} from './CmsSiteContext.js'

const PAGE_SIZE=24
const blank=category=>({id:null,category:category?.id||'',title:'',description:'',detail:'',technique:'',material:'',support:'',year:'',height:'',width:'',depth:'',dimension_unit:'cm',price:'',currency:'BRL',availability:'',series:'',edition:'',print_run:'',signed:null,creation_location:'',condition:'',exhibitions:'',position:0,image_alt:'',image_url:'',is_share_image:false,published:false})
const csrf=()=>decodeURIComponent(document.cookie.split('; ').find(item=>item.startsWith('csrftoken='))?.slice(10)||'')
async function api(url,method='GET',payload,signal){
 const multipart=payload instanceof FormData
 const response=await fetch(url,{method,credentials:'same-origin',cache:'no-store',signal,headers:{Accept:'application/json',...(method==='GET'?{}:{'X-CSRFToken':csrf()}),...(payload===undefined||multipart?{}:{'Content-Type':'application/json'})},...(payload===undefined?{}:{body:multipart?payload:JSON.stringify(payload)})})
 const data=await response.json().catch(()=>({}))
 if(!response.ok){const fields=Object.values(data.fields||{}).flat().map(item=>item?.message).filter(Boolean);throw new Error(fields.join(' · ')||data.message||(response.status===403?'Sua conta não tem permissão para esta operação.':response.status===404?'Conteúdo indisponível.':'Não foi possível concluir a operação.'))}
 return data
}

export function CmsTenantWorks({overview,onChanged,categoriesHref}){
 const {site,endpoint}=useCmsSite(),base=endpoint('works/')
 const [dossierOpen,setDossierOpen]=useState(false)
 const [importOpen,setImportOpen]=useState(false)
 const [addedCategories,setAddedCategories]=useState([])
 const categories=[...(overview.categoryOptions||[]),...addedCategories.filter(item=>!(overview.categoryOptions||[]).some(c=>c.id===item.id))]
 const canCreateCategory=Boolean(overview.permissions?.canCreateCategory)
 const [draftCover,setDraftCover]=useState(null)
 const [draftGallery,setDraftGallery]=useState([])
 const canEdit=Boolean(overview.permissions?.canEditWork),canCreate=Boolean(overview.permissions?.canCreateWork)
 const [query,setQuery]=useState(''),[category,setCategory]=useState(''),[status,setStatus]=useState('all'),[offset,setOffset]=useState(0)
 const [results,setResults]=useState([]),[pagination,setPagination]=useState({total:0,hasMore:false}),[loading,setLoading]=useState(true),[error,setError]=useState(''),[version,setVersion]=useState(0)
 const [selected,setSelected]=useState(null),[creating,setCreating]=useState(false),[opening,setOpening]=useState(false)
 const [checked,setChecked]=useState([]),[bulkBusy,setBulkBusy]=useState(false)
 const [coverSaving,setCoverSaving]=useState(false)
 const queueEnabled=Boolean(overview.permissions?.publicationQueueEnabled)
 const selectedId=selected?.id,jobStatus=selected?.publicationJob?.status
 const refresh=()=>{setVersion(v=>v+1);onChanged?.()}
 useEffect(()=>{const controller=new AbortController();setLoading(true);setError('');setChecked([])
  const timer=setTimeout(()=>api(base+'?'+new URLSearchParams({q:query,category,status,limit:PAGE_SIZE,offset}),'GET',undefined,controller.signal).then(data=>{if(!controller.signal.aborted){setResults(data.results||[]);setPagination(data.pagination||{})}}).catch(err=>{if(!controller.signal.aborted)setError(err.message)}).finally(()=>{if(!controller.signal.aborted)setLoading(false)}),150)
  return()=>{clearTimeout(timer);controller.abort()}
 },[base,query,category,status,offset,version])
 const open=async id=>{setOpening(true);setError('');try{setSelected(await api(base+id+'/'));setCreating(false)}catch(err){setError(err.message)}finally{setOpening(false)}}
 const createCategory=async title=>{const item=await api(endpoint('categories/'),'POST',{title});setAddedCategories(current=>[...current,item]);onChanged?.();return item}
 const save=async(payload,{addAnother=false}={})=>{const result=await api(creating?base+'create/':base+selected.id+'/',creating?'POST':'PATCH',creating?{...payload,...(draftCover?{cover_bundle:draftCover.id}:{}),...(draftGallery.length?{gallery_bundles:draftGallery.map(item=>item.id)}:{})}:payload);setDraftCover(null);setDraftGallery([]);refresh()
  if(creating&&addAnother){setSelected({...blank({id:result.category.id}),position:Number(result.position||0)+1})}
  else{setSelected(current=>({...current,...result,category:result.category.id}));setCreating(false)}
  return result
 }
 const publish=async(id,published)=>{const result=await api(base+id+'/publish/','POST',{published});setSelected(current=>current?.id===id?{...current,published:result.published??published,publicationJob:result.job??null}:current);refresh()}
 useEffect(()=>{
  if(!queueEnabled||!selectedId)return
  const controller=new AbortController()
  let timer
  async function poll(){
   try{
    const result=await api(base+selectedId+'/publish/','GET',undefined,controller.signal)
    if(controller.signal.aborted)return
    setSelected(current=>current?.id===selectedId?{...current,published:result.published,publicationJob:result.job}:current)
    if(['queued','running'].includes(result.job?.status))timer=setTimeout(poll,3000)
    else if(['queued','running'].includes(jobStatus)){setVersion(v=>v+1);onChanged?.()}
   }catch(err){if(!controller.signal.aborted)timer=setTimeout(poll,6000)}
  }
  poll()
  return()=>{controller.abort();clearTimeout(timer)}
 },[base,queueEnabled,selectedId,jobStatus,onChanged])
 const loadVideos=useCallback(async id=>(await api(base+id+'/videos/')).results||[],[base])
 const addVideo=useCallback((id,youtubeUrl)=>api(base+id+'/videos/','POST',{youtubeUrl}),[base])
 const updateVideo=useCallback((id,videoId,youtubeUrl)=>api(base+id+'/videos/'+videoId+'/','PATCH',{youtubeUrl}),[base])
 const deleteVideo=useCallback((id,videoId)=>api(base+id+'/videos/'+videoId+'/delete/','POST'),[base])
 const reorderVideos=useCallback(async(id,videoIds)=>(await api(base+id+'/videos/','PATCH',{videoIds})).results||[],[base])
 const uploadFile=(url,file)=>{const form=new FormData();form.append('image',file);return api(url,'POST',form)}
 const loadGallery=useCallback(async id=>(await api(base+id+'/gallery/')).results,[base])
 const uploadGallery=(id,file)=>uploadFile(base+id+'/gallery/',file)
 const replaceGallery=(id,imageId,file)=>uploadFile(base+id+'/gallery/'+imageId+'/',file)
 const deleteGallery=(id,imageId)=>api(base+id+'/gallery/'+imageId+'/delete/','POST')
 const reorderGallery=async(id,imageIds)=>(await api(base+id+'/gallery/','PATCH',{imageIds})).results
 const bulk=async published=>{if(!canEdit||!checked.length)return;setBulkBusy(true);setError('');try{await api(base+'bulk-publish/','POST',{ids:checked,published});refresh()}catch(err){setError(err.message)}finally{setBulkBusy(false)}}
 if(selected){
  const coverEditor=overview.permissions?.mediaLibraryEnabled
   ? <CmsTenantWorkCover endpoint={selected.id?base+selected.id+'/cover/':null} libraryEndpoint={endpoint('media/library/')} canEdit={canEdit} onSavingChange={setCoverSaving} draftCover={draftCover} onDraftCoverChange={setDraftCover} galleryEndpoint={selected.id?base+selected.id+'/private-gallery/':null} draftGallery={draftGallery} onDraftGalleryChange={setDraftGallery}/>
   : null
  const cloudinary=Boolean(overview.permissions?.cloudinaryMediaEnabled&&!selected.r2MediaRetained)
  const uploadCover=async file=>{const result=await uploadFile(base+selected.id+'/cloudinary-cover/',file);setSelected(current=>current?.id===selected.id?{...current,image:result.image,image_url:''}:current);refresh();return result}
  return <>{selected.r2MediaRetained&&overview.permissions?.cloudinaryMediaEnabled&&<p role="status">As imagens existentes no R2 foram preservadas. Crie uma nova obra para usar o envio Cloudinary; a migração dessas imagens será feita separadamente.</p>}<CmsWorkEditor key={selected.id??'new'} work={selected} categories={categories} isNew={creating} readOnly={!canEdit} mediaEnabled={cloudinary} mediaMaxBytes={10000000} galleryBase={base} onUploadCover={uploadCover} onLoadGallery={loadGallery} onUploadGalleryImage={uploadGallery} onReplaceGalleryImage={replaceGallery} onDeleteGalleryImage={deleteGallery} onReorderGalleryImages={reorderGallery} coverEditor={coverEditor} coverSaving={coverSaving} draftCoverPending={creating&&Boolean(draftCover||draftGallery.length)} onCreateCategory={canCreateCategory?createCategory:undefined} onCancel={()=>{setDraftCover(null);setDraftGallery([]);setSelected(null);setCreating(false);refresh()}} onSave={save} onPublish={publish} publicationQueueEnabled={queueEnabled} automaticLiveUpdates={cloudinary&&!queueEnabled} onLoadVideos={loadVideos} onAddVideo={addVideo} onUpdateVideo={updateVideo} onDeleteVideo={deleteVideo} onReorderVideos={reorderVideos}/></>
 }
 if(importOpen)return <CmsWorkImport base={base} categories={categories} onClose={()=>setImportOpen(false)} onImported={()=>{refresh()}}/>
 return <>{dossierOpen&&<CmsPortfolioDossier site={site} base={base} onClose={()=>setDossierOpen(false)}/>}<section className="cms-library-heading"><div><p className="cms-eyebrow">ACERVO DO SITE</p><h1>Biblioteca<span>.</span></h1><p>Organize as obras deste site, independentemente dos demais.</p></div><div className="cms-library-heading-actions">{canCreate&&site&&categories.length>0&&<button type="button" className="cms-secondary-link" onClick={()=>setImportOpen(true)}>Importar CSV</button>}{canEdit&&site&&<button type="button" className="cms-secondary-link" onClick={()=>setDossierOpen(true)}>Criar dossiê PDF</button>}<span className="cms-total-pill">{loading?'Carregando…':error?'—':(pagination.total||0)+' obras'}</span>{canCreate&&<button className="cms-primary-button" disabled={(!categories.length&&!canCreateCategory)||opening} onClick={()=>{setDraftCover(null);setDraftGallery([]);setCreating(true);setSelected(blank(categories[0]))}}>+ Nova obra</button>}</div></section>
 {canCreate&&!categories.length&&<div className="cms-library-prerequisite"><p>{canCreateCategory?'Crie a primeira categoria dentro da nova obra.':'Peça a um editor para criar uma categoria.'}</p></div>}
 <section className="cms-library-tools" aria-label="Filtros da biblioteca"><label className="cms-search"><input aria-label="Buscar obras" placeholder="Buscar por nome, descrição…" value={query} onChange={e=>{setQuery(e.target.value);setOffset(0)}}/></label><select aria-label="Filtrar por publicação" value={status} onChange={e=>{setStatus(e.target.value);setOffset(0)}}><option value="all">Todas as obras</option><option value="published">Publicadas</option><option value="draft">Rascunhos</option></select><select aria-label="Filtrar por categoria" value={category} onChange={e=>{setCategory(e.target.value);setOffset(0)}}><option value="">Todas as categorias</option>{categories.map(c=><option key={c.id} value={c.key}>{c.title}</option>)}</select></section>
 {error&&<p role="alert" className="cms-error">{error} <button onClick={refresh}>Tentar novamente</button></p>}
 {canEdit&&checked.length>0&&<div className="cms-bulk-actions"><strong>{checked.length} selecionadas</strong><button disabled={bulkBusy} onClick={()=>bulk(true)}>Publicar selecionadas</button><button disabled={bulkBusy} onClick={()=>bulk(false)}>Despublicar selecionadas</button><button disabled={bulkBusy} onClick={()=>setChecked([])}>Limpar seleção</button></div>}
 {loading||opening?<p role="status" className="cms-loading">Carregando obras…</p>:error?null:results.length?<><section className="cms-work-grid" aria-label="Obras cadastradas">{results.map(work=><article className="cms-work-card" key={work.id}>{canEdit&&<label className="cms-work-select"><input type="checkbox" aria-label={'Selecionar '+work.title} checked={checked.includes(work.id)} onChange={e=>setChecked(ids=>e.target.checked?[...ids,work.id]:ids.filter(id=>id!==work.id))}/> Selecionar</label>}<div className="cms-work-image">{work.image?<img src={work.image} alt="" loading="lazy"/>:<div className="cms-no-image"><span>✳</span><small>SEM IMAGEM</small></div>}<span className={'cms-work-status '+(work.published?'published':'draft')}>{work.published?'Publicada':'Rascunho'}</span></div><div className="cms-work-info"><div><h3>{work.title}</h3><p>{work.category?.title}</p></div></div><div className="cms-work-meta"><span>{(work.media?.images||0)+(work.media?.gallery||0)} imagens</span><span>{work.media?.videos||0} vídeos</span></div><button className="cms-work-edit" onClick={()=>open(work.id)}>{canEdit?'Editar obra':'Consultar obra'} →</button></article>)}</section><div className="cms-pagination"><span>Exibindo {offset+1}–{offset+results.length} de {pagination.total}</span><div><button disabled={offset===0} onClick={()=>setOffset(Math.max(0,offset-PAGE_SIZE))}>← Anterior</button><button disabled={!pagination.hasMore} onClick={()=>setOffset(offset+PAGE_SIZE)}>Próxima →</button></div></div></>:<div className="cms-empty"><h3>Nenhuma obra encontrada</h3><p>Cadastre um trabalho ou ajuste os filtros.</p></div>}</>
}
