import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useCmsSite } from './CmsSiteContext.js'
import './CmsImageBrowser.css'

const gcd = (a, b) => b ? gcd(b, a % b) : a
const ratioOf = (width, height) => {
 if(!width || !height) return ''
 const divisor = gcd(width, height)
 const w = width / divisor, h = height / divisor
 if(w > 40 || h > 40) return (width / height).toFixed(2) + ':1'
 return w + ':' + h
}
const dimensionsOf = (width, height) => width && height ? width + ' × ' + height + ' px' : 'Dimensões ainda não medidas'
const kindOf = (width, height) => {
 if(!width || !height) return ''
 const ratio = width / height
 if(ratio > 1.15) return 'Horizontal'
 if(ratio < 0.87) return 'Vertical'
 return 'Quadrada'
}
const frameRatio = ratio => ratio === 'portrait' ? '4 / 5' : ratio === 'square' ? '1 / 1' : ratio === 'landscape' ? '16 / 10' : '16 / 9'
const targetRatio = ratio => ratio === 'portrait' ? .8 : ratio === 'square' ? 1 : 1.6
const cropWarning = (width, height, ratio) => {
 if(!width || !height || !ratio) return ''
 const shape = width / height
 if(ratio === 'square' && Math.abs(shape - 1) > .22) return 'A imagem não é quadrada. O recorte pode cortar as bordas.'
 if(ratio === 'portrait' && shape > 1.05) return 'A imagem é horizontal. No formato vertical, as laterais podem ser cortadas.'
 if(ratio === 'landscape' && shape < 1.12) return 'A imagem é vertical ou quadrada. No formato horizontal, o topo e a base podem ser cortados.'
 return ''
}
const lowResolution = (width, height) => Boolean(width && height && (width < 1200 || height < 700))

function ImageInfo({width, height, ratio, fit, warning}) {
 const shape = kindOf(width, height)
 return <div className="cms-image-browser-info">
  <div className="cms-image-browser-measures">
   <span><small>Dimensões</small><strong>{dimensionsOf(width, height)}</strong></span>
   <span><small>Proporção</small><strong>{ratioOf(width, height) || '—'}</strong></span>
   <span><small>Formato</small><strong>{shape || '—'}</strong></span>
  </div>
  {lowResolution(width, height) && <p className="cms-image-browser-warning" role="status"><strong>Resolução baixa</strong> A imagem pode perder nitidez em telas grandes.</p>}
  {warning && <p className="cms-image-browser-warning" role="status"><strong>Recorte provável</strong> {warning}</p>}
  <p className="cms-image-browser-fit-note">{fit === 'contain' ? 'Nesta seção, a imagem inteira aparece sem recorte.' : 'Nesta seção, a imagem preenche o espaço e pode ser recortada.'}</p>
 </div>
}

