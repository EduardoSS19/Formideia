import { test, expect } from '@playwright/test'
import { LAYOUT_PRESETS } from '../../src/layout/layoutPresets.js'

// Open the same accordion control a visitor uses before testing a hidden option.
async function revealOption(option){const field=option.locator('xpath=ancestor-or-self::*[contains(concat(" ",normalize-space(@class)," ")," cms-layout-field ")][1]');const toggle=field.locator('.cms-layout-field-toggle');if(await toggle.count()===1&&await toggle.getAttribute('aria-expanded')!=='true')await toggle.click()}
async function revealField(field){const toggle=field.locator('.cms-layout-field-toggle');if(await toggle.count()===1&&await toggle.getAttribute('aria-expanded')!=='true')await toggle.click()}
async function dismissOnboarding(page){const skip=page.getByRole('button',{name:'Pular criação guiada'});if(await skip.isVisible())await skip.click()}


async function openPreviewOptions(page){
 const toolbar=page.locator('.cms-layout-inline-preview .cms-layout-canvas-toolbar')
 const expand=toolbar.getByRole('button',{name:'Mostrar controles da prévia',exact:true})
 if(await expand.isVisible())await expand.click()
 const toggle=toolbar.getByRole('button',{name:'Opções da prévia ···',exact:true})
 await expect(toggle).toBeVisible()
 if(await toggle.getAttribute('aria-expanded')!=='true')await toggle.click()
}


async function mockDashboard(page) {
  await page.route('**/api/cms/profile/',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({profile:{},permissions:{canChange:true}})}))
  await page.route('**/api/cms/overview/', route => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({
      works: { total: 0, published: 0, drafts: 0 },
      categories: 0, categoryOptions: [], references: 0, videos: 0,
      permissions: { canCreateWork: false, canEditWork: false, canDeleteWork: false },
    }),
  }))
  await page.route('**/api/cms/works/**', route => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ results: [], pagination: { total: 0, hasMore: false } }),
  }))
  await page.route('**/api/cms/analytics/', route => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ status: 'not_configured', historical: null, realtime: null }),
  }))
}

test('perfil sinaliza alterações pendentes e permite descartá-las ou salvá-las', async ({ page }) => {
  let profile = {
    id: 1, name: 'Luli Becker', tagline: 'Arte e experimentação', photo_url: '',
    bio: 'Artista visual.', instagram_url: 'https://instagram.com/luli',
    contact_email: 'contato@example.com', contact_form_url: '',
  }
  let patchCount = 0
  await mockDashboard(page)
  await page.route('**/api/cms/profile/', async route => {
    if (route.request().method() === 'PATCH') {
      patchCount += 1
      profile = { ...profile, ...route.request().postDataJSON() }
    }
    return route.fulfill({
      status: 200, contentType: 'application/json',
      body: JSON.stringify({ profile, permissions: { canChange: true, canAdd: false } }),
    })
  })

  await page.goto('/painel', { waitUntil: 'domcontentloaded' })
  await page.locator('.cms-nav').getByRole('button', { name: /Perfil/ }).click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Perfil')
  await expect(page.locator('.cms-save-state')).toContainText('Tudo salvo')
  const name = page.getByLabel('Nome')
  await name.fill('Nome temporário')
  await expect(page.locator('.cms-save-state')).toContainText('alterações não salvas')
  await page.getByRole('button', { name: 'Descartar alterações' }).click()
  await expect(name).toHaveValue('Luli Becker')
  await expect(page.locator('.cms-save-state')).toContainText('Tudo salvo')

  await name.fill('Luli Becker Atualizada')
  await page.getByRole('button', { name: 'Salvar perfil' }).click()
  await expect(page.locator('.cms-editor-message[role="status"]')).toContainText('Perfil atualizado')
  await expect(page.locator('.cms-save-state')).toContainText('Tudo salvo')
  expect(patchCount).toBe(1)
})

test('conteúdo complementar só habilita salvar quando há mudanças', async ({ page }) => {
  let socialLinks = []
  await mockDashboard(page)
  await page.route('**/api/cms/content/**', async route => {
    const url = new URL(route.request().url())
    if (route.request().method() === 'POST') {
      const payload = route.request().postDataJSON()
      socialLinks = [{ id: 9, title: payload.title, url: payload.url, position: 0, active: payload.is_active }]
    }
    return route.fulfill({
      status: 200, contentType: 'application/json',
      body: JSON.stringify({ results: socialLinks, permissions: { canView: true, canAdd: true, canChange: true, canDelete: true } }),
    })
  })

  await page.goto('/painel', { waitUntil: 'domcontentloaded' })
  await page.locator('.cms-nav').getByRole('button', { name: /Sessões/ }).click()
  const saveButton = page.getByRole('button', { name: 'Adicionar item' })
  await expect(saveButton).toBeDisabled()
  await expect(page.locator('.cms-save-state.compact')).toContainText('Preencha os campos')
  await page.getByLabel('Nome da rede social').fill('Behance')
  await page.getByLabel('URL').fill('https://behance.net/artista')
  await expect(page.locator('.cms-save-state.compact')).toContainText('Alterações ainda não salvas')
  await expect(saveButton).toBeEnabled()
  await saveButton.click()
  await expect(page.locator('.cms-editor-message[role="status"]')).toContainText('Item adicionado')
  await expect(page.getByLabel('Nome da rede social')).toHaveValue('')
})


test('painel oferece retorno ao topo depois de rolar uma seção longa', async ({ page }) => {
  await mockDashboard(page)
  await page.goto('/painel', { waitUntil: 'domcontentloaded' })
  await page.evaluate(() => { document.body.style.minHeight = '1800px'; window.scrollTo(0, 900) })
  const backToTop = page.getByRole('button', { name: 'Voltar ao topo do painel' })
  await expect(backToTop).toBeVisible()
  await backToTop.click()
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeLessThan(40)
})

test('prévia contextual usa Floating UI, respeita a largura reduzida e fecha ao sair da opção', async ({ page }) => {
  await mockDashboard(page)
  await page.route('**/api/cms/layout/', route => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({
      settings: {
        content_width: 'standard', hero_alignment: 'center', hero_size: 'large',
        section_spacing: 'comfortable', gallery_columns: '3', presentation_mode: 'masonry', default_gallery_view: 'lista',
        default_theme: 'escuro', dark_color_background: '#061522', dark_color_surface: '#0b2943',
        dark_color_text: '#eff7ff', dark_color_muted: '#a9bdcc', dark_color_accent: '#93c8f2',
        light_color_background: '#f5f2eb', light_color_surface: '#ffffff', light_color_text: '#24231f',
        light_color_muted: '#77746c', light_color_accent: '#657c62',
        show_bio_image: true, show_bio: true, show_references: true,
      },
      permissions: { canChange: true },
    }),
  }))
  await page.route('**/api/portfolio/', route => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ categorias: [], referencias: [], frames: [], redes: [], sobre: null, marca: '', layout: {} }),
  }))

  await page.goto('/painel', { waitUntil: 'domcontentloaded' })
  await page.locator('.cms-nav').getByRole('button', { name: /Design do site/ }).click()
  await page.getByRole('button',{name:/Voltar ao dashboard/}).click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Layout')
  await openPreviewOptions(page)
  await page.getByRole('group',{name:'Conteúdo da prévia'}).getByRole('button',{name:'Conteúdo de exemplo',exact:true}).click()
  await page.getByRole('navigation', { name: 'Seções de aparência' }).getByRole('button', { name: /Composição/ }).click()

  const compositionGroup = page.locator('.cms-layout-field-group').first()
  const leftOption = compositionGroup.locator('.cms-layout-option').filter({has:page.locator('input[name="hero_alignment"][value="left"]')})
  await revealOption(leftOption)
  await leftOption.scrollIntoViewIfNeeded()
  const panelScrollBeforeHover = await page.evaluate(() => window.scrollY)
  const optionBeforeHover = await leftOption.boundingBox()

  await revealOption(leftOption)
  await leftOption.hover()
  const hoverPreview = page.locator('.cms-layout-hover-preview')
  await expect(hoverPreview).toBeVisible()
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(panelScrollBeforeHover)
  await expect(hoverPreview.locator('.cms-layout-hover-preview-heading').getByText('À esquerda', { exact: true })).toBeVisible()
  const temporaryFrame = hoverPreview.locator('iframe')
  await expect(temporaryFrame).toHaveAttribute('src', '/?layout_preview=1&layout_preview_compact=1')
  await expect(temporaryFrame).not.toHaveAttribute('src', /layout_preview_live/)
  await expect(leftOption.locator('input')).not.toBeChecked()
  await expect.poll(() => temporaryFrame.evaluate(frame => frame.getBoundingClientRect().width)).toBeGreaterThan(300)

  const viewport = await temporaryFrame.evaluate(frame => ({
    width: frame.contentWindow.innerWidth,
    documentWidth: frame.contentDocument.documentElement.clientWidth,
    height: frame.contentWindow.innerHeight,
    renderedHeight: frame.getBoundingClientRect().height,
    transform: getComputedStyle(frame).transform,
    scrolling: frame.getAttribute('scrolling'),
    pointerEvents: getComputedStyle(frame).pointerEvents,
    scale: Number(frame.style.transform.match(/[0-9.]+/)?.[0] || 1),
    stageWidth: frame.parentElement.getBoundingClientRect().width,
    modalWidth: frame.closest('.cms-layout-hover-preview-floating').getBoundingClientRect().width,
  }))
  expect(viewport.width).toBe(1440)
  expect(viewport.documentWidth).toBe(1440)
  expect(viewport.height).toBe(900)
  expect(viewport.renderedHeight).toBeCloseTo(viewport.height * viewport.scale, 0)
  expect(viewport.transform).not.toBe('none')
  expect(viewport.scrolling).toBe('auto')
  expect(viewport.pointerEvents).toBe('none')
  expect(viewport.modalWidth).toBeGreaterThan(520)
  expect(viewport.modalWidth).toBeLessThanOrEqual(600)
  expect(viewport.stageWidth).toBeLessThanOrEqual(viewport.modalWidth)
  expect(viewport.scale).toBeGreaterThan(0)
  expect(viewport.scale).toBeLessThan(1)

  const optionAfterHover = await leftOption.boundingBox()
  expect(optionAfterHover).toEqual(optionBeforeHover)
  await expect(hoverPreview).toHaveCSS('position', 'fixed')
  const anchoredGeometry = await page.evaluate(() => {
    const option = [...document.querySelectorAll('.cms-layout-option')].find(element => element.textContent.includes('À esquerda'))
    const preview = document.querySelector('.cms-layout-hover-preview')
    const optionRect = option.getBoundingClientRect()
    const previewRect = preview.getBoundingClientRect()
    return {
      option: { left: optionRect.left, right: optionRect.right, top: optionRect.top, bottom: optionRect.bottom },
      preview: { left: previewRect.left, right: previewRect.right, top: previewRect.top, bottom: previewRect.bottom },
      viewport: { width: innerWidth, height: innerHeight },
    }
  })
  expect(anchoredGeometry.preview.left).toBeGreaterThanOrEqual(0)
  expect(anchoredGeometry.preview.right).toBeLessThanOrEqual(anchoredGeometry.viewport.width)
  expect(anchoredGeometry.preview.top).toBeGreaterThanOrEqual(0)
  expect(anchoredGeometry.preview.bottom).toBeLessThanOrEqual(anchoredGeometry.viewport.height)
  const verticalGap=Math.max(0,anchoredGeometry.option.top-anchoredGeometry.preview.bottom,anchoredGeometry.preview.top-anchoredGeometry.option.bottom)
  const horizontalGap=Math.max(0,anchoredGeometry.option.left-anchoredGeometry.preview.right,anchoredGeometry.preview.left-anchoredGeometry.option.right)
  expect(Math.min(verticalGap,horizontalGap)).toBeLessThanOrEqual(24)

  // A moldura comparativa carrega outra instância do app; no servidor de
  // desenvolvimento ela pode demorar mais que os 5s padrão para montar o site.
  await expect.poll(() => temporaryFrame.evaluate(frame => frame.contentDocument?.querySelector('.site-shell')?.getAttribute('data-layout-hero-align')), {timeout:20000}).toBe('left')

  // O hover deve aplicar quatro colunas no viewport desktop real, não numa página mobile ampliada.
  const fourColumnsOption = compositionGroup.locator('.cms-layout-option').filter({ hasText: '4 colunas' })
  await revealOption(fourColumnsOption)
  await fourColumnsOption.hover()
  await expect.poll(() => temporaryFrame.evaluate(frame => frame.contentDocument?.querySelector('.site-shell')?.getAttribute('data-layout-gallery-columns'))).toBe('4')
  const visibleColumns = await temporaryFrame.evaluate(frame => {
    const grid = frame.contentDocument?.querySelector('.secao:not(.sobre-secao) .obras-lista')
    return grid ? Number(getComputedStyle(grid).columnCount) : 0
  })
  expect(visibleColumns).toBe(4)
  // O painel é apenas uma prévia contextual: passar o ponteiro para ele não deve
  // mantê-lo aberto indefinidamente. Ao sair da opção, ele fecha mesmo sobre o painel.
  await revealOption(leftOption)
  await leftOption.hover()
  const frameBox = await temporaryFrame.boundingBox()
  const outsideOption=await page.evaluate(box=>{
    for(const fy of [.5,.25,.75,.1,.9])for(const fx of [.5,.25,.75,.1,.9]){
      const x=box.x+box.width*fx,y=box.y+box.height*fy
      if(!document.elementFromPoint(x,y)?.closest('.cms-layout-option,.cms-layout-palette,.cms-layout-color-field'))return {x,y}
    }
    return null
  },frameBox)
  expect(outsideOption,'A área da prévia não deve cobrir inteiramente os controles').not.toBeNull()
  await page.mouse.move(outsideOption.x,outsideOption.y)
  await expect(hoverPreview).toBeHidden()

  await revealOption(leftOption)
  await leftOption.hover()
  await expect(hoverPreview).toBeVisible()
  await revealOption(leftOption)
  await leftOption.click()
  await expect(leftOption.locator('input')).toBeChecked()
  await expect(hoverPreview).toBeHidden()

  await page.getByRole('navigation', { name: 'Seções de aparência' }).getByRole('button', { name: /Identidade/ }).click()
  const paletteOption = page.getByRole('button', { name: 'Aplicar paleta Oliva e papel' })
  await paletteOption.hover()
  await expect(hoverPreview).toBeVisible()
  await expect(hoverPreview).toContainText('Oliva e papel')
  await expect.poll(() => temporaryFrame.evaluate(frame => (() => { const shell = frame.contentDocument?.querySelector('.site-shell'); return shell ? frame.contentWindow.getComputedStyle(shell).getPropertyValue('--azul-escuro').trim() : ''; })())).toBe('#171912')
  await page.getByRole('group',{name:'Área da identidade'}).getByRole('button',{name:'Cores',exact:true}).click()
  const backgroundColorOption = page.locator('.cms-layout-color-field').filter({ hasText: 'Fundo' })
  await backgroundColorOption.hover()
  await expect(hoverPreview).toBeVisible()
  await expect(hoverPreview).toContainText('Fundo')

  await page.getByRole('navigation', { name: 'Seções de aparência' }).getByRole('button', { name: /Experiência/ }).click()
  const experienceGroup = page.locator('.cms-layout-field-group').filter({ has: page.getByRole('heading', { name: 'Experiência do visitante' }) })
  const carouselOption = experienceGroup.locator('.cms-layout-option').filter({ hasText: 'Carrossel horizontal' })
  await revealOption(carouselOption)
  await carouselOption.hover()
  await expect.poll(() => temporaryFrame.evaluate(frame => frame.contentDocument?.querySelector('.site-shell')?.getAttribute('data-layout-presentation'))).toBe('carousel')
  const sidebarOption = experienceGroup.locator('.cms-layout-option').filter({ hasText: 'Painel lateral' })
  await revealOption(sidebarOption)
  await sidebarOption.hover()
  await expect.poll(() => temporaryFrame.evaluate(frame => frame.contentDocument?.querySelector('.site-nav')?.classList.contains('navigation-sidebar'))).toBe(true)
  await expect.poll(() => temporaryFrame.evaluate(frame => frame.contentDocument?.querySelector('.editorial-menu-backdrop')?.getAttribute('aria-hidden'))).toBe('false')
  await expect(sidebarOption.locator('input')).not.toBeChecked()

  await page.getByRole('navigation', { name: 'Seções de aparência' }).getByRole('button', { name: /Páginas e seções/ }).click()
  const contentGroup = page.locator('.cms-layout-field-group').filter({ has: page.getByRole('heading', { name: 'Conteúdo e seções' }) })
  const hideReferencesOption = contentGroup.locator('.cms-layout-option').filter({ hasText: 'Ocultar referências' })
  await revealOption(hideReferencesOption)
  await hideReferencesOption.scrollIntoViewIfNeeded()
  await revealOption(hideReferencesOption)
  await hideReferencesOption.hover()
  // Reforça a referência pelo foco do controle: a prévia deve continuar
  // sincronizada ao alternar de workspace, inclusive em navegação por teclado.
  await revealOption(hideReferencesOption.locator('input'))
  await hideReferencesOption.locator('input').focus()
  const contentPreviewFrame = page.locator('.cms-layout-hover-preview-floating iframe')
  await expect(hoverPreview).toBeVisible()
  await expect.poll(() => contentPreviewFrame.count()).toBe(1)
  await expect.poll(() => contentPreviewFrame.evaluate(frame => frame.contentDocument?.readyState)).toBe('complete')
  await expect.poll(() => contentPreviewFrame.evaluate(frame => frame.contentDocument?.querySelector('.site-shell')?.getAttribute('data-layout-show-references'))).toBe('false')
  await expect.poll(() => contentPreviewFrame.evaluate(frame => { const references = frame.contentDocument?.querySelector('#Referências'); return !references || references.hidden })).toBe(true)

  const inlineFrame = page.locator('iframe[title^="Prévia completa do portfólio"]')
  await inlineFrame.scrollIntoViewIfNeeded()
  await expect(inlineFrame).toHaveAttribute('scrolling', 'yes')
  await expect(inlineFrame).toHaveCSS('pointer-events', 'auto')
  await expect.poll(() => inlineFrame.evaluate(frame => frame.getBoundingClientRect().width)).toBeGreaterThan(500)
  const inlineGeometry = await inlineFrame.evaluate(frame => ({
    frame: frame.getBoundingClientRect().width,
    stage: frame.parentElement.getBoundingClientRect().width,
  }))
  expect(Math.abs(inlineGeometry.frame - inlineGeometry.stage)).toBeLessThan(2)

  await page.getByRole('button', { name: 'Abrir janela flutuante' }).click()
  const floatingFrame = page.locator('iframe[title="Prévia flutuante em Desktop"]')
  await expect(floatingFrame).toHaveAttribute('src', '/?layout_preview=1&layout_preview_live=1')
  await expect.poll(() => floatingFrame.evaluate(frame => frame.getBoundingClientRect().width)).toBeGreaterThan(300)
  const floatingPanel = page.locator('.cms-layout-preview-panel.floating')
  const beforePanelWidth = (await floatingPanel.boundingBox()).width
  const beforeResize = await floatingFrame.evaluate(frame => frame.getBoundingClientRect().width)
  const resizeHandle = page.getByRole('button', { name: 'Redimensionar janela de prévia' })
  const handleBox = await resizeHandle.boundingBox()
  expect(handleBox).not.toBeNull()
  expect(handleBox.y + handleBox.height).toBeLessThanOrEqual(page.viewportSize().height)
  await page.mouse.move(handleBox.x + handleBox.width / 2, handleBox.y + handleBox.height / 2)
  await page.mouse.down()
  await page.mouse.move(handleBox.x + handleBox.width / 2 + 90, handleBox.y + handleBox.height / 2 + 60)
  await page.mouse.up()
  await expect.poll(() => floatingPanel.evaluate(panel => panel.getBoundingClientRect().width)).toBeGreaterThan(beforePanelWidth + 50)
  await expect.poll(() => floatingFrame.evaluate(frame => frame.getBoundingClientRect().width)).toBeGreaterThan(beforeResize + 50)
})

test('prévia contextual permanece acessível e dentro da tela em celular', async ({ page, hasTouch }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await mockDashboard(page)
  await page.route('**/api/cms/layout/', route => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ settings: { hero_alignment: 'center' }, permissions: { canChange: true } }),
  }))
  await page.route('**/api/portfolio/', route => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ categorias: [], referencias: [], frames: [], redes: [], sobre: { nome: 'Artista de teste' }, layout: {} }),
  }))

  await page.goto('/painel', { waitUntil: 'domcontentloaded' })
  await page.locator('.cms-nav').getByRole('button', { name: /Design do site/ }).click()
  await dismissOnboarding(page)
  await page.getByRole('button',{name:/Voltar ao dashboard/}).click()
  await page.getByRole('navigation', { name: 'Seções de aparência' }).getByRole('button', { name: /Composição/ }).click()
  const compositionGroup = page.locator('.cms-layout-field-group').first()
  const option = compositionGroup.locator('.cms-layout-option').filter({has:page.locator('input[name="hero_alignment"][value="left"]')})
  await revealOption(option)
  await option.scrollIntoViewIfNeeded()
  await revealOption(option.locator('input'))
  await page.keyboard.press('Tab')
  await option.locator('input').focus()

  const preview = page.locator('.cms-layout-hover-preview')
  await expect(preview).toBeVisible()
  const bounds = await preview.boundingBox()
  expect(bounds).not.toBeNull()
  expect(bounds.x).toBeGreaterThanOrEqual(0)
  expect(bounds.y).toBeGreaterThanOrEqual(0)
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(390)
  expect(bounds.y + bounds.height).toBeLessThanOrEqual(844)

  await preview.getByRole('button', { name: 'Fechar prévia temporária' }).click()
  await expect(preview).toBeHidden()
  await revealOption(option.locator('input'))
  if(hasTouch)await option.tap()
  else await option.locator('input').check()
  await expect(option.locator('input')).toBeChecked()
  await expect(preview).toBeHidden()
})

test('CMS permite oferecer uma ou duas experiências de galeria e salva a segunda escolha', async ({ page }) => {
  let savedSettings=null
  await mockDashboard(page)
  await page.route('**/api/cms/layout/',async route=>{
    if(route.request().method()==='PATCH')savedSettings=route.request().postDataJSON()
    return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({settings:savedSettings||{presentation_mode:'editorial',gallery_view_count:'1',gallery_secondary_mode:'carousel'},permissions:{canChange:true}})})
  })
  await page.route('**/api/portfolio/',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({categorias:[],referencias:[],frames:[],redes:[],sobre:{nome:'Artista de teste'},marca:'',layout:{}})}))
  await page.goto('/painel',{waitUntil:'domcontentloaded'})
  await page.locator('.cms-nav').getByRole('button',{name:/Design do site/}).click()
  await dismissOnboarding(page)
  await page.getByRole('button',{name:/Voltar ao dashboard/}).click()
  await page.getByRole('navigation',{name:'Seções de aparência'}).getByRole('button',{name:/Experiência/}).click()
  const countField=page.locator('.cms-layout-field').filter({hasText:'Quantidade de experiências de galeria'})
  await revealField(countField)
  await expect(countField.getByLabel('Uma experiência')).toBeChecked()
  await revealOption(countField.getByLabel('Duas experiências'))
  await countField.getByLabel('Duas experiências').check()
  const secondField=page.locator('.cms-layout-field').filter({hasText:'Segunda forma de explorar'})
  await expect(secondField).toBeVisible()
  await revealOption(secondField.getByLabel('Carrossel horizontal'))
  await secondField.getByLabel('Carrossel horizontal').check()
  await page.getByRole('button',{name:'Salvar personalização'}).click()
  await expect.poll(()=>savedSettings?.gallery_view_count).toBe('2')
  expect(savedSettings.gallery_secondary_mode).toBe('carousel')
  await expect(page.locator('.cms-save-state')).toContainText(/Tudo salvo|Personalização salva/)
})

test('modelos de uma experiência mantêm uma segunda opção válida caso o artista habilite a alternância depois', async ({ page }) => {
  await mockDashboard(page)
  await page.route('**/api/cms/layout/', route => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ settings: { presentation_mode: 'editorial', gallery_view_count: '2', gallery_secondary_mode: 'filmstrip' }, permissions: { canChange: true } }),
  }))
  await page.route('**/api/portfolio/', route => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ categorias: [], referencias: [], frames: [], redes: [], sobre: null, marca: '', layout: {} }),
  }))
  await page.goto('/painel', { waitUntil: 'domcontentloaded' })
  await page.locator('.cms-nav').getByRole('button', { name: /Design do site/ }).click()
  await page.getByRole('button',{name:/Voltar ao dashboard/}).click()
  const preset=page.locator('.cms-layout-preset-card').filter({hasText:'Caderno autoral'})
  await preset.getByRole('button',{name:/Visualizar modelo/}).click()
  await page.locator('.cms-layout-inline-preview').getByRole('button',{name:'Confirmar este layout'}).click()
  await page.getByRole('navigation',{name:'Seções de aparência'}).getByRole('button',{name:/Experiência/}).click()
  const countField=page.locator('.cms-layout-field').filter({hasText:'Quantidade de experiências de galeria'})
  await revealOption(countField.getByLabel('Duas experiências'))
  await countField.getByLabel('Duas experiências').check()
  const secondField=page.locator('.cms-layout-field').filter({hasText:'Segunda forma de explorar'})
  const selected=await secondField.locator('input:checked').inputValue()
  expect(selected).not.toBe('editorial')
  await expect(secondField.getByLabel('Carrossel horizontal')).toHaveCount(1)
  await expect(secondField.getByLabel('Filme contínuo')).toHaveCount(1)
})

