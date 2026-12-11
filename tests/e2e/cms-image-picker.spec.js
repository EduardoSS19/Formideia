import { test, expect } from '@playwright/test'
import { deflateSync } from 'node:zlib'

const crcTable = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()
const crc32 = buffer => {
  let crc = 0xffffffff
  for (const byte of buffer) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}
const chunk = (type, data) => {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const typeBuffer = Buffer.from(type, 'ascii')
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])))
  return Buffer.concat([length, typeBuffer, data, crc])
}
const pngCache = new Map()
const png = (width, height, [r, g, b] = [30, 102, 136]) => {
  const key = `${width}x${height}-${r}-${g}-${b}`
  if (pngCache.has(key)) return pngCache.get(key)
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header[8] = 8
  header[9] = 2
  const row = Buffer.alloc(1 + width * 3)
  for (let x = 0; x < width; x++) {
    row[1 + x * 3] = r
    row[2 + x * 3] = g
    row[3 + x * 3] = b
  }
  const raw = Buffer.concat(Array.from({length: height}, () => row))
  const buffer = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
  pngCache.set(key, buffer)
  return buffer
}
const dimensions = {'a.jpg':[1600,900],'b.jpg':[900,1400],'c.jpg':[1000,1000],'atual.jpg':[1200,800]}

async function mockDashboard(page) {
  await page.addInitScript(() => {
    try { localStorage.setItem('studio-ui-v1:editor-hints-v2', '4') } catch {}
  })
  await page.route('**/api/cms/profile/', route => route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify({profile: {}, permissions: {canChange: true}})}))
  await page.route('**/api/cms/overview/', route => route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify({works: {total: 0, published: 0, drafts: 0}, categories: 0, categoryOptions: [], references: 0, videos: 0, permissions: {canCreateWork: false, canEditWork: false, canDeleteWork: false}})}))
  await page.route('**/api/cms/works/**', route => route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify({results: [], pagination: {total: 0, hasMore: false}})}))
  await page.route('**/api/cms/analytics/', route => route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify({status: 'not_configured', historical: null, realtime: null})}))
}

async function mockImages(page) {
  await page.route(/\.(?:jpg|jpeg|png)(?:\?.*)?$/, route => {
    const name = new URL(route.request().url()).pathname.split('/').pop() || 'a.jpg'
    const [width, height] = dimensions[name] || [1200, 800]
    return route.fulfill({status: 200, contentType: 'image/png', body: png(width, height)})
  })
}

async function mockLayout(page, initial) {
  let current = structuredClone(initial)
  await page.route('**/api/cms/layout/', route => {
    if (route.request().method() === 'PATCH') current = route.request().postDataJSON()
    return route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify({settings: current, permissions: {canChange: true}})})
  })
  await page.route('**/api/portfolio/**', route => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({categorias: [], referencias: [], frames: [], redes: [], sobre: {nome: 'Pessoa', bio: '', foto: '/media/atual.jpg'}, layout: current}),
  }))
  return {get saved(){return current}}
}

async function openDesigner(page) {
  await page.goto('/painel', {waitUntil: 'domcontentloaded'})
  const editor = page.getByRole('dialog', {name: 'Editor em foco'})
  for (let attempt = 0; attempt < 3; attempt++) {
    if (await editor.isVisible().catch(() => false)) break
    const navButton = page.locator('.cms-nav').getByRole('button', {name: /Design do site/})
    await navButton.click({timeout: 15000}).catch(() => {})
    await editor.waitFor({state: 'visible', timeout: 15000}).catch(() => {})
  }
  await expect(editor).toBeVisible({timeout: 30000})
  const preview = page.locator('.cms-layout-inline-preview')
  const frame = preview.frameLocator('iframe')
  await expect(frame.locator('.site-shell')).toBeVisible({timeout: 30000})
  const hints = page.getByRole('complementary', {name: 'Dica do editor'})
  if (await hints.isVisible().catch(() => false)) {
    const dismiss = hints.getByRole('button', {name: 'Não mostrar mais'})
    if (await dismiss.isVisible().catch(() => false)) await dismiss.click()
  }
  await expect(hints).toHaveCount(0)
  return {preview, frame}
}

