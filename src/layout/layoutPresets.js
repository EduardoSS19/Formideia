import { SITE_BLOCKS, SITE_MODELS } from './siteLibrary.js'
import { recipeSchema } from './modularRecipes.js'

export const LAYOUT_PRESETS = [
  {
    id:'editorial-current',title:'Caderno autoral',kind:'Portfólio independente · múltiplas linguagens',
    description:'Um portfólio de leitura editorial: abertura tipográfica, capítulos bem separados e obras apresentadas em sequência. Ponto de partida versátil, sem impor uma grade.',
    sections:['exhibitions','process','press'],
    settings:{show_bio:true,show_references:true,show_contact:true,content_width:'standard',hero_alignment:'center',hero_size:'large',section_spacing:'comfortable',gallery_columns:'3',presentation_mode:'editorial',gallery_view_count:'1',navigation_mode:'index',default_theme:'escuro',heading_font:'fraunces',body_font:'dm-sans',navigation_font:'space-grotesk',content_position:'center',page_gutter:'normal',artwork_fit:'contain',caption_style:'side',heading_scale:'normal',artwork_gap:'normal'}
  },
  {
    id:'visual-artist',title:'Ateliê / obra em série',kind:'Artes visuais · pintura · escultura · cerâmica',
    description:'Um ateliê digital que valoriza séries, estudos e peças de formatos diferentes. Composição assimétrica, espaço generoso e leitura de processo ao lado da obra.',
    sections:['exhibitions','process','services'],
    settings:{show_bio:true,show_references:true,show_contact:true,content_width:'wide',hero_alignment:'left',hero_size:'large',section_spacing:'spacious',gallery_columns:'2',presentation_mode:'masonry',gallery_view_count:'1',navigation_mode:'rail',default_theme:'escuro',heading_font:'cormorant',body_font:'lora',navigation_font:'ibm-plex-mono',content_position:'left',page_gutter:'normal',artwork_fit:'contain',artwork_gap:'generous',heading_scale:'small'}
  },
  {
    id:'illustrator',title:'Narrativa ilustrada',kind:'Ilustração · desenho · quadrinhos · concept art',
    description:'Uma sequência de pranchas e capítulos visuais: capas, personagens, estudos e bastidores aparecem como páginas de um caderno ilustrado, não como um catálogo genérico.',
    sections:['process','services','press'],
    settings:{show_bio:true,show_bio_image:false,show_references:true,show_contact:true,content_width:'wide',hero_alignment:'left',hero_size:'compact',section_spacing:'spacious',gallery_columns:'2',presentation_mode:'stack',gallery_view_count:'1',navigation_mode:'index',default_theme:'claro',heading_font:'fraunces',body_font:'manrope',navigation_font:'ibm-plex-mono',content_position:'left',page_gutter:'generous',artwork_fit:'contain',caption_style:'below',artwork_scale:'large'}
  },
  {
    id:'photographer',title:'Ensaio fotográfico',kind:'Fotografia · documental · retrato · editorial',
    description:'A fotografia ocupa o primeiro plano em imagens amplas e sequências contemplativas. O texto entra como legenda e contexto, sem disputar atenção com as imagens.',
    sections:['exhibitions','process','services'],
    settings:{show_bio:true,show_references:false,show_contact:true,content_width:'full',hero_alignment:'center',hero_size:'large',section_spacing:'spacious',gallery_columns:'2',presentation_mode:'immersive',gallery_view_count:'1',navigation_mode:'curtain',default_theme:'escuro',heading_font:'cormorant',body_font:'lora',navigation_font:'dm-sans',content_position:'center',page_gutter:'tight',artwork_fit:'contain',artwork_scale:'large',caption_style:'below'}
  },
  {
    id:'photo-filmstrip',title:'Fotolivro / arquivo',kind:'Fotografia · séries · viagem · arquivo',
    description:'Uma experiência de fotolivro: imagens percorridas lateralmente, sequência contínua e orientação discreta. Ideal para ensaios, viagens e projetos organizados em séries.',
    sections:['exhibitions','process','press'],
    settings:{show_bio:true,show_references:true,show_contact:true,content_width:'edge',hero_alignment:'left',hero_size:'compact',section_spacing:'compact',gallery_columns:'3',presentation_mode:'filmstrip',gallery_view_count:'1',navigation_mode:'dock',default_theme:'escuro',heading_font:'space-grotesk',body_font:'manrope',navigation_font:'ibm-plex-mono',page_gutter:'tight',artwork_fit:'contain',artwork_gap:'tight',heading_scale:'small'}
  },
  {
    id:'designer',title:'Estudo de caso / design',kind:'Design · branding · direção de arte · 3D · motion',
    description:'Projetos tratados como sistemas: hierarquia tipográfica rigorosa, alinhamentos modulares e espaço para explicar desafio, conceito, entregáveis e resultado.',
    sections:['process','services','press','testimonials'],
    settings:{show_bio:true,show_bio_image:false,show_references:true,show_contact:true,content_width:'wide',hero_alignment:'left',hero_size:'compact',section_spacing:'comfortable',gallery_columns:'3',presentation_mode:'swiss',gallery_view_count:'1',navigation_mode:'topbar',default_theme:'claro',heading_font:'space-grotesk',body_font:'ibm-plex',navigation_font:'ibm-plex-mono',content_position:'left',page_gutter:'normal',artwork_fit:'contain',caption_style:'below',heading_scale:'normal',body_scale:'large'}
  },
  {
    id:'tattoo-artist',title:'Tatuador(a) · portfólio',kind:'Tatuagem autoral · flash · projetos personalizados',
    description:'Portfólio de tatuagem com carrossel de trabalhos, espaço para projetos personalizados e acesso direto às informações de orçamento e agenda. Recupera a proposta anterior sem confundir catálogo de flashes com portfólio completo.',
    sections:['tattoo-flash','tattoo-booking','healed-work','guest-spots'],
    settings:{show_bio:false,show_bio_image:false,show_references:false,show_contact:true,content_width:'full',hero_alignment:'left',hero_size:'compact',section_spacing:'compact',gallery_columns:'3',presentation_mode:'carousel',gallery_view_count:'1',navigation_mode:'dropdown',default_theme:'escuro',heading_font:'space-grotesk',body_font:'dm-sans',navigation_font:'ibm-plex-mono',page_gutter:'normal',artwork_ratio:'portrait',artwork_fit:'contain',artwork_gap:'normal'}
  },
  {
    id:'tattoo-flashbook',title:'Caderno de flashes',kind:'Tatuagem · desenhos autorais · catálogo e reservas',
    description:'Um catálogo editorial de desenhos disponíveis: cada flash ganha espaço, identificação clara, técnica, tamanho e disponibilidade, com um caminho simples para consultar e reservar.',
    sections:['tattoo-flash','healed-work','tattoo-booking','guest-spots'],
    settings:{show_bio:true,show_bio_image:false,show_references:false,show_contact:true,content_width:'wide',hero_alignment:'left',hero_size:'compact',section_spacing:'comfortable',gallery_columns:'3',presentation_mode:'tattoo-book',gallery_view_count:'1',navigation_mode:'dropdown',default_theme:'escuro',heading_font:'cormorant',body_font:'dm-sans',navigation_font:'ibm-plex-mono',content_position:'center',page_gutter:'generous',artwork_ratio:'square',artwork_fit:'contain',heading_scale:'small',artwork_gap:'normal'}
  },
  {
    id:'tattoo-studio',title:'Estúdio / agenda',kind:'Estúdio de tatuagem · equipe · guest artists',
    description:'A identidade do estúdio vem antes do catálogo: apresentação da equipe, estilos atendidos, trabalhos cicatrizados, artistas convidados e acesso rápido à agenda.',
    sections:['studio-team','healed-work','tattoo-flash','tattoo-booking','guest-spots'],
    settings:{show_bio:true,show_references:false,show_contact:true,content_width:'wide',hero_alignment:'center',hero_size:'large',section_spacing:'spacious',gallery_columns:'2',presentation_mode:'spotlight',gallery_view_count:'1',navigation_mode:'topbar',default_theme:'escuro',heading_font:'space-grotesk',body_font:'manrope',navigation_font:'ibm-plex-mono',content_position:'center',page_gutter:'normal',artwork_scale:'large',caption_style:'side'}
  },
  {
    id:'museum-gallery',title:'Acervo / exposição',kind:'Galeria · coletivo · curadoria · instituição',
    description:'Uma experiência de exposição: escala de obra, legendas curatoriais, intervalos generosos e navegação silenciosa. Pensada para coleções e mostras, não para uma vitrine comercial.',
    sections:['exhibitions','process','press'],
    settings:{show_bio:true,show_references:true,show_contact:true,content_width:'wide',hero_alignment:'left',hero_size:'compact',section_spacing:'spacious',gallery_columns:'2',presentation_mode:'museum',gallery_view_count:'1',navigation_mode:'rail',default_theme:'claro',heading_font:'cormorant',body_font:'lora',navigation_font:'ibm-plex-mono',content_position:'right',page_gutter:'generous',artwork_fit:'contain',artwork_gap:'generous',heading_scale:'normal'}
  },
  {
    id:'brutalist-type',title:'Pôster / experimental',kind:'Direção de arte · tipografia · projetos experimentais',
    description:'Uma linguagem gráfica de alto impacto: títulos monumentais, cortes assimétricos e ritmo de cartaz. Para trabalhos que pedem presença e não uma galeria neutra.',
    sections:['process','press','testimonials'],
    settings:{show_bio:false,show_bio_image:false,show_references:true,show_contact:true,content_width:'full',hero_alignment:'left',hero_size:'large',section_spacing:'spacious',gallery_columns:'2',presentation_mode:'brutalist',gallery_view_count:'1',navigation_mode:'curtain',default_theme:'claro',heading_font:'archivo-black',body_font:'ibm-plex',navigation_font:'ibm-plex-mono',content_position:'left',page_gutter:'tight',heading_scale:'large',artwork_fit:'contain',artwork_gap:'normal'}
  },

  {id:'architecture-journal',title:'Projetos / arquitetura',kind:'Arquitetura · interiores · cenografia · paisagismo',description:'Projetos panorâmicos com narrativa de contexto, cronologia e espaço para plantas e fotografias. Um arquivo de projetos, não uma grade de miniaturas.',sections:['process','services','press'],settings:{show_bio:true,show_bio_image:false,show_references:true,show_contact:true,content_width:'wide',content_position:'left',page_gutter:'normal',hero_alignment:'left',hero_size:'compact',section_spacing:'comfortable',gallery_columns:'2',presentation_mode:'timeline',gallery_view_count:'1',navigation_mode:'sidebar',default_theme:'claro',heading_font:'space-grotesk',body_font:'manrope',navigation_font:'ibm-plex-mono',artwork_ratio:'landscape',artwork_fit:'contain',heading_scale:'small',artwork_gap:'generous'}},
  {id:'motion-screen',title:'Tela / audiovisual',kind:'Cinema · vídeo · animação · motion design',description:'A tela é protagonista: sequência panorâmica de projetos, títulos contidos e navegação discreta para apresentar filmes, animações e experimentos.',sections:['process','press','services'],settings:{show_bio:true,show_bio_image:false,show_references:true,show_contact:true,content_width:'edge',content_position:'center',page_gutter:'tight',hero_alignment:'left',hero_size:'large',section_spacing:'compact',gallery_columns:'2',presentation_mode:'cinematic',gallery_view_count:'1',navigation_mode:'dock',default_theme:'escuro',heading_font:'space-grotesk',body_font:'dm-sans',navigation_font:'ibm-plex-mono',artwork_ratio:'panorama',artwork_fit:'contain',heading_scale:'small',artwork_gap:'tight'}},
  {id:'craft-object',title:'Objetos / matéria',kind:'Cerâmica · escultura · joalheria · design de produto',description:'Coleção de objetos com imagens inteiras, ficha técnica e uma grade de leitura calma. Alterna entre a visão do acervo e a apresentação editorial detalhada.',sections:['process','services','exhibitions'],settings:{show_bio:true,show_bio_image:true,show_references:true,show_contact:true,content_width:'standard',content_position:'center',page_gutter:'generous',hero_alignment:'center',hero_size:'compact',section_spacing:'comfortable',gallery_columns:'2',presentation_mode:'grade',gallery_view_count:'2',gallery_secondary_mode:'lista',navigation_mode:'topbar',default_theme:'claro',heading_font:'cormorant',body_font:'lora',navigation_font:'dm-sans',artwork_ratio:'square',artwork_fit:'contain',heading_scale:'small',artwork_gap:'generous'}},
  {"id":"atmosphere","title":"Atmosfera","kind":"Portfólio · projetos · experiências visuais","description":"Exploração visual: Camadas.","sections":[],"settings":{"show_bio":true,"show_contact":true,"show_references":false,"content_width":"wide","hero_size":"large","hero_alignment":"center","section_spacing":"spacious","gallery_columns":"2","presentation_mode":"scroll-layers","gallery_view_count":"1","navigation_mode":"curtain","default_theme":"escuro","heading_font":"cormorant","body_font":"dm-sans","navigation_font":"space-grotesk"}},
  {"id":"act","title":"Ato","kind":"Portfólio · projetos · experiências visuais","description":"Exploração visual: Cortinas.","sections":[],"settings":{"show_bio":true,"show_contact":true,"show_references":false,"content_width":"wide","hero_size":"large","hero_alignment":"center","section_spacing":"spacious","gallery_columns":"2","presentation_mode":"curtain-reveal","gallery_view_count":"1","navigation_mode":"index","default_theme":"escuro","heading_font":"cormorant","body_font":"dm-sans","navigation_font":"space-grotesk"}},
  {"id":"folio","title":"Fólio","kind":"Portfólio · projetos · experiências visuais","description":"Exploração visual: Livro interativo.","sections":[],"settings":{"show_bio":true,"show_contact":true,"show_references":false,"content_width":"wide","hero_size":"large","hero_alignment":"center","section_spacing":"spacious","gallery_columns":"2","presentation_mode":"page-turn","gallery_view_count":"1","navigation_mode":"rail","default_theme":"claro","heading_font":"cormorant","body_font":"dm-sans","navigation_font":"space-grotesk"}},
  {"id":"strata","title":"Estratos","kind":"Portfólio · projetos · experiências visuais","description":"Exploração visual: Camadas.","sections":[],"settings":{"show_bio":true,"show_contact":true,"show_references":false,"content_width":"wide","hero_size":"large","hero_alignment":"center","section_spacing":"spacious","gallery_columns":"2","presentation_mode":"scroll-layers","gallery_view_count":"1","navigation_mode":"dock","default_theme":"escuro","heading_font":"cormorant","body_font":"dm-sans","navigation_font":"space-grotesk"}},
  {"id":"fragments","title":"Fragmentos","kind":"Portfólio · projetos · experiências visuais","description":"Exploração visual: Polaroides.","sections":[],"settings":{"show_bio":true,"show_contact":true,"show_references":false,"content_width":"wide","hero_size":"large","hero_alignment":"center","section_spacing":"spacious","gallery_columns":"2","presentation_mode":"polaroid","gallery_view_count":"1","navigation_mode":"topbar","default_theme":"claro","heading_font":"cormorant","body_font":"dm-sans","navigation_font":"space-grotesk"}},
  {"id":"horizon","title":"Horizonte","kind":"Portfólio · projetos · experiências visuais","description":"Exploração visual: Díptico.","sections":[],"settings":{"show_bio":true,"show_contact":true,"show_references":false,"content_width":"wide","hero_size":"large","hero_alignment":"center","section_spacing":"spacious","gallery_columns":"2","presentation_mode":"diptych","gallery_view_count":"1","navigation_mode":"rail","default_theme":"escuro","heading_font":"cormorant","body_font":"dm-sans","navigation_font":"space-grotesk"}},
  {"id":"perspective","title":"Perspectiva","kind":"Portfólio · projetos · experiências visuais","description":"Exploração visual: Sanfona.","sections":[],"settings":{"show_bio":true,"show_contact":true,"show_references":false,"content_width":"wide","hero_size":"large","hero_alignment":"center","section_spacing":"spacious","gallery_columns":"2","presentation_mode":"accordion-gallery","gallery_view_count":"1","navigation_mode":"sidebar","default_theme":"escuro","heading_font":"cormorant","body_font":"dm-sans","navigation_font":"space-grotesk"}},
  ...SITE_MODELS,
]

