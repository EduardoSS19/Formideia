import {useCmsSite} from './CmsSiteContext.js'
import { useCmsDraftGuard } from './useCmsDraftGuard.js'
import { useEffect, useState } from 'react'

function readCookie(name) {
  const prefix = name + '='
  const item = document.cookie.split('; ').find(cookie => cookie.startsWith(prefix))
  return item ? decodeURIComponent(item.slice(prefix.length)) : ''
}

const FIELDS = [
  { name: 'name', label: 'Nome', required: true, placeholder: 'Ex.: Luli Becker', help: 'Nome que identifica a artista no portfólio.' },
  { name: 'tagline', label: 'Frase de apresentação', placeholder: 'Ex.: Arte, memória e experimentação', help: 'Uma frase curta que resume sua apresentação artística.' },
  { name: 'brand_background_color', label: 'Cor de fundo da marca', type: 'color', help: 'Cor exibida atrás da imagem no painel. Também aparece na área de identidade do CMS.' },
  { name: 'instagram_url', label: 'Instagram', type: 'url', placeholder: 'https://instagram.com/seuperfil', help: 'Cole o endereço completo do seu perfil, começando por https://.' },
  { name: 'contact_email', label: 'E-mail de contato', type: 'email', placeholder: 'contato@exemplo.com', help: 'E-mail que visitantes poderão usar para entrar em contato.' },
  { name: 'contact_form_url', label: 'Link do formulário externo', type: 'url', placeholder: 'https://…', help: 'Opcional. Use se você utiliza um formulário de contato em outro serviço.' },
  { name: 'show_in_partners', label: 'Exibir meu portfólio na página de parceiros', type: 'checkbox', help: 'Permite exibir sua apresentação e imagem de perfil na vitrine pública. Você pode desativar quando quiser.' },
  { name: 'photo_url', label: 'URL alternativa da foto', type: 'url', wide: true, placeholder: 'https://…', help: 'Alternativa avançada. Se enviar uma foto pelo botão acima, não precisa preencher este campo.' },
  { name: 'bio', label: 'Biografia', type: 'textarea', wide: true, required: true, placeholder: 'Conte sua trajetória, interesses, formação e processos artísticos…', help: 'Apresentação mais completa. Separe os parágrafos com uma linha em branco.' },
]

