import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { autoUpdate, flip, offset, shift, size, useFloating } from '@floating-ui/react'
import './CmsLayoutManager.css'

const DEFAULTS = {
  content_width:'standard', hero_alignment:'center', hero_size:'large',
  section_spacing:'comfortable', gallery_columns:'2', presentation_mode:'editorial', gallery_view_count:'1', gallery_secondary_mode:'carousel', navigation_mode:'curtain', default_theme:'escuro',
  heading_font:'fraunces', body_font:'dm-sans', navigation_font:'space-grotesk',
  dark_color_background:'#061522', dark_color_surface:'#0b2943', dark_color_text:'#eff7ff', dark_color_muted:'#a9bdcc', dark_color_accent:'#93c8f2',
  light_color_background:'#f5f2eb', light_color_surface:'#ffffff', light_color_text:'#24231f', light_color_muted:'#77746c', light_color_accent:'#657c62',
  show_bio_image:true, show_bio:true, show_references:true, show_contact:true, custom_sections:[],
}
const GALLERY_VIEW_OPTIONS = [
  ['editorial','Editorial','Leitura vertical tradicional'],
  ['lista','Lista editorial','Obras em sequência com espaço para contexto'],
  ['grade','Grade visual','Acervo em composição modular'],
  ['carousel','Carrossel horizontal','Percorra projetos lateralmente'],
  ['immersive','Imersivo','Obras em painéis grandes'],
  ['masonry','Mosaico irregular','Mural com alturas variadas'],
  ['filmstrip','Filme contínuo','Uma tira horizontal de obras, como créditos visuais'],
  ['timeline','Linha do tempo','Projetos em sequência cronológica horizontal'],
  ['stack','Cartas empilhadas','Cartões grandes que se sobrepõem durante a rolagem'],
  ['spotlight','Obra em destaque','Uma obra protagonista por tela, com texto em painel'],
  ['brutalist','Brutalista','Tipografia monumental, grid assimétrico e contraste gráfico intenso'],
  ['museum','Museu contemporâneo','Obras curatoriais em escala monumental e ritmo de catálogo'],
  ['cinematic','Cinematográfico','Abertura em tela cheia e sequência visual panorâmica'],
  ['swiss','Grid suíço','Sistema tipográfico modular e composição rigorosa'],
  ['tattoo-book','Flashbook','Catálogo de flashes com linguagem de estúdio e disponibilidade'],
]
// Only modes whose public renderer consumes gallery_columns expose this field.
const COLUMN_GALLERY_MODES=new Set(['grade','masonry','brutalist'])
const FIELDS = [
  {group:'composition',name:'content_width',title:'Largura do conteúdo',description:'Define quanto espaço o conteúdo ocupa em telas maiores.',options:[['compact','Enxuto','Mais foco e respiro lateral'],['standard','Equilibrado','Proporção atual'],['wide','Amplo','Mais espaço para imagens']]},
  {group:'composition',name:'hero_alignment',title:'Alinhamento da apresentação',description:'Escolha como o nome e a frase aparecem no topo.',options:[['center','Centralizado','Composição simétrica'],['left','À esquerda','Composição editorial']]},
  {group:'composition',name:'hero_size',title:'Altura da apresentação',description:'Controla o espaço reservado ao cabeçalho inicial.',options:[['compact','Compacta','Chega mais rápido ao conteúdo'],['large','Expandida','Dá destaque à identidade']]},
  {group:'composition',name:'section_spacing',title:'Espaçamento entre seções',description:'Ajusta o ritmo vertical entre as partes do portfólio.',options:[['compact','Compacto','Mais conteúdo na tela'],['comfortable','Confortável','Equilíbrio e respiro'],['spacious','Generoso','Mais espaço entre projetos']]},
  {group:'composition',name:'gallery_columns',title:'Colunas da galeria',description:'Ajusta a grade, o mosaico ou a composição brutalista nas telas maiores. Em telas pequenas, a galeria se adapta automaticamente.',options:[['2','2 colunas','Imagens maiores'],['3','3 colunas','Equilíbrio'],['4','4 colunas','Visão panorâmica']]},
  {group:'experience',name:'presentation_mode',title:'Forma principal de explorar as obras',description:'Escolha a experiência inicial da galeria. Grade e lista são apenas duas possibilidades entre vários formatos.',options:GALLERY_VIEW_OPTIONS},
  {group:'experience',name:'gallery_view_count',title:'Quantidade de experiências de galeria',description:'Ofereça uma única apresentação ou permita que o visitante alterne entre duas experiências escolhidas por você.',options:[['1','Uma experiência','O visitante explora as obras de uma única maneira.'],['2','Duas experiências','O visitante pode alternar entre dois formatos de galeria.']]},
  {group:'experience',name:'gallery_secondary_mode',title:'Segunda forma de explorar',description:'Escolha a experiência alternativa. O seletor público só aparece quando duas experiências estão habilitadas.',options:GALLERY_VIEW_OPTIONS},
  {group:'experience',name:'navigation_mode',title:'Estilo de navegação',description:'A navegação pode ser uma camada, uma lista persistente ou um índice editorial.',options:[['curtain','Cortina','Menu imersivo em tela cheia'],['dropdown','Dropdown','Painel compacto no canto'],['sidebar','Painel lateral','Gaveta que entra pela lateral'],['rail','Trilho numerado','Índice vertical sempre visível na margem'],['dock','Dock flutuante','Navegação horizontal fixa na base'],['index','Índice editorial','Mapa de capítulos em tela cheia, tipográfico']]},
  {group:'experience',name:'default_theme',title:'Tema inicial',description:'O visitante ainda poderá alternar entre claro e escuro.',options:[['escuro','Escuro','Apresentação imersiva'],['claro','Claro','Apresentação luminosa']]},
  {group:'typography',name:'heading_font',title:'Fonte dos títulos',description:'A fonte que dá personalidade ao nome da artista e aos títulos de seção.',options:[['fraunces','Fraunces','Expressiva, contemporânea e editorial'],['playfair','Playfair Display','Clássica, elegante e contrastada'],['space-grotesk','Space Grotesk','Geométrica e moderna'],['cormorant','Cormorant Garamond','Artística, delicada e literária'],['archivo-black','Archivo Black','Impactante, pesada e brutalista']]},
  {group:'typography',name:'body_font',title:'Fonte dos textos',description:'Prioriza leitura confortável em descrições, biografia e informações das obras.',options:[['dm-sans','DM Sans','Neutra, amigável e muito legível'],['manrope','Manrope','Geométrica e sofisticada'],['ibm-plex','IBM Plex Sans','Técnica, precisa e editorial'],['lora','Lora','Serifada, acolhedora e literária'],['source-sans','Source Sans 3','Discreta e excelente para leitura']]},
  {group:'typography',name:'navigation_font',title:'Fonte da navegação',description:'Pode acompanhar os textos ou criar um contraste tipográfico intencional.',options:[['space-grotesk','Space Grotesk','Contemporânea e marcante'],['dm-sans','DM Sans','Clara e discreta'],['ibm-plex-mono','IBM Plex Mono','Monoespaçada, técnica e numerada'],['manrope','Manrope','Minimalista e refinada']]},
  {group:'content',name:'show_bio_image',title:'Imagem da apresentação',description:'Escolha se a foto ou imagem da artista aparece na seção de apresentação.',options:[[true,'Mostrar imagem','Exibe a imagem junto à apresentação'],[false,'Ocultar imagem','Mantém o texto sem a imagem']]},
  {group:'content',name:'show_bio',title:'Texto da biografia',description:'A imagem e o texto podem ser exibidos de forma independente.',options:[[true,'Mostrar biografia','Exibe o texto biográfico'],[false,'Ocultar biografia','Remove o texto da seção']]},
  {group:'content',name:'show_references',title:'Seção de referências',description:'Controla também a entrada Referências na navegação do portfólio.',options:[[true,'Mostrar referências','Exibe a seção e seus links'],[false,'Ocultar referências','Remove a seção e a entrada do menu']]},
  {group:'content',name:'show_contact',title:'Seção de contato',description:'Controla o formulário e a entrada Contato no menu. Os links de redes sociais podem continuar no rodapé.',options:[[true,'Mostrar contato','Exibe o formulário e o acesso no menu'],[false,'Ocultar contato','Remove o formulário e a entrada do menu']]},
]

