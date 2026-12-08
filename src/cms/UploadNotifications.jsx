import {useEffect, useState} from 'react'

const pending = new Map()
const jobChanged = 'cms-upload-jobs-changed'
export const imageReady = 'cms-upload-result'

function jobs(site) {
  if (!pending.has(site)) {
    let saved = []
    try { saved = JSON.parse(sessionStorage.getItem('cms-upload-jobs-' + site) || '[]') } catch {}
    pending.set(site, new Set(Array.isArray(saved) ? saved.filter(id => /^[a-f0-9-]{36}$/.test(id)) : []))
  }
  return pending.get(site)
}

function save(site) {
  try { sessionStorage.setItem('cms-upload-jobs-' + site, JSON.stringify([...jobs(site)])) } catch {}
}

export function trackImage(site, id) {
  jobs(site).add(id)
  save(site)
  window.dispatchEvent(new Event(jobChanged))
}

export function UploadNotifications({site}) {
  const [message,setMessage] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    let timer, busy = false, wait = 2000
    async function check() {
      clearTimeout(timer)
      if (busy || !jobs(site).size || controller.signal.aborted) return
      busy = true
      const results = []
      try {
        for (const id of [...jobs(site)]) {
          const response = await fetch('/api/cms/sites/' + site + '/media/uploads/' + id + '/', {
            credentials:'same-origin', cache:'no-store', signal:controller.signal,
          })
          if ([401,403,404].includes(response.status)) {
            jobs(site).delete(id)
            save(site)
            continue
          }
          if (!response.ok) break
          const job = await response.json()
          if (job.id !== id || !['succeeded','failed'].includes(job.status)) continue
          jobs(site).delete(id)
          save(site)
          results.push(job)
        }
      } catch { /* A failed status read is safe to retry. */ }
      finally {
        busy = false
        if (!controller.signal.aborted) {
          if (results.length) {
            const done = results.filter(job => job.status === 'succeeded').length
            const failed = results.length - done
            setMessage([done && (done === 1 ? 'Uma imagem está pronta na biblioteca.' : done + ' imagens estão prontas na biblioteca.'), failed && 'Houve falha no processamento. Consulte a equipe antes de reenviar.'].filter(Boolean).join(' '))
            window.dispatchEvent(new CustomEvent(imageReady,{detail:{site,results}}))
          }
          wait = results.length ? 2000 : Math.min(wait*1.5,10000)
          if (jobs(site).size) timer = setTimeout(check,wait)
        }
      }
    }
    const schedule = () => { if (!busy) {clearTimeout(timer);timer=setTimeout(check,500)} }
    schedule()
    window.addEventListener(jobChanged,schedule)
    return () => {controller.abort();clearTimeout(timer);window.removeEventListener(jobChanged,schedule)}
  },[site])
  return message ? <aside className="cms-media-message"><span role="status">{message}</span> <button type="button" onClick={()=>setMessage('')} aria-label="Dispensar aviso de processamento">Fechar</button></aside> : null
}
