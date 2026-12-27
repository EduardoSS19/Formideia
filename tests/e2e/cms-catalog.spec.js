import { test, expect } from '@playwright/test'

const site = { id: 21, name: 'Site Alfa', account: 'Conta A', role: 'owner', domains: [] }
const works = [
  { id: 301, title: 'Capa azul', image: 'https://images.example/capa-azul.jpg', published: true, category: { key: 'pintura', title: 'Pintura' } },
  { id: 302, title: 'Estudo sem capa', image: '', published: false, category: { key: 'desenho', title: 'Desenho' } },
]

function seedProducts() {
  return [
    { id: 41, title: 'Gravura azul', description: 'Linoleogravura em edição limitada.', kind: 'physical', priceCents: 18000, stock: 2, active: true, workId: 301, work: works[0] },
    { id: 42, title: 'Cartaz da exposição', description: '', kind: 'physical', priceCents: 9000, stock: 0, active: true, workId: null, work: null },
    { id: 43, title: 'Consultoria de portfólio', description: 'Sessão online de uma hora.', kind: 'service', priceCents: 35000, stock: null, active: false, workId: 302, work: works[1] },
  ]
}

async function mockWorkspace(page, { products = seedProducts(), permissions = { canEditWork: true }, failFirstList = false } = {}) {
  const state = {
    products: products.map(product => ({ ...product, work: product.work ? { ...product.work } : null })),
    posts: [], puts: [], deletes: [], queries: 0, listCalls: 0,
  }
  const workFor = id => works.find(work => work.id === id) || null
  await page.route('**/api/cms/sites/', route => route.fulfill({ json: { sites: [site] } }))
  await page.route('**/api/cms/sites/21/overview/', route => route.fulfill({
    json: { works: { total: works.length, published: 1, drafts: 1 }, permissions },
  }))
  await page.route('**/api/cms/sites/21/works/**', route => {
    const query = (new URL(route.request().url()).searchParams.get('q') || '').trim().toLowerCase()
    const results = works.filter(work => !query || work.title.toLowerCase().includes(query))
    return route.fulfill({ json: { results, hasMore: false } })
  })
  await page.route(url => url.pathname.startsWith('/api/cms/sites/21/products/'), async route => {
    const request = route.request()
    const method = request.method()
    const parsed = new URL(request.url())
    const pathname = parsed.pathname
    if (method === 'GET') {
      state.listCalls += 1
      if (failFirstList && state.listCalls === 1) {
        return route.fulfill({ status: 500, json: { error: 'server_error' } })
      }
      state.queries += 1
      const query = (parsed.searchParams.get('q') || '').trim().toLowerCase()
      const kind = parsed.searchParams.get('kind') || 'all'
      const status = parsed.searchParams.get('status') || 'all'
      const offset = Number(parsed.searchParams.get('offset') || 0)
      let list = state.products.filter(product => !query || `${product.title} ${product.description}`.toLowerCase().includes(query))
      if (kind !== 'all') list = list.filter(product => product.kind === kind)
      if (status === 'active') list = list.filter(product => product.active)
      if (status === 'inactive') list = list.filter(product => !product.active)
      if (status === 'sold-out') list = list.filter(product => product.kind === 'physical' && product.stock === 0)
      return route.fulfill({ json: { results: list.slice(offset, offset + 30), hasMore: list.length > offset + 30 } })
    }
    const payload = request.postDataJSON()
    if (method === 'POST') {
      state.posts.push(payload)
      const created = { id: 44, work: workFor(payload.workId), ...payload }
      state.products.unshift(created)
      return route.fulfill({ status: 201, json: created })
    }
    const id = Number(pathname.split('/').filter(Boolean).pop())
    if (method === 'PUT') {
      state.puts.push({ id, payload })
      const index = state.products.findIndex(product => product.id === id)
      const updated = { id, work: workFor(payload.workId), ...payload }
      if (index >= 0) state.products[index] = updated
      return route.fulfill({ json: updated })
    }
    if (method === 'DELETE') {
      state.deletes.push(id)
      state.products = state.products.filter(product => product.id !== id)
      return route.fulfill({ json: { deleted: true } })
    }
    return route.fulfill({ status: 405, json: { error: 'method_not_allowed' } })
  })
  return state
}

