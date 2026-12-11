import { test, expect } from '@playwright/test'

const pageSchema = {
  version: 1,
  pages: [
    { id: 'home', slug: 'inicio', title: 'Início', published: true, sections: [
      { id: 'opening', type: 'hero', settings: { title: 'Luli Becker', eyebrow: 'ARTISTA VISUAL', body: 'Arte, pesquisa e experimentação.' } },
      { id: 'works', type: 'gallery', settings: { title: 'Trabalhos selecionados', width: 'wide' } },
      { id: 'flash', type: 'tattoo-flash', settings: { title: 'Flash disponíveis' }, items: [{ title: 'Lua crescente', description: 'Blackwork autoral', image_url: 'https://example.com/lua.jpg', price: 'R$ 450', status: 'Disponível' }] },
      { id: 'references', type: 'references', settings: { title: 'Trajetória' }, items: [{ title: 'Exposição coletiva', period: '2025', venue: 'Museu de Arte', location: 'Porto Alegre' }] },
    ] },
    { id: 'about', slug: 'sobre', title: 'Sobre', published: true, sections: [
      { id: 'about-copy', type: 'rich-text', settings: { title: 'Sobre a artista', body: 'Pesquisa visual e processos.' } },
    ] },
  ],
}

async function openComposablePortfolio(page, presentation_mode = 'carousel', navigation_mode = 'curtain', gallery_view_count = '1', gallery_secondary_mode = 'masonry') {
  await page.route('**/api/portfolio/**', route => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      categorias: [{ titulo: 'Pintura', chave: 'pintura', obras: [
        { titulo: 'Estudo de luz', imagem: 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 80 100%22%3E%3Crect width=%2280%22 height=%22100%22 fill=%22%232c6688%22/%3E%3C/svg%3E', descricao: 'Camadas e cor.' },
        { titulo: 'Matéria em suspensão', imagem: 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 80 100%22%3E%3Crect width=%2280%22 height=%22100%22 fill=%22%23a66b52%22/%3E%3C/svg%3E', descricao: 'Textura e memória.' },
        { titulo: 'Paisagem inventada', imagem: 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 80 100%22%3E%3Crect width=%2280%22 height=%22100%22 fill=%22%237a8062%22/%3E%3C/svg%3E', descricao: 'Estudos de campo.' },
      ] }],
      referencias: [], frames: [], redes: [],
      sobre: { nome: 'Luli Becker', frase: 'Arte e experimentação', bio: 'Artista visual', email: 'contato@example.test', instagram: '', formulario: '' },
      layout: {
        page_schema: pageSchema,
        presentation_mode,
        gallery_view_count,
        gallery_secondary_mode,
        navigation_mode,
        default_theme: 'escuro',
        dark_color_background: '#061522',
        dark_color_surface: '#0b2943',
        dark_color_text: '#eff7ff',
        dark_color_muted: '#a9bdcc',
        dark_color_accent: '#93c8f2',
      },
    }),
  }))
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.composer-site')).toBeVisible()
  await expect(page.locator('.composer-hero h1')).toHaveText('Luli Becker')
}

test('menu cortina abre e fecha sem sobrepor permanentemente a página', async ({ page }) => {
  await openComposablePortfolio(page, 'carousel', 'curtain')
  const nav = page.locator('.composer-navigation')
  const trigger = nav.getByRole('button', { name: 'Abrir navegação' })
  await expect(nav).toHaveClass(/nav-style-curtain/)
  await expect(nav.locator('.composer-navigation-links')).toHaveAttribute('aria-hidden', 'true')
  await trigger.click()
  await expect(nav).toHaveClass(/is-open/)
  await expect(nav.locator('.composer-navigation-links')).toHaveAttribute('aria-hidden', 'false')
  await expect(nav.locator('.composer-navigation-links a')).toHaveCount(5)
  await expect(nav.locator('.composer-navigation-links a[href="#works"]')).toHaveCount(1)
  await expect(nav.locator('.composer-navigation-links a[href="/sobre"]')).toHaveCount(1)
  await nav.locator('.composer-navigation-links a').filter({ hasText: 'Sobre' }).click()
  await expect(page).toHaveURL(/\/sobre$/)
  await expect(page.locator('.composer-rich-text h2')).toHaveText('Sobre a artista')
  await expect(page.locator('.composer-navigation-links a[href="/#works"]')).toHaveCount(1)
  await expect(page.locator('.composer-navigation-links a[href="/"]')).toHaveCount(1)
})