const heroSettings = {page_schema: {version: 1, engine: 'modular', pages: [{id: 'inicio', slug: 'inicio', title: 'Início', published: true, sections: [
  {id: 'abertura', type: 'hero', settings: {title: 'Abertura', variant: 'split-media'}},
  {id: 'contato', type: 'contact', settings: {title: 'Contato'}},
]}]}}

test('biblioteca visual carrega, mostra dimensões e cancela sem alterar a imagem', async ({page}) => {
  await mockDashboard(page)
  await mockImages(page)
  let saved = null
  await page.route('**/api/cms/layout/', route => {
    if (route.request().method() === 'PATCH') saved = route.request().postDataJSON()
    return route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify({settings: heroSettings, permissions: {canChange: true}})})
  })
  await page.route('**/api/portfolio/**', route => route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify({categorias: [], referencias: [], frames: [], redes: [], sobre: {nome: 'Pessoa', bio: '', foto: '/media/atual.jpg'}, layout: heroSettings})}))
  await page.route('**/media/reusable/**', route => route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify({results: [
    {title: 'Obra Um', url: 'https://assets.test/a.jpg'},
    {title: 'Obra Dois', url: 'https://assets.test/b.jpg'},
  ], limited: false})}))

  const {frame} = await openDesigner(page)
  const heroImage = frame.locator('#abertura img').first()
  await expect(heroImage).toBeVisible()
  await heroImage.click()

  const dialog = page.getByRole('dialog', {name: 'Biblioteca de imagens'})
  await expect(dialog).toBeVisible()
  await expect(dialog.getByText('Imagens já publicadas das obras deste site.')).toBeVisible()
  await dialog.getByLabel('Buscar imagem').fill('Obra')
  const card = dialog.getByRole('button', {name: 'Obra Um'})
  await card.click()
  const measures = dialog.locator('.cms-image-browser-measures')
  await expect(measures.getByText('1600 × 900 px')).toBeVisible()
  await expect(measures.getByText('16:9')).toBeVisible()
  const confirm = dialog.getByRole('button', {name: 'Usar esta imagem'})
  await expect(confirm).toBeEnabled()
  await dialog.getByRole('button', {name: 'Cancelar'}).click()
  await expect(dialog).toHaveCount(0)
  await expect(heroImage).toHaveAttribute('src', /atual\.jpg/)
  expect(saved).toBeNull()
})

test('escolhe imagem, salva e reabre o editor com a imagem em uso', async ({page}) => {
  await mockDashboard(page)
  await mockImages(page)
  const state = await mockLayout(page, heroSettings)
  await page.route('**/media/reusable/**', route => route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify({results: [
    {title: 'Obra Um', url: 'https://assets.test/a.jpg'},
    {title: 'Obra Dois', url: 'https://assets.test/b.jpg'},
  ], limited: false})}))

  const {frame} = await openDesigner(page)
  await frame.locator('#abertura img').first().click()
  let dialog = page.getByRole('dialog', {name: 'Biblioteca de imagens'})
  await dialog.getByRole('button', {name: 'Obra Um'}).click()
  await dialog.getByRole('button', {name: 'Usar esta imagem'}).click()
  await expect(dialog).toHaveCount(0)
  await expect(frame.locator('#abertura img').first()).toHaveAttribute('src', 'https://assets.test/a.jpg')

  await page.getByRole('button', {name: 'Salvar design', exact: true}).first().click()
  await expect.poll(() => state.saved?.page_schema?.pages[0]?.sections[0]?.settings?.image_url).toBe('https://assets.test/a.jpg')

  await page.reload({waitUntil: 'domcontentloaded'})
  await page.locator('.cms-nav').getByRole('button', {name: /Design do site/}).click()
  const reloaded = page.locator('.cms-layout-inline-preview').frameLocator('iframe')
  await expect(reloaded.locator('#abertura img').first()).toHaveAttribute('src', 'https://assets.test/a.jpg')
  await reloaded.locator('#abertura img').first().click()
  dialog = page.getByRole('dialog', {name: 'Biblioteca de imagens'})
  await expect(dialog.getByRole('button', {name: 'Obra Um · em uso'})).toBeVisible()
  await expect(dialog.getByText('Imagem atual em uso')).toBeVisible()
})