const LAYOUT_PRESETS = [
  {
    id:'editorial-current',title:'Caderno autoral',kind:'Portfólio independente · múltiplas linguagens',
    description:'Um portfólio de leitura editorial: abertura tipográfica, capítulos bem separados e obras apresentadas em sequência. Ponto de partida versátil, sem impor uma grade.',
    sections:['exhibitions','process','press'],
    settings:{show_bio:true,show_references:true,show_contact:true,content_width:'standard',hero_alignment:'center',hero_size:'large',section_spacing:'comfortable',gallery_columns:'3',presentation_mode:'editorial',gallery_view_count:'1',navigation_mode:'curtain',default_theme:'escuro',heading_font:'fraunces',body_font:'dm-sans',navigation_font:'space-grotesk'}
  },
  {
    id:'visual-artist',title:'Ateliê / obra em série',kind:'Artes visuais · pintura · escultura · cerâmica',
    description:'Um ateliê digital que valoriza séries, estudos e peças de formatos diferentes. Composição assimétrica, espaço generoso e leitura de processo ao lado da obra.',
    sections:['exhibitions','process','services'],
    settings:{show_bio:true,show_references:true,show_contact:true,content_width:'wide',hero_alignment:'left',hero_size:'large',section_spacing:'spacious',gallery_columns:'2',presentation_mode:'masonry',gallery_view_count:'1',navigation_mode:'rail',default_theme:'escuro',heading_font:'cormorant',body_font:'lora',navigation_font:'ibm-plex-mono'}
  },
  {
    id:'illustrator',title:'Narrativa ilustrada',kind:'Ilustração · desenho · quadrinhos · concept art',
    description:'Uma sequência de pranchas e capítulos visuais: capas, personagens, estudos e bastidores aparecem como páginas de um caderno ilustrado, não como um catálogo genérico.',
    sections:['process','services','press'],
    settings:{show_bio:true,show_bio_image:false,show_references:true,show_contact:true,content_width:'wide',hero_alignment:'left',hero_size:'compact',section_spacing:'spacious',gallery_columns:'2',presentation_mode:'stack',gallery_view_count:'1',navigation_mode:'index',default_theme:'claro',heading_font:'fraunces',body_font:'manrope',navigation_font:'ibm-plex-mono'}
  },
  {
    id:'photographer',title:'Ensaio fotográfico',kind:'Fotografia · documental · retrato · editorial',
    description:'A fotografia ocupa o primeiro plano em imagens amplas e sequências contemplativas. O texto entra como legenda e contexto, sem disputar atenção com as imagens.',
    sections:['exhibitions','process','services'],
    settings:{show_bio:true,show_references:false,show_contact:true,content_width:'wide',hero_alignment:'center',hero_size:'large',section_spacing:'spacious',gallery_columns:'2',presentation_mode:'immersive',gallery_view_count:'1',navigation_mode:'sidebar',default_theme:'escuro',heading_font:'cormorant',body_font:'lora',navigation_font:'dm-sans'}
  },
  {
    id:'photo-filmstrip',title:'Fotolivro / arquivo',kind:'Fotografia · séries · viagem · arquivo',
    description:'Uma experiência de fotolivro: imagens percorridas lateralmente, sequência contínua e orientação discreta. Ideal para ensaios, viagens e projetos organizados em séries.',
    sections:['exhibitions','process','press'],
    settings:{show_bio:true,show_references:true,show_contact:true,content_width:'wide',hero_alignment:'left',hero_size:'compact',section_spacing:'compact',gallery_columns:'3',presentation_mode:'filmstrip',gallery_view_count:'1',navigation_mode:'dock',default_theme:'escuro',heading_font:'space-grotesk',body_font:'manrope',navigation_font:'ibm-plex-mono'}
  },
  {
    id:'designer',title:'Estudo de caso / design',kind:'Design · branding · direção de arte · 3D · motion',
    description:'Projetos tratados como sistemas: hierarquia tipográfica rigorosa, alinhamentos modulares e espaço para explicar desafio, conceito, entregáveis e resultado.',
    sections:['process','services','press','testimonials'],
    settings:{show_bio:true,show_bio_image:false,show_references:true,show_contact:true,content_width:'wide',hero_alignment:'left',hero_size:'compact',section_spacing:'comfortable',gallery_columns:'3',presentation_mode:'swiss',gallery_view_count:'1',navigation_mode:'index',default_theme:'claro',heading_font:'space-grotesk',body_font:'ibm-plex',navigation_font:'ibm-plex-mono'}
  },
  {
    id:'tattoo-artist',title:'Tatuador(a) · portfólio',kind:'Tatuagem autoral · flash · projetos personalizados',
    description:'Portfólio de tatuagem com carrossel de trabalhos, espaço para projetos personalizados e acesso direto às informações de orçamento e agenda. Recupera a proposta anterior sem confundir catálogo de flashes com portfólio completo.',
    sections:['tattoo-flash','tattoo-booking','healed-work','guest-spots'],
    settings:{show_bio:false,show_bio_image:false,show_references:false,show_contact:true,content_width:'wide',hero_alignment:'left',hero_size:'compact',section_spacing:'compact',gallery_columns:'3',presentation_mode:'carousel',gallery_view_count:'1',navigation_mode:'dropdown',default_theme:'escuro',heading_font:'space-grotesk',body_font:'dm-sans',navigation_font:'ibm-plex-mono'}
  },
  {
    id:'tattoo-flashbook',title:'Caderno de flashes',kind:'Tatuagem · desenhos autorais · catálogo e reservas',
    description:'Um catálogo editorial de desenhos disponíveis: cada flash ganha espaço, identificação clara, técnica, tamanho e disponibilidade, com um caminho simples para consultar e reservar.',
    sections:['tattoo-flash','healed-work','tattoo-booking','guest-spots'],
    settings:{show_bio:true,show_bio_image:false,show_references:false,show_contact:true,content_width:'wide',hero_alignment:'left',hero_size:'compact',section_spacing:'comfortable',gallery_columns:'3',presentation_mode:'tattoo-book',gallery_view_count:'1',navigation_mode:'dropdown',default_theme:'escuro',heading_font:'cormorant',body_font:'dm-sans',navigation_font:'ibm-plex-mono'}
  },
  {
    id:'tattoo-studio',title:'Estúdio / agenda',kind:'Estúdio de tatuagem · equipe · guest artists',
    description:'A identidade do estúdio vem antes do catálogo: apresentação da equipe, estilos atendidos, trabalhos cicatrizados, artistas convidados e acesso rápido à agenda.',
    sections:['studio-team','healed-work','tattoo-flash','tattoo-booking','guest-spots'],
    settings:{show_bio:true,show_references:false,show_contact:true,content_width:'wide',hero_alignment:'center',hero_size:'large',section_spacing:'spacious',gallery_columns:'2',presentation_mode:'spotlight',gallery_view_count:'1',navigation_mode:'sidebar',default_theme:'escuro',heading_font:'space-grotesk',body_font:'manrope',navigation_font:'ibm-plex-mono'}
  },
  {
    id:'museum-gallery',title:'Acervo / exposição',kind:'Galeria · coletivo · curadoria · instituição',
    description:'Uma experiência de exposição: escala de obra, legendas curatoriais, intervalos generosos e navegação silenciosa. Pensada para coleções e mostras, não para uma vitrine comercial.',
    sections:['exhibitions','process','press'],
    settings:{show_bio:true,show_references:true,show_contact:true,content_width:'wide',hero_alignment:'left',hero_size:'compact',section_spacing:'spacious',gallery_columns:'2',presentation_mode:'museum',gallery_view_count:'1',navigation_mode:'rail',default_theme:'claro',heading_font:'cormorant',body_font:'lora',navigation_font:'ibm-plex-mono'}
  },
  {
    id:'brutalist-type',title:'Pôster / experimental',kind:'Direção de arte · tipografia · projetos experimentais',
    description:'Uma linguagem gráfica de alto impacto: títulos monumentais, cortes assimétricos e ritmo de cartaz. Para trabalhos que pedem presença e não uma galeria neutra.',
    sections:['process','press','testimonials'],
    settings:{show_bio:false,show_bio_image:false,show_references:true,show_contact:true,content_width:'wide',hero_alignment:'left',hero_size:'large',section_spacing:'spacious',gallery_columns:'2',presentation_mode:'brutalist',gallery_view_count:'1',navigation_mode:'dropdown',default_theme:'claro',heading_font:'archivo-black',body_font:'ibm-plex',navigation_font:'ibm-plex-mono'}
  },
]

const SECTION_TEMPLATES = [
  {type:'exhibitions',title:'Exposições e trajetória',label:'Exposições',intro:'Exposições, formação, residências, prêmios e participações.'},
  {type:'process',title:'Processo criativo',label:'Processo',intro:'Bastidores, etapas, estudos e materiais de criação.'},
  {type:'services',title:'Serviços e encomendas',label:'Serviços',intro:'Trabalhos disponíveis, formatos de contratação e orçamento.'},
  {type:'press',title:'Imprensa e publicações',label:'Imprensa',intro:'Entrevistas, matérias, revistas, vídeos e publicações.'},
  {type:'testimonials',title:'Depoimentos',label:'Depoimentos',intro:'Relatos de clientes, parceiros e instituições.'},
  {type:'tattoo-flash',title:'Flash disponíveis',label:'Flash tattoo',intro:'Desenhos prontos, disponibilidade e informações para reservar.'},
  {type:'tattoo-booking',title:'Agendamento de tatuagem',label:'Agendamento',intro:'Como solicitar orçamento, enviar referências e agendar.'},
  {type:'healed-work',title:'Trabalhos cicatrizados',label:'Cicatrizados',intro:'Resultados após a cicatrização, separados dos trabalhos recentes.'},
  {type:'guest-spots',title:'Agenda e guest spots',label:'Agenda',intro:'Datas, cidades e estúdios onde o artista estará atendendo.'},
  {type:'studio-team',title:'Estúdio e equipe',label:'Equipe',intro:'Apresentação do estúdio e dos artistas que fazem parte dele.'},
]
const SECTION_ITEM_FIELDS = {
 exhibitions:[['period','Ano / período','Ex.: 2025'],['venue','Instituição / espaço','Ex.: Museu de Arte'],['location','Cidade / local','Ex.: Porto Alegre, Brasil'],['format','Participação','Ex.: Individual · Coletiva']],
 process:[['stage','Etapa do processo','Ex.: Pesquisa inicial'],['technique','Técnica','Ex.: Aquarela e colagem'],['materials','Materiais','Ex.: Papel, pigmento, madeira']],
 services:[['format','Formato do serviço','Ex.: Projeto personalizado'],['price','Investimento','Ex.: A partir de R$ 800'],['duration','Prazo / duração','Ex.: 3 encontros']],
 press:[['publication','Veículo / publicação','Ex.: Revista Traço'],['author','Autoria','Ex.: Texto de Ana Lima'],['period','Data da publicação','Ex.: Outubro de 2025']],
 testimonials:[['author','Pessoa / cliente','Ex.: Marina Costa'],['role','Cargo / relação','Ex.: Curadora'],['project','Projeto relacionado','Ex.: Cartografias afetivas']],
 'tattoo-flash':[['size','Tamanho','Ex.: 8 cm'],['placement','Local sugerido','Ex.: Antebraço'],['price','Valor','Ex.: R$ 450'],['status','Disponibilidade','Ex.: Disponível · Peça única']],
 'tattoo-booking':[['step','Etapa','Ex.: 1 · Envie sua ideia'],['channel','Canal de contato','Ex.: Formulário ou Instagram'],['response_time','Prazo de retorno','Ex.: Até 3 dias úteis'],['policy','Orientação','Ex.: Envie referências e medidas']],
 'healed-work':[['placement','Local tatuado','Ex.: Antebraço'],['healing_time','Tempo de cicatrização','Ex.: 6 meses'],['period','Data do registro','Ex.: Janeiro de 2026'],['image_before','Imagem antes (URL)','https://…'],['image_after','Imagem cicatrizada (URL)','https://…']],
 'guest-spots':[['city','Cidade','Ex.: São Paulo'],['studio','Estúdio anfitrião','Ex.: Casa Tinta'],['dates','Datas','Ex.: 12–16 de março'],['booking_url','Link para agendamento','https://…']],
 'studio-team':[['role','Função','Ex.: Artista residente'],['specialties','Especialidades','Ex.: Fine line · Botânica'],['instagram','Instagram','@artista']],
}
const SECTION_DESIGNS = {
 exhibitions:[['timeline','Linha do tempo'],['cards','Cartões'],['list','Lista editorial']],
 process:[['steps','Etapas numeradas'],['gallery','Galeria visual'],['editorial','Texto e imagem']],
 services:[['cards','Serviços em cartões'],['list','Lista de serviços'],['featured','Serviço em destaque']],
 press:[['list','Lista de publicações'],['cards','Capas em cartões']],
 testimonials:[['quotes','Depoimentos em destaque'],['cards','Cartões']],
 'tattoo-flash':[['flash-grid','Grade de flash'],['masonry','Mosaico irregular'],['cards','Cartões']],
 'tattoo-booking':[['steps','Passo a passo'],['accordion','Perguntas e orientações'],['cards','Cartões']],
 'healed-work':[['gallery','Galeria de resultados'],['before-after','Comparação visual'],['cards','Cartões']],
 'guest-spots':[['agenda','Agenda'],['cards','Cartões']],
 'studio-team':[['team-grid','Grade da equipe'],['list','Lista da equipe']],
}