test('modelos prontos alteram somente a direção visual e não criam conteúdo de exemplo', async ({ page }) => {
  let savedSettings = null
  await mockDashboard(page)
  await page.route('**/api/cms/layout/', async route => {
    if (route.request().method() === 'PATCH') savedSettings = route.request().postDataJSON()
    return route.fulfill({
      status: 200, contentType: 'application/json',
      body: JSON.stringify({
        settings: savedSettings || {
          content_width:'standard',hero_alignment:'center',hero_size:'large',section_spacing:'comfortable',
          gallery_columns:'3',default_gallery_view:'lista',default_theme:'escuro',
          dark_color_background:'#061522',dark_color_surface:'#0b2943',dark_color_text:'#eff7ff',dark_color_muted:'#a9bdcc',dark_color_accent:'#93c8f2',
          light_color_background:'#f5f2eb',light_color_surface:'#ffffff',light_color_text:'#24231f',light_color_muted:'#77746c',light_color_accent:'#657c62',
          show_bio_image:true,show_bio:true,show_references:true,custom_sections:[],
        },
        permissions:{canChange:true},
      }),
    })
  })
  await page.route('**/api/portfolio/', route => route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({categorias:[],referencias:[],frames:[],redes:[],sobre:{nome:'Luli Becker',frase:'Artista visual',bio:'Portfólio publicado'},marca:'',layout:{}})}))
  await page.goto('/painel',{waitUntil:'domcontentloaded'})
  await page.locator('.cms-nav').getByRole('button',{name:/Design do site/}).click()
  await page.getByRole('button',{name:/Voltar ao dashboard/}).click()
  await page.getByRole('button',{name:/Abrir janela flutuante/}).click()
  const floatingPreview = page.frameLocator('iframe[title^="Prévia flutuante em"]')
  await expect(floatingPreview.locator('.site-shell')).toHaveAttribute('data-layout-presentation', 'editorial')

  // A prévia do rodapé precisa acompanhar alterações feitas diretamente nos controles,
  // não apenas receber o estado inicial ou a comparação de um modelo.
  await page.getByRole('navigation', { name: 'Seções de aparência' }).getByRole('button', { name: /Experiência/ }).click()
  const liveExperience = page.locator('.cms-layout-field-group').filter({ has: page.getByRole('heading', { name: 'Experiência do visitante' }) })
  const inlinePreview = page.locator('.cms-layout-inline-preview')
  await inlinePreview.scrollIntoViewIfNeeded()
  const fullPreview = page.frameLocator('iframe[title^="Prévia completa do portfólio"]')
  await revealOption(liveExperience.getByLabel('Carrossel horizontal'))
  await liveExperience.getByLabel('Carrossel horizontal').click()
  await expect(floatingPreview.locator('.site-shell')).toHaveAttribute('data-layout-presentation', 'carousel')
  await expect(fullPreview.locator('.site-shell')).toHaveAttribute('data-layout-presentation', 'carousel')
  await revealOption(liveExperience.getByLabel('Lista editorial'))
  await liveExperience.getByLabel('Lista editorial').click()
  await expect(liveExperience.getByLabel('Lista editorial')).toBeChecked()
  await expect(floatingPreview.locator('.site-shell')).toHaveAttribute('data-layout-presentation', 'lista')
  await expect(fullPreview.locator('.site-shell')).toHaveAttribute('data-layout-presentation', 'lista')

  await page.getByRole('navigation', { name: 'Seções de aparência' }).getByRole('button', { name: /Modelos/ }).click()
  await expect(page.locator('.cms-layout-preset-card')).toHaveCount(LAYOUT_PRESETS.length)
  const tattooPreset = page.locator('.cms-layout-preset-card').filter({ hasText: 'Caderno de flashes' })
  await tattooPreset.getByRole('button', { name: /Visualizar modelo/ }).click()
  await expect(inlinePreview).toContainText('Caderno de flashes')
  // The full-width iframe at the bottom must receive the same selected preset,
  // not merely update the heading outside the iframe.
  await expect(fullPreview.locator('.site-shell')).toHaveAttribute('data-layout-presentation', 'tattoo-book')
  await expect(floatingPreview.locator('.site-shell')).toHaveAttribute('data-layout-presentation', 'tattoo-book')
  await expect(fullPreview.locator('.composer-hero h1')).toContainText('Luli Becker')
  await openPreviewOptions(page)
  await inlinePreview.getByRole('button',{name:'Conteúdo de exemplo',exact:true}).click()
  await expect(fullPreview.locator('.composer-hero h1')).toContainText('Maya Reis')
  await openPreviewOptions(page)
  await inlinePreview.getByRole('button',{name:'Meu conteúdo',exact:true}).click()
  await expect(fullPreview.locator('.composer-site')).toHaveClass(/mode-tattoo-book/)
  await expect(inlinePreview.getByRole('button', { name: 'Confirmar este layout' })).toBeVisible()
  await expect(page.locator('.cms-save-state')).toContainText('Alterações ainda não salvas')
  expect(savedSettings).toBeNull()
  await expect(page.locator('.cms-layout-section-library')).toHaveCount(0)
  await expect(page.locator('.cms-layout-custom-section')).toHaveCount(0)
  await inlinePreview.getByRole('button', { name: 'Confirmar este layout' }).click()
  await expect(fullPreview.locator('.composer-hero h1')).toContainText('Luli Becker')
  await page.getByRole('navigation', { name: 'Seções de aparência' }).getByRole('button', { name: /Experiência/ }).click()
  await expect(liveExperience.getByLabel('Flashbook')).toBeChecked()
  for (const [label,mode] of [['Carrossel horizontal','carousel'],['Mosaico irregular','masonry'],['Lista editorial','lista'],['Flashbook','tattoo-book']]) {
    await revealOption(liveExperience.getByLabel(label))
    await liveExperience.getByLabel(label).click()
    await expect.soft(liveExperience.getByLabel(label),mode).toBeChecked()
    await expect.soft(fullPreview.locator('.composer-site'),mode).toHaveAttribute('data-gallery-mode',mode)
    await expect.soft(floatingPreview.locator('.composer-site'),mode).toHaveAttribute('data-gallery-mode',mode)
  }
  await page.getByRole('navigation', { name: 'Seções de aparência' }).getByRole('button', { name: /Páginas e seções/ }).click()
  const contact=page.locator('fieldset').filter({has:page.locator('legend',{hasText:'Seção de contato'})})
  await revealOption(contact.getByLabel('Ocultar contato'))
  await contact.getByLabel('Ocultar contato').click()
  await expect.soft(fullPreview.locator('#contato')).toHaveCount(0)
  await contact.getByLabel('Mostrar contato').click()
  await expect.soft(fullPreview.locator('#contato')).toBeVisible()
  await expect(page.locator('.cms-save-state')).toContainText('Alterações ainda não salvas')
  await page.getByRole('button',{name:'Salvar personalização'}).click()
  await expect.poll(()=>savedSettings?.presentation_mode).toBe('tattoo-book')
  expect(savedSettings.gallery_view_count).toBe('1')
  expect(savedSettings.gallery_secondary_mode).not.toBe('tattoo-book')
  expect(savedSettings.page_schema.pages[0].sections.map(section => section.type)).toContain('tattoo-flash')
  expect(savedSettings.page_schema.pages[0].sections.map(section => section.type)).not.toContain('gallery')
  expect(savedSettings.page_schema.pages[0].sections.every(section=>!section.items?.length)).toBe(true)
  expect(savedSettings.custom_sections).toEqual([])
})


test('Design carrega as duas experiências já existentes no portfólio da artista', async ({ page }) => {
  await mockDashboard(page)
  await page.route('**/api/cms/layout/', route => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({
      settings: {
        default_gallery_view: 'lista',
        presentation_mode: 'lista',
        gallery_view_count: '2',
        gallery_secondary_mode: 'grade',
      },
      permissions: { canChange: true },
    }),
  }))
  await page.route('**/api/portfolio/', route => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ categorias: [], referencias: [], frames: [], redes: [], sobre: { nome: 'Luli Becker' }, marca: '', layout: { presentation_mode: 'lista', gallery_view_count: '2', gallery_secondary_mode: 'grade' } }),
  }))
  await page.goto('/painel', { waitUntil: 'domcontentloaded' })
  await page.locator('.cms-nav').getByRole('button', { name: /Design do site/ }).click()
  await page.getByRole('button',{name:/Voltar ao dashboard/}).click()
  await page.getByRole('navigation', { name: 'Seções de aparência' }).getByRole('button', { name: /Experiência/ }).click()
  const experience = page.locator('.cms-layout-field-group').filter({ has: page.getByRole('heading', { name: 'Experiência do visitante' }) })
  await expect(experience.locator('.cms-layout-field').filter({ hasText: 'Forma principal de explorar as obras' }).getByLabel('Lista editorial')).toBeChecked()
  await expect(experience.locator('.cms-layout-field').filter({ hasText: 'Quantidade de experiências de galeria' }).getByLabel('Duas experiências')).toBeChecked()
  await expect(experience.locator('.cms-layout-field').filter({ hasText: 'Segunda forma de explorar' }).getByLabel('Grade visual')).toBeChecked()
})

test('selecionar um modelo substitui as opções antigas pelas configurações completas do modelo', async ({ page }) => {
  await mockDashboard(page)
  await page.route('**/api/cms/layout/', route => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({
      settings: {
        content_width: 'compact', hero_alignment: 'center', hero_size: 'large',
        section_spacing: 'compact', gallery_columns: '4', presentation_mode: 'carousel',
        gallery_view_count: '2', gallery_secondary_mode: 'filmstrip', navigation_mode: 'curtain',
        default_theme: 'escuro', heading_font: 'playfair', body_font: 'lora',
        navigation_font: 'manrope', show_bio: false, show_bio_image: true,
        show_references: true, show_contact: false, custom_sections: [],
      },
      permissions: { canChange: true },
    }),
  }))
  await page.route('**/api/portfolio/', route => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ categorias: [], referencias: [], frames: [], redes: [], sobre: null, marca: '', layout: {} }),
  }))
  await page.goto('/painel', { waitUntil: 'domcontentloaded' })
  await page.locator('.cms-nav').getByRole('button', { name: /Design do site/ }).click()
  await page.getByRole('button',{name:/Voltar ao dashboard/}).click()
  const model = page.locator('.cms-layout-preset-card').filter({ hasText: 'Estudo de caso / design' })
  await model.getByRole('button', { name: /Visualizar modelo/ }).click()
  await page.locator('.cms-layout-inline-preview').getByRole('button', { name: 'Confirmar este layout' }).click()

  await page.getByRole('navigation', { name: 'Seções de aparência' }).getByRole('button', { name: /Composição/ }).click()
  const composition = page.locator('.cms-layout-field-group').filter({ has: page.getByRole('heading', { name: 'Composição' }) })
  await expect(composition.locator('input[name="content_width"][value="wide"]')).toBeChecked()
  await expect(composition.locator('input[name="hero_alignment"][value="left"]')).toBeChecked()
  await expect(composition.locator('input[name="hero_size"][value="compact"]')).toBeChecked()
  await expect(composition.locator('input[name="gallery_columns"]')).toHaveCount(0)

  await page.getByRole('navigation', { name: 'Seções de aparência' }).getByRole('button', { name: /Experiência/ }).click()
  const experience = page.locator('.cms-layout-field-group').filter({ has: page.getByRole('heading', { name: 'Experiência do visitante' }) })
  await expect(experience.getByLabel('Grid suíço')).toBeChecked()
  await expect(experience.getByLabel('Uma experiência')).toBeChecked()
  await expect(experience.locator('input[name="navigation_mode"][value="topbar"]')).toBeChecked()
  await expect(experience.getByLabel('Claro')).toBeChecked()

  await page.getByRole('navigation', { name: 'Seções de aparência' }).getByRole('button', { name: /Páginas e seções/ }).click()
  const content = page.locator('.cms-layout-field-group').filter({ has: page.getByRole('heading', { name: 'Conteúdo e seções' }) })
  await expect(content.getByLabel('Mostrar biografia')).toBeChecked()
  await expect(content.getByLabel('Ocultar imagem')).toBeChecked()
  await expect(content.getByLabel('Mostrar referências')).toBeChecked()
  await expect(content.getByLabel('Mostrar contato')).toBeChecked()

  await page.getByRole('navigation', { name: 'Seções de aparência' }).getByRole('button', { name: /Identidade/ }).click()
  await page.getByRole('group',{name:'Área da identidade'}).getByRole('button',{name:'Fontes',exact:true}).click()
  const typography = page.locator('.cms-layout-field-group').filter({ has: page.getByRole('heading', { name: 'Tipografia' }) })
  await expect(typography.getByRole('radio', { name: /Space Grotesk Geométrica e moderna/,includeHidden:true })).toBeChecked()
  await expect(typography.getByRole('radio', { name: /IBM Plex Sans Técnica, precisa e editorial/,includeHidden:true })).toBeChecked()
  await expect(typography.getByRole('radio', { name: /IBM Plex Mono Monoespaçada, técnica e numerada/,includeHidden:true })).toBeChecked()
})


test('opções de visualização oferecem modos artísticos além de lista e grade', async ({ page }) => {
  await mockDashboard(page)
  await page.route('**/api/cms/layout/', route => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({
      settings: { presentation_mode: 'swiss', gallery_view_count: '2', gallery_secondary_mode: 'carousel' },
      permissions: { canChange: true },
    }),
  }))
  await page.route('**/api/portfolio/', route => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ categorias: [], referencias: [], frames: [], redes: [], sobre: null, marca: '', layout: {} }),
  }))
  await page.goto('/painel', { waitUntil: 'domcontentloaded' })
  await page.locator('.cms-nav').getByRole('button', { name: /Design do site/ }).click()
  await page.getByRole('button',{name:/Voltar ao dashboard/}).click()
  await page.getByRole('navigation', { name: 'Seções de aparência' }).getByRole('button', { name: /Experiência/ }).click()
  const experience = page.locator('.cms-layout-field-group').filter({ has: page.getByRole('heading', { name: 'Experiência do visitante' }) })
  await expect(experience.getByRole('radio', { name: /Grid suíço/, includeHidden:true })).toBeChecked()
  const secondary = experience.locator('.cms-layout-field').filter({ hasText: 'Segunda forma de explorar' })
  await revealField(secondary)
  await expect(secondary.getByRole('radio', { name: /Carrossel horizontal/ })).toBeChecked()
  await revealField(secondary)
  await expect(secondary.getByRole('radio', { name: /Mosaico irregular/ })).toBeVisible()
  await revealField(secondary)
  await expect(secondary.getByRole('radio', { name: /Grade visual/ })).toBeVisible()
})

test('voltar aos modelos após personalizar continua atualizando a prévia completa', async ({ page }) => {
  await mockDashboard(page)
  await page.route('**/api/cms/layout/', route => route.fulfill({
    status:200,contentType:'application/json',body:JSON.stringify({settings:{presentation_mode:'lista',gallery_view_count:'2',gallery_secondary_mode:'grade',custom_sections:[]},permissions:{canChange:true}}),
  }))
  await page.route('**/api/portfolio/',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({categorias:[],referencias:[],frames:[],redes:[],sobre:{nome:'Luli Becker',frase:'Artista visual',bio:'Portfólio real'},layout:{presentation_mode:'lista'}})}))
  await page.goto('/painel',{waitUntil:'domcontentloaded'})
  await page.locator('.cms-nav').getByRole('button',{name:/Design do site/}).click()
  await page.getByRole('button',{name:/Voltar ao dashboard/}).click()
  const tabs=page.getByRole('navigation',{name:'Seções de aparência'})
  const inline=page.locator('.cms-layout-inline-preview')
  const frame=page.frameLocator('iframe[title^="Prévia completa do portfólio"]')
  const selectModel=async(title,mode)=>{
    await tabs.getByRole('button',{name:/Modelos/}).click()
    await page.locator('.cms-layout-preset-card').filter({hasText:title}).getByRole('button',{name:/Visualizar modelo/}).click()
    await expect(frame.locator('.composer-site')).toHaveAttribute('data-gallery-mode',mode)
    await expect(frame.locator(mode==='tattoo-book'?'#block-tattoo-flash':'.composer-gallery')).toBeVisible()
    await inline.getByRole('button',{name:'Confirmar este layout'}).click()
    await expect(frame.locator('.composer-site')).toHaveAttribute('data-gallery-mode',mode)
    await expect(frame.locator('.composer-hero h1')).toHaveText('Luli Becker')
  }
  await selectModel('Caderno de flashes','tattoo-book')
  await tabs.getByRole('button',{name:/Experiência/}).click()
  await revealOption(page.locator('input[name="presentation_mode"][value="lista"]'))
  await page.locator('input[name="presentation_mode"][value="lista"]').click()
  await expect(page.locator('input[name="presentation_mode"][value="lista"]')).toBeChecked()
  await expect(frame.locator('.composer-site')).toHaveAttribute('data-gallery-mode','lista')
  await tabs.getByRole('button',{name:/Composição/}).click()
  await revealOption(page.locator('input[name="hero_alignment"][value="center"]'))
  await page.locator('input[name="hero_alignment"][value="center"]').click()
  await expect(frame.locator('.site-shell')).toHaveAttribute('data-layout-hero-align','center')
  // Brand navigation must retain preview mode instead of opening the immutable public site.
  await expect(frame.locator('.composer-brand')).toHaveAttribute('href',/layout_preview_live=1/)
  await frame.locator('.composer-brand').click()
  await expect(frame.locator('.composer-site')).toHaveAttribute('data-gallery-mode','lista')
  await selectModel('Estudo de caso / design','swiss')
  await tabs.getByRole('button',{name:/Experiência/}).click()
  await expect(page.locator('input[name="presentation_mode"][value="swiss"]')).toBeChecked()
  await selectModel('Ateliê / obra em série','masonry')
  await tabs.getByRole('button',{name:/Experiência/}).click()
  await expect(page.locator('input[name="presentation_mode"][value="masonry"]')).toBeChecked()
})

test('modelo experimental continua editável em todas as abas antes de confirmar e ao voltar a Modelos', async ({ page }) => {
  let publishedSettings=null
  await mockDashboard(page)
  await page.route('**/api/cms/layout/',route=>{
    if(route.request().method()==='PATCH')publishedSettings=route.request().postDataJSON()
    return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({settings:publishedSettings||{presentation_mode:'lista',gallery_view_count:'2',gallery_secondary_mode:'grade',custom_sections:[]},permissions:{canChange:true}})})
  })
  await page.route('**/api/portfolio/',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({categorias:[],referencias:[],frames:[],redes:[],sobre:{nome:'Luli Becker',frase:'Artista visual',bio:'Portfólio real'},layout:{presentation_mode:'lista'}})}))
  await page.goto('/painel',{waitUntil:'domcontentloaded'})
  await page.locator('.cms-nav').getByRole('button',{name:/Design do site/}).click()
  await page.getByRole('button',{name:/Voltar ao dashboard/}).click()
  const tabs=page.getByRole('navigation',{name:'Seções de aparência'})
  const frame=page.frameLocator('iframe[title^="Prévia completa do portfólio"]')
  const inline=page.locator('.cms-layout-inline-preview')
  const select=title=>page.locator('.cms-layout-preset-card').filter({hasText:title}).getByRole('button',{name:/Visualizar modelo/}).click()
  await select('Caderno de flashes')
  await expect(frame.locator('.composer-hero h1')).toHaveText('Luli Becker')
  await openPreviewOptions(page)
  await inline.getByRole('button',{name:'Conteúdo de exemplo',exact:true}).click()
  await expect(frame.locator('.composer-hero h1')).toHaveText('Maya Reis')
  await expect(frame.locator('.composer-site')).toHaveAttribute('data-gallery-mode','tattoo-book')
  await tabs.getByRole('button',{name:/Experiência/}).click()
  await expect(page.locator('input[name="presentation_mode"][value="tattoo-book"]')).toBeChecked()
  await revealOption(page.locator('input[name="presentation_mode"][value="carousel"]'))
  await page.locator('input[name="presentation_mode"][value="carousel"]').click()
  await expect(frame.locator('.composer-site')).toHaveAttribute('data-gallery-mode','carousel')
  await expect(frame.locator('.composer-hero h1')).toHaveText('Maya Reis')
  await tabs.getByRole('button',{name:/Composição/}).click()
  await revealOption(page.locator('input[name="hero_alignment"][value="center"]'))
  await page.locator('input[name="hero_alignment"][value="center"]').click()
  await expect(frame.locator('.site-shell')).toHaveAttribute('data-layout-hero-align','center')
  await tabs.getByRole('button',{name:/Identidade/}).click()
  await page.getByRole('button',{name:'Aplicar paleta Oliva e papel'}).click()
  await expect(frame.locator('.site-shell')).toHaveCSS('background-color','rgb(23, 25, 18)')
  await tabs.getByRole('button',{name:/Modelos/}).click()
  await expect(frame.locator('.site-shell')).toHaveCSS('background-color','rgb(23, 25, 18)')
  await tabs.getByRole('button',{name:/Identidade/}).click()
  await page.getByRole('button',{name:'Tema claro',exact:true}).click()
  await expect(frame.locator('.site-shell')).not.toHaveCSS('background-color','rgb(23, 25, 18)')
  const selectedBackground=await frame.locator('.site-shell').evaluate(el=>getComputedStyle(el).backgroundColor)
  await tabs.getByRole('button',{name:/Composição/}).click()
  await expect(frame.locator('.site-shell')).toHaveCSS('background-color',selectedBackground)
  await tabs.getByRole('button',{name:/Identidade/}).click()
  await page.getByRole('button',{name:'Tema escuro',exact:true}).click()
  await expect(frame.locator('.site-shell')).toHaveCSS('background-color','rgb(23, 25, 18)')
  await tabs.getByRole('button',{name:/Modelos/}).click()
  await expect(frame.locator('.composer-site')).toHaveAttribute('data-gallery-mode','carousel')
  await select('Caderno de flashes')
  await expect(frame.locator('.composer-site')).toHaveAttribute('data-gallery-mode','carousel')
  await expect(inline).toContainText('Caderno de flashes')
  await inline.getByRole('button',{name:'Confirmar este layout'}).click()
  await expect(frame.locator('.composer-hero h1')).toHaveText('Maya Reis')
  await openPreviewOptions(page)
  await inline.getByRole('button',{name:'Meu conteúdo',exact:true}).click()
  await expect(frame.locator('.composer-hero h1')).toHaveText('Luli Becker')
  await expect(frame.locator('.composer-site')).toHaveAttribute('data-gallery-mode','carousel')
  await openPreviewOptions(page)
  await inline.getByRole('button',{name:'Conteúdo de exemplo'}).click()
  await expect(frame.locator('.composer-hero h1')).toHaveText('Maya Reis')
  await expect(frame.locator('.composer-site')).toHaveAttribute('data-gallery-mode','carousel')
  expect(publishedSettings).toBeNull()
  await page.getByRole('button',{name:'Salvar personalização'}).click()
  await expect.poll(()=>publishedSettings?.presentation_mode).toBe('carousel')
  expect(publishedSettings.hero_alignment).toBe('center')
  expect(publishedSettings.dark_color_background).toBe('#171912')
  expect(publishedSettings.custom_sections).toEqual([])
  expect(JSON.stringify(publishedSettings)).not.toContain('Maya Reis')
  await expect(frame.locator('.composer-hero h1')).toHaveText('Luli Becker')
  await tabs.getByRole('button',{name:/Modelos/}).click()
  await select('Estudo de caso / design')
  await expect(frame.locator('.composer-site')).toHaveAttribute('data-gallery-mode','swiss')
  await tabs.getByRole('button',{name:/Experiência/}).click()
  await expect(page.locator('input[name="presentation_mode"][value="swiss"]')).toBeChecked()
  await inline.getByRole('button',{name:'Voltar sem escolher'}).click()
  await expect(frame.locator('.composer-site')).toHaveAttribute('data-gallery-mode','carousel')
})