test('prévia contextual pode mostrar a segunda experiência sem alterar a escolha principal', async ({ page }) => {
  await page.route('**/api/portfolio/**', route => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({
      categorias: [], referencias: [], frames: [], redes: [],
      sobre: { nome: 'Artista', frase: 'Portfólio', bio: '', email: '', instagram: '', formulario: '' },
      layout: { page_schema: pageSchema, presentation_mode: 'masonry', gallery_view_count: '2', gallery_secondary_mode: 'carousel', navigation_mode: 'dock' },
    }),
  }))
  await page.goto('/?layout_preview=1&layout_preview_compact=1', { waitUntil: 'domcontentloaded' })
  const site=page.locator('.composer-site')
  await expect(site).toHaveAttribute('data-gallery-mode','masonry')
  await page.evaluate(() => window.postMessage({
    type: 'cms-layout-preview:update',
    settings: { presentation_mode: 'masonry', gallery_view_count: '2', gallery_secondary_mode: 'carousel', navigation_mode: 'dock' },
    previewMode: 'carousel', focus: 'gallery', animatePreview: true,
  }, window.location.origin))
  await expect(site).toHaveAttribute('data-gallery-mode','carousel')
  const switcher=page.locator('.composer-gallery-view-switcher')
  await expect(switcher.getByRole('button',{name:'Carrossel horizontal'})).toHaveAttribute('aria-pressed','true')
  await expect(switcher.getByRole('button',{name:'Mosaico irregular'})).toHaveAttribute('aria-pressed','false')
})

test('galeria usa a apresentação escolhida e só oferece alternância quando duas experiências foram habilitadas', async ({ page }) => {
  await openComposablePortfolio(page, 'masonry', 'dock', '1', 'carousel')
  const site=page.locator('.composer-site')
  const gallery=page.locator('.composer-gallery')
  const works=gallery.locator('.obras-lista').first()
  await expect(site).toHaveAttribute('data-gallery-mode','masonry')
  await expect(gallery.locator('.composer-gallery-view-switcher')).toHaveCount(0)
  await expect.poll(()=>works.evaluate(node=>getComputedStyle(node).display)).toBe('grid')

  await openComposablePortfolio(page, 'masonry', 'dock', '2', 'carousel')
  const switcher=page.locator('.composer-gallery-view-switcher')
  await expect(switcher.getByRole('button',{name:'Mosaico irregular'})).toHaveAttribute('aria-pressed','true')
  await switcher.getByRole('button',{name:'Carrossel horizontal'}).click()
  await expect(site).toHaveAttribute('data-gallery-mode','carousel')
  await expect(switcher.getByRole('button',{name:'Carrossel horizontal'})).toHaveAttribute('aria-pressed','true')
  await expect.poll(()=>works.evaluate(node=>getComputedStyle(node).display)).toBe('flex')
  await switcher.getByRole('button',{name:'Mosaico irregular'}).click()
  await expect(site).toHaveAttribute('data-gallery-mode','masonry')
})

test('títulos longos cabem nos modelos suíço, flashbook, spotlight e brutalista', async ({ page }) => {
  const cases=['swiss','tattoo-book','spotlight','brutalist']
  for (const mode of cases) {
    await openComposablePortfolio(page, mode, 'dock')
    const heading=page.locator('.composer-hero h1')
    await heading.evaluate(node=>{node.textContent='ESTÚDIO DE DESIGN E EXPERIMENTAÇÃO VISUAL'})
    const metrics=await heading.evaluate(node=>({scrollWidth:node.scrollWidth,clientWidth:node.clientWidth,scrollHeight:node.scrollHeight,rectHeight:node.getBoundingClientRect().height}))
    expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth+1)
    expect(metrics.rectHeight).toBeGreaterThan(40)
  }
})

