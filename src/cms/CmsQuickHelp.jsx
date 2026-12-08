import { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

const TOOLS = [
 ['profile','Minha apresentação','Nome, descrição, foto, marca, e-mail e redes','perfil biografia identidade logo contato whatsapp instagram'],
 ['library','Trabalhos e projetos','Cadastre e edite trabalhos, imagens e vídeos','obras portfolio produtos projetos acervo galeria rascunho publicar'],
 ['categories','Organizar categorias','Agrupe os trabalhos e ajuste sua ordem','coleções grupos filtros animações ordem'],
 ['pages','Páginas e seções','Organize páginas, serviços, equipe e outros conteúdos do site','textos serviços equipe perguntas faq menu produtos endereço'],
 ['content','Links e conteúdo complementar','Redes sociais, referências e imagens de fundo','rodapé links referências fundo'],
 ['media','Biblioteca de mídias','Encontre fotos extras e vídeos já vinculados','arquivos fotos youtube transferência'],
 ['layout','Design do site','Escolha modelos, cores, fontes, navegação e versões anteriores','aparência layout tema tipografia histórico restaurar prévia'],
 ['analytics','Estatísticas','Veja acessos, origens e trabalhos mais visitados','analytics métricas visitantes audiência'],
]
const normalize = value => value.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/[\u0300-\u036f]/g,'')

export function CmsQuickHelp({ onNavigate, onClose, returnFocusRef }){
 const [query,setQuery]=useState('')
 const ref=useRef(null)
 const search=useRef(null)
 const trigger=useRef(null)
 const backdropPress=useRef(false)
 const matches=TOOLS.filter(item=>normalize(item.slice(1).join(' ')).includes(normalize(query.trim())))
 useLayoutEffect(()=>{
  const dialog=ref.current
  // StrictMode replays effects. Do not close and immediately reopen a native
  // modal during that replay; WebKit may still be restoring its previous focus.
  if(dialog&&!dialog.open){
   trigger.current=returnFocusRef?.current||document.activeElement
   dialog.showModal()
   // On touch devices, opening the keyboard immediately can move the
   // native dialog's visual viewport before its first interaction.
   // Keep initial focus on the close control; search remains one tap away.
   if(window.matchMedia('(pointer: coarse)').matches){
    dialog.querySelector('button[aria-label="Fechar ajuda"]')?.focus({preventScroll:true})
   }else{
    search.current?.focus({preventScroll:true})
   }
  }
  // Mobile focus/scroll can move the visual viewport relative to the layout
  // viewport. Keep the modal and its close control inside the visible area.
  if(!dialog)return
  const viewport=window.visualViewport
  const syncViewport=()=>{
   const width=viewport?.width||window.innerWidth
   const height=viewport?.height||window.innerHeight
   dialog.style.setProperty('--help-vw',width+'px')
   dialog.style.setProperty('--help-vh',height+'px')
   dialog.style.setProperty('--help-vx',(viewport?.offsetLeft||0)+'px')
   dialog.style.setProperty('--help-vy',(viewport?.offsetTop||0)+'px')
  }
  syncViewport()
  viewport?.addEventListener('resize',syncViewport)
  viewport?.addEventListener('scroll',syncViewport)
  window.addEventListener('resize',syncViewport)
  return ()=>{
   viewport?.removeEventListener('resize',syncViewport)
   viewport?.removeEventListener('scroll',syncViewport)
   window.removeEventListener('resize',syncViewport)
  }
 },[])
 const close=()=>{
  backdropPress.current=false
  if(ref.current?.open)ref.current.close()
  if(trigger.current?.isConnected)trigger.current.focus({preventScroll:true})
  onClose()
 }
 return createPortal(<dialog ref={ref} className="cms-quick-help" aria-labelledby="cms-help-title" onCancel={event=>{event.preventDefault();close()}} onPointerDown={event=>{backdropPress.current=event.target===event.currentTarget}} onPointerCancel={()=>{backdropPress.current=false}} onClick={event=>{const outside=backdropPress.current&&event.target===event.currentTarget;backdropPress.current=false;if(outside)close()}}>
  <section className="cms-help-shell">
   <header><div><p className="cms-eyebrow">ENCONTRE O QUE PRECISA</p><h2 id="cms-help-title">O que você quer fazer?</h2></div><button type="button" aria-label="Fechar ajuda" onClick={close}>×</button></header>
   <div className="cms-help-body">
   <label className="cms-help-search">Buscar ferramenta<input ref={search} value={query} onChange={event=>setQuery(event.target.value)} placeholder="Ex.: mudar fonte, adicionar fotos, contato"/></label>
   <div className="cms-help-results" aria-live="polite">{matches.length?matches.map(([id,title,desc])=><button key={id} type="button" onClick={()=>{close();onNavigate(id)}}><span><strong>{title}</strong><small>{desc}</small></span><span aria-hidden="true">→</span></button>):<p>Nenhuma ferramenta encontrada. Experimente buscar por uma palavra mais simples.</p>}</div>
   <details className="cms-help-faq"><summary>Como minhas alterações chegam ao site?</summary><p>O design e a estrutura das páginas só mudam no site quando você salva. Trabalhos em rascunho ficam ocultos até serem publicados. Alterações em conteúdo já publicado, como o perfil, podem aparecer imediatamente ao salvar. Sempre confira o site público após uma mudança.</p></details>
   <details className="cms-help-faq"><summary>Posso experimentar sem perder o design atual?</summary><p>Sim. Abra Design do site, escolha um modelo e use a prévia antes de salvar. O histórico de design permite recuperar versões substituídas. Ele não restaura arquivos ou obras excluídas.</p></details>
   </div>
  </section>
 </dialog>,document.body)
}
