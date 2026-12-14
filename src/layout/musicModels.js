// Editorial starting points, not biographies or recordings of real musicians.
export const MUSIC_MODELS=[
  {
    id:'drummer-live',
    title:'Pulso / baterista em cena',
    kind:'Baterista · shows · gravações · músico freelancer',
    family:'creative',
    description:'Palco escuro, luz âmbar e registros de performance; abre caminho para vídeos reais, repertório e contato profissional.',
    profile:['Artista de exemplo','Bateria · palco · estúdio'],
    settings:{
      show_bio:true,show_bio_image:false,show_contact:true,show_references:false,
      content_width:'wide',hero_alignment:'left',hero_size:'large',section_spacing:'comfortable',
      gallery_columns:'2',presentation_mode:'cinematic',gallery_view_count:'1',
      navigation_mode:'dock',default_theme:'escuro',heading_font:'archivo-black',
      body_font:'dm-sans',navigation_font:'ibm-plex-mono',artwork_fit:'cover',
      dark_color_background:'#101014',dark_color_surface:'#241c1b',
      dark_color_text:'#fff3e5',dark_color_muted:'#c5b2a8',dark_color_accent:'#ffb366',
      light_color_background:'#f5eee5',light_color_surface:'#fffaf4',
      light_color_text:'#251c19',light_color_muted:'#665852',light_color_accent:'#91471d',
    },
  },
  {
    id:'musician-session',
    title:'Sessão / músico freelancer',
    kind:'Músico de apoio · estúdio · turnês · portfólio profissional',
    family:'professional',
    description:'Ficha editorial de serviços e trabalhos, com navegação direta para repertório, experiência e contratação.',
    profile:['Músico de exemplo','Sessões · turnês · colaborações'],
    settings:{
      show_bio:true,show_bio_image:false,show_contact:true,show_references:false,
      content_width:'wide',hero_alignment:'left',hero_size:'compact',section_spacing:'comfortable',
      gallery_columns:'2',presentation_mode:'contact-sheet',gallery_view_count:'1',
      navigation_mode:'rail',default_theme:'claro',heading_font:'space-grotesk',
      body_font:'dm-sans',navigation_font:'ibm-plex-mono',artwork_fit:'contain',
      dark_color_background:'#14242a',dark_color_surface:'#20353a',
      dark_color_text:'#ecf5ef',dark_color_muted:'#b4cbc6',dark_color_accent:'#bddebe',
      light_color_background:'#eeeae0',light_color_surface:'#faf7ef',
      light_color_text:'#192d2c',light_color_muted:'#52625d',light_color_accent:'#266752',
    },
  },
]

const art=(id,index)=>{
  const palette=id==='drummer-live'
    ?{background:'#171116',line:'#f6a965',subtle:'#633d37',disc:'#c4744a'}
    :{background:'#162c2b',line:'#bbd8bf',subtle:'#507069',disc:'#d6bc8e'}
  const x=320+(index%3)*250
  const cymbal=index%2
    ?`<ellipse cx="${x+258}" cy="222" rx="147" ry="21" fill="${palette.disc}" stroke="${palette.line}" stroke-width="5"/><path d="M${x+258} 232v320" stroke="${palette.subtle}" stroke-width="8"/>`
    :`<ellipse cx="${x-185}" cy="198" rx="160" ry="25" fill="${palette.disc}" stroke="${palette.line}" stroke-width="5"/><path d="M${x-185} 218v330" stroke="${palette.subtle}" stroke-width="8"/>`
  const kit=`<circle cx="${x}" cy="420" r="190" fill="${palette.subtle}" stroke="${palette.line}" stroke-width="12"/><circle cx="${x}" cy="420" r="134" fill="${palette.background}" stroke="${palette.line}" stroke-width="3"/><circle cx="${x}" cy="420" r="40" fill="${palette.disc}"/><circle cx="${x+227}" cy="498" r="82" fill="${palette.background}" stroke="${palette.line}" stroke-width="8"/>${cymbal}`
  const signal=Array.from({length:22},(_,i)=>`<path d="M${42+i*52} 696v-${16+(i*17+index*37)%85}" stroke="${palette.line}" stroke-width="5" opacity=".62"/>`).join('')
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 760"><rect width="1200" height="760" fill="${palette.background}"/><path d="M0 40h1200M0 145h1200M0 620h1200" stroke="${palette.subtle}" stroke-width="2"/><circle cx="${x}" cy="420" r="302" fill="none" stroke="${palette.subtle}" stroke-width="2"/>${kit}${signal}<text x="44" y="82" fill="${palette.line}" font-family="sans-serif" font-size="22" letter-spacing="8">DEMONSTRAÇÃO · ${String(index+1).padStart(2,'0')}</text></svg>`
  return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg)
}