test('hover compara o estado atual e a alteração sem editar o rascunho', async ({ page }) => {
  await mockDashboard(page)
  await page.route('**/api/cms/layout/',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({settings:{hero_alignment:'center',gallery_columns:'3'},permissions:{canChange:true}})}))
  await page.route('**/api/portfolio/',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({categorias:[],referencias:[],frames:[],redes:[],sobre:null,layout:{}})}))
  await page.goto('/painel',{waitUntil:'domcontentloaded'})
  await page.locator('.cms-nav').getByRole('button',{name:/Design do site/}).click()
  await page.getByRole('button',{name:/Voltar ao dashboard/}).click()
  await page.getByRole('navigation',{name:'Seções de aparência'}).getByRole('button',{name:/Composição/}).click()
  const left=page.locator('.cms-layout-option').filter({has:page.locator('input[name="hero_alignment"][value="left"]')})
  await revealOption(left)
  await left.hover()
  const modal=page.locator('.cms-layout-hover-preview')
  const preview=modal.frameLocator('iframe')
  const main=page.frameLocator('iframe[title^="Prévia completa do portfólio"]')
  await expect(modal).toHaveAttribute('data-comparison-phase','before')
  await expect(preview.locator('.site-shell')).toHaveAttribute('data-layout-hero-align','center')
  await expect(modal.locator('.cms-hover-comparison')).toContainText('Antes')
  await expect(modal.locator('.cms-hover-comparison')).toContainText('Depois')
  await expect(modal).toHaveAttribute('data-comparison-phase','after')
  await expect(preview.locator('.site-shell')).toHaveAttribute('data-layout-hero-align','left')
  await expect(main.locator('.site-shell')).toHaveAttribute('data-layout-hero-align','center')
  await expect(left.locator('input')).not.toBeChecked()
  await expect(modal.locator('iframe')).toHaveCount(1)
  await expect(modal).toHaveAttribute('data-comparison-phase','before',{timeout:7000})
  await expect(preview.locator('.site-shell')).toHaveAttribute('data-layout-hero-align','center')
  await expect(modal).toHaveAttribute('data-comparison-phase','after')
  await expect(preview.locator('.site-shell')).toHaveAttribute('data-layout-hero-align','left')
  await page.getByRole('navigation',{name:'Seções de aparência'}).getByRole('button',{name:/Modelos/}).hover()
  await expect(modal).toBeHidden()
})

test('colunas aparecem somente nas experiências que consomem a configuração', async ({ page }) => {
  await mockDashboard(page)
  await page.route('**/api/cms/layout/',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({settings:{presentation_mode:'carousel',gallery_view_count:'1',gallery_secondary_mode:'grade',gallery_columns:'3'},permissions:{canChange:true}})}))
  await page.route('**/api/portfolio/',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({categorias:[],referencias:[],frames:[],redes:[],sobre:null,layout:{}})}))
  await page.goto('/painel',{waitUntil:'domcontentloaded'})
  await page.locator('.cms-nav').getByRole('button',{name:/Design do site/}).click()
  await page.getByRole('button',{name:/Voltar ao dashboard/}).click()
  const tabs=page.getByRole('navigation',{name:'Seções de aparência'})
  const columns=page.locator('input[name="gallery_columns"]')
  const composition=()=>tabs.getByRole('button',{name:/Composição/}).click()
  const experience=()=>tabs.getByRole('button',{name:/Experiência/}).click()
  await composition()
  await expect(columns).toHaveCount(0)
  await experience()
  await revealOption(page.locator('input[name="gallery_view_count"][value="2"]'))
  await page.locator('input[name="gallery_view_count"][value="2"]').click()
  await composition()
  await expect(columns).toHaveCount(3)
  await revealOption(page.locator('input[name="gallery_columns"][value="4"]'))
  await page.locator('input[name="gallery_columns"][value="4"]').click()
  const frame=page.frameLocator('iframe[title^="Prévia completa do portfólio"]')
  await expect(frame.locator('.site-shell')).toHaveAttribute('data-layout-presentation','grade')
  await expect(frame.locator('.site-shell')).toHaveAttribute('data-layout-gallery-columns','4')
  await experience()
  await revealOption(page.locator('input[name="gallery_view_count"][value="1"]'))
  await page.locator('input[name="gallery_view_count"][value="1"]').click()
  await composition()
  await expect(columns).toHaveCount(0)
  for(const mode of ['grade','masonry','brutalist','lista','swiss','tattoo-book','filmstrip','museum','immersive','editorial','stack','spotlight','timeline','cinematic']){
    await experience()
    await revealOption(page.locator('input[name="presentation_mode"][value="'+mode+'"]'))
    await page.locator('input[name="presentation_mode"][value="'+mode+'"]').click()
    await composition()
    await expect.soft(columns,mode).toHaveCount(['grade','masonry','brutalist'].includes(mode)?3:0)
  }
})

test('hover navega até as obras reais nos dois estados e não rola o CMS', async ({ page }) => {
  await mockDashboard(page)
  await page.route('**/api/cms/layout/',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({settings:{presentation_mode:'lista'},permissions:{canChange:true}})}))
  await page.route('**/api/portfolio/',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({categorias:[],referencias:[],frames:[],redes:[],sobre:null,layout:{}})}))
  await page.goto('/painel',{waitUntil:'domcontentloaded'})
  await page.locator('.cms-nav').getByRole('button',{name:/Design do site/}).click()
  await page.getByRole('button',{name:/Voltar ao dashboard/}).click()
  await page.locator('.cms-layout-preset-card').filter({hasText:'Ateliê / obra em série'}).getByRole('button',{name:/Visualizar modelo/}).click()
  await openPreviewOptions(page)
  await page.getByRole('group',{name:'Conteúdo da prévia'}).getByRole('button',{name:'Completar com exemplos'}).click()
  await page.getByRole('navigation',{name:'Seções de aparência'}).getByRole('button',{name:/Experiência/}).click()
  const option=page.locator('.cms-layout-option').filter({hasText:'Carrossel horizontal'})
  await revealOption(option)
  await option.scrollIntoViewIfNeeded()
  const pageScroll=await page.evaluate(()=>window.scrollY)
  await revealOption(option)
  await option.hover()
  const modal=page.locator('.cms-layout-hover-preview')
  const frame=modal.locator('iframe')
  const geometry=()=>frame.evaluate(element=>{
    const doc=element.contentDocument
    const target=doc?.querySelector('.composer-gallery .obras-lista')
    if(!target)return false
    const rect=target.getBoundingClientRect()
    const scale=element.getBoundingClientRect().width/element.contentWindow.innerWidth
    const visibleHeight=element.closest('.cms-layout-hover-preview-frame').clientHeight/scale
    return doc.documentElement.dataset.hoverPreviewFocus==='gallery' && element.contentWindow.scrollY>100 && rect.top<visibleHeight*.65 && rect.bottom>0
  })
  await expect(modal).toHaveAttribute('data-comparison-phase','before')
  await expect.poll(geometry).toBe(true)
  await expect(modal).toHaveAttribute('data-comparison-phase','after')
  await expect.poll(geometry).toBe(true)
  await expect(frame.contentFrame().locator('.composer-site')).toHaveAttribute('data-gallery-mode','carousel')
  await expect.poll(()=>page.evaluate(()=>window.scrollY)).toBe(pageScroll)
  await expect(option.locator('input')).not.toBeChecked()
})

test('edição visual sincroniza design e estrutura, preservando modo visitante', async ({page})=>{
 let saved=null
 await mockDashboard(page)
 await page.route('**/api/cms/layout/',route=>{
  if(route.request().method()==='PATCH')saved=route.request().postDataJSON()
  return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({settings:saved||{presentation_mode:'lista',page_schema:{version:1,pages:[{id:'inicio',slug:'inicio',title:'Início',published:true,sections:[{id:'hero',type:'hero',settings:{}},{id:'obras',type:'gallery',settings:{}},{id:'contato',type:'contact',settings:{}}]}]}},permissions:{canChange:true}})})
 })
 await page.route('**/api/portfolio/',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({categorias:[],referencias:[],frames:[],redes:[],sobre:{nome:'Luli Becker',bio:'Arte'},layout:{}})}))
 await page.goto('/painel',{waitUntil:'domcontentloaded'})
 await page.locator('.cms-nav').getByRole('button',{name:/Design do site/}).click()
 const preview=page.locator('.cms-layout-inline-preview')
 await expect(preview.getByRole('button',{name:'Editar visualmente'})).toHaveAttribute('aria-pressed','true')
 const frame=preview.frameLocator('iframe')
 await frame.locator('#obras').click({position:{x:12,y:12}})
 await expect(frame.getByLabel('Selecionar seção')).toHaveValue('obras')
 const panel=frame.getByRole('complementary',{name:'Design da seção'})
 await expect(panel).toBeVisible()
 const align=panel.locator('.visual-option-group:has(>fieldset[aria-label="Alinhamento desta seção"])')
 await align.locator('summary').click()
 await align.locator('fieldset[aria-label="Alinhamento desta seção"]').getByRole('button',{name:'Direita',exact:true}).click()
 await expect(frame.locator('#obras')).toHaveCSS('text-align','right')
 const globalSettings=panel.locator('details[data-design-group="global"]')
 await expect(globalSettings).toHaveCount(1)
 await globalSettings.locator(':scope > summary').click()
 await expect(globalSettings).toHaveAttribute('open','')
 const carouselGroup=globalSettings.locator('details[data-design-scope="global"][data-design-field="presentation_mode"]')
 await expect(carouselGroup).toHaveCount(1)
 await carouselGroup.locator(':scope > summary').click()
 await expect(carouselGroup).toHaveAttribute('open','')
 await carouselGroup.getByRole('button',{name:'Carrossel horizontal',exact:true}).click()
 await expect(frame.locator('.composer-site')).toHaveAttribute('data-gallery-mode','carousel')
 await panel.getByText('Organização e ações',{exact:true}).click()
 await panel.getByRole('button',{name:'Duplicar seção'}).click()
 await expect(frame.locator('.composer-gallery')).toHaveCount(2)
 await panel.getByRole('button',{name:'Adicionar seção'}).click()
 await panel.getByRole('group',{name:'Tipos de seção',exact:true}).getByRole('button',{name:'Texto editorial',exact:true}).click()
 await panel.getByRole('button',{name:'Adicionar ao rascunho'}).click()
 await expect(frame.locator('.composer-rich-text')).toHaveCount(1)
 await panel.getByText('Organizar seções',{exact:true}).click()
 await panel.getByRole('button',{name:'Mover Galeria para cima'}).first().click()
 await expect(frame.locator('.composer-site > .composer-section').first()).toHaveClass(/composer-gallery/)
 expect(saved).toBeNull()
 await preview.getByRole('button',{name:'Modo visitante'}).click()
 await expect(frame.locator('.visual-editor-ui')).toHaveCount(0)
 await expect(frame.locator('.composer-gallery')).toHaveCount(2)
 await page.getByRole('navigation',{name:'Seções de aparência'}).getByRole('button',{name:/Experiência/}).click()
 await expect(page.locator('input[name="presentation_mode"][value="carousel"]')).toBeChecked()
 await page.getByRole('button',{name:'Salvar design',exact:true}).click()
 await expect.poll(()=>saved?.presentation_mode).toBe('carousel')
 expect(saved.page_schema.pages[0].sections).toHaveLength(5)
 expect(saved.page_schema.pages[0].sections.find(section=>section.id==='obras').settings.align).toBe('right')
})

test('tamanho da seção tem controles acessíveis, restaura e persiste no rascunho', async ({page})=>{
 let saved=null
 await mockDashboard(page)
 await page.route('**/api/cms/layout/',route=>{
  if(route.request().method()==='PATCH')saved=route.request().postDataJSON()
  return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({settings:saved||{page_schema:{version:1,engine:'modular',pages:[{id:'inicio',slug:'inicio',title:'Início',published:true,sections:[{id:'imagem',type:'image',settings:{title:'Estudo',image_url:'/media/a.jpg',ratio:'landscape'}},{id:'contato',type:'contact',settings:{title:'Contato'}}]}]}},permissions:{canChange:true}})})
 })
 await page.route('**/api/portfolio/',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({categorias:[],referencias:[],frames:[],redes:[],sobre:{nome:'Pessoa',bio:''},layout:{}})}))
 await page.goto('/painel',{waitUntil:'domcontentloaded'})
 await page.locator('.cms-nav').getByRole('button',{name:/Design do site/}).click()
 const frame=page.locator('.cms-layout-inline-preview').frameLocator('iframe')
 await expect(frame.locator('.site-shell')).toBeVisible({timeout:30000})
 await frame.locator('#imagem').click({position:{x:12,y:12}})
 const panel=frame.getByRole('complementary',{name:'Design da seção'})
 const size=panel.locator('details.visual-section-size')
 await size.locator('summary').click()
 await size.getByRole('group',{name:'Largura da seção'}).getByRole('button',{name:'75%'}).click()
 await expect(frame.locator('#imagem')).toHaveAttribute('data-designer-width','75')
 await size.getByRole('group',{name:'Altura mínima da seção'}).getByRole('button',{name:'400 px'}).click()
 await expect(frame.locator('#imagem')).toHaveAttribute('data-designer-height','400')
 await expect(size.locator('summary')).toContainText('Largura 75% · Altura mínima 400 px')
 await size.getByRole('button',{name:'Restaurar tamanho original'}).click()
 await expect.poll(()=>frame.locator('#imagem').getAttribute('data-designer-width')).toBeNull()
 await expect.poll(()=>frame.locator('#imagem').getAttribute('data-designer-height')).toBeNull()
 await size.getByRole('group',{name:'Largura da seção'}).getByRole('button',{name:'50%'}).click()
 await size.getByRole('group',{name:'Altura mínima da seção'}).getByRole('button',{name:'560 px'}).click()
 await page.getByRole('button',{name:'Salvar design',exact:true}).click()
 await expect.poll(()=>saved?.page_schema?.pages?.[0]?.sections?.find(section=>section.id==='imagem')?.settings?.width_percent).toBe('50')
 expect(saved.page_schema.pages[0].sections.find(section=>section.id==='imagem').settings.min_height).toBe('560')
 await page.reload({waitUntil:'domcontentloaded'})
 await page.locator('.cms-nav').getByRole('button',{name:/Design do site/}).click()
 await expect(frame.locator('.site-shell')).toBeVisible({timeout:30000})
 await frame.locator('#imagem').click({position:{x:12,y:12}})
 await expect(frame.locator('#imagem')).toHaveAttribute('data-designer-width','50')
 await expect(frame.locator('#imagem')).toHaveAttribute('data-designer-height','560')
 await expect(frame.getByRole('complementary',{name:'Design da seção'}).locator('details.visual-section-size summary')).toContainText('Largura 50% · Altura mínima 560 px')
})

test('modo foco mantém o mesmo iframe e o rascunho com menus laterais independentes', async ({page})=>{
 await mockDashboard(page)
 await page.route('**/api/cms/layout/',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({settings:{presentation_mode:'lista',hero_alignment:'center'},permissions:{canChange:true}})}))
 await page.route('**/api/portfolio/',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({categorias:[],referencias:[],frames:[],redes:[],sobre:{nome:'Luli Becker',bio:'Arte'},layout:{}})}))
 await page.goto('/painel',{waitUntil:'domcontentloaded'})
 await page.locator('.cms-nav').getByRole('button',{name:/Design do site/}).click()
 const iframe=page.locator('iframe[title^="Prévia completa do portfólio"]')
 await expect(iframe.contentFrame().locator('.site-shell')).toBeVisible()
 await iframe.evaluate(element=>element.dataset.focusTest='original')
 const focus=page.getByRole('dialog',{name:'Editor em foco'})
 await expect(focus).toBeVisible()
 await expect(focus.locator('#cms-layout-focus-sidebar')).toBeHidden()
 await expect(iframe.contentFrame().locator('.visual-editor-ui')).toHaveCount(1)
 await expect(iframe).toHaveAttribute('data-focus-test','original')
 const tabs=focus.getByRole('navigation',{name:'Seções de aparência'})
 await tabs.getByRole('button',{name:/Composição/}).click()
 await revealOption(focus.locator('input[name="hero_alignment"][value="left"]'))
 await focus.locator('input[name="hero_alignment"][value="left"]').click()
 await expect(iframe.contentFrame().locator('.site-shell')).toHaveAttribute('data-layout-hero-align','left')
 await expect(focus.locator('.cms-layout-focus-title')).toContainText('Alterações não salvas')
 const before=await iframe.boundingBox()
 await focus.getByRole('button',{name:'Recolher menu'}).click()
 await expect(focus.locator('#cms-layout-focus-sidebar')).toBeHidden()
 await expect.poll(async()=>Math.abs((await iframe.boundingBox()).width-before.width)).toBeLessThan(2)
 await expect.poll(()=>iframe.evaluate(el=>Math.abs(el.clientWidth-el.getBoundingClientRect().width))).toBeLessThan(2)
 await focus.getByRole('button',{name:'Mostrar menu'}).click()
 await expect(tabs).toBeVisible()
 await focus.getByRole('button',{name:'Modo visitante',exact:true}).click()
 await expect(iframe.contentFrame().locator('.visual-editor-ui')).toHaveCount(0)
 await focus.getByRole('button',{name:/Voltar ao dashboard/}).click()
 await expect(focus).toHaveCount(0)
 await expect(iframe).toHaveAttribute('data-focus-test','original')
 await expect(iframe.contentFrame().locator('.site-shell')).toHaveAttribute('data-layout-hero-align','left')
 await expect(page.locator('input[name="hero_alignment"][value="left"]')).toBeChecked()
 await page.locator('.cms-layout-heading-actions').getByRole('button',{name:/Modo foco/}).click()
 await expect(focus).toBeVisible()
 await expect(iframe).toHaveAttribute('data-focus-test','original')
 await expect(iframe.contentFrame().locator('.site-shell')).toHaveAttribute('data-layout-hero-align','left')
 await page.keyboard.press('Escape')
 await expect(focus).toHaveCount(0)
 await expect(page.locator('.cms-nav')).toBeVisible()
})

test('Design abre em foco no celular com acesso ao dashboard',async({page})=>{
 await page.setViewportSize({width:390,height:844})
 await mockDashboard(page)
 await page.route('**/api/cms/layout/',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({settings:{},permissions:{canChange:true}})}))
 await page.route('**/api/portfolio/',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({categorias:[],referencias:[],frames:[],redes:[],sobre:{nome:'Artista',bio:'Arte'},layout:{}})}))
 await page.goto('/painel',{waitUntil:'domcontentloaded'})
 await page.locator('.cms-nav').getByRole('button',{name:/Design do site/}).click()
 const focus=page.getByRole('dialog',{name:'Editor em foco'})
 await expect(focus).toBeVisible()
 await expect(focus.locator('#cms-layout-focus-sidebar')).toBeHidden()
 await focus.getByRole('button',{name:'Mais',exact:true}).click()
 await focus.getByRole('button',{name:'Mostrar menu'}).click()
 await expect(focus.locator('#cms-layout-focus-sidebar')).toBeVisible()
 await expect(focus.getByRole('navigation',{name:'Seções de aparência'})).toBeVisible()
 await focus.getByRole('button',{name:/Voltar ao dashboard/}).click()
 await expect(focus).toHaveCount(0)
 await expect(page.locator('.cms-nav')).toBeVisible()
})

test('conteúdo real é padrão e exemplos complementares não alteram nem são salvos no rascunho',async({page})=>{
 let saved=null
 await mockDashboard(page)
 const settings={presentation_mode:'lista',page_schema:{version:1,pages:[{id:'inicio',slug:'inicio',title:'Início',published:true,sections:[{id:'hero',type:'hero',settings:{}},{id:'obras',type:'gallery',settings:{}},{id:'referencias',type:'references',settings:{}},{id:'texto',type:'rich-text',settings:{}},{id:'contato',type:'contact',settings:{}}]}]}}
 await page.route('**/api/cms/layout/',route=>{
  if(route.request().method()==='PATCH')saved=route.request().postDataJSON()
  return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({settings:saved||settings,permissions:{canChange:true}})})
 })
 await page.route('**/api/portfolio/',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({categorias:[{titulo:'Minha série',chave:'minha-serie',obras:[{titulo:'Minha obra',descricao:'Meu texto autoral',imagem:'https://example.com/obra.jpg'}]},{titulo:'Série vazia',chave:'serie-vazia',obras:[]}],referencias:[],frames:[],redes:[],sobre:{nome:'Luli Becker',frase:'Artista visual',bio:'Meu texto real'},layout:settings})}))
 await page.goto('/painel',{waitUntil:'domcontentloaded'})
 await page.locator('.cms-nav').getByRole('button',{name:/Design do site/}).click()
 const focus=page.getByRole('dialog',{name:'Editor em foco'})
 const controls=focus.getByRole('group',{name:'Conteúdo da prévia'})
 const frame=focus.frameLocator('iframe[title^="Prévia completa do portfólio"]')
 await openPreviewOptions(page)
 await expect(controls.getByRole('button',{name:'Meu conteúdo',exact:true})).toHaveAttribute('aria-pressed','true')
 await expect(frame.locator('.composer-hero h1')).toHaveText('Luli Becker')
 await expect(frame.locator('.composer-gallery .obra')).toHaveCount(1)
 await openPreviewOptions(page)
 await controls.getByRole('button',{name:'Completar com exemplos'}).click()
 await expect(frame.locator('.composer-hero h1')).toHaveText('Luli Becker')
 await expect(frame.locator('.composer-gallery')).toContainText('Minha obra')
 await expect(frame.locator('.composer-gallery')).toContainText('Meu texto autoral')
 await expect.poll(()=>frame.locator('.composer-gallery .obra').count()).toBeGreaterThan(1)
 await expect(frame.locator('.composer-rich-text')).toContainText('Texto fictício')
 await openPreviewOptions(page)
 await controls.getByRole('button',{name:'Conteúdo de exemplo',exact:true}).click()
 await expect(frame.locator('.composer-hero h1')).not.toHaveText('Luli Becker')
 await expect(frame.locator('.composer-gallery')).not.toContainText('Minha obra')
 await openPreviewOptions(page)
 await controls.getByRole('button',{name:'Meu conteúdo',exact:true}).click()
 await expect(frame.locator('.composer-hero h1')).toHaveText('Luli Becker')
 await expect(frame.locator('.composer-gallery .obra')).toHaveCount(1)
 await expect(frame.locator('.composer-rich-text')).not.toContainText('Texto fictício')
 expect(saved).toBeNull()
 await focus.getByRole('navigation',{name:'Seções de aparência'}).getByRole('button',{name:/Composição/}).click()
 await revealOption(focus.locator('input[name="hero_alignment"][value="left"]'))
 await focus.locator('input[name="hero_alignment"][value="left"]').click()
 await openPreviewOptions(page)
 await controls.getByRole('button',{name:'Completar com exemplos'}).click()
 await focus.getByRole('button',{name:'Salvar design'}).click()
 await expect.poll(()=>saved?.hero_alignment).toBe('left')
 expect(JSON.stringify(saved)).not.toContain('Texto fictício')
 expect(saved).not.toHaveProperty('previewContentMode')
})

test('biblioteca profissional filtra modelos e oferece seções sem substituir conteúdo real',async({page})=>{
 await mockDashboard(page)
 await page.route('**/api/cms/layout/',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({settings:{},permissions:{canChange:true}})}))
 await page.route('**/api/portfolio/',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({categorias:[],referencias:[],frames:[],redes:[],sobre:{nome:'Meu negócio',bio:'Sobre meu negócio'},layout:{}})}))
 await page.goto('/painel',{waitUntil:'domcontentloaded'})
 await page.locator('.cms-nav').getByRole('button',{name:/Design do site/}).click()
 await page.getByRole('navigation',{name:'Seções de aparência'}).getByRole('button',{name:'Modelos'}).click()
 await page.getByRole('button',{name:/Filtros/}).click()
 await page.getByLabel('Tipo de site').selectOption('business')
 await expect(page.locator('.cms-layout-preset-card')).toHaveCount(4)
 await page.locator('.cms-layout-preset-card').filter({hasText:'Produto / lançamento'}).getByRole('button',{name:/Visualizar modelo/}).click()
 const frame=page.frameLocator('iframe[title^="Prévia completa do portfólio"]')
 await expect(frame.locator('.composer-hero h1')).toHaveText('Meu negócio')
 await openPreviewOptions(page)
 await page.getByRole('button',{name:'Meu conteúdo',exact:true}).click()
 await expect(frame.locator('.business-features article')).toHaveCount(0)
 await openPreviewOptions(page)
 await page.getByRole('button',{name:'Completar com exemplos'}).click()
 await expect(frame.locator('.business-features article')).toHaveCount(3)
 await expect(frame.locator('.business-pricing article')).toHaveCount(2)
 await expect(frame.locator('.business-faq details')).toHaveCount(2)
 await openPreviewOptions(page)
 await page.getByRole('button',{name:'Conteúdo de exemplo',exact:true}).click()
 await expect(frame.locator('.composer-hero h1')).toHaveText('Fluxo Studio')
 await openPreviewOptions(page)
 await page.getByRole('button',{name:'Meu conteúdo',exact:true}).click()
 await expect(frame.locator('.composer-hero h1')).toHaveText('Meu negócio')
})

test('recursos futuros são demonstrativos e não disparam operações',async({page})=>{
 await mockDashboard(page)
 const mutations=[]
 page.on('request',request=>{if(['POST','PUT','PATCH','DELETE'].includes(request.method())&&new URL(request.url()).pathname.startsWith('/api/'))mutations.push(request.url())})
 await page.goto('/painel',{waitUntil:'domcontentloaded'})
 await page.locator('.cms-nav').getByRole('button',{name:'Recursos futuros'}).click()
 await expect(page.locator('.cms-future-card')).toHaveCount(9)
 await page.getByRole('button',{name:/Loja e pagamentos/}).click()
 await expect(page.getByRole('heading',{name:'Mercado Pago'})).toBeVisible()
 await expect(page.getByRole('heading',{name:'Entrega e frete'})).toBeVisible()
 await expect(page.getByText('Disponível em uma etapa futura.')).toHaveCount(4)
 await page.getByRole('button',{name:/Todos os recursos/}).click()
 await expect(page.locator('.cms-future-card')).toHaveCount(9)
 expect(mutations).toEqual([])
})