test('mosaico irregular usa proporções e alturas realmente diferentes', async ({ page }) => {
  await page.setViewportSize({width:1440,height:900})
  await openComposablePortfolio(page, 'masonry', 'dock')
  const cards=page.locator('.composer-gallery .obras-lista>.obra')
  const metrics=await cards.evaluateAll(nodes=>nodes.map(node=>{
    const style=getComputedStyle(node)
    return {columns:style.gridColumnEnd,width:Math.round(node.getBoundingClientRect().width),height:Math.round(node.getBoundingClientRect().height)}
  }))
  expect(new Set(metrics.map(item=>item.columns)).size).toBeGreaterThan(1)
  expect(new Set(metrics.map(item=>item.width)).size).toBeGreaterThan(1)
  expect(Math.max(...metrics.map(item=>item.height))-Math.min(...metrics.map(item=>item.height))).toBeGreaterThan(80)
})

test('os modos de galeria alteram a composição real dos cards', async ({ page }) => {
  const cases = [
    ['carousel', 'flex', 'x'],
    ['filmstrip', 'flex', 'x'],
    ['timeline', 'flex', 'x'],
    ['masonry', 'grid', ''],
    ['immersive', 'grid', ''],
    ['brutalist', 'grid', ''],
    ['stack', 'grid', ''],
    ['spotlight', 'grid', ''],
    ['museum', 'grid', ''],
    ['cinematic', 'flex', 'x'],
    ['swiss', 'grid', ''],
    ['tattoo-book', 'grid', ''],
  ]
  for (const [mode, display, snap] of cases) {
    await openComposablePortfolio(page, mode, 'dock')
    const gallery = page.locator('.composer-gallery .obras-lista').first()
    await expect(gallery).toBeVisible()
    const actual = await gallery.evaluate(element => ({
      display: getComputedStyle(element).display,
      snap: getComputedStyle(element).scrollSnapType,
      cards: element.querySelectorAll(':scope > .obra').length,
    }))
    expect(actual.display, mode).toBe(display)
    expect(actual.cards, mode).toBe(3)
    if (snap) expect(actual.snap, mode).toContain(snap)
  }
})

test('navegações dropdown, lateral e índice são controles acessíveis e interativos', async ({ page }) => {
  const cases = [
    ['dropdown', 'Abrir menu'],
    ['sidebar', 'Abrir índice lateral'],
    ['index', 'Abrir índice de capítulos'],
  ]
  for (const [mode, label] of cases) {
    await openComposablePortfolio(page, 'editorial', mode)
    const nav = page.locator('.composer-navigation')
    await expect(nav).toHaveClass(new RegExp('nav-style-' + mode))
    const trigger = nav.getByRole('button', { name: label })
    await expect(trigger).toHaveAttribute('aria-expanded', 'false')
    await trigger.click()
    await expect(nav).toHaveClass(/is-open/)
    await expect(nav.locator('.composer-navigation-links')).toHaveAttribute('aria-hidden', 'false')
    await expect(nav.locator('.composer-navigation-links a')).toHaveCount(5)
  await expect(nav.locator('.composer-navigation-links a[href="#works"]')).toHaveCount(1)
  await expect(nav.locator('.composer-navigation-links a[href="/sobre"]')).toHaveCount(1)
    await expect(nav.locator('.composer-navigation-links a').first()).toBeVisible()
  }
})

test('layout rail e dock mantêm links visíveis e responsivos', async ({ page }) => {
  for (const mode of ['rail', 'dock']) {
    await openComposablePortfolio(page, 'editorial', mode)
    const nav = page.locator('.composer-navigation')
    await expect(nav).toHaveClass(new RegExp('nav-style-' + mode))
    await expect(nav.locator('.composer-navigation-links')).toBeVisible()
    await expect(nav.locator('.composer-navigation-links a')).toHaveCount(5)
  await expect(nav.locator('.composer-navigation-links a[href="#works"]')).toHaveCount(1)
  await expect(nav.locator('.composer-navigation-links a[href="/sobre"]')).toHaveCount(1)
    await expect(nav.getByRole('button')).toHaveCount(0)
    await page.setViewportSize({ width: 390, height: 844 })
    await expect(nav.locator('.composer-navigation-links')).toBeVisible()
  }
})