async function openCatalog(page) {
  await page.goto('/painel/?workspace=sites&site=21&view=catalog', { waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('heading', { name: 'Catálogo comercial.' })).toBeVisible()
}

test('lista com mídia, filtros e cria um item vinculado ao acervo', async ({ page }) => {
  const state = await mockWorkspace(page)
  await openCatalog(page)

  const cards = page.locator('.cms-cat-card')
  await expect(cards).toHaveCount(3)
  await expect(cards.filter({ hasText: 'Gravura azul' }).locator('img')).toHaveAttribute('src', 'https://images.example/capa-azul.jpg')
  await expect(cards.filter({ hasText: 'Gravura azul' })).toContainText('2 em estoque')
  await expect(cards.filter({ hasText: 'Cartaz da exposição' })).toContainText('Sem estoque')
  await expect(cards.filter({ hasText: 'Consultoria de portfólio' })).toContainText('Inativo')
  await expect(cards.filter({ hasText: 'Gravura azul' })).toContainText(/180,00/)
  await expect(cards.filter({ hasText: 'Gravura azul' })).toContainText('Capa azul')

  await page.locator('.cms-cat-chips').getByRole('button', { name: 'Sem estoque', exact: true }).click()
  await expect(cards).toHaveCount(1)
  await expect(cards.first()).toContainText('Cartaz da exposição')
  await page.locator('.cms-cat-clear').click()
  await expect(cards).toHaveCount(3)

  await page.getByPlaceholder('Buscar por nome ou descrição').fill('consultoria')
  await expect(cards).toHaveCount(1)
  await expect(cards.first()).toContainText('Consultoria de portfólio')
  await page.getByRole('button', { name: 'Limpar busca' }).click()
  await expect(cards).toHaveCount(3)

  await page.getByRole('button', { name: 'Novo item' }).click()
  await expect(page.locator('.cms-cat-save-state')).toContainText('Novo item')
  await page.locator('#cms-catalog-title').fill('Acompanhamento de marca')
  await page.locator('.cms-cat-field textarea').fill('Encontro online para revisar o repertório visual.')
  await page.locator('.cms-cat-kinds').getByRole('button', { name: /^Serviço/ }).click()
  await expect(page.locator('.cms-cat-kinds').getByRole('button', { name: /^Serviço/ })).toHaveAttribute('aria-pressed', 'true')
  await page.locator('.cms-cat-input-affix input').first().fill('250,00')
  await expect(page.locator('.cms-cat-save-state')).toContainText('Alterações não salvas')

  await page.getByPlaceholder('Buscar no acervo por título').fill('capa')
  const picker = page.locator('.cms-cat-work-list')
  await expect(picker.getByRole('button', { name: /Capa azul/ })).toBeVisible()
  await picker.getByRole('button', { name: /Capa azul/ }).click()
  await expect(page.locator('.cms-cat-work-selected')).toContainText('Capa azul')
  await expect(page.locator('.cms-cat-media-frame img')).toHaveAttribute('src', 'https://images.example/capa-azul.jpg')

  await page.getByRole('button', { name: 'Criar item' }).click()
  await expect(page.locator('.cms-cat-notice')).toContainText('Item criado.')
  expect(state.posts).toHaveLength(1)
  const payload = state.posts[0]
  expect(Object.keys(payload).sort()).toEqual(['active', 'description', 'kind', 'priceCents', 'stock', 'title', 'workId'])
  expect(payload).toMatchObject({
    title: 'Acompanhamento de marca',
    description: 'Encontro online para revisar o repertório visual.',
    kind: 'service',
    priceCents: 25000,
    stock: null,
    active: true,
    workId: 301,
  })
  await expect(page.locator('.cms-cat-card').filter({ hasText: 'Acompanhamento de marca' })).toBeVisible()
})

test('edita um item existente e confirma a exclusão sem apagar o acervo', async ({ page }) => {
  const state = await mockWorkspace(page)
  await openCatalog(page)
  await page.getByRole('button', { name: 'Abrir Gravura azul' }).click()

  await expect(page.locator('#cms-catalog-title')).toHaveValue('Gravura azul')
  await expect(page.locator('.cms-cat-media-frame img')).toBeVisible()
  await expect(page.locator('.cms-cat-work-selected')).toContainText('Capa azul')
  await page.locator('#cms-catalog-title').fill('Gravura azul revisada')
  await page.locator('.cms-cat-input-affix input').first().fill('200,00')
  await page.getByRole('button', { name: 'Salvar alterações' }).click()

  await expect(page.locator('.cms-cat-notice')).toContainText('Item atualizado.')
  expect(state.puts).toHaveLength(1)
  expect(state.puts[0].id).toBe(41)
  expect(state.puts[0].payload).toMatchObject({ title: 'Gravura azul revisada', priceCents: 20000, workId: 301, stock: 2 })
  await expect(page.locator('.cms-cat-card').filter({ hasText: 'Gravura azul revisada' })).toBeVisible()

  await page.getByRole('button', { name: 'Abrir Gravura azul revisada' }).click()
  await page.getByRole('button', { name: 'Excluir item', exact: true }).click()
  await page.getByRole('button', { name: 'Confirmar exclusão' }).click()
  await expect(page.locator('.cms-cat-notice')).toContainText('Item excluído.')
  expect(state.deletes).toEqual([41])
  await expect(page.locator('.cms-cat-card')).toHaveCount(2)
})

test('modo somente leitura mantém mídia e vínculo sem ações de edição', async ({ page }) => {
  await mockWorkspace(page, { permissions: { canEditWork: false } })
  await openCatalog(page)
  await expect(page.getByRole('button', { name: 'Novo item' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Abrir Gravura azul' }).click()
  await expect(page.locator('.cms-cat-readonly')).toContainText('Somente leitura')
  await expect(page.locator('#cms-catalog-title')).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Salvar alterações' })).toHaveCount(0)
  await expect(page.locator('.cms-cat-work-search')).toHaveCount(0)
  await expect(page.locator('.cms-cat-danger')).toHaveCount(0)
  await expect(page.locator('.cms-cat-work-selected')).toContainText('Capa azul')
  await expect(page.locator('.cms-cat-media-frame img')).toBeVisible()
})

test('valida campos e recupera falha de carregamento', async ({ page }) => {
  await mockWorkspace(page, { failFirstList: true })
  await openCatalog(page)
  await expect(page.locator('.cms-cat-empty-error')).toContainText('Não foi possível carregar o catálogo')
  await page.getByRole('button', { name: 'Tentar novamente' }).click()
  await expect(page.locator('.cms-cat-card')).toHaveCount(3)

  page.on('dialog', dialog => dialog.accept())
  await page.getByRole('button', { name: 'Novo item' }).click()
  await page.getByRole('button', { name: 'Criar item' }).click()
  await expect(page.locator('.cms-cat-alert')).toContainText('Revise os campos destacados')
  await expect(page.locator('.cms-cat-field-error')).toContainText('Informe um título para o item.')
  await page.locator('.cms-cat-input-affix input').first().fill('abc')
  await page.getByRole('button', { name: 'Criar item' }).click()
  await expect(page.locator('#cms-catalog-price-error')).toContainText('Use um valor como 150,00.')
  await expect(page.locator('#cms-catalog-title-error')).toContainText('Informe um título para o item.')
})

test('mantém a biblioteca e o editor utilizáveis em 390 px', async ({ page }) => {
  await mockWorkspace(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await openCatalog(page)
  await expect(page.locator('.cms-cat-card')).toHaveCount(3)
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow).toBeLessThanOrEqual(1)
  await page.getByRole('button', { name: 'Abrir Gravura azul' }).click()
  await expect(page.locator('#cms-catalog-title')).toBeVisible()
  await expect(page.locator('.cms-cat-work-list button').first()).toBeVisible()
  const editorOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(editorOverflow).toBeLessThanOrEqual(1)
})