test('studio apresenta os modelos reais do CMS e a demonstração não carrega dados do cliente',async({page})=>{
 const requests=[]
 await page.route('**/api/studio/templates/',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({results:[]})}))
 await page.route('**/api/portfolio/',route=>{requests.push(route.request().url());return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({sobre:{nome:'Conteúdo privado do teste'},categorias:[],layout:{}})})})
 await page.goto('/studio',{waitUntil:'domcontentloaded'})
 await expect(page.locator('.studio-model-card')).toHaveCount(4)
 await page.getByRole('button',{name:new RegExp('Explorar todos os '+LAYOUT_PRESETS.length+' modelos')}).click()
 await expect(page.locator('.studio-model-card')).toHaveCount(6)
 await page.getByLabel('O que você quer criar?').selectOption('business')
 await expect(page.locator('.studio-model-card')).toHaveCount(4)
 const before=requests.length
 await page.locator('.studio-model-card').filter({hasText:'Produto / lançamento'}).getByRole('button',{name:/Explorar demonstração/}).click()
 const frame=page.frameLocator('iframe[title="Demonstração de Produto / lançamento"]')
 await expect(frame.locator('.composer-hero h1')).toHaveText('Fluxo Studio')
 await expect(frame.locator('.business-pricing article')).toHaveCount(2)
 expect(requests.length).toBe(before)
 await page.getByRole('button',{name:'Fechar demonstração'}).click()
 await expect(page.locator('.studio-demo-window')).toHaveCount(0)
})

test('modelos independentes reorganizam a estrutura e preservam conteúdo sem converter o site publicado',async({page})=>{
 const original={version:1,pages:[{id:'inicio',slug:'inicio',title:'Início',published:true,sections:[{id:'apresentacao',type:'hero',settings:{title:'Minha apresentação'}},{id:'obras',type:'gallery',settings:{}},{id:'contato',type:'contact',settings:{}},{id:'nota-autoral',type:'rich-text',settings:{title:'Minha história',body:'Texto que não pode desaparecer'}}]},{id:'sobre',slug:'sobre',title:'Sobre',published:true,sections:[{id:'biografia',type:'rich-text',settings:{body:'Outra página autoral'}}]}]}
 let saved=null
 await mockDashboard(page)
 await page.route('**/api/cms/layout/',route=>{if(route.request().method()==='PATCH')saved=route.request().postDataJSON();return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({settings:saved||{page_schema:original},permissions:{canChange:true}})})})
 await page.route('**/api/portfolio/',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({categorias:[],referencias:[],frames:[],redes:[],sobre:{nome:'Luli Becker',bio:'Arte'},layout:{page_schema:original}})}))
 await page.goto('/painel',{waitUntil:'domcontentloaded'})
 await page.locator('.cms-nav').getByRole('button',{name:/Design do site/}).click()
 const frame=page.frameLocator('iframe[title^="Prévia completa do portfólio"]')
 await expect(frame.locator('.composer-site')).toBeVisible()
 await expect(frame.locator('[data-site-engine=modular]')).toHaveCount(0)
 await page.getByRole('navigation',{name:'Seções de aparência'}).getByRole('button',{name:'Modelos'}).click()
 await page.locator('.cms-layout-preset-card').filter({hasText:'Produto / lançamento'}).getByRole('button',{name:/Visualizar modelo/}).click()
 await expect(frame.locator('[data-site-engine=modular]')).toHaveAttribute('data-site-recipe','product-launch')
 await expect(frame.locator('.modular-hero')).toHaveAttribute('data-hero-variant','product')
 await expect(frame.locator('#nota-autoral')).toContainText('Texto que não pode desaparecer')
 await expect(frame.locator('.business-pricing')).toHaveCount(1)
 await expect(frame.locator('.modular-hero h1')).toHaveText('Minha apresentação')
 expect(saved).toBeNull()
 await page.getByRole('button',{name:'Voltar sem escolher'}).click()
 await expect(frame.locator('[data-site-engine=modular]')).toHaveCount(0)
 expect(saved).toBeNull()
})

test('modelo de baterista permite comparar exemplo, salvar receita e manter conteúdo real isolado',async({page})=>{
  const formUrl='/f/11111111-1111-4111-8111-111111111111/'
  const original={version:1,pages:[{id:'inicio',slug:'inicio',title:'Início',published:true,sections:[{id:'apresentacao',type:'hero',settings:{}},{id:'obras',type:'gallery',settings:{}},{id:'contato',type:'contact',settings:{cta_url:formUrl}}]}]}
  let saved=null
  await mockDashboard(page)
  await page.route('**/api/cms/layout/',route=>{
    if(route.request().method()==='PATCH')saved=route.request().postDataJSON()
    return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({settings:saved||{page_schema:original,custom_sections:[]},permissions:{canChange:true}})})
  })
  await page.route('**/api/portfolio/',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({categorias:[],referencias:[],frames:[],redes:[],sobre:{nome:'Meu nome real',bio:'Minha trajetória real'},layout:{page_schema:original}})}))
  await page.goto('/painel',{waitUntil:'domcontentloaded'})
  await page.locator('.cms-nav').getByRole('button',{name:/Design do site/}).click()
  await page.getByRole('navigation',{name:'Seções de aparência'}).getByRole('button',{name:'Modelos'}).click()
  await page.locator('.cms-layout-preset-card').filter({hasText:'Pulso / baterista em cena'}).getByRole('button',{name:/Visualizar modelo/}).click()
  const frame=page.frameLocator('iframe[title^="Prévia completa do portfólio"]')
  await expect(frame.locator('[data-site-engine="modular"]')).toHaveAttribute('data-site-recipe','drummer-live')
  await expect(frame.locator('.modular-hero h1')).toHaveText('Meu nome real')
  await expect(frame.locator('.adaptive-contact .adaptive-button')).toContainText('Enviar mensagem pelo formulário')
  await expect(frame.locator('.adaptive-contact .form-contato')).toHaveCount(0)
  await openPreviewOptions(page)
  await page.locator('.cms-layout-inline-preview').getByRole('button',{name:'Conteúdo de exemplo',exact:true}).click()
  await expect(frame.locator('.modular-hero h1')).toHaveText('Baterista de exemplo')
  expect(saved).toBeNull()
  if(test.info().project.name==='webkit-iphone')await page.getByRole('button',{name:'Recolher controles da prévia'}).click()
  await page.locator('.cms-layout-inline-preview').getByRole('button',{name:'Confirmar este layout'}).click()
  await page.getByRole('button',{name:'Salvar design'}).click()
  await expect.poll(()=>saved?.page_schema?.recipe).toBe('drummer-live')
  expect(JSON.stringify(saved)).not.toMatch(/Baterista de exemplo|Performance ao vivo|contato@example.test/)
  await expect(frame.locator('.modular-hero h1')).toHaveText('Meu nome real')
})

test('as 21 experiências públicas têm receitas independentes, conteúdo coerente e cabem em três resoluções',async({page},testInfo)=>{
 const {LAYOUT_PRESETS,buildPresetPageSchema}=await import('../../src/layout/layoutPresets.js')
 const signatures=new Set()
 test.setTimeout(180000)
 for(const model of LAYOUT_PRESETS){
  await test.step(model.id,async()=>{
   await page.setViewportSize({width:1440,height:900})
   await page.goto('/?layout_preview=1&studio_demo='+model.id,{waitUntil:'domcontentloaded'})
   const engine=page.locator('[data-site-engine="modular"]')
   await expect.soft(engine,model.id).toHaveAttribute('data-site-recipe',model.id)
   await expect.soft(engine.locator('.modular-hero h1'),model.id+' title').toBeVisible()
   if(!await engine.count())return
   const schema=buildPresetPageSchema(model)
   const signature=await engine.evaluate(el=>[el.querySelector('.modular-hero')?.dataset.heroVariant,el.dataset.galleryMode,el.querySelector('.modular-hero')?.dataset.heroBackdrop,...Array.from(el.querySelectorAll(':scope > [data-visual-section]')).map(section=>section.id)].join('|'))
   signatures.add(signature)
   await expect.soft(engine.locator('.obra'),model.id+' legacy cards').toHaveCount(0)
   for(const section of schema.pages[0].sections)await expect.soft(engine.locator('[data-visual-section="'+section.id+'"]'),model.id+' '+section.id).toHaveCount(1)
   for(const width of [1440,768,320]){
    await page.setViewportSize({width,height:900})
    const violations=await engine.evaluate(el=>Array.from(el.querySelectorAll(':scope > [data-visual-section]')).flatMap(section=>{
      const rect=section.getBoundingClientRect(),errors=[]
      if(rect.width<1||rect.height<1)errors.push('empty')
      if(rect.left<-2||rect.right>innerWidth+2)errors.push('section outside viewport')
      for(const item of section.querySelectorAll('h1,h2,h3,p,img,.modular-work,.adaptive-contact-content')){
       if(item.closest('.modular-hero-backdrop'))continue // intentionally cropped decorative background
       let scrollParent=item.parentElement;let track=false;while(scrollParent&&scrollParent!==section){if(['auto','scroll'].includes(getComputedStyle(scrollParent).overflowX)&&scrollParent.scrollWidth>scrollParent.clientWidth+2){const bounds=scrollParent.getBoundingClientRect();if(bounds.left>=rect.left-3&&bounds.right<=rect.right+3)track=true;break}scrollParent=scrollParent.parentElement}if(track)continue
       const box=item.getBoundingClientRect()
       if(box.width>0&&(box.left<rect.left-3||box.right>rect.right+3||item.scrollWidth>item.clientWidth+4&&item.matches('h1,h2,h3,p')))errors.push(item.tagName+' clipped')
      }
      return errors.map(error=>section.id+': '+error)
    }))
    expect.soft(violations,model.id+' @ '+width).toEqual([])
    await expect.soft(page.locator('body'),model.id+' @ '+width).toBeVisible()
    if(width===1440||width===320){await page.screenshot({path:testInfo.outputPath(model.id+'-'+width+'.png'),fullPage:false,animations:'disabled'})}
   }
  })
 }
 expect(signatures.size).toBe(LAYOUT_PRESETS.length)
})

test('desfazer e refazer preservam o rascunho sem publicar',async({page})=>{
 await mockDashboard(page)
 const schema={version:1,engine:'modular',pages:[{id:'inicio',slug:'inicio',title:'Início',published:true,sections:[{id:'hero',type:'hero',settings:{}},{id:'contato',type:'contact',settings:{layout:'links'}}]}]}
 await page.route('**/api/cms/layout/',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({settings:{page_schema:schema},permissions:{canChange:true}})}))
 await page.route('**/api/portfolio/',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({categorias:[],referencias:[],frames:[],redes:[],sobre:{nome:'Meu site',bio:'Meu texto'},layout:{page_schema:schema}})}))
 await page.goto('/painel',{waitUntil:'domcontentloaded'})
 await page.locator('.cms-nav').getByRole('button',{name:/Design do site/}).click()
 const frame=page.frameLocator('iframe[title^="Prévia completa do portfólio"]')
 await expect(frame.locator('.modular-hero h1')).toHaveText('Meu site')
 await frame.locator('.modular-hero h1').click()
 const inspector=frame.getByRole('complementary',{name:'Design da seção'})
 await expect(inspector.getByText('TÍTULO SELECIONADO',{exact:true})).toBeVisible()
 await expect(inspector.locator('.visual-content-field.is-selected input')).toBeVisible()
 await inspector.getByLabel('Título',{exact:true}).fill('Título pelo painel')
 await inspector.getByLabel('Título',{exact:true}).press('Tab')
 await expect(frame.locator('.modular-hero h1')).toHaveText('Título pelo painel')
 await page.getByRole('button',{name:'Desfazer alteração'}).click()
 await expect(frame.locator('.modular-hero h1')).toHaveText('Meu site')
 await inspector.getByRole('button',{name:'Fechar edição'}).click()
 await frame.locator('.modular-hero h1').dblclick()
 await frame.locator('.modular-hero h1').fill('Meu título novo')
 await frame.locator('.modular-hero h1').press('Enter')
 await expect(frame.locator('.modular-hero h1')).toHaveText('Meu título novo')
 await page.getByRole('button',{name:'Desfazer alteração'}).click()
 await expect(frame.locator('.modular-hero h1')).toHaveText('Meu site')
 await page.getByRole('button',{name:'Refazer alteração'}).click()
 await expect(frame.locator('.modular-hero h1')).toHaveText('Meu título novo')
})


test('CMS acessível: primeiros passos, nomes longos e menu cabem sem rolagem horizontal',async({page})=>{
 await mockDashboard(page)
 const name='ArtistaComNomeMuitoCompridoSemEspacosParaTestarQuebra'
 await page.route('**/api/cms/profile/',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({profile:{name,bio:'',brand_image:''},permissions:{canChange:true}})}))
 await page.route('**/api/cms/works/**',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({results:[{id:1,title:'ObraComTituloExtremamenteLongoSemEspacosQueNaoDeveSerCortado',category:{title:'Categoria longa para exposição individual'},published:true,media:{images:0,gallery:0,videos:0}}],pagination:{total:1,hasMore:false}})}))
 await page.setViewportSize({width:320,height:740})
 await page.goto('/painel',{waitUntil:'domcontentloaded'})
 await expect(page.locator('.cms-welcome h1')).toContainText(name)
 await expect(page.getByText('Por onde começar?',{exact:true})).toBeVisible()
 await expect(page.locator('.cms-nav button[aria-current="page"]')).toContainText('Visão geral')
 await page.locator('.cms-nav').getByRole('button',{name:/Obras/}).click()
 const title=page.locator('.cms-work-info h3').first()
 await expect(title).toContainText('ObraComTitulo')
 for(const width of [320,390,768,1280]){
   await page.setViewportSize({width,height:740})
   await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(2)
   await expect.poll(()=>title.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(2)
 }
 await expect(page.locator('.cms-nav button[aria-current="page"]')).toContainText('Obras')
})

test('CMS acessível: editor estreito mantém opções legíveis e dashboard fora do foco',async({page})=>{
 await mockDashboard(page)
 await page.route('**/api/cms/layout/',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({settings:{},permissions:{canChange:true}})}))
 await page.route('**/api/portfolio/',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({categorias:[],referencias:[],frames:[],redes:[],sobre:{nome:'Artista',bio:'Arte'},layout:{}})}))
 await page.setViewportSize({width:320,height:740})
 await page.goto('/painel',{waitUntil:'domcontentloaded'})
 await page.locator('.cms-nav').getByRole('button',{name:/Design do site/}).click()
 const editor=page.getByRole('dialog',{name:'Editor em foco'})
 await expect(editor).toBeVisible()
 await expect.poll(()=>page.locator('.cms-sidebar').evaluate(el=>el.inert)).toBe(true)
 await editor.getByRole('navigation',{name:'Seções de aparência'}).getByRole('button',{name:/Modelos/}).click()
 await expect(editor.locator('#cms-layout-focus-sidebar')).toBeVisible()
 const cards=editor.locator('.cms-layout-preset-card')
 await expect(cards.first()).toBeVisible()
 await expect.poll(()=>cards.evaluateAll(items=>items.flatMap(card=>Array.from(card.querySelectorAll('.cms-layout-preset-copy strong,.cms-layout-preset-copy p')).filter(el=>el.scrollWidth>el.clientWidth+2||el.scrollHeight>el.clientHeight+2).map(el=>el.textContent)))).toEqual([])
 await editor.getByRole('button',{name:'Fechar painel de ajustes'}).click()
 await expect(editor.locator('iframe[title^="Prévia completa"]')).toBeVisible()
 await editor.getByRole('button',{name:/Voltar ao dashboard/}).click()
 await expect.poll(()=>page.locator('.cms-sidebar').evaluate(el=>el.inert)).toBe(false)
})


test('CMS acessível: sair de uma edição exige confirmação e cancelar preserva o texto',async({page})=>{
 await mockDashboard(page)
 await page.route('**/api/cms/profile/',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({profile:{id:1,name:'Artista',bio:'Texto original'},permissions:{canChange:true}})}))
 await page.goto('/painel',{waitUntil:'domcontentloaded'})
 await page.locator('.cms-nav').getByRole('button',{name:/Perfil/}).click()
 await page.getByLabel('Nome',{exact:true}).fill('Nome ainda não salvo')
 await page.locator('.cms-nav').getByRole('button',{name:'Visão geral'}).click()
 const dialog=page.getByRole('alertdialog',{name:'Sair sem salvar?'})
 await expect(dialog).toBeVisible()
 await dialog.getByRole('button',{name:'Cancelar'}).click()
 await expect(page.getByLabel('Nome',{exact:true})).toHaveValue('Nome ainda não salvo')
 await page.locator('.cms-nav').getByRole('button',{name:'Visão geral'}).click()
 await dialog.getByRole('button',{name:'Sair e descartar'}).click()
 await expect(page.getByRole('button',{name:'Personalizar meu site'})).toBeVisible()
 await page.locator('.cms-nav').getByRole('button',{name:/Perfil/}).click()
 await expect(page.getByLabel('Nome',{exact:true})).toHaveValue('Artista')
})


test('design history loads the previous version as a draft without publishing',async({page})=>{
 await mockDashboard(page)
 let patches=0
 await page.route('**/api/cms/layout/',route=>{
  if(route.request().method()==='PATCH')patches++
  return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({settings:{default_theme:'escuro'},permissions:{canChange:true}})})
 })
 await page.route('**/api/cms/layout/history/**',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(new URL(route.request().url()).searchParams.has('revision')?{settings:{default_theme:'claro'}}:{results:[{id:42,recordedAt:'2026-12-04T10:00:00Z',recipe:null}]})}))
 await page.route('**/api/portfolio/',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({categorias:[],referencias:[],frames:[],redes:[],sobre:{nome:'Artista',bio:'Arte'},layout:{}})}))
 await page.goto('/painel',{waitUntil:'domcontentloaded'})
 await page.locator('.cms-nav').getByRole('button',{name:/Design do site/}).click()
 const editor=page.getByRole('dialog',{name:'Editor em foco'})
 await editor.getByRole('navigation',{name:'Seções de aparência'}).getByRole('button',{name:/Histórico/}).click()
 await editor.getByRole('button',{name:/Histórico de design/}).click()
 await editor.getByRole('button',{name:'Experimentar versão'}).click()
 await expect(editor.getByText(/Versão anterior carregada na prévia/)).toBeVisible()
 await expect(editor.getByRole('button',{name:'Salvar design'})).toBeEnabled()
 expect(patches).toBe(0)
 const comparison=editor.getByRole('group',{name:'Comparar versões do design'})
 await openPreviewOptions(page)
 await comparison.getByRole('button',{name:'Design publicado'}).click()
 await openPreviewOptions(page)
 await expect(comparison.getByRole('button',{name:'Design publicado'})).toHaveAttribute('aria-pressed','true')
 await expect(editor.getByRole('button',{name:'Salvar design'})).toBeDisabled()
 await expect(editor.getByRole('button',{name:'Editar visualmente'})).toBeDisabled()
 await comparison.getByRole('button',{name:'Meu rascunho'}).click()
 await expect(editor.getByRole('button',{name:'Salvar design'})).toBeEnabled()
 expect(patches).toBe(0)
 await editor.getByRole('button',{name:'Desfazer alteração'}).click()
 await expect(editor.getByRole('button',{name:'Salvar design'})).toBeDisabled()
 expect(patches).toBe(0)
})


test('CMS acessível: busca de ferramentas orienta iniciantes sem alterar dados',async({page})=>{
 await mockDashboard(page)
 await page.setViewportSize({width:390,height:844})
 await page.route('**/api/cms/profile/',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({profile:{id:1,name:'Pessoa de teste',bio:'Sobre mim'},permissions:{canChange:true}})}))
 await page.goto('/painel',{waitUntil:'domcontentloaded'})
 const coarse=await page.evaluate(()=>matchMedia('(pointer: coarse)').matches)
 const activate=locator=>coarse?locator.tap():locator.click()
 const trigger=page.getByRole('button',{name:/Encontrar ferramenta/})
 const dialog=page.getByRole('dialog',{name:'O que você quer fazer?'})
 const search=dialog.getByRole('textbox',{name:'Buscar ferramenta'})
 const close=dialog.getByRole('button',{name:'Fechar ajuda'})
 const openHelp=async()=>{
  await expect(trigger).toHaveAttribute('aria-expanded','false')
  await activate(trigger)
  await expect(dialog).toBeVisible()
  await expect(trigger).toHaveAttribute('aria-expanded','true')
  // Desktop is search-first; touch must not open the keyboard involuntarily.
  await expect(coarse?close:search).toBeFocused()
  await expect(search).toHaveValue('')
 }
 const focusSearch=async()=>{
  if(coarse)await search.tap()
  await expect(search).toBeFocused()
 }
 const writes=[]
 page.on('request',request=>{
  if(new URL(request.url()).pathname.startsWith('/api/')&&!['GET','HEAD','OPTIONS'].includes(request.method()))writes.push(request.method()+' '+new URL(request.url()).pathname)
 })
 await openHelp()
 await focusSearch()
 await search.fill('biografia')
 const profile=dialog.getByRole('button',{name:/Minha apresentação/})
 await expect(profile).toBeVisible()
 await activate(profile)
 await expect(dialog).toHaveCount(0)
 await expect(page.getByRole('heading',{level:1})).toContainText('Perfil')
 await expect(page.getByLabel('Nome',{exact:true})).toHaveValue('Pessoa de teste')
 await openHelp()
 await focusSearch()
 await search.fill('xyz123')
 await expect(dialog.getByText(/Nenhuma ferramenta encontrada/)).toBeVisible()
 await page.keyboard.press('Escape')
 await expect(dialog).toHaveCount(0)
 await expect(trigger).toHaveAttribute('aria-expanded','false')
 await expect(trigger).toBeFocused()
 await openHelp()
 await activate(close)
 await expect(dialog).toHaveCount(0)
 await expect(trigger).toBeFocused()
 // Closing must also work after interacting with the input and scrolling.
 await openHelp()
 await focusSearch()
 await dialog.locator('.cms-help-body').evaluate(el=>{el.scrollTop=el.scrollHeight})
 await activate(close)
 await expect(dialog).toHaveCount(0)
 await expect(trigger).toBeFocused()
 expect(writes).toEqual([])
})


test('CMS acessível: preferência compacta e novidades são opcionais e persistem no navegador',async({page})=>{
 await mockDashboard(page)
 await page.goto('/painel',{waitUntil:'domcontentloaded'})
 await page.getByRole('button',{name:'Modo compacto',exact:true}).click()
 await expect(page.locator('.cms-shell')).toHaveClass(/cms-density-compact/)
 await page.getByRole('button',{name:'Dispensar novidades'}).click()
 await expect(page.getByRole('button',{name:'Ver novidades do Studio'})).toBeVisible()
 await page.reload({waitUntil:'domcontentloaded'})
 await expect(page.locator('.cms-shell')).toHaveClass(/cms-density-compact/)
 await expect(page.getByRole('button',{name:'Ver novidades do Studio'})).toBeVisible()
 await page.getByRole('button',{name:'Espaçamento confortável'}).click()
 await expect(page.locator('.cms-shell')).not.toHaveClass(/cms-density-compact/)
})

test('modelo favorito pode ser filtrado sem modificar o design',async({page})=>{
 await mockDashboard(page)
 await page.route('**/api/cms/layout/',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({settings:{},permissions:{canChange:true}})}))
 await page.route('**/api/portfolio/',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({categorias:[],referencias:[],frames:[],redes:[],sobre:{nome:'Pessoa',bio:'Conteúdo'},layout:{}})}))
 await page.goto('/painel',{waitUntil:'domcontentloaded'})
 await page.locator('.cms-nav').getByRole('button',{name:/Design do site/}).click()
 const editor=page.getByRole('dialog',{name:'Editor em foco'})
 await editor.getByRole('navigation',{name:'Seções de aparência'}).getByRole('button',{name:/Modelos/}).click()
 const favorite=editor.getByRole('button',{name:/Favoritar modelo:/}).first()
 await favorite.click()
 await editor.getByRole('button',{name:/Meus favoritos/}).click()
 await expect(editor.locator('.cms-layout-preset-card')).toHaveCount(1)
 await expect(editor.getByRole('button',{name:'Salvar design'})).toBeDisabled()
 await editor.getByRole('button',{name:/Remover dos favoritos:/}).click()
 await expect(editor.locator('.cms-layout-preset-card')).toHaveCount(0)
})