test('conteúdo de flash e referências é preenchido e exibido a partir da própria sessão', async ({ page }) => {
  await openComposablePortfolio(page, 'editorial', 'curtain')
  const flash = page.locator('#flash')
  await expect(flash).toContainText('Lua crescente')
  await expect(flash).toContainText('R$ 450')
  await expect(flash).toContainText('Disponível')
  const references = page.locator('#references')
  await expect(references).toContainText('Exposição coletiva')
  await expect(references).toContainText('Museu de Arte')
  await expect(references).toContainText('Porto Alegre')
})

test('CMS mantém conteúdo de flash na área Páginas e salva os itens da sessão', async ({ page }) => {
  let savedPayload = null
  const initialSchema = {
    version: 1,
    pages: [{ id: 'home', slug: 'inicio', title: 'Início', published: true, sections: [
      { id: 'flash', type: 'tattoo-flash', settings: { title: 'Flash disponíveis' }, items: [] },
    ] }],
  }
  await page.route('**/api/cms/layout/', async route => {
    if (route.request().method() === 'PATCH') {
      savedPayload = JSON.parse(route.request().postData() || '{}')
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ settings: { page_schema: savedPayload.page_schema } }) })
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
      settings: { page_schema: initialSchema }, permissions: { canView: true, canChange: true },
    }) })
  })
  await page.route('**/api/portfolio/**', route => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ categorias: [], referencias: [], frames: [], redes: [], sobre: { nome: 'Luli' }, layout: {} }),
  }))
  await page.goto('/painel', { waitUntil: 'domcontentloaded' })
  await page.locator('.cms-nav').getByRole('button', { name: /Design do site/ }).click()
  await page.getByRole('button',{name:/Voltar ao dashboard/}).click()
  await page.getByRole('navigation',{name:'Seções de aparência'}).getByRole('button',{name:/Páginas e seções/}).click()
  await page.locator('.cms-pages-tree-section').getByRole('button', { name: /Flash disponíveis/ }).click()
  await page.getByText('Editar conteúdo da seção',{exact:true}).click()
  const editor = page.locator('.cms-pages-items-editor')
  await expect(editor).toBeVisible()
  await editor.getByRole('button', { name: /Adicionar item/ }).click()
  const item = page.locator('.cms-pages-item-card').first()
  await item.getByLabel('Título').fill('Lua crescente')
  await item.getByLabel('Descrição').fill('Blackwork autoral')
  await item.getByLabel('Valor').fill('R$ 450')
  await item.getByLabel('Disponibilidade').fill('Disponível')
  await page.getByRole('button', { name: 'Salvar personalização' }).click()
  await expect.poll(() => savedPayload?.page_schema?.pages?.[0]?.sections?.[0]?.items?.[0]?.title).toBe('Lua crescente')
  expect(savedPayload.page_schema.pages[0].sections[0].items[0].price).toBe('R$ 450')
})