export function CmsProfileManager() {
  const {site,endpoint}=useCmsSite()
  const [profile, setProfile] = useState(null)
  const [savedValues, setSavedValues] = useState(null)
  const [permissions, setPermissions] = useState({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [photoFile, setPhotoFile] = useState(null)
  const [uploadingPhoto, setUploadingPhoto] = useState(false)
  const [brandFile, setBrandFile] = useState(null)
  const [uploadingBrand, setUploadingBrand] = useState(false)

  useEffect(() => {
    let active = true
    fetch(endpoint('profile/'), {
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    }).then(async response => {
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(response.status === 403 ? 'Sua conta não tem permissão para acessar o perfil.' : 'Não foi possível carregar o perfil.')
      return data
    }).then(data => {
      if (!active) return
      const nextProfile = data.profile || {
        name: '', tagline: '', photo_url: '', brand_image: '', brand_background_color: '#151612', bio: '',
        instagram_url: '', contact_email: '', contact_form_url: '', show_in_partners: true,
      }
      setProfile(nextProfile)
      setSavedValues(Object.fromEntries(FIELDS.map(field => [field.name, nextProfile[field.name] ?? (field.type === 'checkbox' ? true : '')])))
      setPermissions(data.permissions || {})
    }).catch(err => { if (active) setError(err.message) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  const change = (name, value) => {
    setProfile(current => ({ ...current, [name]: value }))
    setNotice('')
    setError('')
  }


  const uploadPhoto = async () => {
    if (!photoFile) return
    setUploadingPhoto(true)
    setError('')
    setNotice('')
    try {
      const body = new FormData()
      body.append('image', photoFile)
      const response = await fetch(endpoint('profile/photo/'), {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { Accept: 'application/json', 'X-CSRFToken': readCookie('csrftoken') },
        body,
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        const messages = {
          invalid_image_file: 'O arquivo não parece ser uma imagem válida.',
          unsupported_image_format: 'Use uma imagem JPG, PNG ou WebP.',
          image_too_large: 'A imagem deve ter no máximo 15 MB.',
          invalid_image_dimensions: 'A imagem tem dimensões muito grandes.',
          image_storage_failed: 'Não foi possível armazenar a foto. A anterior foi preservada.',
        }
        throw new Error(messages[data.error] || 'Não foi possível enviar a foto.')
      }
      setProfile(current => ({ ...current, photo: data.photo }))
      setPhotoFile(null)
      setNotice('Foto do perfil atualizada.')
    } catch (err) {
      setError(err.message || 'Não foi possível enviar a foto.')
    } finally {
      setUploadingPhoto(false)
    }
  }

  const uploadBrandImage = async () => {
    if (!brandFile) return
    setUploadingBrand(true)
    setError('')
    setNotice('')
    try {
      const body = new FormData()
      body.append('image', brandFile)
      const response = await fetch(endpoint('profile/brand-image/'), { method: 'POST', credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json', 'X-CSRFToken': readCookie('csrftoken') }, body })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        const messages = { invalid_image_file: 'O arquivo não parece ser uma imagem válida.', unsupported_image_format: 'Use uma imagem JPG, PNG ou WebP.', image_too_large: 'A imagem deve ter no máximo 15 MB.', invalid_image_dimensions: 'A imagem tem dimensões muito grandes.', image_storage_failed: 'Não foi possível armazenar a imagem. A anterior foi preservada.' }
        throw new Error(messages[data.error] || 'Não foi possível enviar a imagem da marca.')
      }
      setProfile(current => ({ ...current, brand_image: data.brand_image }))
      window.dispatchEvent(new CustomEvent('portfolio-brand-image-updated', { detail: { image: data.brand_image, backgroundColor: profile.brand_background_color || '#151612' } }))
      setBrandFile(null)
      setNotice('Imagem da marca atualizada no painel e no site.')
    } catch (err) { setError(err.message || 'Não foi possível enviar a imagem da marca.') }
    finally { setUploadingBrand(false) }
  }

  const save = async event => {
    event.preventDefault()
    if(!permissions.canChange&&!permissions.canAdd)return
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const response = await fetch(endpoint('profile/'), {
        method: 'PATCH',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          'X-CSRFToken': readCookie('csrftoken'),
        },
        body: JSON.stringify(Object.fromEntries(FIELDS.map(field => [field.name, profile[field.name] ?? (field.type === 'checkbox' ? true : '')]))),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        const messages = Object.values(data.fields || {}).flat().map(item => item.message).filter(Boolean)
        throw new Error(messages.join(' · ') || (data.error === 'profile_edit_permission_required' ? 'Sua conta não tem permissão para editar o perfil.' : 'Não foi possível salvar o perfil.'))
      }
      setProfile(data.profile)
      setSavedValues(Object.fromEntries(FIELDS.map(field => [field.name, data.profile[field.name] ?? (field.type === 'checkbox' ? true : '')])))
      window.dispatchEvent(new CustomEvent('portfolio-brand-image-updated', { detail: { image: data.profile.brand_image || '', backgroundColor: data.profile.brand_background_color || '#151612' } }))
      if (data.permissions) setPermissions(data.permissions)
      setNotice('Perfil atualizado. As informações foram salvas.')
    } catch (err) {
      setError(err.message || 'Não foi possível salvar o perfil.')
    } finally {
      setSaving(false)
    }
  }

  const currentValues = Object.fromEntries(FIELDS.map(field => [field.name, profile?.[field.name] ?? (field.type === 'checkbox' ? true : '')]))
  const hasChanges = savedValues !== null && JSON.stringify(currentValues) !== JSON.stringify(savedValues)
  useCmsDraftGuard(hasChanges || Boolean(photoFile || brandFile), saving || uploadingPhoto || uploadingBrand)

  if (loading) return <div className="cms-loading">Carregando perfil…</div>
  if (error && !profile) return <div className="cms-error" role="alert">{error}</div>
  if (!profile) return null

  const canSave = profile.id ? permissions.canChange : permissions.canAdd
  const photo = profile.photo || profile.photo_url
  const discardChanges = () => {
    setProfile(current => ({ ...current, ...savedValues }))
    setError('')
    setNotice('Alterações descartadas. O perfil voltou à última versão salva.')
  }

  return (
    <section className="cms-profile-page">
      <header className="cms-library-heading">
        <div><p className="cms-eyebrow">IDENTIDADE DO PORTFÓLIO</p><h1>Perfil<span>.</span></h1><p>Apresentação, biografia e canais de contato exibidos no site.</p></div>
      </header>
      <form className="cms-profile-form" onSubmit={save}>
        <div className={'cms-save-state' + (hasChanges ? ' pending' : ' clean')} role="status" aria-live="polite"><span className="cms-save-state-dot" />{hasChanges ? 'Você tem alterações não salvas.' : 'Tudo salvo. O perfil está atualizado.'}</div>
        {site&&<p>O envio de arquivos próprios ainda está indisponível neste espaço. Você pode usar uma URL alternativa para a foto.</p>}
        {!site&&<div className="cms-brand-image-editor">
          <div className="cms-brand-image-preview" style={{ backgroundColor: profile.brand_background_color || "#151612" }}>{profile.brand_image ? <img src={profile.brand_image} alt="Prévia da imagem da marca" /> : <span>MARCA</span>}</div>
          <div className="cms-profile-photo-controls"><strong>Imagem da marca</strong><p>Uma única imagem será usada no ícone da aba do navegador e na identidade visual do painel. Prefira uma imagem quadrada; JPG, PNG ou WebP, até 15 MB.</p><div><input type="file" accept="image/jpeg,image/png,image/webp" aria-label="Escolher imagem da marca" onChange={event => setBrandFile(event.target.files?.[0] || null)} /><button className="cms-cover-upload" type="button" disabled={!brandFile || uploadingBrand || !permissions.canChange} onClick={uploadBrandImage}>{uploadingBrand ? 'Enviando…' : 'Atualizar imagem da marca'}</button></div></div>
        </div>}
        {!site&&<div className="cms-profile-preview">
          {photo ? <img src={photo} alt="Prévia da foto do perfil" /> : <div className="cms-no-image"><span aria-hidden="true">✳</span><small>SEM FOTO</small></div>}
          <div className="cms-profile-photo-controls"><strong>Foto do perfil</strong><p>Envie uma imagem JPG, PNG ou WebP de até 15 MB. A foto anterior só é substituída quando o novo arquivo é validado e salvo.</p><div><input type="file" accept="image/jpeg,image/png,image/webp" aria-label="Escolher foto do perfil" onChange={event => setPhotoFile(event.target.files?.[0] || null)} /><button className="cms-cover-upload" type="button" disabled={!photoFile || uploadingPhoto || !permissions.canChange} onClick={uploadPhoto}>{uploadingPhoto ? 'Enviando…' : 'Atualizar foto'}</button></div></div>
        </div>}
        <div className="cms-editor-fields">
          {FIELDS.map(field => (
            <label className={'cms-editor-field' + (field.wide ? ' wide' : '')} key={field.name}>
              <span id={'cms-profile-label-'+field.name}>{field.label}{field.required && <span aria-hidden="true"> *</span>}</span>
              {field.type === 'checkbox'
                ? <input aria-label={field.label} aria-describedby={field.help ? 'cms-profile-help-'+field.name : undefined} name={field.name} type="checkbox" disabled={!canSave||(site&&field.name==='show_in_partners'&&!profile.show_in_partners)} checked={profile[field.name] ?? true} onChange={event => change(field.name, event.target.checked)} />
                : field.type === 'textarea'
                ? <textarea aria-label={field.label} aria-describedby={field.help ? 'cms-profile-help-'+field.name : undefined} rows={7} disabled={!canSave} required={field.required&&!(site&&field.name==='bio')} value={profile[field.name] ?? (field.type === 'checkbox' ? true : '')} placeholder={field.placeholder || ''} onChange={event => change(field.name, event.target.value)} />
                : <input aria-label={field.label} aria-describedby={field.help ? 'cms-profile-help-'+field.name : undefined} type={field.type || 'text'} disabled={!canSave} required={field.required} value={profile[field.name] ?? (field.type === 'checkbox' ? true : '')} placeholder={field.placeholder || ''} onChange={event => change(field.name, event.target.value)} />}
              {field.help && <small className="cms-field-help" id={'cms-profile-help-'+field.name}>{field.help}</small>}
            </label>
          ))}
        </div>
        {error && <div className="cms-editor-message error" role="alert">{error}</div>}
        {notice && <div className="cms-editor-message success" role="status">{notice}</div>}
        <div className="cms-editor-actions">
          <span>{canSave ? (hasChanges ? 'Revise suas alterações antes de salvar.' : 'As alterações serão refletidas no portfólio.') : 'Você tem acesso de leitura a este perfil.'}</span>
          <div className="cms-editor-save-actions"><button className="cms-editor-cancel" type="button" onClick={discardChanges} disabled={!hasChanges || saving}>Descartar alterações</button><button className="cms-primary-button" type="submit" disabled={!canSave || saving || !hasChanges}>{saving ? 'Salvando…' : 'Salvar perfil'} <span>↗</span></button></div>
        </div>
      </form>
    </section>
  )
}