test('CMS acessível: mobile prioriza prévia e abre ajustes por toque',async({page})=>{
 await mockDashboard(page)
 await page.route('**/api/cms/layout/',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({settings:{},permissions:{canChange:true}})}))
 await page.route('**/api/portfolio/',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({categorias:[],referencias:[],frames:[],redes:[],sobre:{nome:'Pessoa',bio:'Conteúdo'},layout:{}})}))
 await page.setViewportSize({width:390,height:844})
 await page.goto('/painel',{waitUntil:'domcontentloaded'})
 await page.locator('.cms-nav').getByRole('button',{name:/Design do site/}).click()
 const editor=page.getByRole('dialog',{name:'Editor em foco'})
 await expect(editor.locator('.cms-layout-preview-frame-inline')).toHaveAttribute('data-device','mobile')
 await expect(editor.getByRole('group',{name:'Comparar versões do design'})).toBeHidden()
 await openPreviewOptions(page)
 await expect(editor.getByRole('group',{name:'Comparar versões do design'})).toBeVisible()
 await editor.getByRole('button',{name:'Opções da prévia ···'}).click()
 await editor.getByRole('navigation',{name:'Seções de aparência'}).getByRole('button',{name:/Modelos/}).click()
 const panel=editor.locator('#cms-layout-focus-sidebar')
 await expect(panel).toBeVisible()
 await expect.poll(()=>panel.evaluate(el=>Math.abs(el.getBoundingClientRect().width-innerWidth))).toBeLessThanOrEqual(2)
 await editor.getByRole('button',{name:'Fechar painel de ajustes'}).click()
 await expect(panel).toBeHidden()
 await expect(editor.getByRole('button',{name:'Salvar design'})).toBeVisible()
})

test('edição visual de botão contextual preserva navegação em modo visitante',async({page})=>{
 let saved=null
 const settings={page_schema:{version:1,engine:'modular',pages:[{id:'inicio',slug:'inicio',title:'Início',published:true,sections:[{id:'chamada',type:'cta',settings:{title:'Vamos conversar',cta_label:'Fale conosco',cta_url:'#contato'}},{id:'contato',type:'contact',settings:{title:'Contato'}}]}]}}
 await mockDashboard(page)
 await page.route('**/api/cms/layout/',route=>{
  if(route.request().method()==='PATCH')saved=route.request().postDataJSON()
  return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({settings:saved||settings,permissions:{canChange:true}})})
 })
 await page.route('**/api/portfolio/',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({categorias:[],referencias:[],frames:[],redes:[],sobre:{nome:'Pessoa'},layout:settings})}))
 await page.goto('/painel',{waitUntil:'domcontentloaded'})
 await page.locator('.cms-nav').getByRole('button',{name:/Design do site/}).click()
 const preview=page.locator('.cms-layout-inline-preview')
 const frame=preview.frameLocator('iframe')
 await frame.locator('#chamada').getByRole('link',{name:'Fale conosco'}).click()
 const panel=frame.getByRole('complementary',{name:'Design da seção'})
 await expect(panel.getByText('BOTÃO SELECIONADO')).toBeVisible()
 const label=panel.getByLabel('Texto do botão',{exact:true})
 await label.fill('Solicitar orçamento')
 await label.press('Tab')
 await expect(frame.locator('#chamada').getByRole('link',{name:'Solicitar orçamento'})).toBeVisible()
 const destination=panel.getByLabel('Destino do botão',{exact:true})
 await destination.fill('#chamada')
 await destination.press('Tab')
 await expect(frame.locator('#chamada a')).toHaveAttribute('href','#chamada')
 expect(saved).toBeNull()
 await preview.getByRole('button',{name:'Modo visitante'}).click()
 await expect(frame.locator('.visual-editor-ui')).toHaveCount(0)
 await expect(frame.locator('#chamada a')).toHaveAttribute('href','#chamada')
 await page.getByRole('button',{name:'Salvar design',exact:true}).click()
 await expect.poll(()=>saved?.page_schema?.pages[0]?.sections[0]?.settings?.cta_label).toBe('Solicitar orçamento')
 expect(saved.page_schema.pages[0].sections[0].settings.cta_url).toBe('#chamada')
})

test('edição visual de imagem atualiza fonte, descrição e legenda no rascunho',async({page})=>{
 let saved=null
 const settings={page_schema:{version:1,engine:'modular',pages:[{id:'inicio',slug:'inicio',title:'Início',published:true,sections:[{id:'foto',type:'image',settings:{image_url:'/static/old.jpg',alt:'Foto original',caption:'Legenda original'}}]}]}}
 await mockDashboard(page)
 await page.route('**/api/cms/media/reusable/?*',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({results:[{url:'/static/library.jpg',title:'Imagem da biblioteca'}]})}))
 await page.route('**/api/cms/layout/',route=>{
  if(route.request().method()==='PATCH')saved=route.request().postDataJSON()
  return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({settings:saved||settings,permissions:{canChange:true}})})
 })
 await page.route('**/api/portfolio/',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({categorias:[],referencias:[],frames:[],redes:[],sobre:{nome:'Pessoa'},layout:settings})}))
 await page.goto('/painel',{waitUntil:'domcontentloaded'})
 await page.locator('.cms-nav').getByRole('button',{name:/Design do site/}).click()
 const frame=page.locator('.cms-layout-inline-preview').frameLocator('iframe')
 await frame.getByLabel('Selecionar seção').selectOption('foto')
 await frame.locator('#foto figcaption').click()
 const panel=frame.getByRole('complementary',{name:'Design da seção'})
 await expect(panel.getByText('ELEMENTO SELECIONADO')).toBeVisible()
 const source=panel.getByLabel('Endereço da imagem')
 await source.fill('/static/new.jpg')
 await source.press('Tab')
 await expect(frame.locator('#foto img')).toHaveAttribute('src','/static/new.jpg')
 const alt=panel.getByLabel('Texto alternativo')
 await alt.fill('Nova descrição')
 await alt.press('Tab')
 await expect(frame.locator('#foto img')).toHaveAttribute('alt','Nova descrição')
 const caption=panel.getByLabel('Legenda')
 await caption.fill('Nova legenda')
 await caption.press('Tab')
 await expect(frame.locator('#foto figcaption')).toHaveText('Nova legenda')
 await panel.getByRole('button',{name:'Escolher imagem da biblioteca'}).click()
 const library=page.getByRole('dialog',{name:'Biblioteca de imagens'})
 await expect(library).toBeVisible()
 await library.getByRole('button',{name:'Imagem da biblioteca',exact:true}).click()
 await library.getByRole('button',{name:'Usar esta imagem'}).click()
 await expect(library).toHaveCount(0)
 await expect(frame.locator('#foto img')).toHaveAttribute('src','/static/library.jpg')
 expect(saved).toBeNull()
 await page.getByRole('button',{name:'Salvar design',exact:true}).click()
 await expect.poll(()=>saved?.page_schema?.pages[0]?.sections[0]?.settings?.alt).toBe('Nova descrição')
 expect(saved.page_schema.pages[0].sections[0].settings.image_url).toBe('/static/library.jpg')
})

test('navegação do editor separa modelos, conteúdo e histórico sem cortar os nomes',async({page})=>{
 await page.setViewportSize({width:1440,height:900})
 await mockDashboard(page)
 await page.route('**/api/cms/layout/',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({settings:{},permissions:{canChange:true}})}))
 await page.route('**/api/cms/layout/history/**',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({results:[]})}))
 await page.route('**/api/portfolio/',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({categorias:[],referencias:[],frames:[],redes:[],sobre:{nome:'Pessoa'},layout:{}})}))
 await page.goto('/painel',{waitUntil:'domcontentloaded'})
 await page.locator('.cms-nav').getByRole('button',{name:/Design do site/}).click()
 const editor=page.getByRole('dialog',{name:'Editor em foco'})
 const nav=editor.getByRole('navigation',{name:'Seções de aparência'})
 await expect(nav.getByRole('button')).toHaveCount(6)
 await expect.poll(async()=>(await nav.boundingBox()).width).toBeLessThanOrEqual(64)
 await expect(nav.getByRole('button',{name:'Composição',exact:true})).toHaveAttribute('data-tool-label','Composição')
 await nav.getByRole('button',{name:'Composição',exact:true}).hover()
 await expect.poll(()=>nav.getByRole('button',{name:'Composição',exact:true}).evaluate(el=>getComputedStyle(el,'::after').visibility)).toBe('visible')
 await nav.getByRole('button',{name:/Modelos/}).click()
 await expect(editor.getByRole('button',{name:/Histórico de design/})).toHaveCount(0)
 await nav.getByRole('button',{name:/Páginas e seções/}).click()
 await expect(editor.getByRole('button',{name:/Editar na prévia/})).toBeVisible()
 await nav.getByRole('button',{name:/Histórico/}).click()
 await expect(editor.getByRole('button',{name:/Histórico de design/})).toBeVisible()
 await expect(editor.getByRole('button',{name:'Restaurar ajustes padrão'})).toBeVisible()
 await expect(editor.getByRole('button',{name:'Salvar design'})).toBeDisabled()
})

test('inserção visual entre seções mantém a posição escolhida no rascunho',async({page})=>{
 let saved=null
 const settings={page_schema:{version:1,engine:'modular',pages:[{id:'inicio',slug:'inicio',title:'Início',published:true,sections:[{id:'intro',type:'rich-text',settings:{title:'Introdução',body:'Texto inicial'}},{id:'contato',type:'contact',settings:{title:'Contato'}}]}]}}
 await mockDashboard(page)
 await page.route('**/api/cms/layout/',route=>{
  if(route.request().method()==='PATCH')saved=route.request().postDataJSON()
  return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({settings:saved||settings,permissions:{canChange:true}})})
 })
 await page.route('**/api/portfolio/',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({categorias:[],referencias:[],frames:[],redes:[],sobre:{nome:'Pessoa'},layout:settings})}))
 await page.goto('/painel',{waitUntil:'domcontentloaded'})
 await page.locator('.cms-nav').getByRole('button',{name:/Design do site/}).click()
 const preview=page.locator('.cms-layout-inline-preview')
 const frame=preview.frameLocator('iframe')
 await frame.getByLabel('Selecionar seção').selectOption('intro')
 await frame.locator('#intro').evaluate(el=>window.scrollBy(0,el.getBoundingClientRect().bottom-window.innerHeight/2))
 await frame.getByRole('button',{name:'Inserir seção após Introdução',exact:true}).click()
 const panel=frame.getByRole('complementary',{name:'Design da seção'})
 await expect(frame.getByRole('dialog',{name:'Biblioteca visual de seções'})).toBeVisible()
 await expect(preview.locator('.cms-layout-canvas-toolbar')).toBeHidden()
 await panel.getByRole('group',{name:'Finalidades das seções'}).getByRole('button',{name:'Produtos e serviços'}).click()
 await panel.getByRole('group',{name:'Tipos de seção',exact:true}).getByRole('button',{name:'Planos e valores',exact:true}).click()
 await expect(panel.locator('.visual-catalog-card')).toHaveCount(2)
 await expect(panel.locator('.visual-catalog-preview .business-pricing').first()).toBeVisible()
 await expect.poll(()=>panel.locator('.visual-catalog-nav').evaluate(el=>el.scrollWidth<=el.clientWidth+2)).toBe(true)
 await expect(panel.getByRole('checkbox',{name:'Inserir com conteúdo de exemplo'})).toBeChecked()
 await panel.getByRole('button',{name:'Voltar à edição'}).click()
 await expect(frame.getByRole('dialog',{name:'Biblioteca visual de seções'})).toHaveCount(0)
 await expect(preview.locator('.cms-layout-canvas-toolbar')).toBeVisible()
 await expect(frame.locator('.composer-site > .business-pricing')).toHaveCount(0)
 await frame.getByRole('button',{name:'Inserir seção após Introdução',exact:true}).click()
 await panel.getByRole('group',{name:'Finalidades das seções'}).getByRole('button',{name:'Produtos e serviços'}).click()
 await panel.getByRole('group',{name:'Tipos de seção',exact:true}).getByRole('button',{name:'Planos e valores',exact:true}).click()
 await panel.getByRole('button',{name:'Lista',exact:true}).click()
 await panel.getByRole('button',{name:'Adicionar ao rascunho'}).click()
 await expect(frame.locator('#intro + .business-pricing')).toHaveCount(1)
 await expect(preview.locator('.cms-layout-canvas-toolbar')).toBeVisible()
 expect(saved).toBeNull()
 await preview.getByRole('button',{name:'Modo visitante'}).click()
 await expect(frame.locator('.visual-insert-point')).toHaveCount(0)
 await page.getByRole('button',{name:'Salvar design',exact:true}).click()
 await expect.poll(()=>saved?.page_schema?.pages[0]?.sections.map(s=>s.type)).toEqual(['rich-text','pricing','contact'])
 expect(saved.page_schema.pages[0].sections[1].settings.layout).toBe('list')
})

test('criação guiada recomenda modelos sem publicar ou alterar sites existentes',async({page})=>{
 await mockDashboard(page)
 let patches=0
 await page.route('**/api/cms/layout/',route=>{if(route.request().method()==='PATCH')patches++;return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({settings:{},permissions:{canChange:true}})})})
 let existing=false
 await page.route('**/api/portfolio/',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({categorias:[],referencias:[],frames:[],redes:[],sobre:existing?{nome:'Site existente',bio:'Conteúdo real'}:null,layout:{}})}))
 await page.setViewportSize({width:1440,height:900})
 await page.goto('/painel',{waitUntil:'domcontentloaded'})
 await page.locator('.cms-nav').getByRole('button',{name:/Design do site/}).click()
 const entry=page.getByRole('dialog',{name:'Como você quer criar seu site?'})
 await expect(entry).toBeVisible()
 await entry.getByRole('button',{name:/Começar com um modelo/}).click()
 const welcome=page.getByRole('dialog',{name:'O que você faz?'})
 await expect(welcome).toBeVisible()
 await welcome.getByRole('button',{name:'Negócios'}).click()
 await welcome.getByRole('button',{name:'Continuar'}).click()
 await page.getByRole('button',{name:'Vender produtos'}).click()
 await page.getByRole('button',{name:'Ver recomendações'}).click()
 await expect(page.getByRole('heading',{name:'Modelos recomendados'})).toBeVisible()
 await expect(page.locator('.cms-layout-preset-card')).toHaveCount(4)
 await expect(page.locator('.cms-layout-preset-card').first()).toContainText('Negócio local')
 const thumbnail=page.locator('.cms-layout-preset-card').first().locator('iframe[title^="Miniatura real"]')
 await expect(thumbnail).toHaveAttribute('src',/studio_demo=local-business/)
 await expect(thumbnail.contentFrame().locator('.composer-site')).toBeVisible()
 const renderedCard=page.locator('.cms-layout-preset-card').first().locator('.cms-model-rendered-card')
 await page.emulateMedia({reducedMotion:'no-preference'})
 await renderedCard.hover()
 await expect.poll(()=>thumbnail.contentFrame().locator('body').evaluate(()=>window.scrollY)).toBeGreaterThan(0)
 await page.getByRole('heading',{name:'Modelos recomendados'}).hover()
 await expect.poll(()=>thumbnail.contentFrame().locator('body').evaluate(()=>window.scrollY)).toBe(0)
 await page.emulateMedia({reducedMotion:'reduce'})
 await renderedCard.hover()
 await expect.poll(()=>thumbnail.contentFrame().locator('body').evaluate(()=>window.scrollY)).toBe(0)
 await page.emulateMedia({reducedMotion:'no-preference'})
 await page.locator('.cms-layout-preset-card').first().getByRole('button',{name:'Ver site completo'}).click()
 const demo=page.getByRole('dialog',{name:/Negócio local/})
 const iframe=demo.locator('iframe')
 await expect(demo).toBeVisible()
 const navigation=demo.getByRole('group',{name:'Navegar entre demonstrações'})
 await expect(navigation).toBeVisible()
 await expect(demo.getByRole('complementary',{name:'Dica de navegação dos modelos'})).toBeVisible()
 await demo.getByRole('button',{name:'Entendi',exact:true}).click()
 await expect(demo.getByRole('complementary',{name:'Dica de navegação dos modelos'})).toHaveCount(0)
 await expect(iframe).toHaveAttribute('src',/studio_demo=local-business/)
 await expect.poll(async()=>(await iframe.boundingBox()).width).toBeGreaterThan(1000)
 const site=iframe.contentFrame()
 await expect(site.locator('.composer-site')).toBeVisible()
 await site.locator('.composer-site').evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight))
 await expect.poll(()=>site.locator('body').evaluate(()=>window.scrollY)).toBeGreaterThan(0)
 await demo.getByRole('button',{name:'Celular',exact:true}).click()
 await expect.poll(async()=>(await iframe.boundingBox()).width).toBeLessThanOrEqual(390)
 await demo.getByRole('button',{name:'Próxima demonstração'}).click()
 await expect(page.getByRole('dialog',{name:/Produto \/ lançamento/}).locator('iframe')).toHaveAttribute('src',/studio_demo=product-launch/)
 await page.getByRole('button',{name:'Voltar à galeria'}).click()
 await expect(page.getByRole('heading',{name:'Modelos recomendados'})).toBeVisible()
 await expect(page.locator('.cms-layout-preset-card')).toHaveCount(4)
 await expect(page.getByRole('button',{name:'Salvar design',exact:true})).toBeDisabled()
 expect(patches).toBe(0)
 existing=true
 await page.reload({waitUntil:'domcontentloaded'})
 await page.locator('.cms-nav').getByRole('button',{name:/Design do site/}).click()
 await expect(page.frameLocator('iframe[title^="Prévia completa"]').locator('.site-shell')).toBeVisible()
 await expect(page.getByRole('dialog',{name:'Como você quer criar seu site?'})).toHaveCount(0)
 await expect(page.getByRole('group',{name:'Comparar versões do design'})).toBeHidden()
 await openPreviewOptions(page)
 await expect(page.getByRole('group',{name:'Comparar versões do design'})).toBeVisible()
 expect(patches).toBe(0)
})

test('dicas compactas podem ser dispensadas e reabertas sem alterar o site',async({page})=>{
 await mockDashboard(page)
 await page.setViewportSize({width:1440,height:900})
 await page.route('**/api/cms/layout/',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({settings:{},permissions:{canChange:true}})}))
 await page.route('**/api/portfolio/',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({categorias:[],referencias:[],frames:[],redes:[],sobre:{nome:'Site existente',bio:'Conteúdo real'},layout:{}})}))
 await page.goto('/painel',{waitUntil:'domcontentloaded'})
 await page.locator('.cms-nav').getByRole('button',{name:/Design do site/}).click()
 const editor=page.getByRole('dialog',{name:'Editor em foco'})
 const hint=editor.getByRole('complementary',{name:'Dica do editor'})
 await expect(hint).toBeVisible()
 await expect(hint).toContainText('Edite direto no site')
 await hint.getByRole('button',{name:'Próxima'}).click()
 await expect(hint).toContainText('Adicione o que precisar')
 await hint.getByRole('button',{name:'Não mostrar mais'}).click()
 await expect(hint).toHaveCount(0)
 await page.reload({waitUntil:'domcontentloaded'})
 await page.locator('.cms-nav').getByRole('button',{name:/Design do site/}).click()
 await expect(hint).toHaveCount(0)
 await editor.getByRole('button',{name:'Dicas do editor'}).click()
 await expect(hint).toBeVisible()
 await expect(hint).toContainText('Edite direto no site')
 await editor.getByRole('navigation',{name:'Seções de aparência'}).getByRole('button',{name:'Identidade',exact:true}).click()
 await expect(hint).toHaveCount(0)
 await expect(editor.locator('#cms-layout-focus-sidebar')).toBeVisible()
 await expect.poll(async()=>(await editor.locator('#cms-layout-focus-sidebar').boundingBox()).width).toBeLessThanOrEqual(420)
 await expect(editor.getByRole('button',{name:'Salvar design',exact:true})).toBeDisabled()
})

test('começar do zero cria uma página modular vazia e permite adicionar a primeira seção sem publicar',async({page})=>{
 await mockDashboard(page)
 let saved=null
 await page.route('**/api/cms/layout/',route=>{if(route.request().method()==='PATCH')saved=route.request().postDataJSON();return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({settings:saved||{},permissions:{canChange:true}})})})
 await page.route('**/api/portfolio/',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({categorias:[],referencias:[],frames:[],redes:[],sobre:null,layout:{}})}))
 await page.setViewportSize({width:1440,height:900})
 await page.goto('/painel',{waitUntil:'domcontentloaded'})
 await page.locator('.cms-nav').getByRole('button',{name:/Design do site/}).click()
 const welcome=page.getByRole('dialog',{name:'Como você quer criar seu site?'})
 await welcome.getByRole('button',{name:/Criar do zero/}).click()
 await page.getByRole('button',{name:'Começar sem sugestões',exact:true}).click()
 const frame=page.frameLocator('iframe[title^="Prévia completa do portfólio"]')
 await expect(frame.getByText('Seu site começa aqui',{exact:true})).toBeVisible()
 await expect(frame.locator('[data-visual-section]')).toHaveCount(0)
 expect(saved).toBeNull()
 await frame.getByRole('button',{name:'Adicionar primeira seção'}).click()
 const panel=frame.getByRole('complementary',{name:'Design da seção'})
 await panel.getByRole('group',{name:'Tipos de seção',exact:true}).getByRole('button',{name:'Texto editorial',exact:true}).click()
 await panel.getByRole('button',{name:'Adicionar ao rascunho'}).click()
 await expect(frame.locator('[data-visual-section]')).toHaveCount(1)
 expect(saved).toBeNull()
 await page.getByRole('button',{name:'Salvar design',exact:true}).click()
 await expect.poll(()=>saved?.page_schema?.pages[0]?.sections.map(s=>s.type)).toEqual(['rich-text'])
 expect(saved.page_schema.engine).toBe('modular')
 expect(saved.page_schema.recipe).toBeUndefined()
})

test('primeiro acesso pode ser simulado em site existente sem publicar nem perder o rascunho',async({page})=>{
 await mockDashboard(page)
 let patches=0
 const original={hero_alignment:'center',page_schema:{version:1,engine:'modular',recipe:'visual-artist',pages:[{id:'inicio',slug:'inicio',title:'Início',published:true,sections:[{id:'obra-original',type:'rich-text',settings:{title:'Meu texto original',body:'Conteúdo preservado'}}]}]}}
 await page.route('**/api/cms/layout/',route=>{if(route.request().method()==='PATCH')patches++;return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({settings:original,permissions:{canChange:true}})})})
 await page.route('**/api/portfolio/',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({categorias:[],referencias:[],frames:[],redes:[],sobre:{nome:'Site existente',bio:'Conteúdo real'},layout:original})}))
 await page.setViewportSize({width:1440,height:900})
 await page.goto('/painel',{waitUntil:'domcontentloaded'})
 await page.locator('.cms-nav').getByRole('button',{name:/Design do site/}).click()
 const frame=page.frameLocator('iframe[title^="Prévia completa do portfólio"]')
 await expect(frame.locator('#obra-original')).toBeVisible()
 const editor=page.getByRole('dialog',{name:'Editor em foco'})
 await editor.getByRole('navigation',{name:'Seções de aparência'}).getByRole('button',{name:'Composição',exact:true}).click()
 await revealOption(editor.locator('input[name="hero_alignment"][value="left"]'))
 await editor.locator('input[name="hero_alignment"][value="left"]').click()
 await editor.getByRole('button',{name:'Testar primeiro acesso',exact:true}).click()
 const welcome=page.getByRole('dialog',{name:'Como você quer criar seu site?'})
 await expect(welcome).toBeVisible()
 await welcome.getByRole('button',{name:/Criar do zero/}).click()
 await page.getByRole('button',{name:'Começar sem sugestões',exact:true}).click()
 await expect(frame.getByRole('button',{name:'Adicionar primeira seção'})).toBeVisible()
 await expect(editor.getByRole('button',{name:'Salvar design',exact:true})).toBeDisabled()
 expect(patches).toBe(0)
 await editor.getByRole('button',{name:'Encerrar teste',exact:true}).click()
 await expect(frame.locator('#obra-original')).toBeVisible()
 await expect(frame.locator('.site-shell')).toHaveAttribute('data-layout-hero-align','left')
 await expect(editor.getByRole('button',{name:'Salvar design',exact:true})).toBeEnabled()
 expect(patches).toBe(0)
})