test('os sete estilos de navegação preservam todos os destinos, marca e área de leitura',async({page})=>{
 test.setTimeout(90000)
 const modes=['topbar','curtain','dropdown','sidebar','rail','dock','index']
 const schema={version:1,engine:'modular',pages:[{id:'inicio',slug:'inicio',title:'Início',published:true,sections:[{id:'hero',type:'hero',settings:{}},...Array.from({length:8},(_,i)=>({id:'capitulo-'+i,type:'rich-text',settings:{title:'Capítulo de pesquisa e experimentação '+(i+1),body:'Conteúdo de exemplo para testar o espaço de leitura.'}})),{id:'contato',type:'contact',settings:{}}]}]}
 let mode='topbar'
 await page.route('**/api/portfolio/**',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({categorias:[],referencias:[],frames:[],redes:[],sobre:{nome:'Estúdio de pesquisa visual e desenvolvimento profissional',bio:'Apresentação do estúdio'},layout:{page_schema:schema,navigation_mode:mode,show_contact:false,default_theme:'claro'}})}))
 for(const width of [1440,768,320]){
  await page.setViewportSize({width,height:740})
  for(mode of modes){
   await page.goto('/',{waitUntil:'domcontentloaded'})
   const nav=page.locator('.composer-nav-v2')
   await expect(nav).toHaveAttribute('data-navigation-mode',mode)
   const trigger=nav.locator('.composer-navigation-toggle')
   const links=nav.locator('.composer-navigation-links')
   if(mode==='topbar'&&width===1440)await expect(nav.locator('.composer-nav-quick a')).toHaveCount(2)
   if(await trigger.count()){
    await expect(trigger).toHaveAttribute('aria-expanded','false')
    await expect(links).toBeHidden()
    await trigger.click()
    await expect(trigger).toHaveAttribute('aria-expanded','true')
   }
   await expect(links).toBeVisible()
   await expect(links.locator('a')).toHaveCount(9)
   await expect(links.locator('a[href="#contato"]')).toHaveCount(0)
   const bounds=await nav.evaluate(el=>{const list=el.querySelector('.composer-navigation-links'),rect=list.getBoundingClientRect();return {fits:rect.left>=-2&&rect.right<=innerWidth+2&&rect.top>=-2&&rect.bottom<=innerHeight+2,page:document.documentElement.scrollWidth<=innerWidth+2}})
   expect.soft(bounds.fits,mode+' '+width+' navigation').toBe(true)
   expect.soft(bounds.page,mode+' '+width+' page').toBe(true)
   const last=links.locator('a[href="#capitulo-7"]')
   await last.scrollIntoViewIfNeeded()
   await last.click()
   await expect(page).toHaveURL(/#capitulo-7$/)
   await expect(last).toHaveAttribute('aria-current','location')
   if(await trigger.count()){
    await expect(links).toBeHidden()
    await trigger.click()
    await page.keyboard.press('Escape')
    await expect(links).toBeHidden()
    await expect(trigger).toBeFocused()
   }
  }
 }
})

test('seções adaptativas usam conteúdo real e respeitam finalidade, rodapé e celular',async({page})=>{
 const schema={version:1,engine:'modular',pages:[{id:'inicio',slug:'inicio',title:'Início',published:true,sections:[{id:'hero',type:'hero',settings:{title:'Meu negócio'}},{id:'sobre',type:'about',settings:{layout:'mission',body:'Nossa missão'}},{id:'contato',type:'contact',settings:{layout:'location',address:'Rua de exemplo',hours:'Segunda a sexta',mobile_align:'center'}},{id:'rodape',type:'footer',settings:{layout:'commercial',body:'Informações da empresa'}}]}]}
 await page.route('**/api/portfolio/**',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({categorias:[],referencias:[],frames:[],redes:[],sobre:{nome:'Meu negócio',email:'contato@example.test'},layout:{page_schema:schema,navigation_mode:'topbar'}})}))
 await page.goto('/',{waitUntil:'domcontentloaded'})
 await expect(page.locator('.about-mission')).toContainText('Nossa missão')
 await expect(page.locator('[data-contact-variant="location"]')).toContainText('Rua de exemplo')
 await expect(page.locator('[data-contact-variant="location"] form')).toHaveCount(0)
 await expect(page.locator('[data-footer-variant="commercial"]')).toContainText('Informações da empresa')
 await expect(page.locator('.modular-footer')).toHaveCount(0)
 await page.setViewportSize({width:320,height:740})
 await expect(page.locator('#contato')).toHaveCSS('text-align','center')
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2)).toBe(true)
})