export function CmsImageBrowser({
 heading = 'Escolher imagem',
 contextLabel = '',
 currentUrl = '',
 currentTitle = '',
 initialUrl = '',
 inherited = false,
 ratio = '',
 fit = 'cover',
 allowRemove = false,
 onChoose,
 onRemove,
 onCancel,
 globalNote = true,
}) {
 const endpoint = useCmsSite().endpoint('media/reusable/')
 const [query, setQuery] = useState('')
 const [items, setItems] = useState([])
 const [loading, setLoading] = useState(true)
 const [error, setError] = useState('')
 const [limited, setLimited] = useState(false)
 const [selected, setSelected] = useState('')
 const [dimensions, setDimensions] = useState({})
 const [attempt, setAttempt] = useState(0)
 const [previewFit, setPreviewFit] = useState(fit === 'contain' ? 'contain' : 'cover')
 const searchRef = useRef(null)

 useEffect(() => {
  const timer = setTimeout(() => searchRef.current?.focus({preventScroll:true}), 40)
  return () => clearTimeout(timer)
 }, [])

 useEffect(() => {
  let active = true
  const controller = new AbortController()
  const timer = setTimeout(async () => {
   setLoading(true)
   setError('')
   try {
    const response = await fetch(endpoint + '?q=' + encodeURIComponent(query), {
     credentials: 'same-origin',
     cache: 'no-store',
     signal: controller.signal,
    })
    if(!response.ok) throw new Error(response.status === 403 ? 'Você não tem permissão para ver estas imagens.' : 'Não foi possível carregar a biblioteca de imagens.')
    const data = await response.json()
    if(active){
     setItems(Array.isArray(data.results) ? data.results.filter(item => item && typeof item.url === 'string') : [])
     setLimited(Boolean(data.limited))
    }
   } catch(err) {
    if(active && err.name !== 'AbortError'){setItems([]);setError(err.message || 'Não foi possível carregar a biblioteca de imagens.')}
   } finally {
    if(active) setLoading(false)
   }
  }, 180)
  return () => {active = false;clearTimeout(timer);controller.abort()}
 }, [endpoint, query, attempt])

 const remember = (url, element) => {
  const width = element?.naturalWidth, height = element?.naturalHeight
  if(!url || !width || !height) return
  setDimensions(current => current[url] ? current : {...current, [url]: {width, height}})
 }
 const selectedItem = useMemo(() => items.find(item => item.url === selected) || (selected ? {url: selected, title: currentTitle || 'Imagem selecionada'} : null), [items, selected, currentTitle])
 const previewUrl = selected || initialUrl || currentUrl
 const previewDimensions = dimensions[previewUrl] || {}
 const previewTitle = selectedItem?.title || currentTitle || 'Prévia da imagem'
 const warning = cropWarning(previewDimensions.width, previewDimensions.height, ratio)
 const changed = Boolean(selected && selected !== currentUrl)

 return <div className="cms-image-browser" data-has-current={currentUrl ? 'true' : undefined}>
  <header className="cms-image-browser-head">
   <div>
    {contextLabel && <small>{contextLabel}</small>}
    <h2>{heading}</h2>
    <p>Imagens já publicadas das obras deste site. A escolha usa o endereço do arquivo, sem copiar nem alterar o original.</p>
   </div>
   <button type="button" className="cms-image-browser-close" aria-label="Fechar biblioteca de imagens" onClick={onCancel}>×</button>
  </header>

  <div className="cms-image-browser-body">
   <section className="cms-image-browser-preview" aria-label="Prévia da imagem">
    <div className="cms-image-browser-stage" data-fit={previewFit}>
     {previewUrl ? <>
      <img key={previewUrl} src={previewUrl} alt={previewTitle} style={{aspectRatio: frameRatio(ratio)}} onLoad={event => remember(previewUrl, event.currentTarget)}/>
      <span className="cms-image-browser-badge">{inherited && !selected ? 'Herdada do portfólio' : 'Prévia aproximada'}</span>
      {changed && <span className="cms-image-browser-selection">Nova imagem selecionada</span>}
     </> : <div className="cms-image-browser-placeholder">
      <span aria-hidden="true">＋</span>
      <strong>Escolha uma imagem na biblioteca</strong>
      <p>Veja o recorte e as dimensões antes de aplicar.</p>
     </div>}
    </div>
    {previewUrl && <div className="cms-image-browser-preview-tools">
     <div role="group" aria-label="Como visualizar a imagem">
      <button type="button" aria-pressed={previewFit === 'cover'} onClick={() => setPreviewFit('cover')}>Como será exibida</button>
      <button type="button" aria-pressed={previewFit === 'contain'} onClick={() => setPreviewFit('contain')}>Imagem inteira</button>
     </div>
     <span>{previewFit === 'cover' ? 'Recorte aproximado' : 'Sem recorte'}</span>
    </div>}
    {previewUrl && <ImageInfo width={previewDimensions.width} height={previewDimensions.height} ratio={ratio} fit={fit} warning={warning}/>}
   </section>

   <section className="cms-image-browser-library" aria-label="Biblioteca de imagens">
    <div className="cms-image-browser-search">
     <label>Buscar imagem
      <span className="cms-image-browser-search-field">
       <span aria-hidden="true">⌕</span>
       <input ref={searchRef} value={query} onChange={event => setQuery(event.target.value)} placeholder="Nome do trabalho ou coleção" type="search"/>
      </span>
     </label>
     <span className="cms-image-browser-count" role="status" aria-live="polite">{loading ? 'Buscando…' : items.length + (items.length === 1 ? ' imagem' : ' imagens')}</span>
    </div>

    {error ? <div className="cms-image-browser-feedback" role="alert">
     <strong>{error}</strong>
     <p>Confira a conexão ou tente novamente. Nenhuma alteração foi feita.</p>
     <button type="button" onClick={() => setAttempt(value => value + 1)}>Tentar novamente</button>
    </div> : null}

    {!error && loading && !items.length ? <div className="cms-image-browser-skeletons" aria-hidden="true">{Array.from({length: 6}).map((_,index) => <span key={index}/>)}</div> : null}

    {!error && !loading && !items.length ? <div className="cms-image-browser-feedback">
     <strong>Nenhuma imagem publicada encontrada.</strong>
     <p>{query ? 'Tente outro nome ou limpe a busca.' : 'Publique imagens em uma obra ou envie arquivos em Mídias para reutilizá-las aqui.'}</p>
     {query && <button type="button" onClick={() => setQuery('')}>Limpar busca</button>}
    </div> : null}

    {!error && items.length > 0 ? <div className="cms-image-browser-grid" aria-label="Imagens disponíveis">
     {items.map((item, index) => {
      const isSelected = selected === item.url, inUse = currentUrl === item.url
      const measured = dimensions[item.url] || {}
      return <button key={item.url + index} type="button" className="cms-image-browser-card" aria-pressed={isSelected} aria-label={(item.title || 'Imagem') + (inUse ? ' · em uso' : '')} onClick={() => setSelected(item.url)} onDoubleClick={() => {setSelected(item.url);if(item.url!==currentUrl)onChoose?.(item.url, item)}}>
       <span className="cms-image-browser-thumb">
        <img src={item.url} alt="" loading="lazy" onLoad={event => remember(item.url, event.currentTarget)}/>
        {inUse && <span className="cms-image-browser-in-use">Em uso</span>}
        {isSelected && <span className="cms-image-browser-check" aria-hidden="true">✓</span>}
       </span>
       <span className="cms-image-browser-card-copy">
        <strong>{item.title || 'Imagem sem título'}</strong>
        <small>{measured.width ? dimensionsOf(measured.width, measured.height) : 'Toque para selecionar'}</small>
       </span>
      </button>
     })}
    </div> : null}

    {limited && !error && <p className="cms-image-browser-limited">Mostrando os primeiros resultados. Refine a busca para encontrar outras imagens.</p>}
   </section>
  </div>

  <footer className="cms-image-browser-foot">
   <div>
    <small>{selected ? 'Imagem selecionada · ' + (selectedItem?.title || 'prévia') : currentUrl ? 'Imagem atual em uso' : inherited && previewUrl ? 'Imagem herdada do portfólio' : 'Nenhuma imagem selecionada'}</small>
    {globalNote && <small>Para trocar o arquivo original ou a galeria de uma obra, use Mídias na biblioteca do site.</small>}
   </div>
   <div className="cms-image-browser-actions">
    <button type="button" className="cms-image-browser-cancel" onClick={onCancel}>Cancelar</button>
    {allowRemove && currentUrl && <button type="button" className="cms-image-browser-remove" onClick={() => onRemove?.()}>Remover imagem</button>}
    <button type="button" className="cms-image-browser-confirm" disabled={!changed} onClick={() => {if(selected) onChoose?.(selected, selectedItem)}}>Usar esta imagem</button>
   </div>
  </footer>
 </div>
}