test('remove a imagem da seção e permite mostrar a imagem inteira sem recorte', async ({page}) => {
  const settings = {page_schema: {version: 1, engine: 'modular', pages: [{id: 'inicio', slug: 'inicio', title: 'Início', published: true, sections: [
    {id: 'imagem', type: 'image', settings: {image_url: '/media/atual.jpg', ratio: 'landscape', artwork_fit: 'contain', title: 'Imagem'}},
    {id: 'contato', type: 'contact', settings: {title: 'Contato'}},
  ]}]}}
  await mockDashboard(page)
  await mockImages(page)
  const state = await mockLayout(page, settings)
  await page.route('**/media/reusable/**', route => route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify({results: [{title: 'Obra Um', url: 'https://assets.test/a.jpg'}], limited: false})}))

  const {frame} = await openDesigner(page)
  await frame.locator('#imagem img').click()
  const dialog = page.getByRole('dialog', {name: 'Biblioteca de imagens'})
  await expect(dialog.getByText('Nesta seção, a imagem inteira aparece sem recorte.')).toBeVisible()
  await expect(frame.locator('#imagem img')).toHaveCSS('object-fit', 'contain')
  await dialog.getByRole('button', {name: 'Remover imagem'}).click()
  await expect(dialog).toHaveCount(0)
  await expect(frame.locator('#imagem img')).toHaveCount(0)

  await page.getByRole('button', {name: 'Salvar design', exact: true}).first().click()
  await expect.poll(() => state.saved?.page_schema?.pages[0]?.sections[0]?.settings?.image_url).toBeUndefined()
  expect(state.saved.page_schema.pages[0].sections[0].settings.artwork_fit).toBe('contain')
})

test('troca uma imagem da coleção e reordena preservando textos e as outras imagens', async ({page}) => {
  const settings = {
    custom_sections: [{id: 'flash-1', type: 'tattoo-flash', title: 'Flash', intro: '', design: {layout: 'flash-grid', columns: '2', image_ratio: 'landscape', density: 'comfortable'}, items: [
      {title: 'Peça A', description: 'Descrição A', image: '/media/atual.jpg', size: 'P'},
      {title: 'Peça B', description: 'Descrição B', image: '/media/b.jpg', size: 'M'},
      {title: 'Peça C', description: 'Descrição C', image: '/media/c.jpg', size: 'G'},
    ]}],
    page_schema: {version: 1, engine: 'modular', pages: [{id: 'inicio', slug: 'inicio', title: 'Início', published: true, sections: [
      {id: 'colecao', type: 'custom', settings: {custom_section_id: 'flash-1'}},
      {id: 'contato', type: 'contact', settings: {title: 'Contato'}},
    ]}]},
  }
  await mockDashboard(page)
  await mockImages(page)
  const state = await mockLayout(page, settings)
  await page.route('**/media/reusable/**', route => route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify({results: [{title: 'Obra Um', url: 'https://assets.test/a.jpg'}], limited: false})}))

  const {frame} = await openDesigner(page)
  const secondImage = frame.locator('#colecao [data-visual-item="1"] img')
  await expect(secondImage).toHaveAttribute('src', '/media/b.jpg')
  await secondImage.click()

  const dialog = page.getByRole('dialog', {name: 'Biblioteca de imagens'})
  await dialog.getByRole('button', {name: 'Obra Um'}).click()
  await dialog.getByRole('button', {name: 'Usar esta imagem'}).click()
  await expect(dialog).toHaveCount(0)
  await expect(frame.locator('#colecao [data-visual-item="1"] img')).toHaveAttribute('src', 'https://assets.test/a.jpg')
  await expect(frame.locator('#colecao [data-visual-item="0"] img')).toHaveAttribute('src', '/media/atual.jpg')
  await expect(frame.locator('#colecao [data-visual-item="2"] img')).toHaveAttribute('src', '/media/c.jpg')

  const panel = frame.getByRole('complementary', {name: 'Design da seção'})
  await expect(panel.getByText('Imagens desta coleção')).toBeVisible()
  await panel.getByRole('button', {name: 'Mover Peça B para cima'}).click()
  await expect(frame.locator('#colecao [data-visual-item="0"]')).toContainText('Peça B')
  await expect(frame.locator('#colecao [data-visual-item="1"]')).toContainText('Peça A')

  await page.getByRole('button', {name: 'Salvar design', exact: true}).first().click()
  await expect.poll(() => state.saved?.custom_sections?.[0]?.items?.map(item => item.title).join('|')).toBe('Peça B|Peça A|Peça C')
  const items = state.saved.custom_sections[0].items
  expect(items[0]).toMatchObject({title: 'Peça B', description: 'Descrição B', size: 'M', image: 'https://assets.test/a.jpg'})
  expect(items[1]).toMatchObject({title: 'Peça A', description: 'Descrição A', size: 'P', image: '/media/atual.jpg'})
  expect(items[2]).toMatchObject({title: 'Peça C', description: 'Descrição C', size: 'G', image: '/media/c.jpg'})
})