test('studio apresenta curadoria limitada, catálogo paginado e planos sem cobrança', async ({ page }) => {
  await page.route('**/api/studio/templates/', route => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify({results: []}),
  }))
  await page.goto('/studio', {waitUntil:'domcontentloaded'})
  const cards=page.locator('.studio-model-card')
  await expect(cards).toHaveCount(4)
  await expect(page.locator('#studio-family')).toHaveCount(0)
  await expect(page.locator('#componentes')).not.toHaveAttribute('open','')
  const toggle=page.getByRole('button',{name:/Explorar todos os .* modelos/})
  await toggle.click()
  await expect(cards).toHaveCount(6)
  await expect(page.getByRole('button',{name:'Anterior',exact:true})).toBeDisabled()
  await page.getByRole('button',{name:'Próxima',exact:true}).click()
  await expect(page.locator('.studio-catalog-pagination')).toContainText('Página 2 de')
  await page.locator('#studio-family').selectOption('business')
  await expect(cards).toHaveCount(4)
  await page.locator('#studio-search').fill('sem-resultado-xyz')
  await expect(cards).toHaveCount(0)
  await expect(page.getByText('Nenhum modelo corresponde a esta busca.')).toBeVisible()
  await page.getByRole('button',{name:'Voltar à seleção'}).click()
  await expect(cards).toHaveCount(4)
  const plans=page.locator('#planos')
  await expect(plans.locator('.studio-plan-card')).toHaveCount(3)
  await expect(plans.getByText('Valores a definir')).toHaveCount(3)
  await expect(plans.locator('a[href^="mailto:"]')).toHaveCount(3)
  await expect(plans.getByText(/Ainda não há cobrança/)).toBeVisible()
  await page.setViewportSize({width:375,height:667})
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true)
})


test('studio respeita a preferência de parceiros sem fallback fixo', async ({page})=>{
  await page.route('**/api/studio/templates/',route=>route.fulfill({json:{results:[]}}))
  await page.route('**/api/studio/partners/',route=>route.fulfill({json:{results:[]}}))
  await page.goto('/studio')
  await expect(page.locator('#planos')).toBeVisible()
  await expect(page.locator('#projetos')).toHaveCount(0)
  await page.unroute('**/api/studio/partners/')
  await page.route('**/api/studio/partners/',route=>route.fulfill({json:{results:[{id:1,name:'Artista autorizado',description:'Bio pública',discipline:'Arte',portfolioUrl:'/',imageUrl:''}]}}))
  await page.reload()
  await expect(page.locator('#projetos')).toContainText('Artista autorizado')
})