export function CmsImageDialog({open = true, heading, ...props}) {
 const returnFocus = useRef(null)
 useEffect(() => {
  if(!open) return undefined
  returnFocus.current = document.activeElement
  return () => returnFocus.current?.focus?.({preventScroll: true})
 }, [open])
 if(!open) return null
 return createPortal(<div className="cms-image-dialog-overlay" onMouseDown={event => {if(event.target === event.currentTarget) props.onCancel?.()}}>
  <div className="cms-image-dialog" role="dialog" aria-modal="true" aria-label="Biblioteca de imagens" onKeyDown={event => {if(event.key === 'Escape'){event.preventDefault();event.stopPropagation();props.onCancel?.()}}}>
   <CmsImageBrowser heading={heading} {...props}/>
  </div>
 </div>, document.body)
}

export function CmsImagePicker({onSelect, initiallyOpen = false, currentUrl = '', currentTitle = '', onRemove, label = 'Escolher imagem da biblioteca'}) {
 const [open, setOpen] = useState(initiallyOpen)
 return <>
  <button type="button" className="cms-secondary-link cms-image-picker-trigger" aria-expanded={open} onClick={() => setOpen(value => !value)}>
   {currentUrl ? 'Trocar imagem da biblioteca' : label}
  </button>
  <CmsImageDialog open={open} heading="Escolher imagem" contextLabel={currentUrl ? 'IMAGEM EM USO' : 'BIBLIOTECA DO SITE'} currentUrl={currentUrl} currentTitle={currentTitle} allowRemove={Boolean(onRemove && currentUrl)} onChoose={url => {onSelect(url);setOpen(false)}} onRemove={() => {onRemove?.();setOpen(false)}} onCancel={() => setOpen(false)}/>
 </>
}
