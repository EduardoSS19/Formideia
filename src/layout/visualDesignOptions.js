export const MODULAR_ONLY_GALLERY_MODES=new Set(["contact-sheet","accordion-gallery","diptych","curtain-reveal","page-turn","scroll-layers","polaroid","coverflow","reel","shelf"])
export const supportsGalleryMode=(mode,schema)=>!MODULAR_ONLY_GALLERY_MODES.has(mode)||schema?.engine==='modular'
export const GALLERY_VIEW_OPTIONS = [
  ['editorial','Editorial','Leitura vertical tradicional'],
  ['lista','Lista editorial','Obras em sequência com espaço para contexto'],
  ['grade','Grade visual','Acervo em composição modular'],
  ['carousel','Carrossel horizontal','Percorra projetos lateralmente'],
  ['immersive','Imersivo','Obras em painéis grandes'],
  ['masonry','Mosaico irregular','Mural com alturas variadas'],
  ['filmstrip','Filme contínuo','Uma tira horizontal de obras, como créditos visuais'],
  ['timeline','Linha do tempo','Projetos em sequência numerada com leitura vertical'],
  ['stack','Cartas empilhadas','Cartões grandes com efeito de camadas durante a rolagem'],
  ['spotlight','Obra em destaque','Uma obra protagonista por tela, com texto em painel'],
  ['brutalist','Brutalista','Tipografia monumental, grid assimétrico e contraste gráfico intenso'],
  ['museum','Museu contemporâneo','Obras curatoriais em escala monumental e ritmo de catálogo'],
  ['cinematic','Cinematográfico','Abertura em tela cheia e sequência visual panorâmica'],
  ['swiss','Grid suíço','Sistema tipográfico modular e composição rigorosa'],
  ["curtain-reveal","Cortinas","Revelação de imagens conforme a rolagem"],
  ["page-turn","Livro interativo","Páginas navegáveis com virada tridimensional"],
  ["scroll-layers","Camadas","Trabalhos que se sobrepõem na rolagem"],
  ["polaroid","Polaroides","Composição fotográfica de cartões inclinados"],
  ["coverflow","Carrossel de capas","Capas em perspectiva com foco central e seleção lateral"],
  ["reel","Carrossel de projeção","Uma obra em tela ampla, com capítulos e régua de miniaturas"],
  ["shelf","Carrossel de vitrine","Coleção lateral com cartões de tamanhos alternados e navegação por arraste"],
  ['tattoo-book','Flashbook','Catálogo de flashes com linguagem de estúdio e disponibilidade'],
  ["contact-sheet","Mesa de seleção","Miniaturas navegáveis e uma obra ativa em tamanho amplo."],
  ["accordion-gallery","Arquivo expansível","Abra fichas de projetos individualmente para explorar detalhes."],
  ["diptych","Dípticos","Sequência de pares com proporções alternadas e respiro editorial."],
]
// Only modes whose public renderer consumes gallery_columns expose this field.
export const EXPLORABLE_SECTION_TYPES=new Set(['gallery','tattoo-flash'])
export const GALLERY_FIELDS=new Set(['presentation_mode','gallery_view_count','gallery_secondary_mode','gallery_columns','artwork_ratio','artwork_fit','artwork_scale','artwork_gap','caption_style'])
export const hasExplorableGallery=schema=>!schema||Boolean(schema.pages?.some(page=>page.sections.some(section=>EXPLORABLE_SECTION_TYPES.has(section.type))))
export function inheritGalleryModes(schema){
 if(!schema?.pages)return schema
 return {...schema,pages:schema.pages.map(page=>({...page,sections:page.sections.map(section=>{
  if(!EXPLORABLE_SECTION_TYPES.has(section.type)||!section.settings?.gallery_mode)return section
  const {gallery_mode,...settings}=section.settings
  return {...section,settings}
 })}))}
}
export const COLUMN_GALLERY_MODES=new Set(['grade','masonry','brutalist'])
export const SIDE_CAPTION_MODES=new Set(['editorial','lista','stack','spotlight'])
export const FIELDS = [
  {"group":"composition","name":"content_position","title":"Posição do conteúdo na página","description":"Desloca a composição inteira, não apenas o texto.","options":[["center","Centralizado","Margens simétricas"],["left","Margem direita livre","Espaço negativo à direita"],["right","Margem esquerda livre","Espaço negativo à esquerda"]]},
  {"group":"composition","name":"page_gutter","title":"Margens laterais","description":"Controle o respiro entre conteúdo e bordas.","options":[["tight","Mínimas","Aproveita mais a tela"],["normal","Equilibradas","Respiro confortável"],["generous","Generosas","Moldura editorial"]]},
  {"group":"composition","name":"heading_scale","title":"Escala dos títulos","description":"Altera os títulos sem cortar palavras ou esconder texto.","options":[["small","Discreta","Prioriza a obra"],["normal","Equilibrada","Escala da direção artística"],["large","Expressiva","Tipografia em destaque"]]},
  {"group":"composition","name":"body_scale","title":"Tamanho dos textos","description":"Ajusta descrições e biografia mantendo legibilidade.","options":[["small","Compacto","Textos de apoio"],["normal","Confortável","Leitura equilibrada"],["large","Ampliado","Mais presença para a narrativa"]]},
  {"group":"composition","name":"artwork_ratio","title":"Proporção das imagens","description":"Escolha a moldura das obras; automático preserva as proporções do modelo.","options":[["auto","Do modelo","Composição original"],["landscape","Paisagem","16:10"],["square","Quadrada","1:1"],["portrait","Retrato","4:5"],["panorama","Panorâmica","21:9"]]},
  {"group":"composition","name":"artwork_fit","title":"Enquadramento das imagens","description":"Decida se a imagem inteira deve aparecer ou preencher a moldura.","options":[["auto","Do modelo","Preserva a direção artística"],["contain","Imagem inteira","Sem recorte"],["cover","Preencher moldura","Recorte proporcional"]]},
  {"group":"composition","name":"artwork_scale","title":"Presença das obras","description":"Ajusta a altura das imagens e a escala dos cartões.","options":[["small","Contida","Mais projetos visíveis"],["normal","Equilibrada","Escala do modelo"],["large","Monumental","Mais destaque à imagem"]]},
  {"group":"composition","name":"artwork_gap","title":"Distância entre obras","description":"Independente do espaçamento entre seções.","options":[["tight","Próximas","Ritmo compacto"],["normal","Equilibradas","Respiro regular"],["generous","Separadas","Intervalos amplos"]]},
  {"group":"composition","name":"caption_style","title":"Apresentação das informações","description":"Controle a disposição visual das legendas sem remover informações.","options":[["auto","Do modelo","Composição original"],["below","Abaixo da imagem","Leitura vertical"],["side","Ao lado da imagem","Leitura editorial em formatos amplos"]]},
  {group:'composition',name:'content_width',title:'Largura do conteúdo',description:'Define quanto espaço o conteúdo ocupa em telas maiores.',options:[['compact','Enxuto','Mais foco e respiro lateral'],['standard','Equilibrado','Proporção atual'],['wide','Amplo','Mais espaço para imagens'],['full','Toda a largura','Ocupa a área disponível'],['edge','De borda a borda','Sem limite máximo']]},
  {group:'composition',name:'hero_alignment',title:'Alinhamento da apresentação',description:'Escolha como o nome e a frase aparecem no topo.',options:[['center','Centralizado','Composição simétrica'],['left','À esquerda','Composição editorial']]},
  {group:'composition',name:'hero_size',title:'Altura da apresentação',description:'Controla o espaço reservado ao cabeçalho inicial.',options:[['compact','Compacta','Chega mais rápido ao conteúdo'],['large','Expandida','Dá destaque à identidade']]},
  {group:'composition',name:'section_spacing',title:'Espaçamento entre seções',description:'Ajusta o ritmo vertical entre as partes do portfólio.',options:[['compact','Compacto','Mais conteúdo na tela'],['comfortable','Confortável','Equilíbrio e respiro'],['spacious','Generoso','Mais espaço entre projetos']]},
  {group:'composition',name:'gallery_columns',title:'Colunas da galeria',description:'Ajusta a grade, o mosaico ou a composição brutalista nas telas maiores. Em telas pequenas, a galeria se adapta automaticamente.',options:[['2','2 colunas','Imagens maiores'],['3','3 colunas','Equilíbrio'],['4','4 colunas','Visão panorâmica']]},
  {group:'experience',name:'presentation_mode',title:'Forma principal de explorar as obras',description:'Escolha a experiência inicial de todas as galerias e coleções. Esta escolha substitui formatos individuais; você pode personalizá-los novamente em cada seção.',options:GALLERY_VIEW_OPTIONS},
  {group:'experience',name:'gallery_view_count',title:'Quantidade de experiências de galeria',description:'Ofereça uma única apresentação ou permita que o visitante alterne entre duas experiências escolhidas por você.',options:[['1','Uma experiência','O visitante explora as obras de uma única maneira.'],['2','Duas experiências','O visitante pode alternar entre dois formatos de galeria.']]},
  {group:'experience',name:'gallery_secondary_mode',title:'Segunda forma de explorar',description:'Escolha a experiência alternativa. O seletor público só aparece quando duas experiências estão habilitadas.',options:GALLERY_VIEW_OPTIONS},
  {group:'experience',name:'navigation_mode',title:'Estilo de navegação',description:'A navegação pode ser uma camada, uma lista persistente ou um índice editorial.',options:[['topbar','Barra horizontal','Links visíveis no topo; ideal para negócios e serviços'],['curtain','Cortina','Abertura imersiva com tipografia expressiva'],['dropdown','Menu suspenso','Lista compacta junto ao botão'],['sidebar','Painel lateral','Gaveta com índice legível e espaço para muitos links'],['rail','Trilho numerado','Índice vertical persistente e marca visível'],['dock','Dock flutuante','Acesso discreto na base da tela'],['index','Índice editorial','Capítulos numerados em uma composição editorial']]},
  {group:'experience',name:'default_theme',title:'Tema inicial',description:'O visitante ainda poderá alternar entre claro e escuro.',options:[['escuro','Escuro','Apresentação imersiva'],['claro','Claro','Apresentação luminosa']]},
  {group:'typography',name:'heading_font',title:'Fonte dos títulos',description:'A fonte que dá personalidade ao nome da artista e aos títulos de seção.',options:[['fraunces','Fraunces','Expressiva, contemporânea e editorial'],['playfair','Playfair Display','Clássica, elegante e contrastada'],['space-grotesk','Space Grotesk','Geométrica e moderna'],['cormorant','Cormorant Garamond','Artística, delicada e literária'],['archivo-black','Archivo Black','Impactante, pesada e brutalista']]},
  {group:'typography',name:'body_font',title:'Fonte dos textos',description:'Prioriza leitura confortável em descrições, biografia e informações das obras.',options:[['dm-sans','DM Sans','Neutra, amigável e muito legível'],['manrope','Manrope','Geométrica e sofisticada'],['ibm-plex','IBM Plex Sans','Técnica, precisa e editorial'],['lora','Lora','Serifada, acolhedora e literária'],['source-sans','Source Sans 3','Discreta e excelente para leitura']]},
  {group:'typography',name:'navigation_font',title:'Fonte da navegação',description:'Pode acompanhar os textos ou criar um contraste tipográfico intencional.',options:[['space-grotesk','Space Grotesk','Contemporânea e marcante'],['dm-sans','DM Sans','Clara e discreta'],['ibm-plex-mono','IBM Plex Mono','Monoespaçada, técnica e numerada'],['manrope','Manrope','Minimalista e refinada']]},
  {group:'content',name:'show_bio_image',title:'Imagem da apresentação',description:'Escolha se a foto ou imagem da artista aparece na seção de apresentação.',options:[[true,'Mostrar imagem','Exibe a imagem junto à apresentação'],[false,'Ocultar imagem','Mantém o texto sem a imagem']]},
  {group:'content',name:'show_bio',title:'Texto da biografia',description:'A imagem e o texto podem ser exibidos de forma independente.',options:[[true,'Mostrar biografia','Exibe o texto biográfico'],[false,'Ocultar biografia','Remove o texto da seção']]},
  {group:'content',name:'show_references',title:'Seção de referências',description:'Controla também a entrada Referências na navegação do portfólio.',options:[[true,'Mostrar referências','Exibe a seção e seus links'],[false,'Ocultar referências','Remove a seção e a entrada do menu']]},
  {group:'content',name:'show_contact',title:'Seção de contato',description:'Controla o formulário e a entrada Contato no menu. Os links de redes sociais podem continuar no rodapé.',options:[[true,'Mostrar contato','Exibe o formulário e o acesso no menu'],[false,'Ocultar contato','Remove o formulário e a entrada do menu']]},
]