export function musicDemo(id,base){
  const live=id==='drummer-live'
  const name=live?'Baterista de exemplo':'Músico de exemplo'
  // Public preview variants supplied for this model; the original ZIP stays outside the site.
  const liveImages=['scene-01','scene-02','scene-03','session-01','session-02','session-03']
  const works=live?[
    ['Em apresentação','Fotografia cedida para a prévia. Acrescente data, local e créditos confirmados.'],
    ['Luz e ritmo','Seleção visual demonstrativa; inclua o contexto da apresentação.'],
    ['Na bateria','Espaço para legenda, créditos e repertório autorizados.'],
    ['Retrato com instrumento','Fotografia cedida para a prévia. Identifique o ensaio antes de publicar.'],
    ['Na sessão','Adicione informações verificadas sobre o projeto e a equipe.'],
    ['Outra cena','Apresente contexto e autoria da imagem com os créditos corretos.'],
  ]:[
    ['Sessão de estúdio','Apresente aqui gravações autorizadas e seus créditos.'],
    ['Repertório para show','Mostre estilos atendidos e projetos com permissão.'],
    ['Arranjos e colaboração','Registre o papel desempenhado em cada projeto.'],
    ['Processo de gravação','Inclua fotos autorizadas da produção.'],
    ['Equipamentos','Espaço para apresentar instrumentos e recursos.'],
    ['Bastidores','Mostre projetos e parceiros com permissão.'],
  ]
  const categories=[0,1].map(group=>({
    chave:'trabalhos-de-exemplo-'+group,titulo:live?(group?'Bastidores · exemplos':'Em cena · exemplos'):(group?'Processo · exemplos':'Trabalhos · exemplos'),
    obras:works.slice(group*3,group*3+3).map(([titulo,descricao],index)=>({titulo,descricao,imagem:live?'/music-demo/'+liveImages[index+group*3]+'.jpg':art(id,index+group*3),detalhe:live?'Fotografia cedida para prévia · texto e créditos a confirmar':'Conteúdo demonstrativo · substitua pelo seu material'})),
  }))
  const services=live?[
    {title:'Shows e turnês',description:'Exemplo de serviço: informe repertório, formato e disponibilidade reais.'},
    {title:'Gravações',description:'Exemplo de serviço: descreva equipamento, condições e créditos autorizados.'},
    {title:'Aulas e workshops',description:'Inclua apenas se fizer parte da sua atuação.'},
  ]:[
    {title:'Gravação em estúdio',description:'Descreva o formato de trabalho e os estilos que você atende.'},
    {title:'Músico de apoio',description:'Explique preparação, ensaios e deslocamento sob consulta.'},
    {title:'Arranjos e direção musical',description:'Inclua esta modalidade somente se for oferecida.'},
  ]
  return {
    ...base,
    categorias:categories,referencias:[],redes:[],frames:[],
    sobre:{...base.sobre,nome:name,frase:live?'Bateria ao vivo · gravações · colaborações':'Palco · estúdio · projetos em conjunto',
      bio:'Portfólio demonstrativo para músicos. Substitua esta apresentação por trajetória, repertório e créditos reais.',foto:'',email:'contato@example.test',instagram:'',formulario:''},
    sectionExamples:{...base.sectionExamples,
      'service-list':services,
      credentials:[{title:'Experiência profissional',period:'Sua trajetória',description:'Inclua apenas trabalhos e formações verificáveis.'}],
      features:[{title:'Repertório',description:'Informe estilos e projetos que você realmente atende.'},{title:'Preparação',description:'Descreva como acontece a colaboração.'}],
    },
  }
}
