import {useEffect,useState} from 'react'
import {useCmsDraftGuard} from './useCmsDraftGuard.js'

export function CmsGalleryAlt({workId,item,onSaved,base='/api/cms/works/',readOnly=false}){
 const [value,setValue]=useState(item.alt_text||''),[busy,setBusy]=useState(false),[message,setMessage]=useState('')
 useEffect(()=>{setValue(item.alt_text||'')},[item.alt_text,item.id])
 const dirty=value!==(item.alt_text||'')
 useCmsDraftGuard(dirty,busy)
 const save=async()=>{
  setBusy(true);setMessage('')
  try{const token=decodeURIComponent(document.cookie.split('; ').find(row=>row.startsWith('csrftoken='))?.split('=')[1]||'');const response=await fetch(base+workId+'/gallery/'+item.id+'/',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-CSRFToken':token,Accept:'application/json'},body:JSON.stringify({alt_text:value.trim()})});if(!response.ok)throw Error('Não foi possível salvar a descrição.');onSaved(await response.json());setMessage('Descrição salva.')}catch(err){setMessage(err.message)}finally{setBusy(false)}
 }
 return <div className="cms-image-alt"><label>Descrição da imagem para leitores de tela<textarea rows={2} maxLength={250} disabled={readOnly} value={value} onChange={e=>setValue(e.target.value)} placeholder="Descreva o que aparece na imagem."/></label><button type="button" disabled={readOnly||!dirty||busy} onClick={save}>{busy?'Salvando…':'Salvar descrição'}</button>{message&&<p role="status">{message}</p>}</div>
}