import { SITE_BLOCKS, BLOCK_LAYOUT_LABELS } from './siteLibrary.js'
import { HERO_VARIANTS } from './modularRecipes.js'
import { ADAPTIVE_VARIANTS } from './adaptiveLibrary.js'
export const VISUAL_SECTION_TYPES={...Object.fromEntries(Object.entries(SITE_BLOCKS).map(([id,block])=>[id,block.title])),hero:'Apresentação',about:'Biografia',gallery:'Galeria',references:'Referências',contact:'Contato',footer:'Rodapé','rich-text':'Texto editorial',image:'Imagem','featured-work':'Obra em destaque','tattoo-flash':'Coleção de flashes',custom:'Seção adicional'}
export const LOCAL_FIELDS=[
 {name:'mobile_align',title:'Alinhamento no celular',options:[['','Herdar'],['left','Esquerda'],['center','Centro'],['right','Direita']]},
 {name:'mobile_spacing',title:'Espaçamento no celular',options:[['','Herdar'],['compact','Compacto'],['comfortable','Confortável'],['spacious','Generoso']]},
 {name:'position',title:'Posição desta seção',options:[['','Herdar do portfólio'],['left','À esquerda'],['center','Centralizada'],['right','À direita']]},
 {name:'width',title:'Largura desta seção',options:[['','Herdar do portfólio'],['narrow','Enxuta'],['standard','Equilibrada'],['wide','Ampla'],['full','Toda a largura'],['edge','De borda a borda']]},
 {name:'align',title:'Alinhamento desta seção',options:[['','Herdar do portfólio'],['left','Esquerda'],['center','Centro'],['right','Direita']]},
 {name:'spacing',title:'Espaçamento desta seção',options:[['','Herdar do portfólio'],['compact','Compacto'],['comfortable','Confortável'],['spacious','Generoso']]},
]
export const TYPE_FIELDS={
 hero:[{name:'variant',title:'Composição da abertura',options:HERO_VARIANTS},{name:'background_style',title:'Imagem de fundo',options:[['none','Sem fundo fotográfico'],['ambient','Atmosfera suave'],['immersive','Capa imersiva'],['poster','Contraste gráfico']]}],
 ...Object.fromEntries(Object.entries(SITE_BLOCKS).map(([id,block])=>[id,[{name:'layout',title:'Formato da seção',options:block.layouts.map(value=>[value,BLOCK_LAYOUT_LABELS[value]])}]])),
 gallery:[{name:'gallery_columns',title:'Colunas desta galeria',options:[['','Herdar do site'],['2','Duas'],['3','Três'],['4','Quatro']]},{name:'gallery_mode',title:'Experiência desta galeria',options:[['','Herdar do site'],...GALLERY_VIEW_OPTIONS.map(([value,label])=>[value,label])]}, {name:'artwork_ratio',title:'Proporção das obras desta seção',options:[['','Herdar'],['auto','Do modelo'],['landscape','Paisagem'],['square','Quadrada'],['portrait','Retrato'],['panorama','Panorâmica']]},{name:'artwork_fit',title:'Enquadramento desta seção',options:[['','Herdar'],['auto','Do modelo'],['contain','Imagem inteira'],['cover','Preencher']]}],
 about:[{name:'layout',title:'Formato da apresentação',options:[['','Padrão'],...ADAPTIVE_VARIANTS.about]}],
 references:[{name:'layout',title:'Design das referências',options:[['','Padrão'],...ADAPTIVE_VARIANTS.references]}],
 contact:[{name:'layout',title:'Finalidade do contato',options:[['','Padrão'],...ADAPTIVE_VARIANTS.contact]}],
 footer:[{name:'layout',title:'Formato do rodapé',options:ADAPTIVE_VARIANTS.footer}],
 'rich-text':[{name:'layout',title:'Formato do texto',options:ADAPTIVE_VARIANTS['rich-text']}],
 'featured-work':[{name:'layout',title:'Formato do destaque',options:ADAPTIVE_VARIANTS['featured-work']}],
 image:[{name:'layout',title:'Apresentação da imagem',options:ADAPTIVE_VARIANTS.image},{name:'ratio',title:'Formato da imagem',options:[['landscape','Horizontal'],['portrait','Vertical'],['square','Quadrado']]},{name:'artwork_fit',title:'Enquadramento da imagem',options:[['','Do modelo'],['cover','Preencher o espaço'],['contain','Mostrar a imagem inteira']]}],
 'tattoo-flash':[{name:'gallery_mode',title:'Experiência desta coleção',options:[['','Herdar do site'],...GALLERY_VIEW_OPTIONS.map(([value,label])=>[value,label])]},{name:'gallery_columns',title:'Colunas desta coleção',options:[['','Herdar do site'],['2','Duas'],['3','Três'],['4','Quatro']]}],
 custom:[{name:'layout',title:'Design da coleção',options:[['','Padrão'],['cards','Cartões'],['list','Lista']]}],
}
export const GLOBAL_FIELDS_BY_SECTION={
 hero:['hero_alignment','hero_size','heading_font','heading_scale'],
 about:['show_bio_image','show_bio','body_font','body_scale'],
 gallery:['presentation_mode','gallery_view_count','gallery_secondary_mode','gallery_columns','section_spacing','artwork_scale','artwork_gap','caption_style'],
 'tattoo-flash':['presentation_mode','gallery_view_count','gallery_secondary_mode','gallery_columns','section_spacing','artwork_scale','artwork_gap','caption_style'],
 references:['show_references'],
 contact:['show_contact'],
 navigation:['navigation_mode','navigation_font'],
}
export function patchSectionDesign(schema,pageId,sectionId,name,value){
 if(!schema?.pages)return schema
 return {...schema,pages:schema.pages.map(page=>page.id!==pageId?page:{...page,sections:page.sections.map(section=>{
  if(section.id!==sectionId)return section
  const field=[...LOCAL_FIELDS,...(TYPE_FIELDS[section.type]||[])].find(item=>item.name===name)
  if(!field?.options.some(([candidate])=>candidate===value))return section
  const settings={...section.settings}
  if(value==='')delete settings[name];else settings[name]=value
  return {...section,settings}
 })})}
}