test('primeiro acesso permite múltiplas áreas e objetivos e adiciona somente seções escolhidas',async({page})=>{
 await mockDashboard(page)
 let saved=null
 await page.route('**/api/cms/layout/',route=>{if(route.request().method()==='PATCH')saved=route.request().postDataJSON();return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({settings:saved||{},permissions:{canChange:true}})})})
 await page.route('**/api/portfolio/',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({categorias:[],referencias:[],frames:[],redes:[],sobre:null,layout:{}})}))
 await page.setViewportSize({width:1440,height:900})
 await page.goto('/painel',{waitUntil:'domcontentloaded'})
 await page.locator('.cms-nav').getByRole('button',{name:/Design do site/}).click()
 await page.getByRole('button',{name:/Criar do zero/}).click()
 const arts=page.getByRole('button',{name:'Artes e criação',exact:true})
 const business=page.getByRole('button',{name:'Negócios',exact:true})
 await arts.click()
 await business.click()
 await expect(arts).toHaveAttribute('aria-pressed','true')
 await expect(business).toHaveAttribute('aria-pressed','true')
 await expect(page.locator('.cms-start-selection-summary')).toContainText('2 selecionadas')
 await page.getByRole('button',{name:'Continuar',exact:true}).click()
 await page.getByRole('button',{name:'Apresentar meu trabalho',exact:true}).click()
 await page.getByRole('button',{name:'Vender produtos',exact:true}).click()
 await page.getByRole('button',{name:'Sugerir seções',exact:true}).click()
 const suggestions=page.locator('.cms-starter-sections')
 await expect(suggestions.getByRole('checkbox',{name:/Galeria/})).toBeChecked()
 await expect(suggestions.getByRole('checkbox',{name:/Catálogo e cardápio/})).toBeChecked()
 for(const checkbox of await suggestions.getByRole('checkbox').all()){const label=await checkbox.locator('..').textContent();if(!/Galeria|Catálogo e cardápio/.test(label))await checkbox.uncheck()}
 await page.getByRole('button',{name:/Explorar todas as seções/}).click()
 await page.getByRole('textbox',{name:'Buscar seções'}).fill('Materiais e recursos')
 await suggestions.getByRole('checkbox',{name:/Materiais e recursos/}).check()
 await page.getByRole('button',{name:'Organizar seções',exact:true}).click()
 const order=page.getByRole('list',{name:'Ordem inicial das seções'})
 await order.getByRole('button',{name:'Subir Catálogo e cardápio'}).click()
 await order.getByRole('button',{name:'Subir Materiais e recursos'}).click()
 await expect(order.locator('li strong')).toHaveText(['Catálogo e cardápio','Materiais e recursos','Galeria'])
 await page.getByRole('button',{name:'Criar meu site',exact:true}).click()
 const frame=page.frameLocator('iframe[title^="Prévia completa do portfólio"]')
 await expect(frame.locator('[data-visual-section]')).toHaveCount(3)
 expect(saved).toBeNull()
 await page.getByRole('button',{name:'Salvar design',exact:true}).click()
 await expect.poll(()=>saved?.page_schema?.pages[0]?.sections.map(section=>section.type)).toEqual(['menu','resources','gallery'])
 expect(saved.page_schema.recipe).toBeUndefined()
})

test('página criada na criação guiada persiste e mantém o modelo escolhido',async({page})=>{
 await mockDashboard(page)
 let saved=null
 await page.route('**/api/cms/layout/',route=>{if(route.request().method()==='PATCH')saved=route.request().postDataJSON();return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({settings:saved||{},permissions:{canChange:true}})})})
 await page.route('**/api/portfolio/',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({categorias:[],referencias:[],frames:[],redes:[],sobre:null,layout:{}})}))
 await page.setViewportSize({width:1440,height:900})
 await page.goto('/painel',{waitUntil:'domcontentloaded'})
 await page.locator('.cms-nav').getByRole('button',{name:/Design do site/}).click()
 await page.getByRole('button',{name:'Explorar todos os modelos sem responder'}).click()
 await page.locator('.cms-layout-preset-card').filter({hasText:'Ateliê / obra em série'}).getByRole('button',{name:'Visualizar modelo no meu site'}).click()
 await page.getByRole('button',{name:'Confirmar este layout'}).click()
 const editor=page.getByRole('dialog',{name:'Editor em foco'})
 await editor.getByRole('navigation',{name:'Seções de aparência'}).getByRole('button',{name:/Páginas e seções/}).click()
 await editor.getByRole('button',{name:'Adicionar página'}).click()
 await editor.locator('details.cms-pages-page-settings > summary').click()
 await editor.getByLabel('Nome no menu').fill('Sobre')
 await editor.getByRole('button',{name:'Salvar design',exact:true}).click()
 await expect.poll(()=>saved?.page_schema?.pages?.length).toBe(2)
 expect(saved.page_schema.recipe).toBe('visual-artist')
 expect(saved.page_schema.pages[1].title).toBe('Sobre')
 await page.reload({waitUntil:'domcontentloaded'})
 await page.locator('.cms-nav').getByRole('button',{name:/Design do site/}).click()
 const reloaded=page.getByRole('dialog',{name:'Editor em foco'})
 await reloaded.getByRole('navigation',{name:'Seções de aparência'}).getByRole('button',{name:/Páginas e seções/}).click()
 await expect(reloaded.locator('.cms-pages-tree-page-button').filter({hasText:'Sobre'})).toBeVisible()
 await expect(page.frameLocator('iframe[title^="Prévia completa do portfólio"]').locator('[data-site-engine=modular]')).toHaveAttribute('data-site-recipe','visual-artist')
})

test('criação guiada cabe em telas estreitas e conclui sem rolagem horizontal',async({page})=>{
 await mockDashboard(page)
 await page.route('**/api/cms/layout/',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({settings:{},permissions:{canChange:true}})}))
 await page.route('**/api/portfolio/',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({categorias:[],referencias:[],frames:[],redes:[],sobre:null,layout:{}})}))
 await page.setViewportSize({width:390,height:844})
 await page.goto('/painel',{waitUntil:'domcontentloaded'})
 await page.locator('.cms-nav').getByRole('button',{name:/Design do site/}).click()
 const welcome=page.getByRole('dialog',{name:'Como você quer criar seu site?'})
 await expect(welcome).toBeVisible()
 const dialog=page.locator('.cms-start-dialog')
 const fits=async()=>dialog.evaluate(element=>element.scrollWidth<=element.clientWidth+1&&element.getBoundingClientRect().x>=0&&element.getBoundingClientRect().right<=window.innerWidth)
 await expect.poll(fits).toBe(true)
 await welcome.getByRole('button',{name:/Criar do zero/}).click()
 await page.getByRole('button',{name:'Artes e criação',exact:true}).click()
 await page.getByRole('button',{name:'Continuar',exact:true}).click()
 await page.getByRole('button',{name:'Apresentar meu trabalho',exact:true}).click()
 await page.getByRole('button',{name:'Sugerir seções',exact:true}).click()
 const suggestions=page.locator('.cms-starter-sections')
 await expect(suggestions.getByRole('checkbox').first()).toBeVisible()
 await expect.poll(()=>suggestions.evaluate(element=>element.scrollWidth<=element.clientWidth+1)).toBe(true)
 await page.getByRole('button',{name:'Organizar seções',exact:true}).click()
 const order=page.getByRole('list',{name:'Ordem inicial das seções'})
 await expect(order).toBeVisible()
 await expect.poll(()=>order.evaluate(element=>element.scrollWidth<=element.clientWidth+1)).toBe(true)
 await expect.poll(fits).toBe(true)
 await page.getByRole('button',{name:'Criar meu site',exact:true}).click()
 await expect(page.locator('.cms-start-dialog')).toBeHidden()
 await expect(page.locator('.cms-focus-feedback')).toContainText('Seções escolhidas adicionadas ao rascunho')
 await expect(page.getByRole('button',{name:'Salvar design',exact:true})).toBeEnabled()
})

test('selecionar todas as áreas e objetivos mostra todos os trinta modelos',async({page})=>{
 await mockDashboard(page)
 await page.route('**/api/cms/layout/',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({settings:{},permissions:{canChange:true}})}))
 await page.route('**/api/portfolio/',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({categorias:[],referencias:[],frames:[],redes:[],sobre:null,layout:{}})}))
 await page.goto('/painel',{waitUntil:'domcontentloaded'})
 await page.locator('.cms-nav').getByRole('button',{name:/Design do site/}).click()
 await page.getByRole('button',{name:/Começar com um modelo/}).click()
 for(const choice of await page.locator('.cms-start-choices button').all())await choice.click()
 await page.getByRole('button',{name:'Continuar',exact:true}).click()
 for(const choice of await page.locator('.cms-start-choices button').all())await choice.click()
 await page.getByRole('button',{name:'Ver recomendações',exact:true}).click()
 await expect(page.locator('.cms-layout-preset-card')).toHaveCount(LAYOUT_PRESETS.length)
})

test('carrossel de capturas usa imagens reais e retorna à prévia viva',async({page})=>{
 await mockDashboard(page)
 await page.route('**/api/cms/layout/',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({settings:{},permissions:{canChange:true}})}))
 await page.route('**/api/portfolio/',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({categorias:[],referencias:[],frames:[],redes:[],sobre:{nome:'Site existente',bio:'Conteúdo real'},layout:{}})}))
 await page.goto('/painel',{waitUntil:'domcontentloaded'})
 await page.locator('.cms-nav').getByRole('button',{name:/Design do site/}).click()
 await page.getByRole('navigation',{name:'Seções de aparência'}).getByRole('button',{name:'Modelos'}).click()
 const card=page.locator('.cms-layout-preset-card').first()
 const captures=card.getByRole('button',{name:/Capturas \(/})
 // CI generates the same assets as Railway. In a local dev environment without
 // generated files, provide the live preview instead of fabricated images.
 if(!process.env.CI&&!(await captures.isVisible()))test.skip(true,'Gere as capturas com scripts/generate-model-previews.mjs')
 await expect(captures).toBeVisible()
 await expect(card.getByRole('button',{name:'Próxima captura'})).toBeVisible()
 await card.getByRole('button',{name:'Próxima captura'}).click()
 const image=card.locator('img.cms-model-capture')
 await expect(image).toBeVisible()
 await expect.poll(()=>image.evaluate(img=>img.complete&&img.naturalWidth>0)).toBe(true)
 const first=await image.getAttribute('src')
 await card.getByRole('button',{name:'Próxima captura'}).click()
 await expect(image).not.toHaveAttribute('src',first)
 await card.getByRole('button',{name:'Captura anterior'}).click()
 await expect(image).toHaveAttribute('src',first)
 await card.getByRole('button',{name:'Prévia viva',exact:true}).click()
 const live=card.locator('iframe[title^="Miniatura real"]')
 await expect(live).toBeVisible()
 await expect.poll(()=>live.contentFrame().locator('body').evaluate(()=>window.scrollY)).toBeGreaterThan(80)
 await card.getByRole('button',{name:'Pausar prévia',exact:true}).click()
 await expect(card.getByRole('button',{name:'Prévia viva',exact:true})).toBeVisible()
 await card.getByRole('group',{name:'Escolher seção'}).getByRole('button').nth(1).click()
 await expect(card.locator('img.cms-model-capture')).toBeVisible()
 await expect(card.getByRole('group',{name:'Escolher seção'}).getByRole('button').nth(1)).toHaveAttribute('aria-pressed','true')
})

test('catálogo público também exibe as capturas reais e suas setas',async({page})=>{
 await page.goto('/studio',{waitUntil:'domcontentloaded'})
 const card=page.locator('.studio-model-card').first()
 const image=card.locator('.studio-capture-image img')
 if(!process.env.CI&&!(await image.isVisible()))test.skip(true,'Gere as capturas primeiro')
 await expect(image).toBeVisible()
 await expect.poll(()=>image.evaluate(img=>img.complete&&img.naturalWidth>0)).toBe(true)
 const first=await image.getAttribute('src')
 await card.getByRole('button',{name:'Próxima captura'}).click()
 await expect(image).not.toHaveAttribute('src',first)
 await card.getByRole('button',{name:'Captura anterior'}).click()
 await expect(image).toHaveAttribute('src',first)
})

test('novo modelo preenche a prévia sem publicar conteúdo fictício',async({page})=>{
 await mockDashboard(page)
 let saved=null
 await page.route('**/api/cms/layout/',route=>{
  if(route.request().method()==='PATCH')saved=route.request().postDataJSON()
  return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({settings:saved||{},permissions:{canChange:true}})})
 })
 await page.route('**/api/portfolio/',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({categorias:[],referencias:[],frames:[],redes:[],sobre:null,layout:{}})}))
 await page.setViewportSize({width:1440,height:900})
 await page.goto('/painel',{waitUntil:'domcontentloaded'})
 await page.locator('.cms-nav').getByRole('button',{name:/Design do site/}).click()
 await page.getByRole('button',{name:'Explorar todos os modelos sem responder'}).click()
 const card=page.locator('.cms-layout-preset-card').filter({hasText:'Ateliê / obra em série'})
 await card.getByRole('button',{name:'Visualizar modelo no meu site'}).click()
 const frame=page.frameLocator('iframe[title^="Prévia completa do portfólio"]')
 await expect(frame.locator('.modular-work').first()).toBeVisible()
 await expect(frame.locator('.modular-hero h1')).toContainText('Marina Azevedo')
 expect(saved).toBeNull()
 await page.getByRole('button',{name:'Confirmar este layout'}).click()
 await page.getByRole('button',{name:'Salvar design',exact:true}).click()
 await expect.poll(()=>saved?.page_schema?.recipe).toBe('visual-artist')
 expect(JSON.stringify(saved)).not.toContain('Marina Azevedo')
 expect(JSON.stringify(saved)).not.toContain('Exemplo ·')
})


test('menu em foco recolhe ao sair pela direita e dicas aparecem apenas no primeiro acesso',async({page})=>{
 await mockDashboard(page)
 await page.route('**/api/cms/layout/',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({settings:{},permissions:{canChange:true}})}))
 await page.route('**/api/portfolio/',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({categorias:[],referencias:[],frames:[],redes:[],sobre:{nome:'Pessoa',bio:'Conteúdo real'},layout:{}})}))
 await page.setViewportSize({width:1440,height:900})
 await page.goto('/painel',{waitUntil:'domcontentloaded'})
 await page.locator('.cms-nav').getByRole('button',{name:/Design do site/}).click()
 const editor=page.getByRole('dialog',{name:'Editor em foco'})
 const tool=editor.getByRole('navigation',{name:'Seções de aparência'}).getByRole('button',{name:'Identidade',exact:true})
 await tool.click()
 const panel=editor.locator('#cms-layout-focus-sidebar')
 const hint=panel.getByRole('complementary',{name:'Dica deste menu'})
 await expect(hint).toContainText('Dê personalidade')
 await hint.getByRole('button',{name:'Próxima dica →'}).click()
 await expect(hint).toContainText('Ajuste os detalhes')
 await hint.getByRole('button',{name:'Entendi'}).click()
 await expect(hint).toHaveCount(0)
 await tool.hover()
 const box=await panel.boundingBox()
 await page.mouse.move(box.x+box.width-8,box.y+45)
 await page.mouse.move(box.x+box.width+20,box.y+45,{steps:3})
 await expect(panel).toBeHidden()
 await tool.hover()
 await expect(panel).toBeVisible()
 await expect(hint).toHaveCount(0)
 await panel.getByRole('button',{name:'Dicas deste menu'}).click()
 await expect(hint).toBeVisible()
})


test('workspace multi-site abre o editor do site selecionado sem consultar o legado',async({page})=>{
 const seen=[]
 page.on('request',request=>{const url=new URL(request.url());if(url.pathname.startsWith('/api/'))seen.push(url.pathname)})
 await page.route('**/api/cms/sites/',route=>route.fulfill({json:{switchingEnabled:true,sites:[{id:21,name:'Site Alfa',account:'Conta A',role:'owner',domains:[]},{id:22,name:'Site Beta',account:'Conta B',role:'viewer',domains:[]}]}}))
 await page.route('**/api/cms/sites/*/overview/',route=>route.fulfill({json:{works:{total:0,published:0,drafts:0}}}))
 await page.route('**/api/cms/sites/21/layout/',route=>route.fulfill({json:{settings:{},permissions:{canChange:true}}}))
 await page.route('**/api/cms/sites/21/preview/',route=>route.fulfill({json:{categorias:[],referencias:[],frames:[],redes:[],sobre:{nome:'Site Alfa',bio:'Meu site',foto:''},layout:{}}}))
 await page.goto('/painel/?workspace=sites',{waitUntil:'domcontentloaded'})
 await expect(page.getByRole('heading',{name:'Meus sites.'})).toBeVisible()
 await page.getByRole('link',{name:/Site Alfa/}).click()
 await expect(page.getByRole('heading',{name:'Site Alfa.'})).toBeVisible()
 await page.getByRole('link',{name:'Design do site',exact:true}).click()
 const editor=page.getByRole('dialog',{name:'Editor em foco'})
 await expect(editor).toBeVisible()
 const preview=editor.locator('.cms-layout-inline-preview iframe')
 await expect(preview).toHaveAttribute('src',/tenant_preview=21/)
 await expect.poll(()=>seen.includes('/api/cms/sites/21/preview/')).toBe(true)
 expect(seen).not.toContain('/api/cms/layout/')
 expect(seen).not.toContain('/api/portfolio/')
 expect(seen).not.toContain('/api/cms/sites/22/layout/')
 await page.goto('/painel/?workspace=sites&site=999&view=design')
 await expect(page.getByRole('alert')).toContainText('Site indisponível')
 expect(seen).not.toContain('/api/cms/sites/999/layout/')
})


test('biblioteca do site selecionado usa apenas os endpoints privados',async({page})=>{
 const requests=[]
 page.on('request',request=>{const url=new URL(request.url());if(url.pathname.startsWith('/api/'))requests.push(url.pathname)})
 await page.route('**/api/cms/sites/',route=>route.fulfill({json:{sites:[{id:21,name:'Site Alfa',account:'Conta A',role:'owner',domains:[]}]}}))
 await page.route('**/api/cms/sites/21/overview/',route=>route.fulfill({json:{works:{total:1,published:0,drafts:1},categoryOptions:[{id:31,key:'arte',title:'Arte'}],permissions:{canEditWork:true,canCreateWork:true}}}))
 await page.route('**/api/cms/sites/21/works/?*',route=>route.fulfill({json:{results:[{id:41,title:'Obra Alfa',category:{title:'Arte'},published:false,media:{images:0,gallery:0,videos:0}}],pagination:{total:1,hasMore:false}}}))
 await page.route('**/api/cms/sites/21/works/41/',route=>route.fulfill({json:{id:41,title:'Obra Alfa',category:31,published:false,position:0}}))
 await page.route('**/api/cms/sites/21/works/41/videos/',route=>route.fulfill({json:{results:[]}}))
 await page.goto('/painel/?workspace=sites&site=21&view=works')
 await expect(page.getByRole('heading',{name:'Obra Alfa'})).toBeVisible()
 await page.getByRole('button',{name:/Editar obra/}).click()
 await expect(page.getByLabel('Nome da obra')).toHaveValue('Obra Alfa')
 await expect(page.locator('input[type=file]')).toHaveCount(0)
 expect(requests.every(path=>path.startsWith('/api/cms/sites/'))).toBeTruthy()
})

test('editor do site seleciona e desvincula uma capa privada da biblioteca',async({page,isMobile})=>{
 const item={id:'a'.repeat(32),variants:[]}
 let cover=null
 let finishSave
 const pendingSave=new Promise(resolve=>{finishSave=resolve})
 await page.route('**/api/cms/sites/',route=>route.fulfill({json:{sites:[{id:21,name:'Site Alfa',account:'Conta A',role:'owner',domains:[]}]}}))
 await page.route('**/api/cms/sites/21/overview/',route=>route.fulfill({json:{works:{total:1},categoryOptions:[{id:31,key:'arte',title:'Arte'}],permissions:{canEditWork:true,mediaLibraryEnabled:true}}}))
 await page.route('**/api/cms/sites/21/works/?*',route=>route.fulfill({json:{results:[{id:41,title:'Obra Alfa',category:{title:'Arte'},published:false,media:{images:0,gallery:0,videos:0}}],pagination:{total:1}}}))
 await page.route('**/api/cms/sites/21/works/41/',route=>route.fulfill({json:{id:41,title:'Obra Alfa',category:31,published:false,position:0}}))
 await page.route('**/api/cms/sites/21/works/41/videos/',route=>route.fulfill({json:{results:[]}}))
 await page.route('**/api/cms/sites/21/media/library/',route=>route.fulfill({json:{results:[item],nextBefore:null}}))
 await page.route('**/api/cms/sites/21/works/41/private-gallery/',async route=>{
  if(route.request().method()==='PATCH'){
   const {primary:bundle,bundles}=route.request().postDataJSON()
   expect(bundles).toEqual([])
   if(bundle!==null){
    expect(bundle).toBe(item.id)
    await pendingSave
   }
   cover=bundle===null?null:item
  }
  return route.fulfill({json:{cover,results:[]}})
 })
 await page.goto('/painel/?workspace=sites&site=21&view=works')
 const activate=locator=>isMobile?locator.tap():locator.click()
 await activate(page.getByRole('button',{name:/Editar obra/}))
 await expect(page.getByLabel('Nome da obra')).toHaveValue('Obra Alfa')
 await activate(page.locator('summary').filter({hasText:'Imagens da obra'}))
 await activate(page.getByRole('button',{name:'Escolher na biblioteca'}))
 await activate(page.getByRole('button',{name:'Adicionar à obra'}))
 await expect(page.getByRole('button',{name:/Voltar para a biblioteca/})).toBeDisabled()
 finishSave()
 await expect(page.getByText('Imagens da obra atualizadas.')).toBeVisible()
 await activate(page.getByRole('button',{name:'Remover imagem 1 da obra'}))
 await expect(page.getByText('Imagem principal desvinculada.')).toBeVisible()
 expect(cover).toBeNull()
})


test('novo workspace permite buscar e trocar sites sem misturar o conteúdo, também no celular',async({page})=>{
 await page.setViewportSize({width:390,height:844})
 const seen=[]
 page.on('request',request=>{const url=new URL(request.url());if(url.pathname.startsWith('/api/'))seen.push(url.pathname)})
 await page.route('**/api/cms/sites/',route=>route.fulfill({json:{canUseLegacy:false,sites:[
   {id:21,name:'Site Alfa',account:'Conta A',role:'owner',domains:[]},
   {id:22,name:'Site Beta',account:'Conta B',role:'viewer',domains:[{hostname:'beta.example.test',status:'pending'}]}
 ]}}))
 await page.route('**/api/cms/sites/21/overview/',route=>route.fulfill({json:{works:{total:7,published:4,drafts:3},categories:2,permissions:{canEditLayout:true}}}))
 await page.route('**/api/cms/sites/22/overview/',route=>route.fulfill({json:{works:{total:1,published:1,drafts:0},categories:1,permissions:{canEditLayout:false}}}))
 await page.goto('/painel/?workspace=sites')
 await page.getByRole('textbox',{name:'Buscar sites'}).fill('beta.example')
 await expect(page.getByRole('link',{name:/Site Beta/})).toBeVisible()
 await expect(page.getByRole('link',{name:/Site Alfa/})).toHaveCount(0)
 await page.getByRole('textbox',{name:'Buscar sites'}).clear()
 await page.getByRole('link',{name:/Site Alfa/}).click()
 await expect(page.getByRole('heading',{name:'Site Alfa.'})).toBeVisible()
 await expect(page.getByRole('link',{name:'Editar design'})).toBeVisible()
 await page.getByRole('button',{name:'Menu do espaço'}).click()
 const nav=page.getByRole('navigation',{name:'Ferramentas do site'})
 await expect(nav.getByRole('link',{name:'Páginas e seções',exact:true})).toBeVisible()
 await nav.getByRole('button',{name:'Acervo e conteúdo'}).click()
 await expect(nav.getByRole('link',{name:'Biblioteca',exact:true})).toHaveCount(0)
 await page.locator('.cms-site-switcher summary').click()
 await page.locator('.cms-site-switcher-popover').getByRole('link',{name:/Site Beta/}).click()
 await expect(page.getByRole('heading',{name:'Site Beta.'})).toBeVisible()
 await expect(page.getByRole('link',{name:'Consultar design'})).toBeVisible()
 await expect(page.getByRole('link',{name:'Painel legado'})).toHaveCount(0)
 await expect(page.getByRole('link',{name:'Ver site',exact:true})).toHaveCount(0)
 expect(seen).toContain('/api/cms/sites/21/overview/')
 expect(seen).toContain('/api/cms/sites/22/overview/')
 expect(seen.every(path=>path.startsWith('/api/cms/sites/'))).toBeTruthy()
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth)).toBeLessThanOrEqual(2)
})

test('primeira obra cria categoria e escolhe capa sem sair do editor',async({page})=>{
 const item={id:'b'.repeat(32),variants:[]}
 let createdCategory=false,createdWork=false
 await page.route('**/api/cms/sites/',route=>route.fulfill({json:{sites:[{id:21,name:'Site Alfa',account:'Conta A',role:'owner',domains:[]}]}}))
 await page.route('**/api/cms/sites/21/overview/',route=>route.fulfill({json:{works:{total:createdWork?1:0},categoryOptions:createdCategory?[{id:31,key:'arte',title:'Arte'}]:[],permissions:{canCreateWork:true,canEditWork:true,canCreateCategory:true,mediaLibraryEnabled:true}}}))
 await page.route('**/api/cms/sites/21/works/?*',route=>route.fulfill({json:{results:[],pagination:{total:0}}}))
 await page.route('**/api/cms/sites/21/categories/',route=>{expect(route.request().postDataJSON()).toEqual({title:'Arte'});createdCategory=true;return route.fulfill({status:201,json:{id:31,key:'arte',title:'Arte'}})})
 await page.route('**/api/cms/sites/21/media/library/',route=>route.fulfill({json:{results:[item],nextBefore:null}}))
 await page.route('**/api/cms/sites/21/works/create/',route=>{const data=route.request().postDataJSON();expect(data.title).toBe('Primeira obra');expect(data.category).toBe(31);expect(data.cover_bundle).toBe(item.id);createdWork=true;return route.fulfill({status:201,json:{...data,id:41,category:{id:31,key:'arte',title:'Arte'},published:false}})})
 await page.route('**/api/cms/sites/21/works/41/videos/',route=>route.fulfill({json:{results:[]}}))
 await page.route('**/api/cms/sites/21/works/41/private-gallery/',route=>route.fulfill({json:{cover:item,results:[]}}))
 await page.goto('/painel/?workspace=sites&site=21&view=works')
 await page.getByRole('button',{name:/Nova obra/}).click()
 await page.getByLabel('Nome da obra').fill('Primeira obra')
 await page.getByRole('button',{name:/Criar categoria aqui/}).click()
 await page.getByLabel('Nome da nova categoria').fill('Arte')
 await page.getByRole('button',{name:'Criar e selecionar'}).click()
 await expect(page.getByLabel('Categoria',{exact:false}).first()).toHaveValue('31')
 await page.getByRole('button',{name:'Escolher na biblioteca'}).click()
 await page.getByRole('button',{name:'Adicionar à obra'}).click()
 await expect(page.getByLabel('Nome da obra')).toHaveValue('Primeira obra')
 await page.getByRole('button',{name:'Salvar obra'}).click()
 await expect(page.getByRole('heading',{name:'Primeira obra.'})).toBeVisible()
 expect(createdWork).toBeTruthy()
})

