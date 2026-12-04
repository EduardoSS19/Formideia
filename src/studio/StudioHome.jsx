import React, { useEffect, useState } from 'react'
import './StudioHome.css'
import {modelPreviewBase,useModelCaptures} from '../layout/modelCaptures.js'
import { LAYOUT_PRESETS, studioDemoUrl } from '../layout/layoutPresets.js'
import { SITE_FAMILIES, SITE_BLOCKS } from '../layout/siteLibrary.js'
import { ADAPTIVE_VARIANTS } from '../layout/adaptiveLibrary.js'

const experiences=LAYOUT_PRESETS.map((model,index)=>({id:model.id,number:String(index+1).padStart(2,'0'),name:model.title,kind:model.kind,family:model.family||'creative',description:model.description,tags:[],shape:model.settings.presentation_mode==='tattoo-book'?'tattoo':model.settings.presentation_mode,demo:studioDemoUrl(model.id)}))

const FEATURED_IDS = ['visual-artist','photographer','designer','local-business']
const PAGE_SIZE = 6
const plans = [
  {id:'essencial',name:'Essencial',audience:'Para quem quer estar presente',description:'Um endereço próprio para apresentar seu trabalho e ser encontrado.',features:['1 site e subdomínio da plataforma','Editor visual e todos os modelos','Galerias, apresentação e contato','Hospedagem e SSL'],cta:'Tenho interesse'},
  {id:'autoral',name:'Autoral',audience:'Para quem quer crescer',description:'Mais espaço para contar histórias, organizar projetos e acompanhar resultados.',features:['Tudo do Essencial','Domínio próprio conectado','Páginas e coleções adicionais','Estatísticas de acesso e prévias privadas'],cta:'Tenho interesse'},
  {id:'studio',name:'Estúdio',audience:'Para equipes e projetos maiores',description:'Uma estrutura para quem precisa administrar uma presença mais ampla.',features:['Tudo do Autoral','Mais espaço para mídia e projetos','Gestão de múltiplos portfólios e equipe','Acompanhamento e configuração assistida'],cta:'Conversar sobre meu projeto'},
]
const modules = [
  ['Abertura', 'Identidade e primeira impressão'],
  ['Sobre', 'Biografia, trajetória e contexto'],
  ['Galeria', 'Séries, categorias e trabalhos'],
  ['Obra em destaque', 'Uma peça como protagonista'],
  ['Texto editorial', 'Manifestos, processos e narrativas'],
  ['Imagem', 'Pausas e composições visuais'],
  ['Referências', 'Exposições, publicações e formação'],
  ['Flash de tatuagem', 'Coleções, valores e disponibilidade'],
  ['Contato', 'Canais e conversas'],
]

function ModelArtwork({ shape, index }) {
  return <div className={'studio-model-art studio-model-art-' + shape} aria-hidden="true">
    <span className="art-block art-block-one" /><span className="art-block art-block-two" /><span className="art-block art-block-three" />
    <span className="art-line" /><span className="art-caption">COMPOSIÇÃO / {String(index + 1).padStart(2, '0')}</span>
  </div>
}

