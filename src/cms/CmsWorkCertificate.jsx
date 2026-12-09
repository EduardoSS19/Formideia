import {useEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import './CmsWorkCertificate.css'
const value=x=>x===null||x===undefined?'':String(x).trim()
const dateLabel=date=>date?date.split('-').reverse().join('/'):''
export function CmsWorkCertificate({work,site,onClose}){
 const dialog=useRef(null)
 const [issuer,setIssuer]=useState(site.name||''),[date,setDate]=useState(''),[place,setPlace]=useState(''),[notes,setNotes]=useState('')
 const [includeImage,setIncludeImage]=useState(false),[error,setError]=useState('')
 const fields=[['Ano',work.year],['Técnica',work.technique],['Material',work.material],['Suporte',work.support],['Dimensões',[work.height,work.width,work.depth].map(value).filter(Boolean).join(' × ')+(work.height||work.width||work.depth?' '+(work.dimension_unit||'cm'):'')],['Série',work.series],['Edição',work.edition],['Tiragem',work.print_run]].filter(([,v])=>value(v))
 useEffect(()=>{dialog.current?.showModal()},[])
 const print=()=>{setError('');if(!issuer.trim()||!date)return;const image=dialog.current.querySelector('.certificate-paper img');if(image&&(!image.complete||!image.naturalWidth)){setError('A imagem não carregou. Desmarque a inclusão ou tente novamente.');return}window.print()}
 return createPortal(<dialog className="cms-certificate-dialog" ref={dialog} aria-labelledby="certificate-title" onCancel={e=>{e.preventDefault();onClose()}}>
 <header className="certificate-toolbar"><h2 id="certificate-title">Certificado de autenticidade</h2><button type="button" onClick={onClose}>Fechar</button></header>
 <p>Prepare uma declaração para assinatura do artista ou responsável autorizado. A Formideia não verifica a autoria nem emite uma certificação digital.</p>
 <div className="certificate-fields"><label>Nome de quem declara<input value={issuer} maxLength={160} onChange={e=>setIssuer(e.target.value)}/></label><label>Data da declaração<input type="date" value={date} onChange={e=>setDate(e.target.value)}/></label><label>Local<input value={place} maxLength={120} onChange={e=>setPlace(e.target.value)}/></label><label>Observações<textarea value={notes} maxLength={600} onChange={e=>setNotes(e.target.value)}/></label>{work.image&&<label><input type="checkbox" checked={includeImage} onChange={e=>setIncludeImage(e.target.checked)}/> Incluir imagem da obra no documento</label>}</div>
 {error&&<p role="alert">{error}</p>}
 <button className="cms-primary-button" type="button" disabled={!issuer.trim()||!date} onClick={print}>Imprimir / salvar PDF</button>
 <article className="certificate-paper"><header><small>DECLARAÇÃO DE AUTORIA E AUTENTICIDADE</small><h1>Certificado de autenticidade</h1><p>{issuer.trim()||'Nome do responsável'}</p></header><h2>{work.title}</h2>{includeImage&&work.image&&<img src={work.image} alt={work.image_alt||work.title} referrerPolicy="no-referrer"/>}<dl>{fields.map(([label,v])=><div key={label}><dt>{label}</dt><dd>{value(v)}</dd></div>)}</dl><p>Eu, {issuer.trim()||'________________'}, declaro, sob minha responsabilidade, que as informações acima identificam a obra e que possuo autoridade para declarar sua autenticidade.</p>{notes.trim()&&<p className="certificate-notes">{notes}</p>}<p>{[place.trim(),dateLabel(date)].filter(Boolean).join(', ')}</p><footer><span>Assinatura do responsável</span><small>Documento para assinatura. Sem validação independente pela plataforma.</small></footer></article>
 </dialog>,document.body)
}