test('envio múltiplo de mídia é sequencial e mantém os arquivos na biblioteca',async({page})=>{
 const items=[]
 let active=0
 let maxActive=0
 await page.route('**/api/cms/sites/',route=>route.fulfill({json:{sites:[{id:21,name:'Site Alfa',account:'Conta A',role:'owner',domains:[]}]}}))
 await page.route('**/api/cms/sites/21/overview/',route=>route.fulfill({json:{works:{total:0},categoryOptions:[],permissions:{canEditWork:true,mediaLibraryEnabled:true}}}))
 await page.route('**/api/cms/sites/21/media/library/',async route=>{
  if(route.request().method()==='GET')return route.fulfill({json:{results:items,nextBefore:null,canUpload:true}})
  const data=route.request().postData()
  expect(data).toContain('name="recipe"')
  expect(data).not.toContain('descartar.png')
  expect(data).toContain(items.length===0?'"w":5000':'"w":10000')
  active++;maxActive=Math.max(maxActive,active)
  const item={id:String(items.length+1).repeat(32),variants:[],totalBytes:1024}
  items.push(item)
  // Count concurrent server work until the response is ready. WebKit may dispatch
  // the next request before Playwright acknowledges the prior route.fulfill().
  await new Promise(resolve=>setTimeout(resolve,50))
  active--
  await route.fulfill({status:201,json:item})
 })
 await page.goto('/painel/?workspace=sites&site=21&view=media')
 const input=page.getByLabel('Enviar imagem privada')
 const png=Buffer.from(await page.evaluate(()=>{const c=document.createElement('canvas');c.width=80;c.height=40;const ctx=c.getContext('2d');ctx.fillStyle='blue';ctx.fillRect(0,0,80,40);return c.toDataURL('image/png').split(',')[1]}),'base64')
 await input.setInputFiles([{name:'primeira.png',mimeType:'image/png',buffer:png},{name:'descartar.png',mimeType:'image/png',buffer:png},{name:'segunda.png',mimeType:'image/png',buffer:png}])
 await expect(page.getByRole('dialog',{name:'Editor de imagem'})).toBeVisible()
 await page.getByRole('button',{name:'1:1',exact:true}).click()
 expect(items).toHaveLength(0)
 const canvas=page.getByLabel('Prévia com área de recorte')
 const box=await canvas.boundingBox()
 expect(box.width).toBeGreaterThan(200)
 expect(box.height).toBeGreaterThan(100)
 await page.getByRole('button',{name:'Prévia final'}).click()
 await page.getByRole('button',{name:'Selecionar imagem 3: segunda.png'}).click()
 await expect(page.getByRole('dialog')).toContainText('Imagem 3 de 3')
 await page.getByRole('button',{name:'Remover imagem 2 do envio'}).click()
 await expect(page.getByRole('dialog')).toContainText('Imagem 2 de 2')
 await page.getByRole('button',{name:'Selecionar imagem 1: primeira.png'}).click()
 await expect(page.getByRole('dialog')).toContainText('Imagem 1 de 2')
 expect(items).toHaveLength(0)
 await page.getByRole('button',{name:'Enviar 2 imagens'}).click()
 await expect(page.getByText('2 de 2 imagens enviadas')).toBeVisible()
 await expect(page.getByLabel('Progresso dos envios').locator('progress[value="100"]')).toHaveCount(2)
 await expect(page.getByText('2 imagem(ns) armazenada(s).')).toBeVisible()
 await expect(page.getByText('Imagem privada',{exact:true})).toHaveCount(2)
 expect(maxActive).toBe(1)
})

test('nova obra recebe imagens adicionais e permite reordenar antes de salvar',async({page})=>{
 const items=[{id:'a'.repeat(32),variants:[]},{id:'b'.repeat(32),variants:[]},{id:'c'.repeat(32),variants:[]}]
 let submitted=false
 await page.route('**/api/cms/sites/',route=>route.fulfill({json:{sites:[{id:21,name:'Site Alfa',account:'Conta A',role:'owner',domains:[]}]}}))
 await page.route('**/api/cms/sites/21/overview/',route=>route.fulfill({json:{works:{total:0},categoryOptions:[{id:31,key:'arte',title:'Arte'}],permissions:{canCreateWork:true,canEditWork:true,mediaLibraryEnabled:true}}}))
 await page.route('**/api/cms/sites/21/works/?*',route=>route.fulfill({json:{results:[],pagination:{total:0}}}))
 await page.route('**/api/cms/sites/21/media/library/',route=>route.fulfill({json:{results:items,nextBefore:null}}))
 await page.route('**/api/cms/sites/21/works/create/',route=>{
  const data=route.request().postDataJSON()
  expect(data.gallery_bundles).toEqual([items[1].id,items[0].id]);expect(data.cover_bundle).toBe(items[2].id)
  submitted=true
  return route.fulfill({status:201,json:{...data,id:41,category:{id:31,key:'arte',title:'Arte'},published:false}})
 })
 await page.route('**/api/cms/sites/21/works/41/videos/',route=>route.fulfill({json:{results:[]}}))
 await page.route('**/api/cms/sites/21/works/41/private-gallery/',route=>route.fulfill({json:{cover:items[2],results:[items[1],items[0]]}}))
 await page.goto('/painel/?workspace=sites&site=21&view=works')
 await page.getByRole('button',{name:/Nova obra/}).click()
 await page.getByLabel('Nome da obra').fill('Galeria')
 await page.getByRole('button',{name:'Escolher na biblioteca'}).click()
 await page.getByRole('button',{name:'Adicionar à obra'}).first().click()
 await page.getByRole('button',{name:'Adicionar à obra'}).first().click()
 await page.getByRole('button',{name:'Mover imagem 2 para trás'}).click()
 await page.getByRole('button',{name:'Adicionar à obra'}).click()
 await page.getByRole('button',{name:'Definir imagem 3 como principal'}).click()
 await expect(page.locator('.cms-work-image-card[data-primary=true]')).toHaveCount(1)
 const cards=page.locator('.cms-work-image-card')
 await expect(cards).toHaveCount(3)
 const first=await cards.nth(0).boundingBox(),second=await cards.nth(1).boundingBox()
 expect(Math.abs(first.y-second.y)).toBeLessThan(4)
 expect(second.x).toBeGreaterThan(first.x)
 await page.getByRole('button',{name:'Salvar obra'}).click()
 await expect(page.getByRole('heading',{name:'Galeria.'})).toBeVisible()
 expect(submitted).toBeTruthy()
})

test('editor recorta capa antes de salvar a primeira obra',async({page})=>{
 const source={id:'a'.repeat(32),variants:[{width:80,height:40,format:'png',url:'/api/cms/sites/21/media/library/sample/preview.png'}]}
 const edited={...source,id:'b'.repeat(32)}
 const recipe={x:0,y:0,w:10000,h:10000,rotation:0,flipX:false,flipY:false}
 let applied=false,submitted=false
 await page.route('**/api/cms/sites/',route=>route.fulfill({json:{sites:[{id:21,name:'Site Alfa',account:'Conta A',role:'owner',domains:[]}]}}))
 await page.route('**/api/cms/sites/21/overview/',route=>route.fulfill({json:{works:{total:0},categoryOptions:[{id:31,key:'arte',title:'Arte'}],permissions:{canCreateWork:true,canEditWork:true,mediaLibraryEnabled:true}}}))
 await page.route('**/api/cms/sites/21/works/?*',route=>route.fulfill({json:{results:[],pagination:{total:0}}}))
 await page.route('**/api/cms/sites/21/media/library/',route=>route.fulfill({json:{results:[source],nextBefore:null}}))
 await page.route('**/api/cms/sites/21/media/library/sample/preview.png',route=>route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><rect width="80" height="40" fill="blue"/></svg>'}))
 await page.route('**/api/cms/sites/21/media/library/'+source.id+'/edit/',route=>{
  if(route.request().method()==='GET')return route.fulfill({json:{source,recipe}})
  const data=route.request().postDataJSON()
  expect(data.w).toBe(5000);expect(data.h).toBe(10000);expect(data.flipX).toBe(true)
  applied=true
  return route.fulfill({status:201,json:edited})
 })
 await page.route('**/api/cms/sites/21/works/create/',route=>{
  const data=route.request().postDataJSON()
  expect(data.cover_bundle).toBe(edited.id)
  expect(data.title).toBe('Recorte')
  submitted=true
  return route.fulfill({status:201,json:{...data,id:41,category:{id:31,key:'arte',title:'Arte'},published:false}})
 })
 await page.route('**/api/cms/sites/21/works/41/videos/',route=>route.fulfill({json:{results:[]}}))
 await page.route('**/api/cms/sites/21/works/41/private-gallery/',route=>route.fulfill({json:{cover:edited,results:[]}}))
 await page.goto('/painel/?workspace=sites&site=21&view=works')
 await page.getByRole('button',{name:/Nova obra/}).click()
 await page.getByLabel('Nome da obra').fill('Recorte')
 await page.getByRole('button',{name:'Escolher na biblioteca'}).click()
 await page.getByRole('button',{name:'Adicionar à obra'}).click()
 await page.getByRole('button',{name:'Editar imagem principal'}).click()
 await page.getByRole('button',{name:'1:1',exact:true}).click()
 await page.getByRole('button',{name:'Espelhar horizontal'}).click()
 await page.getByRole('button',{name:'Aplicar ajustes'}).click()
 await expect(page.getByText('Ajustes aplicados. O original foi preservado.')).toBeVisible()
 await expect(page.getByLabel('Nome da obra')).toHaveValue('Recorte')
 await page.getByRole('button',{name:'Salvar obra'}).click()
 await expect(page.getByRole('heading',{name:'Recorte.'})).toBeVisible()
 expect(applied&&submitted).toBeTruthy()
})

test('publicação R2 informa fila sem marcar a obra como publicada prematuramente',async({page})=>{
 let state=null,published=false
 await page.route('**/api/cms/sites/',route=>route.fulfill({json:{sites:[{id:21,name:'Site Alfa',account:'Conta A',role:'owner',domains:[]}]}}))
 await page.route('**/api/cms/sites/21/overview/',route=>route.fulfill({json:{works:{total:1},categoryOptions:[{id:31,key:'arte',title:'Arte'}],permissions:{canEditWork:true,publicationQueueEnabled:true}}}))
 await page.route('**/api/cms/sites/21/works/?*',route=>route.fulfill({json:{results:[{id:41,title:'Obra Alfa',category:{title:'Arte'},published,media:{images:1,gallery:1,videos:0}}],pagination:{total:1}}}))
 await page.route('**/api/cms/sites/21/works/41/',route=>route.fulfill({json:{id:41,title:'Obra Alfa',category:31,published,position:0}}))
 await page.route('**/api/cms/sites/21/works/41/videos/',route=>route.fulfill({json:{results:[]}}))
 await page.route('**/api/cms/sites/21/works/41/publish/',route=>{
  if(route.request().method()==='POST'){
   expect(route.request().postDataJSON()).toEqual({published:true})
   state={status:'queued',total:2,completed:0,error:''}
   return route.fulfill({status:202,json:{id:41,published,job:state}})
  }
  return route.fulfill({json:{id:41,published,job:state}})
 })
 await page.goto('/painel/?workspace=sites&site=21&view=works')
 await page.getByRole('button',{name:/Editar obra/}).click()
 await page.getByRole('button',{name:'Publicar obra',exact:true}).click()
 const confirmPublication=page.getByRole('alertdialog',{name:'Publicar obra?'})
 await expect(confirmPublication).toBeVisible()
 await confirmPublication.getByRole('button',{name:'Publicar obra',exact:true}).click()
 await expect(page.getByText('Na fila de publicação')).toBeVisible()
 await expect(page.getByText('Rascunho',{exact:true})).toBeVisible()
 await expect(page.getByRole('button',{name:'Publicação em andamento…'})).toBeDisabled()
 state={status:'succeeded',total:2,completed:2,error:''};published=true
 await expect(page.getByText('Publicação concluída.')).toBeVisible({timeout:10000})
 await expect(page.getByRole('button',{name:'Atualizar publicação'})).toBeVisible()
})


test('biblioteca privada só revela a galeria depois da resposta de dados',async({page})=>{
 let release
 const pending=new Promise(resolve=>{release=resolve})
 await page.route('**/api/cms/sites/',route=>route.fulfill({json:{sites:[{id:21,name:'Site Alfa',account:'Conta A',role:'owner',domains:[]}]}}))
 await page.route('**/api/cms/sites/21/overview/',route=>route.fulfill({json:{works:{total:0},categoryOptions:[],permissions:{canEditWork:true,mediaLibraryEnabled:true}}}))
 await page.route('**/api/cms/sites/21/media/library/',async route=>{await pending;return route.fulfill({json:{results:[{id:'a'.repeat(32),variants:[],totalBytes:10},{id:'b'.repeat(32),variants:[],totalBytes:20}],nextBefore:null,canUpload:true}})})
 await page.goto('/painel/?workspace=sites&site=21&view=media',{waitUntil:'domcontentloaded'})
 await expect(page.getByText('Carregando biblioteca…',{exact:true})).toBeVisible()
 await expect(page.getByLabel('Imagens da biblioteca',{exact:true})).toHaveCount(0)
 await expect(page.getByText('Nenhuma mídia privada neste site.')).toHaveCount(0)
 release()
 const grid=page.getByLabel('Imagens da biblioteca',{exact:true})
 await expect(grid.locator('article')).toHaveCount(2)
 await expect.poll(async()=>grid.locator('article').evaluateAll(cards=>{const [a,b]=cards.map(card=>card.getBoundingClientRect());return Boolean(a&&b&&Math.abs(a.y-b.y)<4&&b.x>a.x)}),{message:'Os cartões devem estabilizar na mesma linha e manter a ordem horizontal'}).toBe(true)
})

test('CMS acessível: recupera a lista de sites sem recarregar a página',async({page})=>{
 let recover=false,failed=0,succeeded=0
 await page.route('**/api/cms/sites/',route=>{
  if(!recover){failed++;return route.fulfill({status:503,json:{}})}
  succeeded++
  return route.fulfill({json:{sites:[{id:21,name:'Site Alfa',account:'Conta A',role:'owner',domains:[]}]}})
 })
 await page.goto('/painel/?workspace=sites')
 await expect(page.getByRole('alert')).toContainText('Não foi possível acessar este espaço.')
 await page.evaluate(()=>{window.__cmsRecoveryMarker='same-document'})
 recover=true
 await page.getByRole('button',{name:'Tentar novamente'}).click()
 await expect(page.getByRole('link',{name:/Site Alfa/})).toBeVisible()
 await expect(page.getByRole('alert')).toHaveCount(0)
 expect(await page.evaluate(()=>window.__cmsRecoveryMarker)).toBe('same-document')
 expect(failed).toBeGreaterThanOrEqual(1)
 expect(succeeded).toBeGreaterThanOrEqual(1)
})

test('CMS acessível: link de mídia indisponível não abre a visão geral silenciosamente',async({page})=>{
 await page.route('**/api/cms/sites/',route=>route.fulfill({json:{sites:[{id:21,name:'Site Alfa',account:'Conta A',role:'owner',domains:[]}]}}))
 await page.route('**/api/cms/sites/21/overview/',route=>route.fulfill({json:{works:{total:0},permissions:{mediaLibraryEnabled:false}}}))
 await page.goto('/painel/?workspace=sites&site=21&view=media')
 await expect(page.getByRole('alert')).toContainText('A biblioteca de mídias não está disponível neste site.')
 await expect(page.getByRole('heading',{name:'Site Alfa.'})).toHaveCount(0)
 await page.getByRole('link',{name:'Voltar à visão geral'}).click()
 await expect(page.getByRole('heading',{name:'Site Alfa.'})).toBeVisible()
})

test('CMS acessível: dashboard orienta o próximo passo com dados e permissões do site',async({page})=>{
 await page.route('**/api/cms/sites/',route=>route.fulfill({json:{sites:[
 {id:21,name:'Site Alfa',account:'Conta A',role:'owner',domains:[]},
 {id:22,name:'Site Beta',account:'Conta B',role:'owner',domains:[]},
 {id:23,name:'Site Gama',account:'Conta C',role:'viewer',domains:[]},
 {id:24,name:'Site Delta',account:'Conta D',role:'owner',domains:[]}
 ]}}))
 const permissions={canEditLayout:true,canCreateWork:true,canEditWork:true}
 await page.route('**/api/cms/sites/21/overview/',route=>route.fulfill({json:{works:{total:0,published:0,drafts:0},permissions}}))
 await page.route('**/api/cms/sites/22/overview/',route=>route.fulfill({json:{works:{total:3,published:1,drafts:2},permissions}}))
 await page.route('**/api/cms/sites/23/overview/',route=>route.fulfill({json:{works:{total:0},permissions:{canEditLayout:false,canCreateWork:false,canEditWork:false}}}))
 await page.route('**/api/cms/sites/24/overview/',route=>route.fulfill({json:{works:{total:2,published:2,drafts:0},permissions}}))
 const next=page.getByRole('region',{name:'Próximo passo'})
 await page.goto('/painel/?workspace=sites&site=21')
 await expect(next.getByRole('link',{name:/Adicione seu primeiro trabalho/})).toHaveAttribute('href',/site=21&view=works$/)
 await page.goto('/painel/?workspace=sites&site=22')
 await expect(next.getByRole('link',{name:/Revise seus rascunhos/})).toHaveAttribute('href',/site=22&view=works$/)
 await page.goto('/painel/?workspace=sites&site=23')
 await expect(page.getByRole('heading',{name:'Site Gama.'})).toBeVisible()
 await expect(next).toHaveCount(0)
 await page.goto('/painel/?workspace=sites&site=24')
 await expect(next.getByRole('link',{name:/Revise a aparência do seu site/})).toHaveAttribute('href',/site=24&view=design$/)
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth)).toBeLessThanOrEqual(2)
})

async function mockEmptyTenantEditor(page){
 const writes=[]
 await page.route('**/api/cms/sites/',route=>route.fulfill({json:{sites:[{id:21,name:'Site Alfa',account:'Conta A',role:'owner',domains:[]}]}}))
 await page.route('**/api/cms/sites/21/overview/',route=>route.fulfill({json:{works:{total:0,published:0,drafts:0},permissions:{canEditLayout:true,canCreateWork:true,canEditWork:true}}}))
 await page.route('**/api/cms/sites/21/layout/',route=>{
  if(route.request().method()!=='GET')writes.push(route.request().method())
  return route.fulfill({json:{settings:{},permissions:{canChange:true}}})
 })
 await page.route('**/api/cms/sites/21/preview/',route=>route.fulfill({json:{categorias:[],referencias:[],frames:[],redes:[],sobre:null,layout:{}}}))
 return writes
}

test('CMS acessível: dashboard leva à criação real e permite retomar as respostas sem publicar',async({page})=>{
 const writes=await mockEmptyTenantEditor(page)
 await page.goto('/painel/?workspace=sites&site=21')
 const next=page.getByRole('region',{name:'Próximo passo'})
 await next.getByRole('link',{name:/Prefere começar pelo visual/}).click()
 await expect(page.getByRole('dialog',{name:'Como você quer criar seu site?'})).toBeVisible()
 await page.getByRole('button',{name:/Começar com um modelo/}).click()
 const area=page.getByRole('dialog',{name:'O que você faz?'})
 await area.getByRole('button',{name:'Artes e criação',exact:true}).click()
 await area.getByRole('button',{name:'Pular criação guiada'}).click()
 await expect(area).not.toBeVisible()
 const editor=page.getByRole('dialog',{name:'Editor em foco'})
 await editor.getByRole('button',{name:'Retomar criação guiada',exact:true}).click()
 await expect(area).toBeVisible()
 await expect(area.getByRole('button',{name:'Artes e criação',exact:true})).toHaveAttribute('aria-pressed','true')
 await expect(area).not.toContainText('SIMULAÇÃO')
 await area.getByRole('button',{name:'Continuar',exact:true}).click()
 await page.getByRole('button',{name:'Apresentar meu trabalho',exact:true}).click()
 await page.getByRole('button',{name:'Pular criação guiada'}).click()
 await editor.getByRole('button',{name:'Retomar criação guiada',exact:true}).click()
 await expect(page.getByRole('dialog',{name:'O que seu site precisa fazer?'})).toBeVisible()
 await expect(page.getByRole('button',{name:'Apresentar meu trabalho',exact:true})).toHaveAttribute('aria-pressed','true')
 await page.getByRole('button',{name:'Pular criação guiada'}).click()
 await editor.getByRole('button',{name:'Voltar ao dashboard'}).click()
 await page.getByRole('link',{name:'Visão geral do site',exact:true}).click()
 await expect(page.getByRole('heading',{name:'Site Alfa.'})).toBeVisible()
 expect(writes).toEqual([])
})

test('CMS acessível: entrada direta em páginas preserva a intenção e oferece criação guiada opcional',async({page})=>{
 const writes=await mockEmptyTenantEditor(page)
 await page.goto('/painel/?workspace=sites&site=21&view=pages')
 const editor=page.getByRole('dialog',{name:'Editor em foco'})
 await expect(editor.getByRole('button',{name:'Retomar criação guiada',exact:true})).toBeVisible()
 await expect(page.getByRole('dialog',{name:'Como você quer criar seu site?'})).not.toBeVisible()
 const nav=editor.getByRole('navigation',{name:'Seções de aparência'})
 await expect(nav.getByRole('button',{name:'Páginas e seções',exact:true})).toHaveAttribute('aria-current','page')
 await editor.getByRole('button',{name:'Retomar criação guiada',exact:true}).click()
 await expect(page.getByRole('dialog',{name:'Como você quer criar seu site?'})).toBeVisible()
 expect(writes).toEqual([])
})

async function mockCanvasInteractionEditor(page,{featured=false}={}){
 await mockDashboard(page)
 let writes=0
 const schema={version:1,engine:'modular',pages:[{id:'inicio',slug:'inicio',title:'Início',published:true,sections:[{id:'intro',type:'rich-text',settings:{title:'Introdução',body:'Texto inicial'}},{id:'contato',type:'contact',settings:{title:'Contato'}},{id:'final',type:'rich-text',settings:{title:'Final',body:'Texto final'}}]}]}
 if(featured)schema.pages[0].sections.splice(1,0,{id:'destaque',type:'featured-work',settings:{}})
 await page.route('**/api/cms/layout/',route=>{
  if(route.request().method()!=='GET')writes++
  return route.fulfill({json:{settings:{page_schema:schema},permissions:{canChange:true}}})
 })
 await page.route('**/api/portfolio/',route=>route.fulfill({json:{categorias:featured?[{chave:'teste',titulo:'Projetos',obras:[{id:1,titulo:'Obra existente',descricao:'Descrição real da obra',imagem:'/static/catalog-example.svg'}]}]:[],referencias:[],frames:[],redes:[],sobre:{nome:'Meu site'},layout:{page_schema:schema}}}))
 await page.goto('/painel',{waitUntil:'domcontentloaded'})
 await page.locator('.cms-nav').getByRole('button',{name:/Design do site/}).click()
 return {frame:page.frameLocator('iframe[title^="Prévia completa do portfólio"]'),writes:()=>writes}
}