function StudioModelCaptures({item,index,onOpen}){
 const [captures,setCaptures]=useModelCaptures(item.id)
 const [active,setActive]=useState(0)
 const slide=captures[active%captures.length]
 if(!slide)return item.demo?<button className="studio-model-fallback" type="button" onClick={onOpen}>Visualizar site completo ↗</button>:<ModelArtwork shape={item.shape} index={index}/>
 const step=direction=>setActive(current=>(current+direction+captures.length)%captures.length)
 return <div className="studio-capture-carousel" aria-label={'Capturas de '+item.name}><div className="studio-capture-media"><button className="studio-capture-image" type="button" onClick={onOpen} aria-label={'Explorar site completo de '+item.name}><img src={modelPreviewBase+slide.file} alt={slide.title} loading="lazy" onError={()=>setCaptures([])}/></button>{captures.length>1&&<><button type="button" className="studio-capture-arrow previous" aria-label="Captura anterior" onClick={()=>step(-1)}>‹</button><button type="button" className="studio-capture-arrow next" aria-label="Próxima captura" onClick={()=>step(1)}>›</button></>}</div><div className="studio-capture-caption"><span aria-live="polite">{active%captures.length+1}/{captures.length} · {slide.title}</span><div className="studio-capture-thumbs" role="group" aria-label="Escolher seção">{captures.map((capture,i)=><button key={capture.file} type="button" aria-label={'Ver captura '+(i+1)+': '+capture.title} aria-pressed={active%captures.length===i} onClick={()=>setActive(i)} title={capture.title}><img src={modelPreviewBase+capture.file} alt="" loading="lazy" decoding="async"/><span>{capture.title}</span></button>)}</div></div></div>
}
export function StudioHome() {
  const [catalog, setCatalog] = useState(experiences)
  const [partners,setPartners]=useState([])
  const [family,setFamily]=useState('all')
  const [query,setQuery]=useState('')
  const [demo,setDemo]=useState(null)
  const [expanded,setExpanded]=useState(false)
  const [page,setPage]=useState(0)
  const featured=FEATURED_IDS.map(id=>catalog.find(item=>item.id===id)).filter(Boolean)
  const visibleCatalog=catalog.filter(item=>(family==='all'||item.family===family)&&[item.name,item.kind,item.description].join(' ').toLocaleLowerCase('pt-BR').includes(query.trim().toLocaleLowerCase('pt-BR')))

  const pageCount=Math.max(1,Math.ceil(visibleCatalog.length/PAGE_SIZE))
  const currentPage=Math.min(page,pageCount-1)
  const displayed=expanded?visibleCatalog.slice(currentPage*PAGE_SIZE,(currentPage+1)*PAGE_SIZE):featured.length?featured:catalog.slice(0,4)
  const changePage=next=>{setPage(next);document.getElementById('modelos')?.scrollIntoView({block:'start'})}
  const toggleCatalog=()=>{setExpanded(value=>!value);setFamily('all');setQuery('');setPage(0)}

  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/studio/templates/', { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error(`Catálogo respondeu ${response.status}`)
        return response.json()
      })
      .then(payload => {
        if (!Array.isArray(payload.results)) return
        // Built-in examples match the CMS; separately published custom cards
        // can be presented without exposing any unpublished catalog entries.
        const overrides=new Map(payload.results.map(item=>[item.slug,item]))
        const builtins=experiences.map(item=>{const record=overrides.get(item.id);return record?{...item,name:record.title||item.name,description:record.description||item.description,tags:Array.isArray(record.tags)?record.tags:[]}:item})
        const custom=payload.results.filter(item=>!experiences.some(model=>model.id===item.slug)).map((item,index)=>({id:item.slug,number:String(builtins.length+index+1).padStart(2,'0'),name:item.title,kind:item.kind,family:'custom',description:item.description,tags:Array.isArray(item.tags)?item.tags:[],shape:item.previewShape||'editorial'}))
        setCatalog([...builtins,...custom])
      })
      .catch(error => {
        if (error.name !== 'AbortError') console.warn('Não foi possível carregar o catálogo do estúdio.', error)
      })
    fetch('/api/studio/partners/',{signal:controller.signal}).then(response=>response.ok?response.json():null).then(payload=>{if(Array.isArray(payload?.results))setPartners(payload.results)}).catch(error=>{if(error.name!=='AbortError')console.warn('Não foi possível carregar os parceiros.',error)})
    return () => controller.abort()
  }, [])

  useEffect(()=>{
    if(!demo)return undefined
    const old=document.body.style.overflow
    document.body.style.overflow='hidden'
    const key=event=>{if(event.key==='Escape')setDemo(null)}
    window.addEventListener('keydown',key)
    return()=>{document.body.style.overflow=old;window.removeEventListener('keydown',key)}
  },[demo])
  return <main className="studio-home">
    <header className="studio-nav">
      <a className="studio-wordmark" href="/studio" aria-label="Estúdio, início"><span className="studio-mark">◎</span> ESTÚDIO<span className="studio-wordmark-dot">.</span></a>
      <nav aria-label="Navegação do estúdio">
        <a href="#modelos">Modelos</a><a href="#planos">Planos</a>{partners.length>0&&<a href="#projetos">Projetos</a>}<a className="studio-nav-cta" href="mailto:leduardoss19@gmail.com">Vamos conversar ↗</a>
      </nav>
    </header>

    <section className="studio-hero" id="topo">
      <div className="studio-hero-meta"><span>TECNOLOGIA / EXPRESSÃO / AUTONOMIA</span><span>UM ESTÚDIO EM CONSTRUÇÃO CONTÍNUA</span></div>
      <p className="studio-kicker">UM LUGAR PARA IDEIAS GANHAREM FORMA</p>
      <h1>O digital não deveria <em>limitar</em> aquilo que você é.</h1>
      <div className="studio-hero-bottom"><p>Criamos um espaço digital para quem tem algo a mostrar, ensinar, oferecer ou construir. Da arte ao negócio, a tecnologia se adapta à sua identidade.</p><a href="#modelos">Explore as possibilidades <span>↓</span></a></div>
      <div className="studio-hero-graphic" aria-hidden="true"><div className="studio-orbit orbit-a"/><div className="studio-orbit orbit-b"/><div className="studio-orbit orbit-c"/><span>FORMA<br/>LIVRE</span></div>
      <div className="studio-hero-index"><span>01 — 04</span><span>ESTRUTURA FLEXÍVEL, IDENTIDADE PRÓPRIA</span></div>
    </section>

    <section className="studio-intro" id="ideia">
      <p className="studio-section-label">01 / O QUE NOS MOVE</p>
      <div><h2>Não fazemos pessoas caberem em templates. <em>Criamos estruturas que se adaptam a elas.</em></h2><p>Acreditamos que cada trabalho tem uma linguagem. Uma artista, um professor, um pequeno negócio e um coletivo têm necessidades diferentes. A tecnologia deve ampliar essas diferenças — não apagá-las.</p></div>
    </section>

    <section className="studio-models" id="modelos">
      <div className="studio-section-heading"><div><p className="studio-section-label">02 / A CASA DOS MODELOS</p><h2>Uma estrutura.<br/><em>Muitas possibilidades.</em></h2></div><p>Quatro pontos de partida, quatro maneiras de mostrar o que você faz. Explore as demonstrações ou descubra outras experiências no catálogo.</p></div>
      {expanded&&<div className="studio-model-filters"><div><label htmlFor="studio-family">O que você quer criar?</label><select id="studio-family" value={family} onChange={event=>{setFamily(event.target.value);setPage(0)}}>{[...SITE_FAMILIES,...(catalog.some(item=>item.family==='custom')?[['custom','Outras experiências']]:[])].map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></div><div><label htmlFor="studio-search">Buscar inspiração</label><input id="studio-search" value={query} onChange={event=>{setQuery(event.target.value);setPage(0)}} placeholder="Ex.: arte, negócio, currículo"/></div><small aria-live="polite">{visibleCatalog.length} possibilidades</small></div>}
      <div className="studio-model-grid">{displayed.length ? displayed.map((item, index) => <article className="studio-model-card" key={item.id}>
        <StudioModelCaptures item={item} index={index} onOpen={()=>setDemo(item)}/>
        <div className="studio-model-info"><div className="studio-model-overline"><span>{item.number} / {item.kind}</span><span>EXPERIÊNCIA</span></div><h3>{item.name}</h3><p>{item.description}</p><div className="studio-tags">{item.tags.map(tag => <span key={tag}>{tag}</span>)}</div>{item.demo&&<div className="studio-model-actions"><button type="button" onClick={()=>setDemo(item)}>Explorar demonstração ↗</button><a href={item.demo} target="_blank" rel="noreferrer">Abrir em nova aba</a></div>}</div>
      </article>) : <p className="studio-model-note">Nenhum modelo corresponde a esta busca. Experimente outro termo.</p>}</div>
      {expanded&&pageCount>1&&<nav className="studio-catalog-pagination" aria-label="Páginas de modelos"><button type="button" disabled={currentPage===0} onClick={()=>changePage(currentPage-1)}>Anterior</button><span aria-live="polite">Página {currentPage+1} de {pageCount}</span><button type="button" disabled={currentPage===pageCount-1} onClick={()=>changePage(currentPage+1)}>Próxima</button></nav>}
      <div className="studio-catalog-footer"><p className="studio-model-note">Demonstrações com conteúdo fictício, feitas com os mesmos modelos do editor.</p><button className="studio-catalog-toggle" type="button" aria-expanded={expanded} onClick={toggleCatalog}>{expanded?'Voltar à seleção':'Explorar todos os '+catalog.length+' modelos'} <span aria-hidden="true">{expanded?'−':'↗'}</span></button></div>
    </section>

    {demo&&<div className="studio-demo-overlay" role="presentation" onClick={event=>{if(event.target===event.currentTarget)setDemo(null)}}><section className="studio-demo-window" role="dialog" aria-modal="true" aria-label={'Demonstração: '+demo.name}><header><div><strong>{demo.name}</strong><small>Exemplo fictício · nenhuma alteração será salva</small></div><a href={demo.demo} target="_blank" rel="noreferrer">Abrir site ↗</a><button type="button" autoFocus aria-label="Fechar demonstração" onClick={()=>setDemo(null)}>×</button></header><iframe title={'Demonstração de '+demo.name} src={demo.demo}/></section></div>}
    {partners.length>0&&<section className="studio-projects" id="projetos"><p className="studio-section-label">PROJETOS / PESSOAS REAIS</p><div className="studio-section-heading"><h2>Feito com <em>pessoas reais.</em></h2><p>Conheça os portfólios de artistas que escolheram compartilhar sua presença digital na nossa vitrine.</p></div>{partners.map(partner=><div className="studio-project-content" key={partner.id}><div><h2>{partner.name}</h2><p>{partner.description}</p><a href={partner.portfolioUrl} target="_blank" rel="noopener noreferrer">Conheça o portfólio ↗</a></div><div className="studio-project-label">{partner.imageUrl&&<img src={partner.imageUrl} alt="" loading="lazy" style={{width:'100%',maxHeight:240,objectFit:'cover'}}/>}<strong>{partner.name}</strong><small>{partner.discipline}</small></div></div>)}</section>}
    <section className="studio-plans" id="planos" aria-labelledby="studio-plans-title">
      <div className="studio-section-heading"><div><p className="studio-section-label">03 / PLANOS EM PREPARAÇÃO</p><h2 id="studio-plans-title">Seu espaço.<br/><em>No seu ritmo.</em></h2></div><p>Escolha o tamanho da sua presença digital, não o seu estilo. Todos os planos propostos compartilham a liberdade de criação.</p></div>
      <div className="studio-plan-grid">{plans.map(plan=><article key={plan.id} className={'studio-plan-card studio-plan-'+plan.id}>
        <p className="studio-plan-audience">{plan.audience}</p><h3>{plan.name}</h3><p className="studio-plan-description">{plan.description}</p><p className="studio-plan-price">Valores a definir</p><ul>{plan.features.map(feature=><li key={feature}>{feature}</li>)}</ul>
        <a className="studio-plan-cta" href={'mailto:leduardoss19@gmail.com?subject='+encodeURIComponent('Interesse no plano '+plan.name)}>{plan.cta} <span aria-hidden="true">↗</span></a>
      </article>)}</div><p className="studio-plan-note">Proposta de pré-lançamento: recursos, limites e preços sujeitos a validação. Ainda não há cobrança nem assinatura disponível.</p>
    </section>
    <details className="studio-principles studio-component-library" id="componentes"><summary>Explore as possibilidades de personalização</summary><p className="studio-section-label">COMPONENTES / LIBERDADE</p><h2>Uma seção, muitas experiências.</h2><p>Combine os formatos dentro do mesmo site, sem precisar trocar de modelo.</p><div className="studio-component-grid">{Object.entries(ADAPTIVE_VARIANTS).map(([type,variants])=><article key={type}><h3>{{about:'Sobre',contact:'Contato',footer:'Rodapé',references:'Referências','rich-text':'Texto','featured-work':'Destaque',image:'Imagem'}[type]}</h3>{variants.map(([id,label],i)=><div key={id} className="studio-component-choice"><span className={'visual-variant-thumb shape-'+i} aria-hidden="true"><i/><i/><i/></span><span>{label}</span></div>)}</article>)}</div></details>
    <section className="studio-principles" id="construcao">
      <p className="studio-section-label">03 / COMO PENSAMOS</p>
      <div className="studio-principles-heading"><h2>Liberdade criativa precisa de uma boa <em>estrutura.</em></h2><p>Por trás de uma experiência simples de usar existe um sistema que precisa ser consistente, seguro e preparado para crescer.</p></div>
      <div className="studio-principle-list">
        <article><span>01</span><div><h3>Autonomia real</h3><p>O conteúdo pertence a quem cria. Atualizar uma obra, reorganizar uma página ou publicar uma novidade não deveria exigir uma intervenção técnica.</p></div></article>
        <article><span>02</span><div><h3>Composição modular</h3><p>Páginas são feitas de partes que podem mudar de lugar, ganhar novas funções e formar experiências diferentes sem começar do zero.</p></div></article>
        <article><span>03</span><div><h3>Tecnologia responsável</h3><p>Desempenho, acessibilidade, responsividade e segurança fazem parte do projeto desde a fundação — não são acabamento.</p></div></article>
        <article><span>04</span><div><h3>Evolução sem aprisionamento</h3><p>Um sistema bom permite experimentar hoje e crescer amanhã, sem transformar cada nova ideia em uma reforma completa.</p></div></article>
      </div>
    </section>

    <section className="studio-modularity">
      <div className="studio-modularity-copy"><p className="studio-section-label">04 / POR DENTRO DO SISTEMA</p><h2>Peças independentes.<br/><em>Experiências inteiras.</em></h2><p>O CMS combina estruturas de página, sessões, navegação e identidade visual. Cada camada tem uma responsabilidade — e pode ser ajustada sem desmontar as outras.</p></div>
      <details className="studio-module-details"><summary>Conheça os componentes disponíveis</summary><div className="studio-module-stack">{[...modules,...Object.values(SITE_BLOCKS).map(block=>[block.title,block.description])].map(([name,description],index)=><div className="studio-module-row" key={name}><span>{String(index+1).padStart(2,'0')}</span><strong>{name}</strong><small>{description}</small><span className="studio-module-plus">＋</span></div>)}</div></details>
    </section>

    <section className="studio-founder">
      <p className="studio-section-label">05 / QUEM CONSTRÓI</p>
      <div><p className="studio-founder-mark">EDUARDO SOUZA <span>— DESENVOLVIMENTO &amp; PESQUISA</span></p><h2>Entre código, imagem e intenção, existe um espaço para construir <em>de outro jeito.</em></h2><p>Este projeto nasce do encontro entre desenvolvimento de software, curiosidade visual e a vontade de criar ferramentas que respeitem quem está do outro lado da tela. Não queremos apenas entregar sites. Queremos construir um sistema que dê às pessoas mais controle sobre como seu trabalho é visto, entendido e lembrado.</p></div>
    </section>

    <footer className="studio-footer"><div><p className="studio-section-label">06 / CONTINUAMOS CONSTRUINDO</p><h2>Uma boa ideia merece<br/><em>um espaço próprio.</em></h2><a href="mailto:leduardoss19@gmail.com">Conte o que você imagina <span>↗</span></a></div><div className="studio-footer-bottom"><a className="studio-wordmark" href="#topo"><span className="studio-mark">◎</span> ESTÚDIO<span className="studio-wordmark-dot">.</span></a><span>TECNOLOGIA A SERVIÇO DA EXPRESSÃO.</span><a href="/">Voltar ao portfólio ↗</a></div></footer>
  </main>
}