export const SECTION_TEMPLATES = [
  {type:'exhibitions',title:'Exposições e trajetória',label:'Exposições',intro:'Exposições, formação, residências, prêmios e participações.'},
  {type:'process',title:'Processo criativo',label:'Processo',intro:'Bastidores, etapas, estudos e materiais de criação.'},
  {type:'services',title:'Serviços e encomendas',label:'Serviços',intro:'Trabalhos disponíveis, formatos de contratação e orçamento.'},
  {type:'press',title:'Imprensa e publicações',label:'Imprensa',intro:'Entrevistas, matérias, revistas, vídeos e publicações.'},
  {type:'testimonials',title:'Depoimentos',label:'Depoimentos',intro:'Relatos de clientes, parceiros e instituições.'},
  {type:'tattoo-flash',title:'Flash disponíveis',label:'Flash tattoo',intro:'Desenhos prontos, disponibilidade e informações para reservar.'},
  {type:'tattoo-booking',title:'Agendamento de tatuagem',label:'Agendamento',intro:'Como solicitar orçamento, enviar referências e agendar.'},
  {type:'comparison',title:'Antes e depois',label:'Comparador',intro:''},
  {type:'healed-work',title:'Trabalhos cicatrizados',label:'Cicatrizados',intro:'Resultados após a cicatrização, separados dos trabalhos recentes.'},
  {type:'guest-spots',title:'Agenda e guest spots',label:'Agenda',intro:'Datas, cidades e estúdios onde o artista estará atendendo.'},
  {type:'studio-team',title:'Estúdio e equipe',label:'Equipe',intro:'Apresentação do estúdio e dos artistas que fazem parte dele.'},
]
export const SECTION_DESIGNS = {
 exhibitions:[['timeline','Linha do tempo'],['cards','Cartões'],['list','Lista editorial']],
 process:[['steps','Etapas numeradas'],['gallery','Galeria visual'],['editorial','Texto e imagem']],
 services:[['cards','Serviços em cartões'],['list','Lista de serviços'],['featured','Serviço em destaque']],
 press:[['list','Lista de publicações'],['cards','Capas em cartões']],
 testimonials:[['quotes','Depoimentos em destaque'],['cards','Cartões']],
 'tattoo-flash':[['flash-grid','Grade de flash'],['masonry','Mosaico irregular'],['cards','Cartões']],
 'tattoo-booking':[['steps','Passo a passo'],['accordion','Perguntas e orientações'],['cards','Cartões']],
 'comparison':[['compare-slider','Comparador interativo'],['before-after','Lado a lado']],
 'healed-work':[['gallery','Galeria de resultados'],['before-after','Comparação visual'],['compare-slider','Comparador interativo'],['cards','Cartões']],
 'guest-spots':[['agenda','Agenda'],['cards','Cartões']],
 'studio-team':[['team-grid','Grade da equipe'],['list','Lista da equipe']],
}