export function buildPresetPageSchema(preset){
  const independent=recipeSchema(preset)
  if(independent)return independent
  // A primeira aplicação de um modelo cria uma estrutura de apresentação
  // editável; páginas já compostas pelo artista sempre têm precedência.
  const sections=[
    {id:'apresentacao',type:'hero',settings:{show_description:true}},
    {id:'sobre',type:'about',settings:{}},
    {id:'obras',type:'gallery',settings:{title:'Trabalhos',eyebrow:'PORTFÓLIO',layout:'editorial'}},
    {id:'referencias',type:'references',settings:{title:'Referências'}},
    {id:'contato',type:'contact',settings:{title:'Contato'}},
  ]
  if(preset?.order){return {version:1,pages:[{id:'inicio',slug:'inicio',title:'Início',published:true,sections:preset.order.map((type,index)=>({id:'block-'+type+'-'+index,type,settings:type==='hero'?{show_description:true}:SITE_BLOCKS[type]?{title:SITE_BLOCKS[type].title,layout:SITE_BLOCKS[type].layout}:type==='gallery'?{title:'Projetos'}:{} }))}]}}
  const galleryFirst=['photographer','photo-filmstrip','tattoo-artist','tattoo-flashbook','brutalist-type','motion-screen','craft-object','architecture-journal'].includes(preset?.id)
  if(galleryFirst)[sections[1],sections[2]]=[sections[2],sections[1]]
  return {version:1,pages:[{id:'inicio',slug:'inicio',title:'Início',published:true,sections}]}
}

export const studioDemoUrl=id=>'/?layout_preview=1&studio_demo='+encodeURIComponent(id)
