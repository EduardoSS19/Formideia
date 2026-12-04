export const GALLERY_VIEW_OPTIONS = [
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
export const COLUMN_GALLERY_MODES=new Set(['grade','masonry','brutalist'])
export const FIELDS = [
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

export const VISUAL_SECTION_TYPES={hero:'Apresentação',about:'Biografia',gallery:'Galeria',references:'Referências',contact:'Contato','rich-text':'Texto editorial',image:'Imagem','featured-work':'Obra em destaque','tattoo-flash':'Coleção de flashes',custom:'Seção adicional'}
export const LOCAL_FIELDS=[
 {name:'width',title:'Largura desta seção',options:[['','Herdar do portfólio'],['narrow','Enxuta'],['standard','Equilibrada'],['wide','Ampla']]},
 {name:'align',title:'Alinhamento desta seção',options:[['','Herdar do portfólio'],['left','Esquerda'],['center','Centro'],['right','Direita']]},
 {name:'spacing',title:'Espaçamento desta seção',options:[['','Herdar do portfólio'],['compact','Compacto'],['comfortable','Confortável'],['spacious','Generoso']]},
]
export const TYPE_FIELDS={
 about:[{name:'layout',title:'Disposição da biografia',options:[['','Padrão'],['image-left','Imagem à esquerda'],['image-right','Imagem à direita'],['stacked','Imagem acima']]}],
 references:[{name:'layout',title:'Design das referências',options:[['','Padrão'],['list','Lista'],['cards','Cartões'],['timeline','Linha do tempo']]}],
 contact:[{name:'layout',title:'Design do contato',options:[['','Padrão'],['stacked','Centralizado'],['split','Título e formulário lado a lado']]}],
 image:[{name:'ratio',title:'Formato da imagem',options:[['landscape','Horizontal'],['portrait','Vertical'],['square','Quadrado']]}],
 'tattoo-flash':[{name:'layout',title:'Design da coleção',options:[['','Padrão'],['cards','Cartões'],['list','Lista']]}],
 custom:[{name:'layout',title:'Design da coleção',options:[['','Padrão'],['cards','Cartões'],['list','Lista']]}],
}
export const GLOBAL_FIELDS_BY_SECTION={
 hero:['hero_alignment','hero_size','heading_font'],
 about:['show_bio_image','show_bio','body_font'],
 gallery:['presentation_mode','gallery_view_count','gallery_secondary_mode','gallery_columns','section_spacing'],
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
 'healed-work':[['gallery','Galeria de resultados'],['before-after','Comparação visual'],['cards','Cartões']],
 'guest-spots':[['agenda','Agenda'],['cards','Cartões']],
 'studio-team':[['team-grid','Grade da equipe'],['list','Lista da equipe']],
}