const SECTION_DESIGN_HELP = {
  exhibitions:'Escolha entre uma linha do tempo para trajetória, cartões para eventos ou uma lista editorial para instituições e participações.',
  process:'Defina se o processo será contado em etapas, por imagens em galeria ou em uma composição editorial de texto e imagem.',
  services:'Destaque um serviço principal, apresente opções em cartões ou mantenha uma lista objetiva de modalidades.',
  press:'Organize matérias como lista de leitura ou cartões com capas de publicações.',
  testimonials:'Dê protagonismo às falas em citações ou distribua os depoimentos em cartões.',
  'tattoo-flash':'Escolha uma grade direta de flashes, um mosaico irregular ou cartões com mais informações de reserva.',
  'tattoo-booking':'Mostre o agendamento como passo a passo, perguntas expansíveis ou cartões de orientação.',
  'healed-work':'Compare antes e depois, use uma galeria de resultados ou cartões com detalhes de cicatrização.',
  'guest-spots':'Organize as datas como agenda ou cartões por cidade e estúdio.',
  'studio-team':'Destaque a equipe em uma grade de retratos ou em uma lista de artistas e especialidades.',
}



const SECTION_ITEM_COPY = {
  default:{title:'Nome / título',description:'Descrição',image:'Imagem do conteúdo (URL)',action:'Link / ação (URL)',intro:'Texto de apresentação'},
  exhibitions:{title:'Nome da exposição / evento',description:'Sobre a participação',image:'Imagem da exposição (URL)',action:'Link da instituição ou evento (URL)',intro:'Contexto da trajetória'},
  process:{title:'Etapa / estudo do processo',description:'O que acontece nesta etapa',image:'Imagem do processo (URL)',action:'Link complementar (URL)',intro:'Apresente sua pesquisa e processo de criação'},
  services:{title:'Nome do serviço / modalidade',description:'O que está incluído',image:'Imagem ou exemplo do serviço (URL)',action:'Link para solicitar orçamento (URL)',intro:'Explique como funcionam seus serviços e encomendas'},
  press:{title:'Título da matéria / publicação',description:'Resumo ou chamada da publicação',image:'Capa da publicação (URL)',action:'Abrir matéria ou publicação (URL)',intro:'Selecione entrevistas, matérias e publicações relevantes'},
  testimonials:{title:'Depoimento',description:'Texto do depoimento',image:'Retrato ou imagem relacionada (URL)',action:'Link do projeto (URL)',intro:'Relatos de clientes, parceiros e instituições'},
  'tattoo-flash':{title:'Nome do flash / desenho',description:'Detalhes do desenho e condições',image:'Imagem do flash (URL)',action:'Link para reservar este flash (URL)',intro:'Mostre os desenhos disponíveis e suas condições de reserva'},
  'tattoo-booking':{title:'Etapa do agendamento',description:'Orientação para esta etapa',image:'Imagem de referência (URL)',action:'Link para iniciar o agendamento (URL)',intro:'Explique como a pessoa deve se preparar e solicitar um horário'},
  'healed-work':{title:'Identificação do trabalho cicatrizado',description:'Contexto do resultado após a cicatrização',image:'Imagem complementar (URL)',action:'Link para mais informações (URL)',intro:'Mostre resultados cicatrizados com transparência sobre o tempo'},
  'guest-spots':{title:'Cidade / participação',description:'Informações sobre datas e disponibilidade',image:'Imagem do estúdio ou cidade (URL)',action:'Link de agendamento (URL)',intro:'Divulgue próximas datas, cidades e estúdios anfitriões'},
  'studio-team':{title:'Nome do artista / integrante',description:'Apresentação e estilo de trabalho',image:'Retrato do artista (URL)',action:'Portfólio ou contato do artista (URL)',intro:'Apresente as pessoas e especialidades que fazem parte do estúdio'},
}



const FIELD_GROUPS = [
  {id:'composition',title:'Composição',description:'Defina a estrutura visual e o ritmo de leitura do portfólio.'},
  {id:'typography',title:'Tipografia',description:'Monte a personalidade do portfólio combinando títulos, textos e navegação.'},
  {id:'content',title:'Conteúdo e seções',description:'Escolha quais partes da apresentação ficam visíveis para o visitante.'},
  {id:'experience',title:'Experiência do visitante',description:'Defina como o portfólio será apresentado na primeira visita.'},
]
const COLOR_FIELDS = [
  ['color_background','Fundo','Plano de fundo geral'],['color_surface','Superfícies','Cartões e áreas elevadas'],
  ['color_text','Texto principal','Títulos e informações principais'],['color_muted','Texto secundário','Legendas e informações auxiliares'],
  ['color_accent','Destaque','Links e elementos ativos'],
]
const PALETTES = [
  {name:'Azul profundo',darkColors:['#061522','#0b2943','#eff7ff','#a9bdcc','#93c8f2'],lightColors:['#edf4f8','#ffffff','#1b2b36','#617482','#3c7196']},
  {name:'Oliva e papel',darkColors:['#171912','#292d20','#f1efdf','#b9b99f','#c5cf91'],lightColors:['#f4f3e9','#ffffff','#292d20','#777866','#657c62']},
  {name:'Terracota',darkColors:['#211815','#382720','#fff0e5','#cdb8aa','#d98d68'],lightColors:['#fbf1eb','#fffaf7','#382720','#806f67','#ad6246']},
  {name:'Galeria clara',darkColors:['#1e2420','#303b34','#f4f2e9','#b7c0b5','#9db58a'],lightColors:['#f5f2eb','#ffffff','#24231f','#77746c','#657c62']},
]
const PREVIEW_DEVICES = { desktop: { label:'Desktop', width:1440, height:900 }, tablet: { label:'Tablet', width:768, height:1024 }, mobile: { label:'Celular', width:390, height:844 } }
function buildPresetPageSchema(preset){
  // A primeira aplicação de um modelo cria uma estrutura de apresentação
  // editável; páginas já compostas pelo artista sempre têm precedência.
  const sections=[
    {id:'apresentacao',type:'hero',settings:{show_description:true}},
    {id:'sobre',type:'about',settings:{}},
    {id:'obras',type:'gallery',settings:{title:'Trabalhos',eyebrow:'PORTFÓLIO',layout:'editorial'}},
    {id:'referencias',type:'references',settings:{title:'Referências'}},
    {id:'contato',type:'contact',settings:{title:'Contato'}},
  ]
  return {version:1,pages:[{id:'inicio',slug:'inicio',title:'Início',published:true,sections}]}
}
function buildPresetSettings(base,preset){
  // A escolha de um modelo substitui toda a configuração visual anterior.
  // Conteúdo autoral (páginas e seções já criadas) permanece intacto.
  const next={
    ...DEFAULTS,
    ...preset.settings,
    custom_sections:base.custom_sections||[],
    page_schema:base.page_schema??buildPresetPageSchema(preset),
    gallery_view_count:preset.settings.gallery_view_count==='2'?'2':'1',
  }
  if(!GALLERY_VIEW_OPTIONS.some(([value])=>value===next.gallery_secondary_mode)||next.gallery_secondary_mode===next.presentation_mode){
    next.gallery_secondary_mode=next.presentation_mode==='lista'?'grade':'lista'
  }
  return next
}

function normalizeLayoutSettings(raw={}) {
  const next={...DEFAULTS,...raw}
  // Explicit null clears a previous composed-page preview instead of retaining its schema.
  next.page_schema=raw.page_schema??null
  next.gallery_view_count=next.gallery_view_count==='2'?'2':'1'
  if(!GALLERY_VIEW_OPTIONS.some(([value])=>value===next.gallery_secondary_mode)||next.gallery_secondary_mode===next.presentation_mode){
    next.gallery_secondary_mode=GALLERY_VIEW_OPTIONS.find(([value])=>value!==next.presentation_mode)?.[0]||'carousel'
  }
  next.custom_sections=(Array.isArray(next.custom_sections)?next.custom_sections:[]).map(section=>({
    ...section,
    design:{
      layout:section.design?.layout||SECTION_DESIGNS[section.type]?.[0]?.[0]||'cards',
      columns:section.design?.columns||'2',
      image_ratio:section.design?.image_ratio||'landscape',
      density:section.design?.density||'comfortable',
    },
  }))
  return next
}
function readCookie(name){const prefix=name+'=';const item=document.cookie.split('; ').find(cookie=>cookie.startsWith(prefix));return item?decodeURIComponent(item.slice(prefix.length)):''}
function luminance(hex){const channels=hex.replace('#','').match(/.{2}/g).map(value=>parseInt(value,16)/255).map(value=>value<=.04045?value/12.92:((value+.055)/1.055)**2.4);return channels[0]*.2126+channels[1]*.7152+channels[2]*.0722}
function contrastRatio(a,b){const values=[luminance(a),luminance(b)].sort((x,y)=>y-x);return(values[0]+.05)/(values[1]+.05)}
function blendColor(from,to,amount){const a=from.match(/[0-9a-f]{2}/gi).map(value=>parseInt(value,16));const b=to.match(/[0-9a-f]{2}/gi).map(value=>parseInt(value,16));return '#'+a.map((value,index)=>Math.round(value+(b[index]-value)*amount).toString(16).padStart(2,'0')).join('')}
function accessibleColor(foreground,background,minimum=4.5){
  if(contrastRatio(foreground,background)>=minimum)return foreground
  const target=contrastRatio('#000000',background)>=contrastRatio('#ffffff',background)?'#000000':'#ffffff'
  let low=0,high=1
  for(let step=0;step<22;step++){const middle=(low+high)/2;if(contrastRatio(blendColor(foreground,target,middle),background)>=minimum)high=middle;else low=middle}
  return blendColor(foreground,target,high)
}