test('optional comparison supports keyboard and preserves both image labels',async({page})=>{
 await page.route('**/api/portfolio/**',route=>route.fulfill({json:{
  categorias:[],referencias:[],frames:[],redes:[],sobre:{nome:'Estúdio'},
  layout:{page_schema:{version:1,pages:[{id:'home',slug:'inicio',title:'Início',published:true,sections:[{id:'opening',type:'hero',settings:{title:'Estúdio'}}]}]},
   custom_sections:[{id:'compare-demo',type:'comparison',title:'Transformações',design:{layout:'compare-slider',columns:'1',image_ratio:'landscape',density:'comfortable'},items:[{title:'Projeto',image_before:'https://example.test/before.png',image_after:'https://example.test/after.png'}]}]}
 }}))
 await page.route('https://example.test/*.png',route=>route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30"><rect width="40" height="30" fill="gray"/></svg>'}))
 await page.goto('/')
 const slider=page.getByRole('slider',{name:'Comparar antes e depois: Projeto'})
 await expect(slider).toBeVisible()
 await expect(slider).toHaveValue('50')
 await slider.focus()
 await slider.press('End')
 await expect(slider).toHaveValue('100')
 await slider.press('Home')
 await expect(slider).toHaveValue('0')
 await expect(page.getByRole('img',{name:'Projeto — antes'})).toBeAttached()
 await expect(page.getByRole('img',{name:'Projeto — depois'})).toBeAttached()
})


test('Designer escolhe as duas fotos publicadas, salva e recupera o comparador',async({page})=>{
 let settings={page_schema:{version:1,engine:'modular',pages:[{id:'inicio',slug:'inicio',title:'Início',published:true,sections:[{id:'comparison-block',type:'custom',settings:{custom_section_id:'comparison-content'}}]}]},custom_sections:[{id:'comparison-content',type:'comparison',title:'Transformações',intro:'',design:{layout:'compare-slider',columns:'1',image_ratio:'landscape',density:'comfortable'},items:[]}]}
 let writes=0
 await page.route('**/api/cms/profile/',route=>route.fulfill({json:{profile:{},permissions:{canChange:true}}}))
 await page.route('**/api/cms/overview/',route=>route.fulfill({json:{works:{total:0,published:0,drafts:0},categories:0,categoryOptions:[],permissions:{canEditWork:false}}}))
 await page.route('**/api/cms/works/**',route=>route.fulfill({json:{results:[],pagination:{total:0,hasMore:false}}}))
 await page.route('**/api/cms/analytics/',route=>route.fulfill({json:{status:'not_configured'}}))
 await page.route('**/api/cms/layout/',route=>{if(route.request().method()==='PATCH'){settings=route.request().postDataJSON();writes++}return route.fulfill({json:{settings,permissions:{canChange:true}}})})
 await page.route('**/api/portfolio/**',route=>route.fulfill({json:{categorias:[],referencias:[],frames:[],redes:[],sobre:{nome:'Estúdio sintético',bio:'Portfólio de teste'},layout:settings}}))
 await page.route('**/static/comparison-*.svg',route=>{
  const before=route.request().url().includes('comparison-before')
  return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="'+(before?120:160)+'" height="80"><rect width="100%" height="100%" fill="'+(before?'#234567':'#ab7654')+'"/></svg>'})
 })
 await page.route('**/api/cms/media/reusable/?*',route=>route.fulfill({json:{results:[{title:'Foto inicial',url:'/static/comparison-before.svg'},{title:'Foto final',url:'/static/comparison-after.svg'}]}}))
 await page.goto('/painel',{waitUntil:'domcontentloaded'})
 await page.locator('.cms-nav').getByRole('button',{name:/Design do site/}).click()
 const frame=page.frameLocator('iframe[title^="Prévia completa do portfólio"]')
 await frame.getByLabel('Selecionar seção').selectOption('comparison-block')
 const panel=frame.getByRole('complementary',{name:'Design da seção'})
 await panel.getByRole('button',{name:'＋ Adicionar comparação'}).click()
 const before=panel.getByRole('button',{name:'Escolher imagem de antes da comparação 1'})
 const after=panel.getByRole('button',{name:'Escolher imagem de depois da comparação 1'})
 await before.click()
 const library=page.getByRole('dialog',{name:'Biblioteca de imagens'})
 await expect(library).toBeVisible()
 await library.getByRole('button',{name:'Foto inicial',exact:true}).click()
 await library.getByRole('button',{name:'Usar esta imagem'}).click()
 await expect(library).toHaveCount(0)
 await expect.poll(()=>frame.locator('#comparison-block img').first().evaluate(el=>el.complete&&el.naturalWidth===120)).toBe(true)
 await expect(frame.locator('#comparison-block').getByRole('slider')).toHaveCount(0)
 await after.click()
 await library.getByRole('button',{name:'Foto final',exact:true}).click()
 await library.getByRole('button',{name:'Usar esta imagem'}).click()
 await expect(library).toHaveCount(0)
 const slider=frame.locator('#comparison-block').getByRole('slider',{name:'Comparar antes e depois: Nova comparação'})
 await expect(slider).toBeVisible()
 await expect.poll(()=>frame.locator('#comparison-block .portfolio-comparison-base').evaluate(el=>el.complete&&el.naturalWidth===160)).toBe(true)
 await slider.focus()
 await slider.press('End')
 await expect(slider).toHaveValue('100')
 expect(writes).toBe(0)
 await page.getByRole('button',{name:'Salvar design',exact:true}).click()
 await expect.poll(()=>writes).toBe(1)
 expect(settings.custom_sections[0].items[0]).toMatchObject({image_before:'/static/comparison-before.svg',image_after:'/static/comparison-after.svg'})
 await page.reload()
 await page.locator('.cms-nav').getByRole('button',{name:/Design do site/}).click()
 await expect(frame.locator('#comparison-block').getByRole('slider')).toBeVisible()
 await page.goto('/')
 const publicSlider=page.locator('#comparison-block').getByRole('slider')
 await expect(publicSlider).toBeVisible()
 await expect.poll(()=>page.locator('#comparison-block .portfolio-comparison-overlay').evaluate(el=>el.complete&&el.naturalWidth===120)).toBe(true)
 await expect.poll(()=>page.locator('#comparison-block .portfolio-comparison-base').evaluate(el=>el.complete&&el.naturalWidth===160)).toBe(true)
})