test('CMS acessível: seleção e ações rápidas distinguem limites e Escape fecha apenas a ferramenta ativa',async({page})=>{
 const {frame,writes}=await mockCanvasInteractionEditor(page)
 const select=frame.getByLabel('Selecionar seção')
 await select.selectOption('intro')
 const outline=frame.locator('.visual-editor-outline.is-selected[data-section-id="intro"]')
 await expect(outline).toBeVisible()
 await expect(outline.locator('.visual-outline-label')).toHaveAttribute('aria-pressed','true')
 const panel=frame.getByRole('complementary',{name:'Design da seção'})
 const panelActions=panel.getByRole('button',{name:'Ações rápidas',exact:true})
 await expect(panelActions).toBeVisible()
 const canvasActions=outline.getByRole('button',{name:'Ações rápidas',exact:true})
 if(await canvasActions.isVisible())await canvasActions.click()
 else await panelActions.click()
 const menu=frame.getByRole('group',{name:'Ações rápidas da seção'})
 await expect(menu).toBeVisible()
 await expect(menu.getByRole('button',{name:/Mover acima/})).toBeDisabled()
 await expect(menu.getByRole('button',{name:/Mover abaixo/})).toBeEnabled()
 await expect.poll(()=>menu.evaluate(el=>{const r=el.getBoundingClientRect();return r.left>=0&&r.top>=0&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1})).toBe(true)
 await menu.getByRole('button',{name:/Mover abaixo/}).press('Escape')
 await expect(menu).toHaveCount(0)
 await expect(frame.getByRole('complementary',{name:'Design da seção'})).toBeVisible()
 await select.selectOption('final')
 await expect(panel.getByRole('heading',{name:'Final',exact:true})).toBeVisible()
 await panelActions.click()
 await expect(menu.getByRole('button',{name:/Mover abaixo/})).toBeDisabled()
 await menu.getByRole('button',{name:/Mover acima/}).press('Escape')
 await expect(menu).toHaveCount(0)
 await expect(panelActions).toBeFocused()
 await panelActions.press('Escape')
 await expect(frame.getByRole('complementary',{name:'Design da seção'})).toHaveCount(0)
 await expect(frame.locator('.visual-editor-outline.is-selected')).toHaveCount(0)
 await expect(page.getByRole('dialog',{name:'Editor em foco'})).toBeVisible()
 expect(writes()).toBe(0)
})

test('rótulo da seção selecionada não fica sob a barra de ferramentas ao rolar',async({page})=>{
 const {frame}=await mockCanvasInteractionEditor(page)
 await frame.getByLabel('Selecionar seção').selectOption('intro')
 const outline=frame.locator('.visual-editor-outline.is-selected[data-section-id="intro"]')
 const label=outline.locator('.visual-outline-label')
 await expect(label).toBeVisible()
 const geometry=()=>frame.locator('.visual-editor-ui').evaluate(root=>{
  const box=element=>{const r=element.getBoundingClientRect();return{left:r.left,top:r.top,right:r.right,bottom:r.bottom}}
  const text=root.querySelector('.visual-editor-outline.is-selected .visual-outline-label')
  return {label:box(text),labelVisible:getComputedStyle(text).visibility!=='hidden',outline:box(root.querySelector('.visual-editor-outline.is-selected')),toolbar:box(root.querySelector('.visual-editor-toolbar'))}
 })
 await frame.locator('#intro').evaluate(element=>{document.body.style.minHeight='2400px';window.scrollBy(0,element.getBoundingClientRect().top+60)})
 await expect.poll(async()=>(await geometry()).outline.top).toBe(8)
 const scrolled=await geometry()
 expect(scrolled.labelVisible).toBe(true)
 if(scrolled.toolbar.left<scrolled.outline.right)expect(scrolled.label.top).toBeGreaterThanOrEqual(scrolled.toolbar.bottom-1)
 expect(Math.max(0,Math.min(scrolled.label.right,scrolled.toolbar.right)-Math.max(scrolled.label.left,scrolled.toolbar.left))*Math.max(0,Math.min(scrolled.label.bottom,scrolled.toolbar.bottom)-Math.max(scrolled.label.top,scrolled.toolbar.top))).toBe(0)
 await frame.locator('#intro').evaluate(()=>window.scrollTo(0,0))
 await expect.poll(async()=>Math.round((await geometry()).outline.top)).toBeGreaterThan(scrolled.toolbar.bottom)
 await expect.poll(async()=>{const current=await geometry();return Math.round(current.label.top-current.outline.top)}).toBeLessThanOrEqual(6)
 await expect(label).toBeVisible()
})

test('editor visual seleciona o texto interno sem exigir o menu genérico',async({page})=>{
 const {frame,writes}=await mockCanvasInteractionEditor(page)
 await frame.getByLabel('Selecionar seção').selectOption('intro')
 const field=frame.locator('#intro [data-visual-field="title"]')
 await field.click()
 await expect(field).toHaveAttribute('data-visual-selected-element','true')
 const panel=frame.getByRole('complementary',{name:'Design da seção'})
 await expect(panel.getByText('Editar conteúdo',{exact:true})).toBeVisible()
 const title=panel.getByLabel('Título',{exact:true})
 await expect(title).toHaveValue('Introdução')
 await title.fill('Introdução revisada')
 await title.press('Tab')
 await expect(frame.locator('#intro h2')).toHaveText('Introdução revisada')
 expect(writes()).toBe(0)
})

test('arraste visual usa o destino atual e ignora soltura fora das seções',async({page})=>{
 const {frame,writes}=await mockCanvasInteractionEditor(page)
 const select=frame.getByLabel('Selecionar seção')
 await select.selectOption('intro')
 const handle=frame.getByRole('button',{name:'Arrastar seção',exact:true})
 await expect(handle).toBeVisible()
 await handle.evaluate(el=>{
  const transfer=new DataTransfer()
  el.dispatchEvent(new DragEvent('dragstart',{bubbles:true,cancelable:true,dataTransfer:transfer}))
  const target=document.getElementById('contato'),r=target.getBoundingClientRect()
  target.dispatchEvent(new DragEvent('dragover',{bubbles:true,cancelable:true,dataTransfer:transfer,clientY:r.bottom-1}))
  document.body.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:transfer}))
 })
 await expect(frame.locator('#intro + #contato')).toHaveCount(1)
 await expect(frame.locator('.visual-drop-line')).toHaveCount(0)
 await handle.evaluate(el=>{
  const transfer=new DataTransfer()
  el.dispatchEvent(new DragEvent('dragstart',{bubbles:true,cancelable:true,dataTransfer:transfer}))
  const target=document.getElementById('final'),r=target.getBoundingClientRect()
  target.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:transfer,clientY:r.bottom-1}))
 })
 await expect(frame.locator('#final + #intro')).toHaveCount(1)
 expect(writes()).toBe(0)
})

test('fila R2 retoma o resultado após navegar sem reenviar o original',async({page})=>{
 const id='11111111-1111-4111-8111-111111111111'
 let submitted=0,done=false,releaseUpload
 const pendingUpload=new Promise(resolve=>{releaseUpload=resolve})
 await page.route('**/api/cms/sites/',route=>route.fulfill({json:{sites:[{id:21,name:'Site Alfa',account:'Conta A',role:'owner',domains:[],queuedMediaUploads:true}]}}))
 await page.route('**/api/cms/sites/21/overview/',route=>route.fulfill({json:{works:{total:0},categoryOptions:[],permissions:{canEditWork:true,mediaLibraryEnabled:true}}}))
 await page.route('**/api/cms/sites/21/media/library/',route=>{
  expect(route.request().method()).toBe('GET')
  return route.fulfill({json:{results:[],canUpload:true}})
 })
 await page.route('**/api/cms/sites/21/media/uploads/',async route=>{
  submitted++
  await pendingUpload
  return route.fulfill({status:202,json:{id,status:'queued'}})
 })
 await page.route('**/api/cms/sites/21/media/uploads/'+id+'/',route=>route.fulfill({json:done?{id,status:'succeeded',item:{id:id.replaceAll('-',''),variants:[]}}:{id,status:'running'}}))
 await page.goto('/painel/?workspace=sites&site=21&view=media')
 const png=Buffer.from(await page.evaluate(()=>document.createElement('canvas').toDataURL().split(',')[1]),'base64')
 await page.getByLabel('Enviar imagem privada').setInputFiles({name:'teste.png',mimeType:'image/png',buffer:png})
 await page.getByRole('button',{name:/^Enviar (1 imagem|imagem)$/}).click()
 await expect(page.getByAltText('Prévia local do envio')).toBeVisible()
 await expect.poll(()=>submitted).toBe(1)
 const menu=page.getByRole('button',{name:'Menu do espaço'}); if(await menu.isVisible()&&await menu.getAttribute('aria-expanded')==='false')await menu.click()
 await page.locator('nav a[href*="view=overview"]:visible').first().click()
 await expect(page.getByAltText('Prévia local do envio')).toBeVisible()
 await page.locator('nav a[href*="view=media"]:visible').first().click()
 await expect(page.getByLabel('Enviar imagem privada')).toBeVisible()
 await expect(page.getByAltText('Prévia local do envio')).toBeVisible()
 releaseUpload()
 await expect(page.getByText('Preparando versões…')).toBeVisible()
 await expect(page.getByLabel('Tempo do envio de teste.png')).toContainText('Total:')
 await expect(page.getByLabel('Tempo do envio de teste.png')).toContainText('Transferência:')
 await page.goto('/painel/?workspace=sites&site=21')
 done=true
 await expect(page.getByText('Uma imagem está pronta na biblioteca.')).toBeVisible({timeout:15000})
 await page.getByRole('button',{name:'Dispensar aviso de processamento'}).click()
 await expect(page.getByText('Uma imagem está pronta na biblioteca.')).toHaveCount(0)
 expect(submitted).toBe(1)
})


test('dossiê seleciona e ordena trabalhos do site sem publicar ou consultar o legado',async({page})=>{
 const calls=[]
 await page.route('**/api/cms/sites/',route=>route.fulfill({json:{sites:[{id:21,name:'Estúdio Alfa',account:'Conta A',role:'owner',domains:[]}]}}))
 await page.route('**/api/cms/sites/21/overview/',route=>route.fulfill({json:{works:{total:2,published:1,drafts:1},permissions:{canEditWork:true}}}))
 await page.route('**/api/cms/sites/21/works/?*',route=>route.fulfill({json:{results:[{id:41,title:'Projeto Alfa',published:true},{id:42,title:'Projeto Beta',published:false}],pagination:{total:2,hasMore:false}}}))
 await page.route('**/api/cms/sites/21/works/*/',route=>{calls.push({url:route.request().url(),method:route.request().method()});const id=Number(new URL(route.request().url()).pathname.split('/').filter(Boolean).at(-1));return route.fulfill({json:{id,title:id===41?'Projeto Alfa':'Projeto Beta',technique:'Aquarela',year:'2026',description:'Descrição de teste'}})})
 await page.goto('/painel/?workspace=sites&site=21&view=works')
 await page.getByRole('button',{name:'Criar dossiê PDF'}).click()
 const dialog=page.getByRole('dialog',{name:'Dossiê e portfólio PDF'})
 await expect(dialog).toBeVisible()
 await dialog.getByLabel('Título',{exact:true}).fill('Seleção para edital')
 await dialog.getByRole('checkbox',{name:/Projeto Alfa/}).check()
 await dialog.getByRole('checkbox',{name:/Projeto Beta/}).check()
 await dialog.getByRole('button',{name:'Subir Projeto Beta'}).click()
 await dialog.getByRole('button',{name:'Visualizar dossiê'}).click()
 await expect(dialog.locator('.cms-dossier-cover h1')).toHaveText('Seleção para edital')
 await expect(dialog.locator('.cms-dossier-work h2')).toHaveText(['Projeto Beta','Projeto Alfa'])
 await expect(dialog.locator('.cms-dossier-caption').first()).toContainText('Aquarela')
 await expect(dialog.getByRole('button',{name:'Imprimir / salvar PDF'})).toBeVisible()
 expect(calls.length).toBe(2)
 expect(calls.every(call=>call.method==='GET'&&call.url.includes('/sites/21/works/'))).toBeTruthy()
})


test('aplicativos personalizados persistem por usuário e site sem alterar conteúdo',async({page})=>{
 const persisted=new Map(), preferenceWrites=[]
 await page.route('**/api/cms/sites/*/preferences/',route=>{
  const siteId=new URL(route.request().url()).pathname.split('/').filter(Boolean).at(-2)
  if(route.request().method()==='PUT'){
   const value=route.request().postDataJSON()
   persisted.set(siteId,value);preferenceWrites.push(siteId)
   return route.fulfill({json:{selection:value}})
  }
  if(route.request().method()==='GET')return route.fulfill({json:{selection:persisted.get(siteId)||null}})
  return route.fulfill({status:405,json:{error:'invalid_method'}})
 })
 await page.route('**/api/cms/sites/',route=>route.fulfill({json:{workspaceUserId:71,sites:[{id:21,name:'Site Alfa',account:'Conta A',role:'owner',domains:[]},{id:22,name:'Site Beta',account:'Conta A',role:'owner',domains:[]}]}}))
 await page.route('**/api/cms/sites/*/overview/',route=>route.fulfill({json:{works:{total:2,published:1,drafts:1},permissions:{canEditLayout:true,canCreateWork:true,mediaLibraryEnabled:true}}}))
 await page.goto('/painel/?workspace=sites&site=21')
 await expect(page.getByRole('heading',{name:'O que você faz?'})).toBeVisible()
 await page.getByRole('button',{name:'Serviços e profissionais'}).click()
 await page.getByRole('button',{name:'Salvar meus aplicativos'}).click()
 await expect(page.getByRole('navigation',{name:'Ferramentas do site'}).getByRole('link',{name:'Biblioteca'})).toHaveCount(0)
 await expect(page.getByRole('heading',{name:'Seu conteúdo'})).toHaveCount(0)
 await page.reload()
 await expect(page.getByRole('navigation',{name:'Ferramentas do site'}).getByRole('link',{name:'Biblioteca'})).toHaveCount(0)
 await page.goto('/painel/?workspace=sites&site=21&view=works')
 await expect(page.getByRole('heading',{name:'Aplicativo oculto'})).toBeVisible()
 await page.goto('/painel/?workspace=sites&site=22')
 await expect(page.getByRole('heading',{name:'O que você faz?'})).toBeVisible()
 await expect(page.getByRole('navigation',{name:'Ferramentas do site'}).getByRole('link',{name:'Biblioteca'})).toBeVisible()
 expect(preferenceWrites).toEqual(['21'])
 expect(persisted.get('21').profile).toBe('service')
 expect(persisted.get('21').enabled).not.toContain('portfolio')
 expect(persisted.has('22')).toBe(false)
})


test('coleções privadas são criadas com ordem independente do acervo',async({page})=>{
 let saved=null
 await page.route('**/api/cms/sites/',route=>route.fulfill({json:{workspaceUserId:71,sites:[{id:21,name:'Alfa',account:'A',role:'owner',domains:[]}]}}))
 await page.route('**/api/cms/sites/21/overview/',route=>route.fulfill({json:{works:{total:2},permissions:{canEditWork:true}}}))
 await page.route('**/api/cms/sites/21/works/?*',route=>route.fulfill({json:{results:[{id:41,title:'Obra A',published:true},{id:42,title:'Obra B',published:false}],pagination:{hasMore:false}}}))
 await page.route('**/api/cms/sites/21/collections/',route=>{if(route.request().method()==='POST'){saved=route.request().postDataJSON();return route.fulfill({status:201,json:{id:1,...saved}})}return route.fulfill({json:{results:saved?[{id:1,...saved}]:[],canChange:true}})})
 await page.goto('/painel/?workspace=sites&site=21&view=collections')
 await page.getByRole('button',{name:'Nova coleção'}).click()
 await page.getByLabel('Título',{exact:true}).fill('Edital')
 await page.getByRole('checkbox',{name:/Obra A/}).check()
 await page.getByRole('checkbox',{name:/Obra B/}).check()
 await page.getByRole('button',{name:'Subir Obra B'}).click()
 await page.getByRole('button',{name:'Salvar coleção'}).click()
 await expect(page.getByRole('button',{name:/Edital/})).toBeVisible()
 expect(saved.workIds).toEqual([42,41])
 await page.reload()
 await expect(page.getByRole('button',{name:/Edital/})).toBeVisible()
})


test('initial composition adapts the same visual model to explicit goals',async()=>{
 const {adaptInitialTemplate}=await import('../../src/layout/templateGoals.js')
 const {buildPresetPageSchema,LAYOUT_PRESETS}=await import('../../src/layout/layoutPresets.js')
 for(const preset of LAYOUT_PRESETS){
  const original=buildPresetPageSchema(preset)
  const before=JSON.stringify(original)
  const photography=adaptInitialTemplate(original,['showcase','booking'])
  const commerce=adaptInitialTemplate(original,['sell'])
  const types=value=>value.pages[0].sections.map(section=>section.type)
  expect(types(photography)).not.toContain('menu')
  expect(types(photography)).not.toContain('pricing')
  expect(types(photography).some(type=>['gallery','tattoo-flash'].includes(type))).toBeTruthy()
  expect(photography.pages[0].sections.find(section=>section.type==='contact')?.settings.layout).toBe('booking')
  expect(types(commerce)).toContain('menu')
  expect(types(commerce)).not.toContain('tattoo-booking')
  expect(commerce.pages[0].sections.find(section=>section.type==='contact')?.settings.layout).not.toBe('booking')
  expect(photography.recipe).toBe(original.recipe)
  expect(JSON.stringify(original)).toBe(before)
  expect(adaptInitialTemplate(original,[])).toBe(original)
 }
})

test('Designer redimensiona largura e altura com ponteiro sem publicar',async({page},testInfo)=>{
 if(testInfo.project.name.includes('mobile'))test.skip()
 const {frame,writes}=await mockCanvasInteractionEditor(page)
 await frame.getByLabel('Selecionar seção').selectOption('intro')
 const width=frame.getByRole('button',{name:'Redimensionar largura da seção'})
 await expect(width).toBeVisible()
 await width.scrollIntoViewIfNeeded()
 await expect.poll(()=>width.evaluate(el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))})).toBe(true)
 const wr=await width.boundingBox()
 await page.mouse.move(wr.x+wr.width/2,wr.y+wr.height/2)
 await page.mouse.down()
 await page.mouse.move(wr.x+wr.width/2-70,wr.y+wr.height/2,{steps:8})
 await page.mouse.up()
 await expect(frame.locator('#intro')).toHaveAttribute('data-designer-width',/^[0-9]+$/)
 await expect.poll(()=>frame.locator('#intro').evaluate(el=>el.style.getPropertyValue('--designer-section-width'))).toMatch(/^[0-9]+%$/)
 const height=frame.getByRole('button',{name:'Redimensionar altura da seção'})
 await height.scrollIntoViewIfNeeded()
 await expect.poll(()=>height.evaluate(el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))})).toBe(true)
 const hr=await height.boundingBox()
 await page.mouse.move(hr.x+hr.width/2,hr.y+hr.height/2)
 await page.mouse.down()
 await page.mouse.move(hr.x+hr.width/2,hr.y+hr.height/2+48,{steps:6})
 await page.mouse.up()
 await expect(frame.locator('#intro')).toHaveAttribute('data-designer-height',/^[0-9]+$/)
 await expect.poll(()=>frame.locator('#intro').evaluate(el=>el.style.getPropertyValue('--designer-section-height'))).toMatch(/^[0-9]+px$/)
 expect(writes()).toBe(0)
})

test('biblioteca insere a mesma imagem de exemplo mostrada na prévia e recupera o texto herdado',async({page})=>{
 const {frame,writes}=await mockCanvasInteractionEditor(page)
 await frame.getByLabel('Selecionar seção').selectOption('intro')
 const panel=frame.getByRole('complementary',{name:'Design da seção'})
 await panel.getByText('Organização e ações',{exact:true}).click()
 await panel.getByRole('button',{name:'Adicionar seção'}).click()
 await panel.getByRole('group',{name:'Finalidades das seções'}).getByRole('button',{name:'Imagens e galerias'}).click()
 await panel.getByRole('group',{name:'Tipos de seção',exact:true}).getByRole('button',{name:'Imagem',exact:true}).click()
 await expect(panel.getByRole('checkbox',{name:'Inserir com conteúdo de exemplo'})).toBeChecked()
 const card=panel.locator('.visual-catalog-preview img').first()
 await expect(card).toHaveAttribute('src','/static/catalog-example.svg')
 await expect.poll(()=>card.evaluate(el=>el.complete&&el.naturalWidth>0)).toBe(true)
 await panel.getByRole('button',{name:'Adicionar ao rascunho'}).click()
 await expect(frame.locator('figure.composer-image img')).toHaveAttribute('src','/static/catalog-example.svg')
 await page.route('**/static/catalog-replacement.svg',route=>route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80"><rect width="120" height="80" fill="blue"/></svg>'}))
 await page.route('**/api/cms/media/reusable/?*',route=>route.fulfill({json:{results:[{url:'/static/catalog-replacement.svg',title:'Imagem de teste'}]}}))
 await frame.locator('figure.composer-image img').click()
 const picker=page.getByRole('dialog',{name:'Biblioteca de imagens'})
 await expect(picker).toBeVisible()
 await picker.getByRole('button',{name:'Imagem de teste',exact:true}).click()
 await picker.getByRole('button',{name:'Usar esta imagem'}).click()
 await expect(picker).toHaveCount(0)
 await expect(frame.locator('figure.composer-image img')).toHaveAttribute('src','/static/catalog-replacement.svg')
 await expect.poll(()=>frame.locator('figure.composer-image img').evaluate(el=>el.complete&&el.naturalWidth===120)).toBe(true)
 await frame.getByLabel('Selecionar seção').selectOption('contato')
 await expect(panel.getByLabel('Título',{exact:true})).toHaveValue('Contato')
 const description=panel.getByRole('textbox',{name:'Texto / descrição',exact:true})
 await expect(description).toHaveValue('Envie uma mensagem pelo formulário.')
 await expect(frame.locator('#contato [data-visual-field="body"]')).toHaveText('Envie uma mensagem pelo formulário.')
 await description.fill('Descrição revisada pelo painel')
 await description.press('Tab')
 await expect(frame.locator('#contato [data-visual-field="body"]')).toHaveText('Descrição revisada pelo painel')
 expect(writes()).toBe(0)
})

test('inspector recupera o título e a descrição reais da obra em destaque sem gravar valores herdados',async({page})=>{
 const {frame,writes}=await mockCanvasInteractionEditor(page,{featured:true})
 await frame.getByLabel('Selecionar seção').selectOption('destaque')
 const panel=frame.getByRole('complementary',{name:'Design da seção'})
 await expect(frame.locator('#destaque h2')).toHaveText('Obra existente')
 const title=panel.getByRole('textbox',{name:'Título',exact:true})
 const body=panel.getByRole('textbox',{name:'Texto / descrição',exact:true})
 await expect(title).toHaveValue('Obra existente')
 await expect(body).toHaveValue('Descrição real da obra')
 await title.focus()
 await title.press('Tab')
 await expect(page.getByRole('button',{name:'Salvar design',exact:true})).toBeDisabled()
 await title.fill('Novo título desta seção')
 await title.press('Tab')
 await expect(frame.locator('#destaque h2')).toHaveText('Novo título desta seção')
 expect(writes()).toBe(0)
})

for (const width of [320, 1024]) {
 test('menu longo mantém foco e rolagem vertical em '+width+'px',async({page})=>{
  await page.setViewportSize({width,height:480})
  await page.route('**/api/cms/sites/',route=>route.fulfill({json:{sites:[{id:21,name:'Site Alfa',account:'A',role:'owner',domains:[]}]}}))
  await page.route('**/api/cms/sites/21/overview/',route=>route.fulfill({json:{works:{total:0},permissions:{canEditLayout:true,mediaLibraryEnabled:true}}}))
  await page.goto('/painel/?workspace=sites&site=21')
  if(width===320)await page.getByRole('button',{name:'Menu do espaço'}).click()
  const region=page.locator('.cms-workspace-navigation')
  const bottom=region.getByRole('link',{name:'Todos os meus sites'})
  await bottom.focus()
  await expect(bottom).toBeInViewport()
  await expect.poll(()=>region.evaluate(el=>el.scrollTop)).toBeGreaterThan(0)
  expect(await region.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1)
  const home=region.getByRole('link',{name:'Visão geral'})
  await home.focus()
  await expect(home).toBeInViewport()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading',{name:'Site Alfa.'})).toBeVisible()
 })
}


test('biblioteca encontra antes/depois por apelido e aceita busca sem acentos',async({page})=>{
 const {frame,writes}=await mockCanvasInteractionEditor(page)
 await frame.getByRole('button',{name:'Abrir biblioteca de seções'}).click()
 const dialog=frame.getByRole('dialog',{name:'Biblioteca visual de seções'})
 const search=dialog.getByRole('searchbox',{name:'Buscar seção'})
 const types=dialog.getByRole('group',{name:'Tipos de seção',exact:true})
 await search.fill('antes/depois')
 await expect(types.getByRole('button',{name:'Antes e depois',exact:true})).toBeVisible()
 await types.getByRole('button',{name:'Antes e depois',exact:true}).click()
 await expect(dialog.getByRole('button',{name:'Comparador interativo',exact:true})).toBeVisible()
 await search.fill('referencias')
 await expect(types.getByRole('button',{name:'Referências',exact:true})).toBeVisible()
 await search.fill('zz-sem-resultado-zz')
 await expect(dialog.getByRole('heading',{name:'Nenhuma seção encontrada'})).toBeVisible()
 await expect(dialog.getByRole('button',{name:'Adicionar ao rascunho'})).toBeDisabled()
 await dialog.getByRole('button',{name:'Limpar busca'}).click()
 await expect(search).toBeFocused()
 await expect(search).toHaveValue('')
 await expect(types.getByRole('button',{name:'Texto editorial',exact:true})).toBeVisible()
 expect(writes()).toBe(0)
})
