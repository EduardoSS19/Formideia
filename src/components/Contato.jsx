import { useState } from 'react'
import { useScrollReveal } from '../hooks/useScrollReveal.js'
import { trackAnalyticsEvent } from '../utils/analytics.js'

function lerCookie(nome) {
  const cookie = document.cookie
    .split('; ')
    .find(parte => parte.startsWith(`${nome}=`))
  return cookie ? decodeURIComponent(cookie.slice(nome.length + 1)) : ''
}

export function Contato({ endpoint, email, demoMode = false, embedded = false, quote = false, booking = false }) {
  const [enviando, setEnviando] = useState(false)
  const [status, setStatus] = useState(null)
  const [ref, visivel] = useScrollReveal()

  async function lidarEnvio(e) {
    e.preventDefault()
    if (enviando) return
    setEnviando(true)
    setStatus(null)

    const formulario = e.currentTarget
    if (demoMode) {
      window.setTimeout(() => {
        setEnviando(false)
        setStatus('demonstracao')
        formulario.reset()
      }, 450)
      return
    }
    const dados = new FormData(formulario)
    const usarApiDoPortfolio = Boolean(email)

    try {
      const resposta = await fetch(usarApiDoPortfolio ? '/api/contact/' : endpoint, {
        method: 'POST',
        body: usarApiDoPortfolio
          ? JSON.stringify(Object.fromEntries(dados.entries()))
          : dados,
        headers: {
          Accept: 'application/json',
          ...(usarApiDoPortfolio
            ? {
                'Content-Type': 'application/json',
                'X-CSRFToken': lerCookie('csrftoken'),
              }
            : {}),
        },
      })
      if (resposta.ok) {
        trackAnalyticsEvent('generate_lead', { method: 'contact_form' })
        setStatus('sucesso')
        formulario.reset()
      } else {
        setStatus(resposta.status === 429 ? 'limite' : 'erro')
      }
    } catch {
      setStatus('erro')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <section ref={ref} id={embedded?undefined:"Contato"} className={embedded?"adaptive-form":`secao secao-contato ${visivel ? 'visivel' : ''}`}>
      {!embedded&&<header className="secao-cabecalho">
        <span className="secao-indice">VAMOS CONVERSAR</span>
        <h2>Contato</h2>
      </header>}
      <form className="form-contato" onSubmit={lidarEnvio} aria-busy={enviando}>
        {embedded&&<div className="contact-form-heading"><h3>{quote?'Conte sobre seu projeto':booking?'Solicite um horário':'Escreva sua mensagem'}</h3><p>Os campos marcados com * são obrigatórios.</p></div>}
        <div className={embedded?"contact-form-row":"contact-form-legacy-fields"}>
        <label>
          Nome{embedded&&' *'}
          <input type="text" name="nome" maxLength="120" autoComplete="name" required />
        </label>
        <label>
          E-mail{embedded&&' *'}
          <input type="email" name="email" maxLength="254" autoComplete="email" required />
        </label>
        </div>
        {embedded&&<label>Telefone (opcional)<input type="tel" name="telefone" maxLength="80" autoComplete="tel" placeholder="DDD + número" /></label>}
        <label>
          {quote?'Tipo de projeto / serviço':booking?'Horário ou atendimento desejado':'Assunto'}
          <input type="text" name="assunto" maxLength="160" />
        </label>
        <label>
          Mensagem{embedded&&' *'}
          <textarea name="mensagem" rows="5" maxLength="10000" required />
        </label>
        <div className="campo-isca" aria-hidden="true">
          <label>
            Site
            <input type="text" name="website" tabIndex="-1" autoComplete="off" />
          </label>
        </div>
        {embedded&&<p className="contact-form-privacy">Seus dados serão utilizados para responder a esta solicitação. Não envie informações sensíveis.</p>}
        <button type="submit" disabled={enviando}>
          {enviando ? 'Enviando...' : quote?'Solicitar orçamento':booking?'Solicitar horário':'Enviar mensagem'}
        </button>
        {status === 'sucesso' && <p className="form-status sucesso" role="status">Mensagem enviada! Agradecemos o contato.</p>}
        {status === 'demonstracao' && <p className="form-status sucesso" role="status">Prévia demonstrativa: nenhuma mensagem foi enviada.</p>}
        {status === 'limite' && <p className="form-status erro" role="alert">Muitas tentativas de envio. Aguarde alguns minutos antes de tentar novamente.</p>}
        {status === 'erro' && <p className="form-status erro" role="alert">Não foi possível enviar agora. Tente novamente mais tarde.</p>}
      </form>
    </section>
  )
}