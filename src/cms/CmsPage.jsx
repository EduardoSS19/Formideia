import { CmsWhatsNew, useCmsPreference } from './CmsExperienceExtras.jsx'
import { CmsQuickHelp } from './CmsQuickHelp.jsx'
import { CmsDraftContext } from './useCmsDraftGuard.js'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import './CmsPage.css'
import { CmsFutureModules } from './CmsFutureModules.jsx'
import { CmsWorkEditor } from './CmsWorkEditor.jsx'
import { CmsAnalytics } from './CmsAnalytics.jsx'
import { CmsCategoryManager } from './CmsCategoryManager.jsx'
import { CmsProfileManager } from './CmsProfileManager.jsx'
import { CmsContentManager } from './CmsContentManager.jsx'
import { CmsMediaManager } from './CmsMediaManager.jsx'
import { CmsLayoutManager } from './CmsLayoutManager.jsx'
import { CmsPagesManager } from './CmsPagesManager.jsx'
import { useCmsConfirm } from './useCmsConfirm.jsx'

const PAGE_SIZE = 24

async function requestJson(url, signal) {
  const response = await fetch(url, {
    method: 'GET',
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
    cache: 'no-store',
    signal,
  })
  if (response.status === 401) {
    const error = new Error('Sua sessão não está ativa.')
    error.code = 'authentication_required'
    throw error
  }
  if (response.status === 403) {
    const error = new Error('Este usuário não tem permissão para acessar o painel.')
    error.code = 'staff_required'
    throw error
  }
  if (!response.ok) throw new Error('Não foi possível carregar os dados. Tente novamente.')
  return response.json()
}

function formatNumber(value) {
  return new Intl.NumberFormat('pt-BR').format(value || 0)
}

function StatCard({ label, value, detail, icon }) {
  return (
    <article className="cms-stat-card">
      <div className="cms-stat-top">
        <span>{label}</span>
        <span className="cms-stat-icon" aria-hidden="true">{icon}</span>
      </div>
      <strong>{formatNumber(value)}</strong>
      <small>{detail}</small>
    </article>
  )
}

function LoginRequired({ forbidden = false }) {
  return (
    <main className="cms-access-screen">
      <div className="cms-access-mark">S<span>.</span></div>
      <p className="cms-eyebrow">ÁREA DE EDIÇÃO</p>
      <h1>{forbidden ? 'Acesso não autorizado' : 'Entre para continuar'}</h1>
      <p>{forbidden ? 'Sua conta não tem permissão de equipe para acessar este painel.' : 'Entre com sua conta para acessar seu espaço de trabalho.'}</p>
      {!forbidden && <a className="cms-primary-button" href="/entrar/?next=/painel/">Entrar no painel <span aria-hidden="true">↗</span></a>}
      {forbidden && <a className="cms-secondary-link" href="/">Voltar ao portfólio</a>}
    </main>
  )
}