export function CmsLayoutManager(){
  const [activeWorkspace,setActiveWorkspace]=useState('models')
  const [settings,setSettings]=useState(DEFAULTS),[saved,setSaved]=useState(DEFAULTS),[canChange,setCanChange]=useState(false)
  const [loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('')
  const [previewOpen,setPreviewOpen]=useState(false)
  const [previewingPresetId,setPreviewingPresetId]=useState(null)
  const [isComparingPreset,setIsComparingPreset]=useState(false)
  const [showDemoContent,setShowDemoContent]=useState(false)
  const presetExperimentRef=useRef(null)
  const presetSectionRef=useRef(null)
  const postPresetMenuRef=useRef(null)
  const inlinePreviewSectionRef=useRef(null)
  const [previewMaximized,setPreviewMaximized]=useState(false)
  const [previewPosition,setPreviewPosition]=useState({x:24,y:108})
  const [previewSize,setPreviewSize]=useState({width:820,height:720})
  const previewDragRef=useRef(null)
  const previewResizeRef=useRef(null)
  const inlinePreviewIframeRef=useRef(null)
  const inlinePreviewViewportRef=useRef(null)
  const [previewDevice,setPreviewDevice]=useState('desktop')
  const [previewCanvasBackground,setPreviewCanvasBackground]=useState(DEFAULTS.dark_color_background)
  const [previewFocus,setPreviewFocus]=useState('page')
  const [previewSecondary,setPreviewSecondary]=useState(false)
  const previewMode=previewSecondary&&settings.gallery_view_count==='2'?settings.gallery_secondary_mode:settings.presentation_mode
  const columnGalleryMode=COLUMN_GALLERY_MODES.has(previewMode)?previewMode:COLUMN_GALLERY_MODES.has(settings.presentation_mode)?settings.presentation_mode:settings.gallery_view_count==='2'&&COLUMN_GALLERY_MODES.has(settings.gallery_secondary_mode)?settings.gallery_secondary_mode:null
  const hasColumnControl=Boolean(columnGalleryMode)
  const [editingTheme,setEditingTheme]=useState('dark')
  const [previewContainerSize,setPreviewContainerSize]=useState({width:0,height:0})
  const [previewDocumentHeight,setPreviewDocumentHeight]=useState(PREVIEW_DEVICES.desktop.height)
  const previewDocumentObserversRef=useRef(new Map())
  const [inlinePreviewSize,setInlinePreviewSize]=useState({width:0,height:0})
  const [hoverPreviewMounted,setHoverPreviewMounted]=useState(false)
  const [hoveredOption,setHoveredOption]=useState(null)
  const hoverCloseTimerRef=useRef(null)
  const hoverReferenceRef=useRef(null)
  const hoverPreviewIframeRef=useRef(null)
  const hoverDeliveryRef=useRef(null)
  const hoverComparisonIdRef=useRef(0)
  const [hoverComparisonPhase,setHoverComparisonPhase]=useState('loading')
  // O hover simula o viewport do dispositivo atual; a escala afeta apenas a moldura,
  // nunca o viewport CSS do site dentro do iframe.
  const hoverDevice=PREVIEW_DEVICES[previewDevice]
  const hoverModalWidth=Math.min(600,Math.max(220,window.innerWidth-32))
  const hoverPreviewScale=Math.min(1,Math.max(.2,(hoverModalWidth-24)/hoverDevice.width))
  const hoverStageWidth=hoverDevice.width*hoverPreviewScale
  const hoverStageHeight=hoverDevice.height*hoverPreviewScale
  const hoverFloating=useFloating({
    open:hoverPreviewMounted,
    onOpenChange:setHoverPreviewMounted,
    placement:'right-start',
    strategy:'fixed',
    middleware:[
      offset(12),
      flip({padding:16,fallbackPlacements:['left-start','bottom-start','top-start']}),
      shift({padding:16,crossAxis:true}),
      size({padding:16,apply({availableWidth,availableHeight,elements}){
        Object.assign(elements.floating.style,{maxWidth:`${Math.max(220,availableWidth)}px`,maxHeight:`${Math.max(180,availableHeight)}px`})
      }})
    ],
    whileElementsMounted:autoUpdate
  })
  const ignoreWorkspaceScrollRef=useRef(false)
  const selectingOptionRef=useRef(false)
  const previewViewportRef=useRef(null)
  const previewIframeRef=useRef(null)
  const previewWidth=PREVIEW_DEVICES[previewDevice].width
  const previewHeight=PREVIEW_DEVICES[previewDevice].height
  // A escala é limitada pela largura disponível; a altura permanece rolável.
  const previewScale=previewContainerSize.width>0?Math.min(1,previewContainerSize.width/previewWidth):1
  const previewStageWidth=previewWidth*previewScale
  const previewStageHeight=previewDocumentHeight*previewScale
  // Mantém o viewport lógico do dispositivo e reduz a página inteira pela largura disponível.
  const inlinePreviewScale=inlinePreviewSize.width>0?Math.min(1,inlinePreviewSize.width/previewWidth):1
  const inlinePreviewStageWidth=previewWidth*inlinePreviewScale
  const inlinePreviewStageHeight=previewHeight*inlinePreviewScale
  const startPreviewDrag=event=>{
    if(event.button!==0||event.target.closest('button'))return
    const rect=event.currentTarget.closest('.cms-layout-preview-panel').getBoundingClientRect()
    previewDragRef.current={pointerId:event.pointerId,offsetX:event.clientX-rect.left,offsetY:event.clientY-rect.top}
    event.currentTarget.setPointerCapture?.(event.pointerId)
  }
  const movePreviewDrag=event=>{
    const drag=previewDragRef.current
    if(!drag||drag.pointerId!==event.pointerId||previewMaximized)return
    const width=event.currentTarget.closest('.cms-layout-preview-panel').offsetWidth
    const height=event.currentTarget.closest('.cms-layout-preview-panel').offsetHeight
    setPreviewPosition({x:Math.max(8,Math.min(window.innerWidth-width-8,event.clientX-drag.offsetX)),y:Math.max(8,Math.min(window.innerHeight-height-8,event.clientY-drag.offsetY))})
  }
  const stopPreviewDrag=event=>{if(previewDragRef.current?.pointerId===event.pointerId)previewDragRef.current=null}
  const startPreviewResize=event=>{
    if(event.button!==0)return
    event.preventDefault()
    previewResizeRef.current={pointerId:event.pointerId,startX:event.clientX,startY:event.clientY,width:previewSize.width,height:previewSize.height}
    event.currentTarget.setPointerCapture?.(event.pointerId)
  }
  const movePreviewResize=event=>{
    const start=previewResizeRef.current
    if(!start||start.pointerId!==event.pointerId)return
    setPreviewSize({
      width:Math.max(320,Math.min(window.innerWidth-previewPosition.x-8,start.width+event.clientX-start.startX)),
      height:Math.max(360,Math.min(window.innerHeight-previewPosition.y-8,start.height+event.clientY-start.startY))
    })
  }
  const stopPreviewResize=event=>{if(previewResizeRef.current?.pointerId===event.pointerId)previewResizeRef.current=null}
  // Mantém a janela e seu puxador dentro do viewport, inclusive na abertura e após resize.
  useLayoutEffect(()=>{
    if(!previewOpen||previewMaximized)return
    const clampPreviewPosition=()=>{
      const maxWidth=Math.min(previewSize.width,window.innerWidth-16)
      const maxHeight=Math.min(previewSize.height,window.innerHeight-16)
      setPreviewPosition(current=>{
        const next={
          x:Math.max(8,Math.min(current.x,window.innerWidth-maxWidth-8)),
          y:Math.max(8,Math.min(current.y,window.innerHeight-maxHeight-8)),
        }
        return next.x===current.x&&next.y===current.y?current:next
      })
    }
    clampPreviewPosition()
    window.addEventListener('resize',clampPreviewPosition)
    return()=>window.removeEventListener('resize',clampPreviewPosition)
  },[previewOpen,previewMaximized,previewPosition.x,previewPosition.y,previewSize.width,previewSize.height])

  const observePreviewDocument=frame=>{
    if(!frame?.contentDocument||frame===inlinePreviewIframeRef.current)return
    const doc=frame.contentDocument
    const update=()=>{
      const footer=doc.querySelector('.rodape, footer')
      const shell=doc.querySelector('.site-shell')
      const footerBottom=footer
        ? Math.ceil(footer.getBoundingClientRect().bottom+(doc.defaultView?.scrollY||0))
        : 0
      const shellBottom=shell
        ? Math.ceil(shell.getBoundingClientRect().bottom+(doc.defaultView?.scrollY||0))
        : 0
      // Prefer the actual end of portfolio content. Root/body offsetHeight can
      // include min-height and leave a large empty tail after the contact section.
      const contentBottom=footerBottom||shellBottom
      const height=Math.ceil(contentBottom>0
        ? contentBottom+12
        : Math.max(doc.documentElement?.scrollHeight||0,doc.body?.scrollHeight||0,PREVIEW_DEVICES[previewDevice]?.height||0)
      )
      if(height>0){
        setPreviewDocumentHeight(current=>current===height?current:height)
      }
    }
    const previous=previewDocumentObserversRef.current.get(frame)
    previous?.resize?.disconnect()
    previous?.mutation?.disconnect()
    update()
    if(typeof ResizeObserver!=='undefined'){
      const resize=new ResizeObserver(update)
      if(doc.documentElement)resize.observe(doc.documentElement)
      if(doc.body)resize.observe(doc.body)
      const mutation=typeof MutationObserver!=='undefined'?new MutationObserver(update):null
      if(mutation&&doc.body)mutation.observe(doc.body,{childList:true,subtree:true,attributes:true,characterData:true})
      previewDocumentObserversRef.current.set(frame,{resize,mutation})
    }
  }
  const handlePreviewFrameLoad=event=>{
    if(!restorePreviewRoute(event.currentTarget))return
    observePreviewDocument(event.currentTarget)
    // Assim como a prévia inferior, a janela flutuante recebe o estado atual
    // também no load; não depende apenas de um handshake que pode ter ocorrido
    // antes de o listener do portfólio estar pronto.
    sendPreviewUpdate(event.currentTarget.contentWindow,inlinePreviewPayloadRef.current)
  }
  useEffect(()=>{setPreviewDocumentHeight(previewHeight)},[previewDevice])
  useEffect(()=>()=>{previewDocumentObserversRef.current.forEach(observers=>{observers.resize?.disconnect();observers.mutation?.disconnect()});previewDocumentObserversRef.current.clear()},[])
  useLayoutEffect(()=>{
    const element=previewViewportRef.current
    if(!element)return
    const update=()=>setPreviewContainerSize({width:element.clientWidth,height:element.clientHeight})
    update()
    if(typeof ResizeObserver==='undefined'){window.addEventListener('resize',update);return()=>window.removeEventListener('resize',update)}
    const observer=new ResizeObserver(update)
    observer.observe(element)
    return()=>observer.disconnect()
  },[previewOpen])
  useLayoutEffect(()=>{
    const element=inlinePreviewViewportRef.current
    if(!element)return
    const update=()=>setInlinePreviewSize({width:element.clientWidth,height:element.clientHeight})
    update()
    if(typeof ResizeObserver==='undefined'){window.addEventListener('resize',update);return()=>window.removeEventListener('resize',update)}
    const observer=new ResizeObserver(update)
    observer.observe(element)
    return()=>observer.disconnect()
  },[loading])
  useEffect(()=>{
    let active=true
    fetch('/api/cms/layout/',{credentials:'same-origin',headers:{Accept:'application/json'},cache:'no-store'})
      .then(async response=>{const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(response.status===403?'Sua conta não tem permissão para acessar o layout.':'Não foi possível carregar as opções de layout.');return data})
      .then(data=>{if(!active)return;const next=normalizeLayoutSettings(data.settings||{});setSettings(next);setSaved(next);setPreviewSecondary(false);setCanChange(Boolean(data.permissions?.canChange))})
      .catch(err=>{if(active)setError(err.message)}).finally(()=>{if(active)setLoading(false)})
    return()=>{active=false}
  },[])
  const hasChanges=JSON.stringify(settings)!==JSON.stringify(saved)
  const previewUrl='/?layout_preview=1&layout_preview_live=1'
  const buildHoverPreviewState=(option)=>{
    if(!option)return {settings,focus:previewFocus,previewMode,animatePreview:false}
    const nextSettings={...settings,...(option.name==='palette'?{}:{[option.name]:option.value}),...(option.patch||{})}
    const nextMode=option.name==='gallery_columns'?(columnGalleryMode||previewMode):['presentation_mode','default_gallery_view','gallery_secondary_mode'].includes(option.name)?option.value:option.name==='gallery_view_count'&&option.value==='1'?nextSettings.presentation_mode:previewMode
    const focus=['gallery_columns','presentation_mode','gallery_view_count','gallery_secondary_mode','content_width','section_spacing','heading_font'].includes(option.name)?'gallery':['hero_alignment','hero_size'].includes(option.name)?'hero':['show_bio','show_bio_image','body_font'].includes(option.name)?'bio':option.name==='show_references'?'references':option.name==='show_contact'?'contact':['navigation_mode','navigation_font'].includes(option.name)?'navigation':'page'
    return {settings:nextSettings,focus,previewMode:nextMode,previewTheme:activeWorkspace==='identity'?(editingTheme==='light'?'claro':'escuro'):nextSettings.default_theme,previewPresetId:showDemoContent?previewingPresetId:null,previewDemo:showDemoContent,animatePreview:true}
  }
  const hoverBeforeLabel=hoveredOption
    ?(FIELDS.find(field=>field.name===hoveredOption.name)?.options.find(([value])=>value===settings[hoveredOption.name])?.[1]
      ||(hoveredOption.name==='palette'?(PALETTES.find(palette=>palette.darkColors.every((value,index)=>settings[['dark_color_background','dark_color_surface','dark_color_text','dark_color_muted','dark_color_accent'][index]]===value)&&palette.lightColors.every((value,index)=>settings[['light_color_background','light_color_surface','light_color_text','light_color_muted','light_color_accent'][index]]===value))?.name||'Paleta atual'):String(settings[hoveredOption.name]??'Configuração atual')))
    :'Configuração atual'
  const sendPreviewUpdate=(target,override)=>{
    const payload=override||{settings,focus:previewFocus,previewMode,animatePreview:false}
    // O rascunho é comum aos previews; exemplos são exclusivos da visualização.
    target?.postMessage({type:'cms-layout-preview:update',...payload,revision:payload.revision??previewRevisionRef.current,previewDemo:payload.previewDemo===true},window.location.origin)
  }
  const previewingPreset=LAYOUT_PRESETS.find(preset=>preset.id===previewingPresetId)||null
  const previewRevisionRef=useRef(0)
  const inlinePreviewPayloadRef=useRef(null)
  const inlinePreviewPayload={settings,focus:previewFocus,previewMode,previewTheme:activeWorkspace==='identity'?(editingTheme==='light'?'claro':'escuro'):settings.default_theme,previewPresetId:showDemoContent?previewingPresetId:null,previewDemo:showDemoContent,animatePreview:false,snapshot:true}
  // Mantém o último payload efetivamente publicado, com revisão atribuída
  // somente após o commit do React (nunca durante uma renderização interrompida).
  const restorePreviewRoute=frame=>{
    try{
      const url=new URL(frame.contentWindow.location.href)
      if(url.protocol==='about:')return false
      if(url.origin===window.location.origin&&url.searchParams.has('layout_preview'))return true
    }catch{/* A navigated external document cannot participate in the preview protocol. */}
    frame.src=previewUrl
    return false
  }
  const handleInlinePreviewFrameLoad=event=>{
    if(restorePreviewRoute(event.currentTarget))sendPreviewUpdate(event.currentTarget.contentWindow,inlinePreviewPayloadRef.current)
  }
  const inlinePreviewTheme=inlinePreviewPayload.previewTheme||inlinePreviewPayload.settings.default_theme||'escuro'
  const inlinePreviewThemeBackground=inlinePreviewPayload.settings[`${inlinePreviewTheme==='claro'?'light':'dark'}_color_background`]||DEFAULTS.dark_color_background
  useEffect(()=>{setPreviewCanvasBackground(inlinePreviewThemeBackground)},[inlinePreviewThemeBackground,inlinePreviewTheme,previewingPresetId])
  useEffect(()=>{const receiveTheme=event=>{if(event.origin!==window.location.origin||event.data?.type!=='cms-layout-preview:theme'||event.source!==inlinePreviewIframeRef.current?.contentWindow||typeof event.data.background!=='string')return;setPreviewCanvasBackground(event.data.background)};window.addEventListener('message',receiveTheme);return()=>window.removeEventListener('message',receiveTheme)},[])
  const scrollToElement=(element)=>element?.scrollIntoView({behavior:'smooth',block:'start'})
  // Um modelo é a base do mesmo rascunho que alimenta todos os controles.
  // O conteúdo demonstrativo é uma escolha de visualização, não um segundo layout.
  const startPresetExperiment=preset=>{
    if(!presetExperimentRef.current)presetExperimentRef.current={settings,previewingPresetId,showDemoContent,previewSecondary,editingTheme}
    if(preset.id!==previewingPresetId){
      setSettings(current=>buildPresetSettings(current,preset))
      setPreviewSecondary(false)
      setEditingTheme(preset.settings.default_theme==='claro'?'light':'dark')
    }
    setPreviewingPresetId(preset.id)
    setIsComparingPreset(true)
    setShowDemoContent(true)
    setPreviewFocus('page')
    closeOptionPreview()
    setNotice('Personalize “'+preset.title+'” em qualquer aba. O exemplo acompanha as alterações; nada é publicado até salvar.')
  }
  const previewLayoutPreset=preset=>{
    startPresetExperiment(preset)
    window.requestAnimationFrame(()=>{const target=inlinePreviewSectionRef.current;if(target){const top=target.getBoundingClientRect().top+window.scrollY;window.scrollTo({top,behavior:'instant'})}})
  }
  const stepPreviewPreset=direction=>{
    const currentIndex=Math.max(0,LAYOUT_PRESETS.findIndex(preset=>preset.id===previewingPresetId))
    const nextIndex=(currentIndex+direction+LAYOUT_PRESETS.length)%LAYOUT_PRESETS.length
    startPresetExperiment(LAYOUT_PRESETS[nextIndex])
  }
  const confirmPreviewPreset=()=>{
    if(!previewingPreset)return
    // Confirmar mantém exatamente o rascunho personalizado, sem reaplicar o preset.
    presetExperimentRef.current=null
    setIsComparingPreset(false)
    setShowDemoContent(false)
    setNotice('Modelo “'+previewingPreset.title+'” confirmado com suas personalizações. Você pode alternar entre exemplo e conteúdo real; nada foi publicado ainda.')
  }
  const cancelPreviewPreset=()=>{
    const previous=presetExperimentRef.current
    if(previous){
      setSettings(previous.settings)
      setPreviewingPresetId(previous.previewingPresetId)
      setShowDemoContent(previous.showDemoContent)
      setPreviewSecondary(previous.previewSecondary)
      setEditingTheme(previous.editingTheme)
    }
    presetExperimentRef.current=null
    setIsComparingPreset(false)
    setNotice('Escolha de modelo cancelada. Suas configurações anteriores foram mantidas.')
    window.requestAnimationFrame(()=>{const target=presetSectionRef.current;if(target){const top=target.getBoundingClientRect().top+window.scrollY;window.scrollTo({top,behavior:'instant'})}})
  }
  // Os dois previews persistentes recebem exatamente o mesmo estado editado.
  // O handshake cobre carregamentos normais; reenvios curtos cobrem a corrida
  // entre a montagem do iframe, a hidratação do React e as mudanças do CMS.
  useLayoutEffect(()=>{
    const payload={...inlinePreviewPayload,revision:++previewRevisionRef.current}
    inlinePreviewPayloadRef.current=payload
    const deliver=()=>{
      const latest=inlinePreviewPayloadRef.current
      sendPreviewUpdate(previewIframeRef.current?.contentWindow,latest)
      sendPreviewUpdate(inlinePreviewIframeRef.current?.contentWindow,latest)
    }
    deliver()
    const retries=[100,300,700].map(delay=>window.setTimeout(deliver,delay))
    return()=>retries.forEach(timer=>window.clearTimeout(timer))
  },[settings,previewFocus,previewMode,previewOpen,previewingPresetId,showDemoContent,loading,activeWorkspace,editingTheme])
  useLayoutEffect(()=>{
    const ready=event=>{
      if(event.origin!==window.location.origin||event.data?.type!=='cms-layout-preview:ready')return
      if(event.source===inlinePreviewIframeRef.current?.contentWindow||event.source===previewIframeRef.current?.contentWindow)sendPreviewUpdate(event.source,inlinePreviewPayloadRef.current)
    }
    window.addEventListener('message',ready)
    return()=>window.removeEventListener('message',ready)
  },[])

  // Compare the actual draft and the proposed change inside one passive iframe.
  // Start the dwell time only after the iframe has applied the before state.
  useEffect(()=>{
    if(!hoverPreviewMounted||!hoveredOption)return
    const hoverWindow=hoverPreviewIframeRef.current?.contentWindow
    if(!hoverWindow)return
    const comparisonId=++hoverComparisonIdRef.current
    const after=buildHoverPreviewState(hoveredOption)
    const beforeMode=hoveredOption.name==='gallery_columns'?(columnGalleryMode||previewMode):hoveredOption.name==='gallery_secondary_mode'&&settings.gallery_view_count==='2'?settings.gallery_secondary_mode:previewMode
    const before={...after,settings,previewMode:beforeMode,previewTheme:activeWorkspace==='identity'?(editingTheme==='light'?'claro':'escuro'):settings.default_theme}
    const reducedMotion=window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const changed=Object.entries(after.settings).some(([name,value])=>name!=='palette'&&value!==before.settings[name])||before.previewMode!==after.previewMode
    let phase=changed?'before':'after'
    let revision=++previewRevisionRef.current
    let dwellTimer=null
    let fallbackTimer=null
    let acknowledged=false
    let cancelled=false
    setHoverComparisonPhase('loading')
    const deliver=()=>{
      if(cancelled)return
      const frame=hoverPreviewIframeRef.current
      const visibleFrame=frame?.closest('.cms-layout-hover-preview-frame')
      const scale=frame?frame.getBoundingClientRect().width/hoverDevice.width:hoverPreviewScale
      const hoverVisibleHeight=visibleFrame&&scale>0?visibleFrame.clientHeight/scale:hoverDevice.height
      sendPreviewUpdate(hoverWindow,{...(phase==='before'?before:after),snapshot:true,revision,hoverComparisonId:comparisonId,hoverComparisonPhase:phase,hoverVisibleHeight})
    }
    const switchPhase=next=>{
      if(cancelled||phase===next)return
      phase=next
      revision=++previewRevisionRef.current
      acknowledged=false
      setHoverComparisonPhase(reducedMotion?'loading':'transition')
      deliver()
    }
    const showAfter=()=>switchPhase('after')
    const receive=event=>{
      if(cancelled||event.origin!==window.location.origin||event.source!==hoverWindow)return
      if(event.data?.type==='cms-layout-preview:ready'){deliver();return}
      if(event.data?.type!=='cms-layout-preview:applied'||event.data.comparisonId!==comparisonId||event.data.phase!==phase||event.data.revision!==revision||acknowledged)return
      acknowledged=true
      if(phase==='before'){
        setHoverComparisonPhase('before')
        window.clearTimeout(fallbackTimer)
        dwellTimer=window.setTimeout(showAfter,reducedMotion?350:1100)
      }else{
        setHoverComparisonPhase('after')
        // Keep the after state for two seconds; never loop a no-op
        // or force repeated movement when reduced motion is requested.
        if(changed&&!reducedMotion)dwellTimer=window.setTimeout(()=>switchPhase('before'),2000)
      }
    }
    hoverDeliveryRef.current=deliver
    window.addEventListener('message',receive)
    const frame=window.requestAnimationFrame(deliver)
    const retries=[100,250,500,900,1500,2500,4000].map(delay=>window.setTimeout(deliver,delay))
    // If an old/slow document never acknowledges, still recover the final preview.
    fallbackTimer=window.setTimeout(showAfter,2200)
    return()=>{
      cancelled=true
      if(hoverDeliveryRef.current===deliver)hoverDeliveryRef.current=null
      window.cancelAnimationFrame(frame)
      window.clearTimeout(dwellTimer)
      window.clearTimeout(fallbackTimer)
      retries.forEach(timer=>window.clearTimeout(timer))
      window.removeEventListener('message',receive)
    }
  },[settings,previewMode,hoveredOption,hoverPreviewMounted,previewingPresetId,showDemoContent,activeWorkspace,editingTheme,previewDevice])

  const closeOptionPreview=()=>{if(hoverCloseTimerRef.current)window.clearTimeout(hoverCloseTimerRef.current);hoverCloseTimerRef.current=null;hoverReferenceRef.current=null;setHoverPreviewMounted(false);setHoveredOption(null)}
  const scheduleOptionPreviewClose=(event)=>{
    // Sempre cancela qualquer fechamento pendente antes de decidir se a
    // próxima opção mantém a prévia aberta. Sem isso, um timer antigo pode
    // desmontar o iframe depois que outra opção já começou a ser exibida.
    if(hoverCloseTimerRef.current)window.clearTimeout(hoverCloseTimerRef.current)
    hoverCloseTimerRef.current=null
    if(event?.relatedTarget?.closest?.('.cms-layout-option'))return
    // Em transições para iframes/portais, relatedTarget pode vir vazio.
    // Confirma o hover real antes de desmontar a prévia.
    hoverCloseTimerRef.current=window.setTimeout(()=>{
      hoverCloseTimerRef.current=null
      // A referência pode ficar desatualizada durante a troca rápida entre opções.
      // Mantém a prévia aberta se o ponteiro ou o foco já estiver em outra opção.
      if(hoverReferenceRef.current?.matches?.(':hover'))return
      hoverReferenceRef.current=null
      setHoverPreviewMounted(false)
      setHoveredOption(null)
    },80)
  }
  useEffect(()=>{
    if(!hoverPreviewMounted)return undefined
    const leave=event=>{
      const reference=hoverReferenceRef.current
      if(!reference)return
      const rect=reference.getBoundingClientRect()
      if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom){
        if(!event.target?.closest?.('.cms-layout-option, .cms-layout-palette, .cms-layout-color-field'))closeOptionPreview()
      }
    }
    document.addEventListener('pointermove',leave,{passive:true})
    return()=>document.removeEventListener('pointermove',leave)
  },[hoverPreviewMounted])
  const hideOptionPreview=(event)=>{
    if(hoverCloseTimerRef.current)window.clearTimeout(hoverCloseTimerRef.current)
    hoverCloseTimerRef.current=null
    const floating=document.querySelector('.cms-layout-hover-preview')
    if(event?.relatedTarget&&(event.currentTarget?.contains?.(event.relatedTarget)||floating?.contains(event.relatedTarget)))return
    hoverReferenceRef.current=null
    setHoverPreviewMounted(false)
    setHoveredOption(null)
  }
  const showOptionPreview=(name,value,label,detail,event,patch={})=>{
    if(hoverCloseTimerRef.current)window.clearTimeout(hoverCloseTimerRef.current)
    hoverCloseTimerRef.current=null
    if(event?.currentTarget){hoverReferenceRef.current=event.currentTarget;hoverFloating.refs.setReference(event.currentTarget)}
    const nextOption={name,value,label,detail,patch}
    // Pointer, mouse and keyboard focus can describe the same option.
    // Deduplicate them so the comparison does not restart mid-animation.
    setHoveredOption(current=>current?.name===name&&current.value===value&&JSON.stringify(current.patch)===JSON.stringify(patch)?current:nextOption)
    setHoverPreviewMounted(true)
  }
  const colorKey=name=>`${editingTheme}_${name}`
  const contrastMetrics=useMemo(()=>{
    const background=settings[colorKey('color_background')],surface=settings[colorKey('color_surface')]
    const text=accessibleColor(settings[colorKey('color_text')],background)
    const surfaceText=accessibleColor(settings[colorKey('color_text')],surface)
    const muted=accessibleColor(settings[colorKey('color_muted')],background)
    const surfaceMuted=accessibleColor(settings[colorKey('color_muted')],surface)
    const accent=accessibleColor(settings[colorKey('color_accent')],background)
    return [
      ['Texto principal / fundo',contrastRatio(text,background)],
      ['Texto principal / cartões',contrastRatio(surfaceText,surface)],
      ['Texto secundário / fundo',contrastRatio(muted,background)],
      ['Texto secundário / cartões',contrastRatio(surfaceMuted,surface)],
      ['Destaques / fundo',contrastRatio(accent,background)],
    ]
  },[settings,editingTheme])
  const contrast=Math.min(...contrastMetrics.map(([,ratio])=>ratio))
  const updateCustomSection=(id,patch)=>setSettings(current=>({...current,custom_sections:(current.custom_sections||[]).map(section=>section.id===id?{...section,...patch}:section)}))
  const addCustomSection=template=>{
    const id=template.type+'-'+Date.now().toString(36)
    setSettings(current=>({...current,custom_sections:[...(current.custom_sections||[]),{id,type:template.type,title:template.title,intro:template.intro,design:{layout:SECTION_DESIGNS[template.type]?.[0]?.[0]||'cards',columns:'2',image_ratio:'landscape',density:'comfortable'},items:[]}]}))
    setNotice('Seção adicionada. Abra “Conteúdo” para preencher os campos específicos e “Design” para escolher sua apresentação.')
  }
  const moveCustomSection=(id,delta)=>setSettings(current=>{const sections=[...(current.custom_sections||[])];const index=sections.findIndex(section=>section.id===id);const target=index+delta;if(index<0||target<0||target>=sections.length)return current;[sections[index],sections[target]]=[sections[target],sections[index]];return {...current,custom_sections:sections}})
  const removeCustomSection=id=>setSettings(current=>({...current,custom_sections:(current.custom_sections||[]).filter(section=>section.id!==id)}))
  const addCustomSectionItem=id=>{
    const section=(settings.custom_sections||[]).find(item=>item.id===id)
    const defaults=Object.fromEntries((SECTION_ITEM_FIELDS[section?.type]||[]).map(([key])=>[key,'']))
    const defaultTitles={exhibitions:'Nova exposição',process:'Nova etapa do processo',services:'Novo serviço',press:'Nova publicação',testimonials:'Novo depoimento','tattoo-flash':'Novo flash','tattoo-booking':'Nova etapa do agendamento','healed-work':'Novo trabalho cicatrizado','guest-spots':'Nova data / guest spot','studio-team':'Novo integrante'}
    updateCustomSection(id,{items:[...(section?.items||[]),{title:defaultTitles[section?.type]||'Novo item',description:'',url:'',image:'',...defaults}]})
  }
  const updateCustomSectionItem=(sectionId,index,patch)=>setSettings(current=>({...current,custom_sections:(current.custom_sections||[]).map(section=>section.id===sectionId?{...section,items:section.items.map((item,itemIndex)=>itemIndex===index?{...item,...patch}:item)}:section)}))
  const removeCustomSectionItem=(sectionId,index)=>setSettings(current=>({...current,custom_sections:(current.custom_sections||[]).map(section=>section.id===sectionId?{...section,items:section.items.filter((_,itemIndex)=>itemIndex!==index)}:section)}))
  const change=(name,value)=>{
    const key=COLOR_FIELDS.some(([field])=>field===name)?colorKey(name):name
    setSettings(current=>{
      const next={...current,[key]:value}
      if(next.gallery_secondary_mode===next.presentation_mode)next.gallery_secondary_mode=GALLERY_VIEW_OPTIONS.find(([mode])=>mode!==next.presentation_mode)?.[0]||'carousel'
      if(name==='presentation_mode'&&['lista','grade'].includes(value))next.default_gallery_view=value
      // A visibility control can restore a built-in section previously omitted by an old preset.
      if(value===true&&next.page_schema?.pages?.length){
        const type=({show_bio:'about',show_bio_image:'about',show_references:'references',show_contact:'contact'})[name]
        if(type){
          const home=next.page_schema.pages.find(page=>page.slug==='inicio')||next.page_schema.pages[0]
          if(!home.sections.some(section=>section.type===type)){
            const ids=new Set(home.sections.map(section=>section.id))
            let id=({about:'sobre',references:'referencias',contact:'contato'})[type]
            while(ids.has(id))id+='-1'
            const sections=[...home.sections]
            const section={id,type,settings:{}}
            const galleryIndex=sections.findIndex(item=>item.type==='gallery')
            if(type==='about'&&galleryIndex>=0)sections.splice(galleryIndex,0,section)
            else sections.push(section)
            next.page_schema={...next.page_schema,pages:next.page_schema.pages.map(page=>page.id===home.id?{...page,sections}:page)}
          }
        }
      }
      return next
    })
    if(name==='gallery_columns')setPreviewSecondary(columnGalleryMode===settings.gallery_secondary_mode&&columnGalleryMode!==settings.presentation_mode)
    else if(['gallery_secondary_mode','presentation_mode','gallery_view_count'].includes(name))setPreviewSecondary(name==='gallery_secondary_mode')
    setPreviewFocus(['gallery_columns','presentation_mode','gallery_view_count','gallery_secondary_mode','content_width','section_spacing'].includes(name)?'gallery':['hero_alignment','hero_size'].includes(name)?'hero':['show_bio','show_bio_image'].includes(name)?'bio':name==='show_references'?'references':name==='show_contact'?'contact':name==='navigation_mode'?'navigation':'page')
    closeOptionPreview()
    setError('');setNotice('')
  }
  const paletteIsActive=palette=>{
    const keys=['color_background','color_surface','color_text','color_muted','color_accent']
    return palette.darkColors.every((value,index)=>settings[`dark_${keys[index]}`]===value)
      && palette.lightColors.every((value,index)=>settings[`light_${keys[index]}`]===value)
  }
  const paletteSettingsPatch=palette=>{
    const keys=['color_background','color_surface','color_text','color_muted','color_accent']
    return Object.fromEntries([
      ...palette.darkColors.map((value,index)=>['dark_'+keys[index],value]),
      ...palette.lightColors.map((value,index)=>['light_'+keys[index],value]),
    ])
  }
  const previewPalette=(palette,event)=>showOptionPreview('palette',palette.name,palette.name,'Prévia das duas variações desta paleta',event,paletteSettingsPatch(palette))
  const applyPalette=palette=>{
    closeOptionPreview()
    setSettings(current=>({...current,...paletteSettingsPatch(palette)}))
    setPreviewFocus('page')
    setError('');setNotice('')
  }
  const save=async event=>{
    event.preventDefault();setSaving(true);setError('');setNotice('')
    try{
      const response=await fetch('/api/cms/layout/',{method:'PATCH',credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json','Content-Type':'application/json','X-CSRFToken':readCookie('csrftoken')},body:JSON.stringify(settings)})
      const data=await response.json().catch(()=>({}))
      if(!response.ok)throw new Error(data.error==='layout_edit_permission_required'?'Sua conta não tem permissão para alterar o layout.':'Não foi possível salvar. Tente novamente.')
      const next=normalizeLayoutSettings(data.settings||{});setSettings(next);setSaved(next);setPreviewSecondary(false);presetExperimentRef.current=null;setIsComparingPreset(false);setShowDemoContent(false);setNotice('Personalização salva. As configurações foram aplicadas ao portfólio.')
    }catch(err){setError(err.message||'Não foi possível salvar.')}finally{setSaving(false)}
  }
  const discard=()=>{setSettings(saved);setPreviewSecondary(false);setPreviewingPresetId(null);setShowDemoContent(false);setIsComparingPreset(false);presetExperimentRef.current=null;setError('');setNotice('Alterações descartadas.')}
  const reset=()=>{setSettings(current=>({...DEFAULTS,custom_sections:current.custom_sections,page_schema:current.page_schema}));setPreviewSecondary(false);setError('');setNotice('')}
  if(loading)return <div className="cms-loading">Carregando opções de layout…</div>
  return <section className="cms-layout-page">
    <header className="cms-library-heading"><div><p className="cms-eyebrow">APARÊNCIA DO PORTFÓLIO</p><h1>Layout<span>.</span></h1><p>Personalize a composição e as cores vendo o resultado antes de salvar.</p></div>
      <div className="cms-layout-heading-actions"><button type="button" className="cms-secondary-link cms-layout-preview-toggle" onClick={()=>setPreviewOpen(value=>!value)}>{previewOpen?'Ocultar janela flutuante':'◉ Abrir janela flutuante'}</button><a className="cms-secondary-link" href="/" target="_blank" rel="noreferrer">Site publicado ↗</a></div>
    </header>
    <div className="cms-layout-intro"><span className="cms-layout-intro-mark" aria-hidden="true">✳</span><div><strong>Experimente sem medo</strong><p>As mudanças aparecem na prévia e ficam apenas neste editor até você salvar. Testar combinações não altera o site publicado.</p></div></div>
    <div className={"cms-layout-workspace"+(hoverPreviewMounted&&hoveredOption?" has-hover-preview":"")}>
      <form className="cms-layout-form" onSubmit={save}>
        <nav className="cms-layout-workspace-nav" aria-label="Seções de aparência">
          {[
            ['models','Modelos','Escolha o ponto de partida'],
            ['identity','Identidade','Cores e tipografia'],
            ['composition','Composição','Estrutura e espaçamento'],
            ['experience','Experiência','Navegação e galerias'],
            ['content','Conteúdo','Elementos exibidos'],
          ].map(([id,label,description])=><button key={id} type="button" className={activeWorkspace===id?'active':''} aria-current={activeWorkspace===id?'page':undefined} onClick={()=>{setActiveWorkspace(id);closeOptionPreview()}}><strong>{label}</strong><small>{description}</small></button>)}
        </nav>
        <div className="cms-save-state" role="status" aria-live="polite"><span className="cms-save-state-dot"/>{hasChanges?'Alterações ainda não salvas':'Tudo salvo'}</div>
        {previewingPreset&&<p className="cms-layout-help" role="status">Modelo base: <strong>{previewingPreset.title}</strong> · {showDemoContent?'Conteúdo de exemplo':'Seu conteúdo real'}. As alterações continuam ativas ao trocar de aba.</p>}
        {activeWorkspace === 'models' && <section className="cms-layout-presets" ref={presetSectionRef}>
          <div className="cms-layout-section-heading"><div><p className="cms-eyebrow">PONTO DE PARTIDA</p><h2>Modelos de portfólio</h2></div><span className="cms-layout-preset-count">{LAYOUT_PRESETS.length} modelos · {GALLERY_VIEW_OPTIONS.length} formas de galeria · 6 navegações</span></div>
          <p className="cms-layout-help">Cada modelo parte de uma direção artística própria: composição, tipografia, ritmo, galeria e navegação. Escolha o ponto de partida e personalize o restante. Nada é publicado até salvar.</p>
          <div className="cms-layout-preset-grid">
            {LAYOUT_PRESETS.map(preset=><article className="cms-layout-preset-card" key={preset.id}>
              <div className={'cms-layout-preset-art preset-'+preset.id+' mode-'+preset.settings.presentation_mode+' nav-'+preset.settings.navigation_mode} aria-hidden="true">
                <div className="cms-layout-preset-mock-nav"><i/><i/><i/><i/></div>
                <div className="cms-layout-preset-mock-hero"><small>{preset.kind.split('·')[0].trim()}</small><b>{preset.title}</b><i/></div>
                <div className="cms-layout-preset-mock-content"><div className="cms-layout-preset-mock-image"/><div className="cms-layout-preset-mock-copy"><i/><i/><i/></div><div className="cms-layout-preset-mock-sections">{preset.sections.slice(0,4).map(type=><i key={type}>{SECTION_TEMPLATES.find(item=>item.type===type)?.label}</i>)}</div></div>
              </div>
              <div className="cms-layout-preset-copy"><small>{preset.kind}</small><strong>{preset.title}</strong><p>{preset.description}</p><div className="cms-layout-preset-tags"><span>{({editorial:'Editorial',carousel:'Carrossel',immersive:'Imersivo',masonry:'Mosaico',filmstrip:'Película',timeline:'Linha do tempo',stack:'Camadas',spotlight:'Destaque',brutalist:'Brutalista',museum:'Museu',cinematic:'Cinemático',swiss:'Grid suíço','tattoo-book':'Flashbook'})[preset.settings.presentation_mode]}</span><span>{({curtain:'Cortina',dropdown:'Dropdown',sidebar:'Lateral',rail:'Trilho',dock:'Dock',index:'Índice'})[preset.settings.navigation_mode]}</span></div></div>
              <button type="button" className="cms-layout-preset-apply" aria-pressed={previewingPresetId===preset.id} onClick={()=>previewLayoutPreset(preset)} disabled={!canChange||saving}>Visualizar modelo <span>→</span></button>
            </article>)}
          </div>
        </section>}
        {activeWorkspace === 'identity' && <section className="cms-layout-color-panel">
          <div className="cms-layout-section-heading"><div><p className="cms-eyebrow">IDENTIDADE VISUAL</p><h2>Cores do portfólio</h2></div><span className="cms-layout-color-chip" style={{background:settings[colorKey('color_accent')]}}/></div>
          <p className="cms-layout-help">Cada tema tem sua própria identidade. Alterar o claro não modifica o escuro, e vice-versa.</p>
          <div className="cms-layout-theme-tabs" role="group" aria-label="Tema que está sendo editado"><button type="button" className={editingTheme==='dark'?'active':''} aria-pressed={editingTheme==='dark'} onClick={()=>setEditingTheme('dark')}>Tema escuro</button><button type="button" className={editingTheme==='light'?'active':''} aria-pressed={editingTheme==='light'} onClick={()=>setEditingTheme('light')}>Tema claro</button></div>
          <p className="cms-layout-active-theme">Editando as cores do tema {editingTheme==='dark'?'escuro':'claro'}.</p>
          <div className="cms-layout-palettes">{PALETTES.map(palette=><button type="button" className={'cms-layout-palette'+(paletteIsActive(palette)?' selected':'')} key={palette.name} onPointerEnter={event=>previewPalette(palette,event)} onMouseEnter={event=>previewPalette(palette,event)} onFocus={event=>previewPalette(palette,event)} onClick={()=>applyPalette(palette)} aria-pressed={paletteIsActive(palette)} aria-label={'Aplicar paleta '+palette.name}><span className="cms-layout-palette-swatches">{(editingTheme==='dark'?palette.darkColors:palette.lightColors).map(color=><i key={color} style={{background:color}}/>)}</span><strong>{palette.name}</strong></button>)}</div>
          <div className="cms-layout-colors">{COLOR_FIELDS.map(([name,label,detail])=><label className="cms-layout-color-field" key={name} onPointerEnter={event=>showOptionPreview(colorKey(name),settings[colorKey(name)],label,detail,event)} onMouseEnter={event=>showOptionPreview(colorKey(name),settings[colorKey(name)],label,detail,event)} onFocus={event=>showOptionPreview(colorKey(name),settings[colorKey(name)],label,detail,event)}><span><strong>{label}</strong><small>{detail}</small></span><span className="cms-layout-color-input"><input type="color" value={settings[colorKey(name)]} onChange={event=>change(name,event.target.value)} disabled={!canChange||saving} aria-label={label+' — tema '+(editingTheme==='dark'?'escuro':'claro')}/><code>{settings[colorKey(name)].toUpperCase()}</code></span></label>)}</div>
          <div className={'cms-layout-contrast '+(contrast>=4.5?'good':'warning')} role="status"><span>{contrast>=4.5?'✓':'!'}</span><div><strong>{contrast>=4.5?'Contraste automático ativo':'Verifique a combinação de cores'}</strong><small>{'Menor contraste após o ajuste automático: '+contrast.toFixed(2)+':1. Texto principal, secundário e destaques são corrigidos separadamente para cada superfície.'}</small></div></div>
        </section>}
        <div className="cms-layout-fields">{FIELD_GROUPS.filter(group => activeWorkspace === 'identity' ? group.id === 'typography' : group.id === activeWorkspace).map(group=><details open className="cms-layout-field-group" key={group.id}><summary className="cms-layout-group-heading"><div><p className="cms-eyebrow">PERSONALIZAÇÃO</p><h2>{group.title}</h2><p>{group.description}</p></div></summary><div className="cms-layout-group-fields">{FIELDS.filter(field=>field.group===group.id && (field.name!=='gallery_secondary_mode'||settings.gallery_view_count==='2') && (field.name!=='gallery_columns'||hasColumnControl)).map(field=><fieldset className="cms-layout-field" key={field.name} disabled={!canChange||saving}><legend>{field.title}</legend><p>{field.description}{field.name==='gallery_columns'&&columnGalleryMode!==settings.presentation_mode&&' A prévia mostrará a experiência alternativa.'}</p><div className="cms-layout-options">{field.options.filter(([value])=>field.name!=='gallery_secondary_mode'||value!==settings.presentation_mode).map(([value,label,detail])=><label className={'cms-layout-option'+(settings[field.name]===value?' selected':'')} key={value} onPointerEnter={event=>showOptionPreview(field.name,value,label,detail,event)} onPointerDown={()=>{selectingOptionRef.current=true;closeOptionPreview()}} onPointerUp={()=>{selectingOptionRef.current=false}} onPointerCancel={()=>{selectingOptionRef.current=false}} onFocus={event=>{if(!selectingOptionRef.current){ignoreWorkspaceScrollRef.current=true;window.requestAnimationFrame(()=>{ignoreWorkspaceScrollRef.current=false});showOptionPreview(field.name,value,label,detail,event)}}} onPointerLeave={event=>{selectingOptionRef.current=false;scheduleOptionPreviewClose(event)}}><input type="radio" name={field.name} value={value} checked={settings[field.name]===value} onClick={()=>{if(settings[field.name]!==value)change(field.name,value);else closeOptionPreview()}} onChange={()=>{if(settings[field.name]!==value)change(field.name,value)}}/><span className="cms-layout-option-copy"><strong>{label}</strong><small>{detail}</small></span><span className="cms-layout-option-check" aria-hidden="true">✓</span></label>)}</div></fieldset>)}</div></details>)}
        </div>
        {error&&<div className="cms-editor-message error" role="alert">{error}</div>}{notice&&<div className="cms-editor-message success" role="status">{notice}</div>}
        <div className="cms-editor-actions"><span>{canChange?'Salvar aplica as escolhas ao portfólio público.':'Você tem acesso de leitura às opções de layout.'}</span><div className="cms-editor-save-actions"><button className="cms-editor-cancel" type="button" onClick={discard} disabled={!hasChanges||saving}>Descartar</button><button className="cms-editor-cancel" type="button" onClick={reset} disabled={!canChange||saving||!hasChanges}>Restaurar padrão</button><button className="cms-primary-button" type="submit" disabled={!canChange||saving||!hasChanges}>{saving?'Salvando…':'Salvar personalização'} <span>↗</span></button></div></div>
      </form>
      {hoverPreviewMounted&&hoveredOption&&createPortal(
        <aside ref={hoverFloating.refs.setFloating}
          className="cms-layout-hover-preview cms-layout-hover-preview-floating"
          aria-label="Prévia temporária da opção"
          data-device={hoverDevice.label.toLowerCase()}
          data-comparison-phase={hoverComparisonPhase}
          style={{...hoverFloating.floatingStyles,width:`min(600px, calc(100vw - 32px))`,boxSizing:'border-box',zIndex:2147483000,pointerEvents:'none'}}>
          <header className="cms-layout-hover-preview-heading">
            <div><p className="cms-eyebrow">PRÉVIA DA ALTERAÇÃO · {hoverDevice.label.toUpperCase()}</p><strong>{hoveredOption.label}</strong><small>{hoveredOption.detail}</small></div>
            <button type="button" aria-label="Fechar prévia temporária" onClick={closeOptionPreview}>×</button>
          </header>
          <div className="cms-hover-comparison" aria-label="Comparação antes e depois">
            <span className={hoverComparisonPhase==='before'?'is-active':''}><b>Antes</b><small>{hoverBeforeLabel}</small></span>
            <span aria-hidden="true" className="cms-hover-comparison-arrow">→</span>
            <span className={hoverComparisonPhase==='after'?'is-active':''}><b>Depois</b><small>{hoveredOption.label}</small></span>
          </div>
          <div className="cms-layout-hover-preview-frame" style={{height:Math.min(640,hoverStageHeight),maxHeight:'calc(100vh - 155px)'}}>
            <div className="cms-layout-hover-preview-stage" style={{width:hoverStageWidth,height:hoverStageHeight}}>
              <iframe ref={hoverPreviewIframeRef} title={`Prévia interativa do portfólio em ${hoverDevice.label}`} src="/?layout_preview=1&layout_preview_compact=1" onLoad={()=>hoverDeliveryRef.current?.()} loading="eager" scrolling="auto" tabIndex={-1} style={{width:hoverDevice.width,height:hoverDevice.height,display:'block',border:0,transform:`scale(${hoverPreviewScale})`,transformOrigin:'top left',pointerEvents:'none'}}/>
            </div>
          </div>
          <p className="cms-layout-preview-caption">Viewport real de {hoverDevice.width}px · escala visual {Math.round(hoverPreviewScale*100)}%. Esta prévia é apenas visual; use o iframe completo abaixo para interagir.</p>
        </aside>,
        document.body
      )}
      {previewOpen&&<aside className={'cms-layout-preview-panel floating'+(previewMaximized?' maximized':'')} aria-label="Janela flutuante de prévia" style={previewMaximized?undefined:{left:previewPosition.x,top:previewPosition.y,width:previewSize.width,height:previewSize.height}}><div className="cms-layout-preview-heading" onPointerDown={startPreviewDrag} onPointerMove={movePreviewDrag} onPointerUp={stopPreviewDrag} onPointerCancel={stopPreviewDrag}><div><p className="cms-eyebrow">PRÉVIA AO VIVO</p><strong>Seu portfólio</strong><small className="cms-layout-preview-drag-hint">Arraste para mover</small></div><div className="cms-layout-preview-window-actions"><span>Não publicado</span><button className="cms-preview-window-button" type="button" aria-label={previewMaximized?'Restaurar janela':'Maximizar janela'} title={previewMaximized?'Restaurar':'Maximizar'} onClick={()=>setPreviewMaximized(value=>!value)}><svg viewBox="0 0 20 20" aria-hidden="true">{previewMaximized?<path d="M7 3v2H5v10h10v-2h2v4H3V3h4zm3 0h7v7h-2V6.4l-6.3 6.3-1.4-1.4L13.6 5H10V3z"/>:<path d="M3 3h14v14H3V3zm2 2v10h10V5H5z"/>}</svg></button><button className="cms-preview-window-button close" type="button" aria-label="Fechar janela flutuante" title="Fechar" onClick={()=>setPreviewOpen(false)}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15"/></svg></button></div></div><div className="cms-layout-preview-devices" role="group" aria-label="Tamanho da prévia">{Object.entries(PREVIEW_DEVICES).map(([key,device])=><button key={key} type="button" className={previewDevice===key?'active':''} aria-pressed={previewDevice===key} onClick={()=>setPreviewDevice(key)}>{device.label}</button>)}</div><div className="cms-layout-preview-frame cms-layout-preview-frame-scaled" ref={previewViewportRef} data-device={previewDevice} data-preview-scale={previewScale.toFixed(3)}><div className="cms-layout-preview-stage cms-layout-preview-stage-scaled" style={{width:previewStageWidth,height:previewStageHeight}}><iframe key={(previewingPresetId||'draft')+(showDemoContent?'-demo':'-real')} ref={previewIframeRef} title={`Prévia flutuante em ${PREVIEW_DEVICES[previewDevice].label}`} src={previewUrl} onLoad={handlePreviewFrameLoad} loading="eager" scrolling="no" style={{width:previewWidth,height:previewDocumentHeight,transform:`scale(${previewScale})`,transformOrigin:'top left'}}/></div></div><p className="cms-layout-preview-caption">A página é reduzida para caber inteira na largura do modal. Role verticalmente para percorrer o conteúdo; nada será publicado até salvar.</p>{!previewMaximized&&<button className="cms-preview-resize-handle" type="button" aria-label="Redimensionar janela de prévia" title="Arraste para redimensionar" onPointerDown={startPreviewResize} onPointerMove={movePreviewResize} onPointerUp={stopPreviewResize} onPointerCancel={stopPreviewResize}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 15 15 5M10 15l5-5"/></svg></button>}</aside>}
    </div>
    <section className={'cms-layout-inline-preview'+(previewingPreset?' is-preset-preview':'')} ref={inlinePreviewSectionRef} aria-label="Prévia completa do portfólio">
      <div className="cms-layout-preview-heading"><div><p className="cms-eyebrow">{showDemoContent?'EDITANDO MODELO COM EXEMPLOS':'VISUALIZAÇÃO COMPLETA'}</p><strong>{previewingPreset?previewingPreset.title:'Portfólio em tamanho real'}</strong></div><span>Prévia privada</span></div>
      {isComparingPreset&&previewingPreset&&<div className="cms-layout-preset-preview-controls" aria-label="Navegar pelos modelos de portfólio">
        <div className="cms-layout-preset-preview-nav"><button type="button" onClick={()=>stepPreviewPreset(-1)} aria-label="Modelo anterior">←</button><span>{LAYOUT_PRESETS.findIndex(preset=>preset.id===previewingPreset.id)+1} de {LAYOUT_PRESETS.length}</span><button type="button" onClick={()=>stepPreviewPreset(1)} aria-label="Próximo modelo">→</button></div>
        <div className="cms-layout-preset-preview-actions"><button type="button" className="cms-editor-cancel" onClick={cancelPreviewPreset}>Voltar sem escolher</button><button type="button" className="cms-primary-button" onClick={confirmPreviewPreset}>Confirmar este layout <span>✓</span></button></div>
      </div>}
      {previewingPreset&&<div className="cms-layout-preview-devices" role="group" aria-label="Conteúdo da prévia"><button type="button" aria-pressed={showDemoContent} className={showDemoContent?'active':''} onClick={()=>setShowDemoContent(true)}>Conteúdo de exemplo</button><button type="button" aria-pressed={!showDemoContent} className={!showDemoContent?'active':''} onClick={()=>setShowDemoContent(false)}>Meu conteúdo</button></div>}
      <div className="cms-layout-preview-devices" role="group" aria-label="Dispositivo da prévia completa">{Object.entries(PREVIEW_DEVICES).map(([key,device])=><button key={key} type="button" className={previewDevice===key?'active':''} aria-pressed={previewDevice===key} onClick={()=>setPreviewDevice(key)}>{device.label}</button>)}</div>
      <div className="cms-layout-preview-frame cms-layout-preview-frame-inline cms-layout-preview-frame-scaled" ref={inlinePreviewViewportRef} data-device={previewDevice} data-preview-scale={inlinePreviewScale.toFixed(3)} style={{height:inlinePreviewStageHeight,background:previewCanvasBackground}}><div className="cms-layout-preview-stage cms-layout-preview-stage-inline cms-layout-preview-stage-scaled" style={{width:inlinePreviewStageWidth,height:inlinePreviewStageHeight,background:previewCanvasBackground,marginInline:"auto"}}><iframe key={(previewingPresetId||'draft')+(showDemoContent?'-demo':'-real')} ref={inlinePreviewIframeRef} title={`Prévia completa do portfólio em ${PREVIEW_DEVICES[previewDevice].label}`} src={previewUrl} onLoad={handleInlinePreviewFrameLoad} loading="eager" scrolling="yes" style={{width:previewWidth,height:previewHeight,transform:`scale(${inlinePreviewScale})`,transformOrigin:'top left'}}/></div></div>
      <p className="cms-layout-preview-caption">Largura ajustada automaticamente ({Math.round(inlinePreviewScale*100)}%). Role para cima e para baixo para percorrer todo o portfólio.</p>
    </section>
    
  </section>
}