test('biblioteca explica erro, permite tentar de novo e limpar uma busca vazia', async ({page}) => {
  let fail = true
  await mockDashboard(page)
  await mockImages(page)
  await mockLayout(page, heroSettings)
  await page.route('**/media/reusable/**', route => {
    if (fail) return route.fulfill({status: 500, contentType: 'application/json', body: JSON.stringify({error: 'server_error'})})
    const query = new URL(route.request().url()).searchParams.get('q') || ''
    return route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify({results: query === 'vazio' ? [] : [{title: 'Obra Um', url: 'https://assets.test/a.jpg'}], limited: false})})
  })

  const {frame} = await openDesigner(page)
  await frame.locator('#abertura img').first().click()
  let dialog = page.getByRole('dialog', {name: 'Biblioteca de imagens'})
  await expect(dialog.getByRole('alert')).toContainText('Não foi possível carregar a biblioteca de imagens.')
  fail = false
  await dialog.getByRole('button', {name: 'Tentar novamente'}).click()
  await expect(dialog.getByRole('button', {name: 'Obra Um'})).toBeVisible()

  await dialog.getByLabel('Buscar imagem').fill('vazio')
  await expect(dialog.getByText('Nenhuma imagem publicada encontrada.')).toBeVisible()
  await dialog.getByRole('button', {name: 'Limpar busca'}).click()
  await expect(dialog.getByRole('button', {name: 'Obra Um'})).toBeVisible()
  await dialog.getByRole('button', {name: 'Cancelar'}).click()
  await expect(dialog).toHaveCount(0)
})

test('no mobile as partes da biblioteca empilham sem sobreposição e a lista rola', async ({page}) => {
  await page.setViewportSize({width: 390, height: 844})
  await mockDashboard(page)
  await mockImages(page)
  await mockLayout(page, heroSettings)
  await page.route('**/media/reusable/**', route => route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify({results: Array.from({length: 6}, (_, index) => ({title: 'Obra ' + (index + 1), url: 'https://assets.test/' + ['a.jpg', 'b.jpg', 'c.jpg'][index % 3]})), limited: false})}))

  const {frame} = await openDesigner(page)
  await frame.locator('#abertura img').first().click()
  const dialog = page.getByRole('dialog', {name: 'Biblioteca de imagens'})
  await expect(dialog.getByRole('button', {name: 'Obra 6'})).toHaveCount(1)

  const boxes = await page.evaluate(() => {
    const rect = selector => {
      const element = document.querySelector(selector)
      if (!element) return null
      const box = element.getBoundingClientRect()
      return {top: box.top, bottom: box.bottom}
    }
    const body = document.querySelector('.cms-image-browser-body')
    return {
      tools: rect('.cms-image-browser-preview-tools'),
      measures: rect('.cms-image-browser-measures'),
      library: rect('.cms-image-browser-library'),
      search: rect('.cms-image-browser-search-field'),
      firstCard: rect('.cms-image-browser-card'),
      scrollHeight: body?.scrollHeight || 0,
      clientHeight: body?.clientHeight || 0,
    }
  })
  expect(boxes.tools.bottom).toBeLessThanOrEqual(boxes.measures.top + 0.5)
  expect(boxes.measures.bottom).toBeLessThanOrEqual(boxes.library.top + 0.5)
  expect(boxes.search.bottom).toBeLessThanOrEqual(boxes.firstCard.top + 0.5)
  expect(boxes.scrollHeight).toBeGreaterThan(boxes.clientHeight)

  await dialog.locator('.cms-image-browser-body').evaluate(element => { element.scrollTop = element.scrollHeight })
  await expect(dialog.getByRole('button', {name: 'Obra 6'})).toBeInViewport()
})