export function CmsPage() {
  const { confirm, dialogNode } = useCmsConfirm()
  const [overview, setOverview] = useState(null)
  const [brandImage, setBrandImage] = useState('')
  const [artistName, setArtistName] = useState('')
  const [brandBackgroundColor, setBrandBackgroundColor] = useState('#151612')
  const [analytics, setAnalytics] = useState(null)
  const [analyticsRetry,setAnalyticsRetry] = useState(0)
  const [works, setWorks] = useState([])
  const [pagination, setPagination] = useState({ total: 0, hasMore: false })
  const [query, setQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [status, setStatus] = useState('all')
  const [category, setCategory] = useState('all')
  const [offset, setOffset] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [forbidden, setForbidden] = useState(false)
  const [section, setSection] = useState('overview')
  const [helpOpen,setHelpOpen] = useState(false)
  const [density,setDensity]=useCmsPreference('density','comfortable')
  const draftRegistry = useRef(new Map())
  const canLeaveSection = async () => {
    const pending = [...draftRegistry.current.values()]
    if (pending.some(item=>item.busy)) {
      await confirm({title:'Operação em andamento',message:'Aguarde o salvamento ou envio de arquivos terminar antes de sair desta área.',confirmLabel:'Entendi'})
      return false
    }
    if (pending.some(item=>item.dirty) && !(await confirm({title:'Sair sem salvar?',message:'Você tem alterações que ainda não foram salvas. Para mantê-las, cancele e salve antes de sair.',confirmLabel:'Sair e descartar',variant:'danger'}))) return false
    return true
  }
  const navigateSection = async (next, resetWork = false) => {
    if (next === section && !resetWork) return
    if(!(await canLeaveSection()))return
    if(resetWork){setSelectedWork(null);setCreatingWork(false);setEditError(null)}
    setSection(next)
    window.scrollTo({top:0,behavior:'instant'})
  }
  const [selectedWork, setSelectedWork] = useState(null)
  const [editLoading, setEditLoading] = useState(false)
  const [editError, setEditError] = useState(null)
  const [creatingWork, setCreatingWork] = useState(false)
  const [libraryRefresh, setLibraryRefresh] = useState(0)
  const [selectedWorkIds, setSelectedWorkIds] = useState([])
  const [showBackToTop, setShowBackToTop] = useState(false)

  useEffect(() => {
    const updateVisibility = () => setShowBackToTop(window.scrollY > 420)
    updateVisibility()
    window.addEventListener('scroll', updateVisibility, { passive: true })
    return () => window.removeEventListener('scroll', updateVisibility)
  }, [])

  const scrollDashboardToTop = () => window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })

  useEffect(() => {
    let active = true
    fetch('/api/cms/profile/', { credentials: 'same-origin', headers: { Accept: 'application/json' }, cache: 'no-store' }).then(response => response.ok ? response.json() : null).then(data => { if (active && data?.profile) { setArtistName(data.profile.name || ''); setBrandImage(data.profile.brand_image || ''); setBrandBackgroundColor(data.profile.brand_background_color || '#151612') } }).catch(() => {})
    const updateBrand = event => { const detail = event.detail || {}; setBrandImage(detail.image || ''); setBrandBackgroundColor(detail.backgroundColor || '#151612') }
    window.addEventListener('portfolio-brand-image-updated', updateBrand)
    return () => { active = false; window.removeEventListener('portfolio-brand-image-updated', updateBrand) }
  }, [])

  useEffect(() => {
    const timeout = window.setTimeout(() => setDebouncedQuery(query), 250)
    return () => window.clearTimeout(timeout)
  }, [query])

  const categories = useMemo(() => (overview?.categoryOptions || []).map(item => [item.key, item.title]), [overview])

  const categoryOptions = overview?.categoryOptions || []

  const openWork = async workId => {
    setCreatingWork(false)
    setSelectedWork(null)
    setEditError(null)
    setEditLoading(true)
    setSection('library')
    try {
      const detail = await requestJson('/api/cms/works/' + workId + '/')
      setSelectedWork(detail)
    } catch (err) {
      setEditError(err)
    } finally {
      setEditLoading(false)
    }
  }

  const startNewWork = () => {
    setEditError(null)
    setCreatingWork(true)
    setSelectedWork({
      id: null,
      category: categoryOptions[0]?.id ?? '',
      title: '',
      description: '',
      detail: '',
      technique: '',
      material: '',
      support: '',
      year: '',
      height: '',
      width: '',
      depth: '',
      dimension_unit: 'cm',
      price: '',
      currency: 'BRL',
      availability: '',
      series: '',
      edition: '',
      print_run: '',
      signed: null,
      creation_location: '',
      condition: '',
      exhibitions: '',
      position: 0,
      published: false,
    })
    setSection('library')
  }

  const saveWork = async (payload, { addAnother = false } = {}) => {
    const creating = creatingWork
    const endpoint = creating ? '/api/cms/works/create/' : '/api/cms/works/' + selectedWork.id + '/'
    const response = await fetch(endpoint, {
      method: creating ? 'POST' : 'PATCH',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'X-CSRFToken': readCookie('csrftoken'),
      },
      body: JSON.stringify(payload),
    })
    if (response.status === 401) throw new Error('Sua sessão expirou. Entre novamente para continuar.')
    if (response.status === 403) throw new Error(creating ? 'Sua conta não tem permissão para cadastrar obras.' : 'Sua conta não tem permissão para editar obras. Verifique o acesso de equipe.')
    const result = await response.json().catch(() => ({}))
    if (!response.ok) {
      const messages = Object.values(result.fields || {}).flat().map(item => item.message).filter(Boolean)
      throw new Error(messages.join(' · ') || 'Não foi possível salvar. Revise os campos e tente novamente.')
    }
    setSelectedWork({ ...selectedWork, ...result, category: result.category.id })
    if (creating) {
      setLibraryRefresh(value => value + 1)
      if (addAnother) {
        setCreatingWork(true)
        setSelectedWork({ id: null, category: String(result.category.id), title: '', description: '', detail: '', technique: '', material: '', support: '', year: '', height: '', width: '', depth: '', dimension_unit: 'cm', price: '', currency: 'BRL', availability: '', series: '', edition: '', print_run: '', signed: null, creation_location: '', condition: '', exhibitions: '', position: Number(result.position || 0) + 1, published: false })
      } else {
        setCreatingWork(false)
      }
    } else {
      setWorks(current => current.map(item => item.id === result.id
        ? { ...item, title: result.title, category: result.category }
        : item))
    }
    return result
  }

  const uploadWorkCover = async file => {
    if (!selectedWork?.id) throw new Error('Salve a obra antes de enviar uma imagem.')
    const formData = new FormData()
    formData.append('image', file)
    const response = await fetch('/api/cms/works/' + selectedWork.id + '/cover/', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json', 'X-CSRFToken': readCookie('csrftoken') },
      body: formData,
    })
    if (response.status === 401) throw new Error('Sua sessão expirou. Entre novamente para continuar.')
    if (response.status === 403) throw new Error('Sua conta não tem permissão para alterar a capa desta obra.')
    const result = await response.json().catch(() => ({}))
    if (!response.ok) {
      const messages = {
        invalid_image_file: 'O arquivo não parece ser uma imagem válida.',
        unsupported_image_format: 'Use uma imagem JPG, PNG ou WebP.',
        image_too_large: 'A imagem deve ter no máximo 15 MB.',
        invalid_image_dimensions: 'A imagem tem dimensões muito grandes.',
        image_storage_failed: 'Não foi possível armazenar a imagem. A capa anterior foi preservada.',
      }
      throw new Error(messages[result.error] || 'Não foi possível enviar a capa. Tente novamente.')
    }
    setSelectedWork(current => ({ ...current, image: result.image }))
    setWorks(current => current.map(item => item.id === result.id ? { ...item, image: result.image, media: { ...item.media, images: 1 } } : item))
    setLibraryRefresh(value => value + 1)
    return result
  }


  const loadWorkGallery = useCallback(async workId => {
    const result = await requestJson('/api/cms/works/' + workId + '/gallery/')
    return result.results || []
  }, [])

  const uploadGalleryImage = useCallback(async (workId, file) => {
    const formData = new FormData()
    formData.append('image', file)
    const response = await fetch('/api/cms/works/' + workId + '/gallery/', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json', 'X-CSRFToken': readCookie('csrftoken') },
      body: formData,
    })
    const result = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(result.error === 'image_too_large' ? 'Cada imagem deve ter no máximo 15 MB.' : result.error === 'unsupported_image_format' ? 'Use imagens JPG, PNG ou WebP.' : result.error === 'invalid_image_file' ? 'Um dos arquivos não é uma imagem válida.' : result.error === 'image_storage_failed' ? 'Não foi possível armazenar a imagem.' : 'Não foi possível adicionar a imagem à galeria.')
    setLibraryRefresh(value => value + 1)
    return result
  }, [])

  const replaceGalleryImage = useCallback(async (workId, imageId, file) => {
    const formData = new FormData()
    formData.append('image', file)
    const response = await fetch('/api/cms/works/' + workId + '/gallery/' + imageId + '/', {
      method: 'POST', credentials: 'same-origin', cache: 'no-store',
      headers: { Accept: 'application/json', 'X-CSRFToken': readCookie('csrftoken') },
      body: formData,
    })
    const result = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(result.error === 'image_too_large' ? 'A imagem deve ter no máximo 15 MB.' : 'Não foi possível substituir esta imagem.')
    setLibraryRefresh(value => value + 1)
    return result
  }, [])

  const deleteGalleryImage = useCallback(async (workId, imageId) => {
    const response = await fetch('/api/cms/works/' + workId + '/gallery/' + imageId + '/delete/', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json', 'X-CSRFToken': readCookie('csrftoken') },
    })
    const result = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error('Não foi possível remover esta imagem da galeria.')
    setLibraryRefresh(value => value + 1)
    return result
  }, [])

  const reorderGalleryImages = useCallback(async (workId, imageIds) => {
    const response = await fetch('/api/cms/works/' + workId + '/gallery/', {
      method: 'PATCH',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-CSRFToken': readCookie('csrftoken') },
      body: JSON.stringify({ imageIds }),
    })
    const result = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error('Não foi possível salvar a ordem das imagens.')
    return result.results || []
  }, [])

  const loadWorkVideos = useCallback(async workId => {
    const result = await requestJson('/api/cms/works/' + workId + '/videos/')
    return result.results || []
  }, [])

  const addWorkVideo = useCallback(async (workId, youtubeUrl) => {
    const response = await fetch('/api/cms/works/' + workId + '/videos/', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-CSRFToken': readCookie('csrftoken') },
      body: JSON.stringify({ youtubeUrl }),
    })
    const result = await response.json().catch(() => ({}))
    if (!response.ok) {
      const messages = {
        video_already_attached: 'Este vídeo já está vinculado a esta obra.',
        invalid_youtube_url: 'Informe um link válido do YouTube.',
        youtube_metadata_error: result.message || 'Não foi possível validar o vídeo. Verifique se ele está público e permite incorporação.',
      }
      throw new Error(messages[result.error] || 'Não foi possível adicionar o vídeo.')
    }
    setLibraryRefresh(value => value + 1)
    return result
  }, [])

  const updateWorkVideo = useCallback(async (workId, videoId, youtubeUrl) => {
    const response = await fetch('/api/cms/works/' + workId + '/videos/' + videoId + '/', {
      method: 'PATCH', credentials: 'same-origin', cache: 'no-store',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-CSRFToken': readCookie('csrftoken') },
      body: JSON.stringify({ youtubeUrl }),
    })
    const result = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(result.message || (result.error === 'video_already_attached' ? 'Este vídeo já está vinculado à obra.' : 'Não foi possível atualizar o vídeo.'))
    setLibraryRefresh(value => value + 1)
    return result
  }, [])

  const deleteWorkVideo = useCallback(async (workId, videoId) => {
    const response = await fetch('/api/cms/works/' + workId + '/videos/' + videoId + '/delete/', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json', 'X-CSRFToken': readCookie('csrftoken') },
    })
    const result = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error('Não foi possível remover este vídeo.')
    setLibraryRefresh(value => value + 1)
    return result
  }, [])

  const reorderWorkVideos = useCallback(async (workId, videoIds) => {
    const response = await fetch('/api/cms/works/' + workId + '/videos/', {
      method: 'PATCH',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-CSRFToken': readCookie('csrftoken') },
      body: JSON.stringify({ videoIds }),
    })
    const result = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error('Não foi possível salvar a ordem dos vídeos.')
    return result.results || []
  }, [])

  const createWorkPreview = useCallback(async workId => {
    const response = await fetch('/api/cms/works/' + workId + '/preview/', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json', 'X-CSRFToken': readCookie('csrftoken') },
    })
    const result = await response.json().catch(() => ({}))
    if (!response.ok) {
      const messages = {
        authentication_required: 'Sua sessão expirou. Entre novamente para continuar.',
        staff_required: 'Sua conta não tem acesso ao painel.',
        work_view_permission_required: 'Sua conta não tem permissão para visualizar esta obra.',
        work_not_found: 'Esta obra não foi encontrada.',
      }
      throw new Error(messages[result.error] || 'Não foi possível gerar a prévia.')
    }
    return result.url
  }, [])

  const setWorkPublication = useCallback(async (workId, published) => {
    const response = await fetch('/api/cms/works/' + workId + '/publish/', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-CSRFToken': readCookie('csrftoken') },
      body: JSON.stringify({ published }),
    })
    const result = await response.json().catch(() => ({}))
    if (!response.ok) {
      const messages = {
        authentication_required: 'Sua sessão expirou. Entre novamente para continuar.',
        staff_required: 'Sua conta não tem acesso ao painel.',
        work_edit_permission_required: 'Sua conta não tem permissão para publicar obras.',
        work_not_found: 'Esta obra não foi encontrada.',
      }
      throw new Error(messages[result.error] || 'Não foi possível atualizar a publicação.')
    }
    setSelectedWork(current => current?.id === workId ? { ...current, published: result.published } : current)
    setLibraryRefresh(value => value + 1)
    return result
  }, [])
  const deleteWork = async workId => {
    const response = await fetch('/api/cms/works/' + workId + '/delete/', {
      method: 'DELETE',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json', 'X-CSRFToken': readCookie('csrftoken') },
    })
    const result = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(result.error === 'work_delete_permission_required' ? 'Sua conta não tem permissão para excluir obras.' : 'Não foi possível excluir esta obra.')
    setSelectedWork(null)
    setCreatingWork(false)
    setLibraryRefresh(value => value + 1)
  }

  const bulkSetPublication = async published => {
    if (!selectedWorkIds.length) return
    const action = published ? 'publicar' : 'despublicar'
    if (!(await confirm({ title: (published ? 'Publicar ' : 'Despublicar ') + selectedWorkIds.length + ' obras?', message: published ? 'As obras selecionadas ficarão visíveis no portfólio público.' : 'As obras selecionadas deixarão de aparecer no portfólio público.', target: selectedWorkIds.length + ' obras selecionadas', confirmLabel: published ? 'Publicar selecionadas' : 'Despublicar selecionadas', variant: 'default' }))) return
    const response = await fetch('/api/cms/works/bulk-publish/', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-CSRFToken': readCookie('csrftoken') },
      body: JSON.stringify({ ids: selectedWorkIds, published }),
    })
    const result = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(result.error === 'work_edit_permission_required' ? 'Sua conta não tem permissão para publicar obras.' : 'Não foi possível atualizar as obras selecionadas.')
    setSelectedWorkIds([])
    setLibraryRefresh(value => value + 1)
  }

  const readCookie = name => {
    const prefix = name + '='
    const item = document.cookie.split('; ').find(cookie => cookie.startsWith(prefix))
    return item ? decodeURIComponent(item.slice(prefix.length)) : ''
  }


  const load = useCallback(async (signal) => {
    setLoading(true)
    setError(null)
    try {
      const [summary, library] = await Promise.all([
        requestJson('/api/cms/overview/', signal),
        requestJson('/api/cms/works/?limit=' + PAGE_SIZE + '&offset=' + offset + '&status=' + encodeURIComponent(status) + '&category=' + encodeURIComponent(category === 'all' ? '' : category) + '&q=' + encodeURIComponent(debouncedQuery.trim()), signal),
      ])
      setOverview(summary)
      setWorks(library.results || [])
      setSelectedWorkIds(current => current.filter(id => (library.results || []).some(item => item.id === id)))
      setPagination(library.pagination || { total: 0, hasMore: false })
      setForbidden(false)
    } catch (err) {
      if (err.name === 'AbortError') return
      if (err.code === 'authentication_required') setError(err)
      else if (err.code === 'staff_required') setForbidden(true)
      else setError(err)
    } finally {
      if (!signal?.aborted) setLoading(false)
    }
  }, [category, debouncedQuery, offset, status, libraryRefresh])

  useEffect(() => {
    const controller = new AbortController()
    load(controller.signal)
    return () => controller.abort()
  }, [load])

  useEffect(() => {
    if (section !== 'analytics' && section !== 'overview') {
      setAnalytics(null)
      return
    }

    const controller = new AbortController()
    setAnalytics(null)
    requestJson('/api/cms/analytics/', controller.signal)
      .then(data => {
        if (!controller.signal.aborted) setAnalytics(data)
      })
      .catch(err => {
        if (err.name !== 'AbortError' && !controller.signal.aborted) {
          setAnalytics({ status: 'error' })
        }
      })

    return () => controller.abort()
  }, [section, analyticsRetry])

  useEffect(() => {
    document.title = artistName ? 'Painel editorial · '+artistName : 'Painel editorial · Studio'
    document.documentElement.dataset.theme = 'escuro'
    return () => { document.title = 'Portfólio' }
  }, [artistName])

  if (forbidden) return <LoginRequired forbidden />
  if (error?.code === 'authentication_required') return <LoginRequired />

  const isOverview = section === 'overview'
  const isCategories = section === 'categories'
  const isProfile = section === 'profile'
  const isLayout = section === 'layout'
  const isPages = section === 'pages'
  const isContent = section === 'content'
  const isMedia = section === 'media'
  const isLibrary = section === 'library'
  const isAnalytics = section === 'analytics'
  const isFuture = section === 'future'

  return (
    <CmsDraftContext.Provider value={draftRegistry}><div className={"cms-shell"+(density==='compact'?' cms-density-compact':'')}>
      <a className="cms-skip-link" href="#cms-main">Ir para o conteúdo do painel</a>
      <aside className="cms-sidebar">
        <a className="cms-brand" href="/" aria-label="Voltar ao portfólio">
          {brandImage ? <img className="cms-brand-image" src={brandImage} alt="" style={{ backgroundColor: brandBackgroundColor }} /> : <span className="cms-brand-mark">{artistName ? artistName.trim().split(/\s+/).slice(0,2).map(word=>word[0]).join("").toUpperCase() : "S"}<span>.</span></span>}
          <span className="cms-brand-caption">ESPAÇO DE EDIÇÃO</span>
        </a>
        <div className="cms-sidebar-label">ESPAÇO DE TRABALHO</div>
        <nav className="cms-nav" aria-label="Menu do painel">
          <div className="cms-nav-group">
            <span className="cms-nav-group-label">PAINEL</span>
            <button type="button" aria-current={isOverview ? 'page' : undefined} className={isOverview ? 'active' : ''} onClick={() => navigateSection('overview')}><span aria-hidden="true">◫</span> Visão geral</button>
          </div>
          <div className="cms-nav-group">
            <span className="cms-nav-group-label">CONTEÚDO</span>
            <button type="button" aria-current={isLibrary ? 'page' : undefined} className={isLibrary ? 'active' : ''} onClick={() => navigateSection('library', true)}><span aria-hidden="true">▦</span> Obras <span className="cms-nav-count">{formatNumber(overview?.works?.total)}</span></button>
            <button type="button" aria-current={isCategories ? 'page' : undefined} className={isCategories ? 'active' : ''} onClick={() => navigateSection('categories')}><span aria-hidden="true">▤</span> Categorias</button>
            <button type="button" aria-current={isPages ? 'page' : undefined} className={isPages ? 'active' : ''} onClick={() => navigateSection('pages')}><span aria-hidden="true">☷</span> Páginas</button>
            <button type="button" aria-current={isContent ? 'page' : undefined} className={isContent ? 'active' : ''} onClick={() => navigateSection('content')}><span aria-hidden="true">↗</span> Sessões e conteúdo</button>
            <button type="button" aria-current={isMedia ? 'page' : undefined} className={isMedia ? 'active' : ''} onClick={() => navigateSection('media')}><span aria-hidden="true">▧</span> Mídias</button>
          </div>
          <div className="cms-nav-group">
            <span className="cms-nav-group-label">APARÊNCIA</span>
            <button type="button" aria-current={isLayout ? 'page' : undefined} className={isLayout ? 'active' : ''} onClick={() => navigateSection('layout')}><span aria-hidden="true">▧</span> Design do site</button>
          </div>
          <div className="cms-nav-group">
            <span className="cms-nav-group-label">IDENTIDADE</span>
            <button type="button" aria-current={isProfile ? 'page' : undefined} className={isProfile ? 'active' : ''} onClick={() => navigateSection('profile')}><span aria-hidden="true">◉</span> Perfil e presença</button>
          </div>
          <div className="cms-nav-group">
            <span className="cms-nav-group-label">DESEMPENHO</span>
            <button type="button" aria-current={isAnalytics ? 'page' : undefined} className={isAnalytics ? 'active' : ''} onClick={() => navigateSection('analytics')}><span aria-hidden="true">◷</span> Estatísticas</button>
          </div>
          <div className="cms-nav-group"><span className="cms-nav-group-label">EXPANSÃO</span><button type="button" aria-current={isFuture?'page':undefined} className={isFuture?'active':''} onClick={()=>navigateSection('future')}><span aria-hidden="true">＋</span> Recursos futuros</button></div>
        </nav>
        <div className="cms-sidebar-bottom">
          <span className="cms-online-dot" />
          <span>Conectado ao portfólio</span>
          <a href="/" aria-label="Abrir site público" title="Abrir site público">↗</a>
        </div>
      </aside>

      <main className="cms-main" id="cms-main" tabIndex={-1}>
        <header className="cms-topbar">
          <div className="cms-breadcrumb">{artistName || "MEU PORTFÓLIO"} <span aria-hidden="true">/</span> {isOverview ? 'VISÃO GERAL' : isCategories ? 'CATEGORIAS' : isProfile ? 'PERFIL' : isLayout ? 'LAYOUT' : isPages ? 'PÁGINAS' : isContent ? 'CONTEÚDO' : isMedia ? 'MÍDIAS' : isAnalytics ? 'ESTATÍSTICAS' : isFuture ? 'RECURSOS FUTUROS' : 'BIBLIOTECA'}</div>
          <div className="cms-top-actions"><button type="button" className="cms-home-shortcut" aria-pressed={density==='compact'} onClick={()=>setDensity(value=>value==='compact'?'comfortable':'compact')}>{density==='compact'?'Espaçamento confortável':'Modo compacto'}</button>
            <span className="cms-live-label"><i /> Site publicado</span>
            <button className="cms-home-shortcut" type="button" onClick={() => navigateSection('overview', true)}>← Início do painel</button>
            <a href="/api/cms/export/" download title="Exportar textos, configurações e referências dos arquivos (JSON, sem os arquivos originais)">Exportar conteúdo</a><a href="/conta/" onClick={async event=>{event.preventDefault();if(await canLeaveSection())window.location.assign("/conta/")}}>Minha conta</a>
            <button className="cms-home-shortcut cms-help-trigger" type="button" onClick={()=>setHelpOpen(true)}>⌕ <span>Encontrar ferramenta</span></button>
            <a href="/" target="_blank" rel="noreferrer">Ver site publicado ↗</a>
          </div>
        </header>

        <div className="cms-content">
          {isFuture ? <CmsFutureModules/> : isAnalytics ? (
            <><section className="cms-library-heading"><div><p className="cms-eyebrow">DESEMPENHO DO PORTFÓLIO</p><h1>Estatísticas<span>.</span></h1><p>Acompanhe como as pessoas encontram e navegam pelo site.</p></div></section><CmsAnalytics data={analytics} onRetry={()=>setAnalyticsRetry(value=>value+1)} /></>
          ) : isProfile ? (
            <CmsProfileManager />
          ) : isLayout ? (
            <CmsLayoutManager onOpenPages={()=>navigateSection('pages')} />
          ) : isPages ? (
            <CmsPagesManager />
          ) : isCategories ? (
            <CmsCategoryManager
              canEditWorks={overview?.permissions?.canEditWork}
              canCreateCategory={overview?.permissions?.canCreateCategory}
              canEditCategory={overview?.permissions?.canEditCategory}
              canDeleteCategory={overview?.permissions?.canDeleteCategory}
              onChanged={() => setLibraryRefresh(value => value + 1)}
            />
          ) : isContent ? (
            <CmsContentManager />
          ) : isMedia ? (
            <CmsMediaManager canEdit={overview?.permissions?.canEditWork} />
          ) : isOverview ? (
            <>
              <section className="cms-welcome">
                <div>
                  <p className="cms-eyebrow">SEU ESPAÇO CRIATIVO</p>
                  <h1>{artistName ? `Olá, ${artistName.split(/\s+/)[0]}` : "Olá, boas-vindas"}<span>.</span></h1>
                  <p>Seu trabalho, organizado em um só lugar.</p>
                </div>
                <div className="cms-welcome-art" aria-hidden="true" style={{ backgroundColor: brandBackgroundColor }}>{brandImage ? <img src={brandImage} alt="" /> : <><span>✳</span><i>{artistName ? artistName.trim().split(/\s+/).slice(0,2).map(word=>word[0]).join("").toUpperCase() : "S"}</i></>}</div>
              </section>
              <CmsWhatsNew onNavigate={id=>navigateSection(id)}/><section className="cms-creative-launch" aria-labelledby="cms-creative-title">
                <div className="cms-creative-copy"><p className="cms-eyebrow">SEU SITE, DO SEU JEITO</p><h2 id="cms-creative-title">Seu trabalho merece um espaço único.</h2><p>Explore os modelos, experimente cores e navegações e veja o resultado com seu próprio conteúdo. Seu site só muda quando você salva.</p><button type="button" className="cms-primary-button" onClick={()=>navigateSection('layout')}>Personalizar meu site <span aria-hidden="true">→</span></button></div>
                <div className="cms-creative-illustration" aria-hidden="true"><div className="cms-creative-window"><div className="cms-creative-window-top"><i/><i/><i/></div><div className="cms-creative-window-inner"><i/><i/><i/><i/></div></div><div className="cms-creative-swatch"><i/><i/><i/></div></div>
              </section>
              <section className="cms-start-guide" aria-labelledby="cms-start-heading">
                <details open={!overview?.works?.total}>
                  <summary id="cms-start-heading">Por onde começar?</summary>
                  <p>Você pode editar o site na ordem que preferir. Estas três etapas ajudam a preparar seu site.</p>
                  <div className="cms-start-steps">
                    <button type="button" onClick={()=>setSection('profile')}><strong>1. Preencha sua apresentação</strong><span>Nome, apresentação, foto e contato.</span></button>
                    <button type="button" onClick={()=>navigateSection('pages')}><strong>2. Organize seu conteúdo</strong><span>Adicione trabalhos, projetos, serviços ou outras informações.</span></button>
                    <button type="button" onClick={()=>setSection('layout')}><strong>3. Escolha o visual do site</strong><span>Teste modelos, cores e fontes antes de salvar.</span></button>
                  </div>
                </details>
              </section>
              <section className="cms-section-heading">
                <div><p className="cms-eyebrow">ACERVO</p><h2>Seu portfólio em números</h2></div>
                <button className="cms-text-button" onClick={() => setSection('library')}>Explorar obras <span aria-hidden="true">↗</span></button>
              </section>
              {error && !overview ? <div className="cms-error" role="alert">{error.message}<button type="button" onClick={()=>load()}>Tentar novamente</button></div> : loading && !overview ? <div className="cms-loading" role="status">Carregando seu espaço…</div> : (
                <section className="cms-stats-grid">
                  <StatCard label="Obras no acervo" value={overview?.works?.total} detail="Todas as obras cadastradas" icon="▧" />
                  <StatCard label="Publicadas" value={overview?.works?.published} detail="Visíveis no portfólio" icon="◉" />
                  <StatCard label="Rascunhos" value={overview?.works?.drafts} detail="Ainda não publicadas" icon="✎" />
                  <StatCard label="Categorias" value={overview?.categories} detail="Organização do acervo" icon="▦" />
                </section>
              )}
              <section className="cms-section-heading cms-analytics-shortcut"><div><p className="cms-eyebrow">GOOGLE ANALYTICS 4</p><h2>Entenda o alcance do seu trabalho</h2></div><button className="cms-text-button" onClick={() => setSection('analytics')}>Abrir estatísticas ↗</button></section>
              <CmsAnalytics data={analytics} compact onRetry={()=>setAnalyticsRetry(value=>value+1)} />
              <section className="cms-dashboard-shortcuts" aria-label="Atalhos de gestão"><button type="button" onClick={() => setSection('categories')}><strong>Categorias</strong><span>Organize as seções e a ordem do acervo →</span></button><button type="button" onClick={() => setSection('profile')}><strong>Perfil</strong><span>Edite apresentação e contato →</span></button><button type="button" onClick={() => setSection('content')}><strong>Conteúdo complementar</strong><span>Redes sociais, referências e fundos →</span></button></section>
              <section className="cms-lower-grid">
                <article className="cms-feature-card">
                  <div className="cms-feature-symbol">✳</div>
                  <p className="cms-eyebrow">BIBLIOTECA DE OBRAS</p>
                  <h3>Um lugar para cuidar de cada detalhe.</h3>
                  <p>Consulte suas obras, encontre trabalhos rapidamente e acompanhe o que já está publicado.</p>
                  <button className="cms-primary-button" onClick={() => setSection('library')}>Abrir biblioteca <span aria-hidden="true">↗</span></button>
                </article>
                <article className="cms-quick-card">
                  <p className="cms-eyebrow">CONTEÚDO DO SITE</p>
                  <button type="button" onClick={() => setSection('content')}><span>Referências</span><strong>{formatNumber(overview?.references)} ↗</strong></button>
                  <button type="button" onClick={() => setSection('library')}><span>Vídeos vinculados</span><strong>{formatNumber(overview?.videos)} ↗</strong></button>
                  <button type="button" onClick={() => setSection('profile')}><span>Perfil do portfólio</span><strong>Editar ↗</strong></button>
                </article>
              </section>
            </>
          ) : (
            <>
              {selectedWork ? (
                <CmsWorkEditor
                  work={selectedWork}
                  categories={categoryOptions}
                  isNew={creatingWork}
                  onCancel={() => { setSelectedWork(null); setCreatingWork(false); setEditError(null) }}
                  onSave={saveWork}
                  onUploadCover={uploadWorkCover}
                  onLoadGallery={loadWorkGallery}
                  onUploadGalleryImage={uploadGalleryImage}
                  onReplaceGalleryImage={replaceGalleryImage}
                  onDeleteGalleryImage={deleteGalleryImage}
                  onReorderGalleryImages={reorderGalleryImages}
                  onLoadVideos={loadWorkVideos}
                  onAddVideo={addWorkVideo}
                  onUpdateVideo={updateWorkVideo}
                  onDeleteVideo={deleteWorkVideo}
                  onReorderVideos={reorderWorkVideos}
                  onPreview={createWorkPreview}
                  onPublish={setWorkPublication}
                  onDelete={deleteWork}
                  canDelete={overview?.permissions?.canDeleteWork}
                />
              ) : editLoading ? (
                <div className="cms-loading">Abrindo a ficha da obra…</div>
              ) : editError ? (
                <div className="cms-error" role="alert">{editError.message}<button onClick={() => setEditError(null)}>Fechar</button></div>
              ) : (
              <>
              <section className="cms-library-heading">
                <div><p className="cms-eyebrow">ACERVO COMPLETO</p><h1>Biblioteca<span>.</span></h1><p>Encontre e acompanhe as obras do seu portfólio.</p></div>
                <div className="cms-library-heading-actions">
                  <span className="cms-total-pill">{formatNumber(pagination.total)} obras</span>
                  {overview?.permissions?.canCreateWork && <button className="cms-primary-button" type="button" onClick={startNewWork} disabled={!categoryOptions.length}>+ Nova obra</button>}
                </div>
              </section>
              {overview?.permissions?.canCreateWork && !categoryOptions.length && <div className="cms-library-prerequisite"><p>Antes de cadastrar uma obra, crie uma categoria para organizar seus trabalhos.</p><button type="button" className="cms-primary-button" onClick={()=>navigateSection('categories')}>Criar categoria</button></div>}
              <section className="cms-library-tools" aria-label="Filtros da biblioteca">
                <label className="cms-search"><span aria-hidden="true">⌕</span><input aria-label="Buscar obras" value={query} onChange={event => { setQuery(event.target.value); setOffset(0) }} placeholder="Buscar por nome, descrição…" /></label>
                <select aria-label="Filtrar por publicação" value={status} onChange={event => { setStatus(event.target.value); setOffset(0) }}>
                  <option value="all">Todas as obras</option><option value="published">Publicadas</option><option value="draft">Rascunhos</option>
                </select>
                <select aria-label="Filtrar por categoria" value={category} onChange={event => { setCategory(event.target.value); setOffset(0) }}>
                  <option value="all">Todas as categorias</option>
                  {categories.map(([key, title]) => <option key={key} value={key}>{title}</option>)}
                </select>
              </section>
              {error && <div className="cms-error" role="alert">{error.message}<button onClick={() => load()}>Tentar novamente</button></div>}
              {selectedWorkIds.length > 0 && overview?.permissions?.canEditWork && <div className="cms-bulk-actions"><strong>{selectedWorkIds.length} obra(s) selecionada(s)</strong><button type="button" onClick={() => bulkSetPublication(true)}>Publicar selecionadas</button><button type="button" onClick={() => bulkSetPublication(false)}>Despublicar selecionadas</button><button type="button" onClick={() => setSelectedWorkIds([])}>Limpar seleção</button></div>}
              {loading ? <div className="cms-loading" role="status">Atualizando biblioteca…</div> : works.length ? (
                <>
                  <section className="cms-work-grid" aria-label="Obras cadastradas">
                    {works.map(work => (
                      <article className="cms-work-card" key={work.id}>
                        <label className="cms-work-select"><input type="checkbox" checked={selectedWorkIds.includes(work.id)} onChange={event => setSelectedWorkIds(current => event.target.checked ? [...current, work.id] : current.filter(id => id !== work.id))} aria-label={'Selecionar ' + work.title} /> Selecionar</label>
                        <div className="cms-work-image">
                          {work.image ? <img src={work.image} alt="" loading="lazy" /> : <div className="cms-no-image"><span>✳</span><small>SEM IMAGEM</small></div>}
                          <span className={`cms-work-status ${work.published ? 'published' : 'draft'}`} title={work.published ? 'Visível para visitantes no portfólio público' : 'Rascunho: não aparece no portfólio público'} aria-label={work.published ? 'Publicada no portfólio' : 'Rascunho, não aparece no portfólio'}>{work.published ? 'No ar' : 'Rascunho'}</span>
                        </div>
                        <div className="cms-work-info"><div><h3>{work.title}</h3><p>{work.category?.title || 'Sem categoria'}</p></div><span className="cms-work-arrow">↗</span></div>
                        <div className="cms-work-meta"><span>{work.media?.images + work.media?.gallery || 0} imagens</span><span>{work.media?.videos || 0} vídeos</span></div>
                        {overview?.permissions?.canEditWork && <button className="cms-work-edit" type="button" onClick={() => openWork(work.id)}>Editar obra <span>→</span></button>}
                      </article>
                    ))}
                  </section>
                  <div className="cms-pagination">
                    <span>Exibindo {formatNumber(offset + 1)}–{formatNumber(offset + works.length)} de {formatNumber(pagination.total)}</span>
                    <div><button disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}>← Anterior</button><button disabled={!pagination.hasMore} onClick={() => setOffset(offset + PAGE_SIZE)}>Próxima →</button></div>
                  </div>
                </>
              ) : <div className="cms-empty"><span>⌕</span><h3>{query||status!=='all'||category!=='all'?'Nenhuma obra encontrada':'Seu acervo começa aqui'}</h3><p>{query||status!=='all'||category!=='all'?'Tente mudar os filtros ou buscar por outro termo.':'Cadastre seu primeiro trabalho para começar a montar o portfólio.'}</p>{query||status!=='all'||category!=='all'?<button onClick={() => { setQuery(''); setStatus('all'); setCategory('all'); setOffset(0) }}>Limpar filtros</button>:overview?.permissions?.canCreateWork&&categoryOptions.length>0?<button type="button" onClick={startNewWork}>Adicionar primeira obra</button>:null}</div>}
              </>
              )}
            </>
          )}
          {error && !isOverview && null}
        </div>
      </main>
      {showBackToTop && <button className="cms-back-to-top" type="button" onClick={scrollDashboardToTop} aria-label="Voltar ao topo do painel" title="Voltar ao topo">↑<span>Topo</span></button>}
      {helpOpen&&<CmsQuickHelp onClose={()=>setHelpOpen(false)} onNavigate={id=>navigateSection(id,id==='library')}/>}
      {dialogNode}
    </div></CmsDraftContext.Provider>
  )
}
