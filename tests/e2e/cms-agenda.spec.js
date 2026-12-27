import { test, expect } from '@playwright/test'

const site = { id: 21, name: 'Site Alfa', account: 'Conta A', role: 'owner', domains: [] }
const zone = 'America/Sao_Paulo'
const partsFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })

function zonedParts(value) {
  return Object.fromEntries(partsFormatter.formatToParts(new Date(value)).map(part => [part.type, part.value]))
}

function zonedOffsetMs(stamp) {
  const parts = zonedParts(stamp)
  return Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second)) - Math.floor(stamp / 1000) * 1000
}

function zonedIso(year, month, day, hour, minute = 0) {
  const wall = Date.UTC(year, month - 1, day, hour, minute)
  let stamp = wall
  for (let attempt = 0; attempt < 3; attempt += 1) stamp = wall - zonedOffsetMs(stamp)
  return new Date(stamp).toISOString()
}

function previousMonthWindow() {
  const today = zonedParts(new Date())
  const previous = new Date(Date.UTC(Number(today.year), Number(today.month) - 2, 1))
  const year = previous.getUTCFullYear()
  const month = previous.getUTCMonth() + 1
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return { year, month, lastDay }
}

async function mockWorkspace(page, { appointments = [], permissions = { canEditWork: true }, failGet = false, conflictOnce = false } = {}) {
  const basePath = '/api/cms/sites/21/appointments/'
  const state = { items: appointments.map(item => ({ ...item })), gets: [], posts: [], puts: [], deletes: [], failGet, conflictNext: conflictOnce, nextId: 91 }
  await page.route('**/api/cms/sites/', route => route.fulfill({ json: { sites: [site] } }))
  await page.route('**/api/cms/sites/21/overview/', route => route.fulfill({ json: { works: { total: 0, published: 0, drafts: 0 }, permissions } }))
  await page.route(url => url.pathname.startsWith(basePath), async route => {
    const request = route.request()
    const method = request.method()
    const path = new URL(request.url()).pathname
    if (method === 'GET') {
      if (state.failGet) return route.fulfill({ status: 500, json: { error: 'temporary' } })
      const url = new URL(request.url())
      const from = Date.parse(url.searchParams.get('from'))
      const to = Date.parse(url.searchParams.get('to'))
      state.gets.push({ from, to })
      const results = state.items
        .filter(item => Date.parse(item.startsAt) < to && Date.parse(item.endsAt) > from)
        .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
      return route.fulfill({ json: { results, truncated: false } })
    }
    const payload = request.postDataJSON()
    if (method === 'POST') {
      state.posts.push(payload)
      if (state.conflictNext) {
        state.conflictNext = false
        return route.fulfill({ status: 409, json: { error: 'time_conflict' } })
      }
      const created = { id: state.nextId++, ...payload }
      state.items.push(created)
      return route.fulfill({ status: 201, json: created })
    }
    const id = Number(path.split('/').filter(Boolean).pop())
    if (method === 'PUT') {
      state.puts.push({ id, payload })
      state.items = state.items.map(item => (item.id === id ? { id, ...payload } : item))
      return route.fulfill({ json: { id, ...payload } })
    }
    if (method === 'DELETE') {
      state.deletes.push(id)
      state.items = state.items.filter(item => item.id !== id)
      return route.fulfill({ json: { deleted: true } })
    }
    return route.fulfill({ status: 405, json: { error: 'method_not_allowed' } })
  })
  return state
}

async function openAgenda(page) {
  await page.goto('/painel/?workspace=sites&site=21&view=agenda', { waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('heading', { name: 'Agenda.', exact: true })).toBeVisible()
}

test('navega por mês, semana, dia e lista exibindo datas pt-BR, 24h e fuso explícito', async ({ page }) => {
  const today = zonedParts(new Date())
  const day = Number(today.day)
  const paddedDay = `${String(day).padStart(2, '0')}/${String(today.month).padStart(2, '0')}/${today.year}`
  const start = zonedIso(Number(today.year), Number(today.month), day, 10)
  const end = zonedIso(Number(today.year), Number(today.month), day, 11)
  const state = await mockWorkspace(page, { appointments: [{ id: 71, title: 'Sessão de tatuagem', startsAt: start, endsAt: end, notes: '', cancelled: false }] })
  await openAgenda(page)
  await expect(page.locator('.cms-agenda')).toContainText('America/Sao_Paulo')
  await expect(page.locator('.cms-agenda-viewswitch button', { hasText: 'Mês' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.cms-agenda-chip').filter({ hasText: 'Sessão de tatuagem' })).toContainText('10:00')

  await page.locator('.cms-agenda-viewswitch').getByRole('button', { name: 'Semana', exact: true }).click()
  await expect(page.locator('.cms-agenda')).toHaveAttribute('data-view', 'week')
  await expect(page.locator('.cms-agenda-item').filter({ hasText: 'Sessão de tatuagem' })).toContainText('10:00 – 11:00')

  await page.locator('.cms-agenda-viewswitch').getByRole('button', { name: 'Dia', exact: true }).click()
  await expect(page.locator('.cms-agenda')).toHaveAttribute('data-view', 'day')
  await expect(page.locator('.cms-agenda-nav strong')).toContainText(paddedDay)
  await expect(page.locator('.cms-agenda-item').filter({ hasText: 'Sessão de tatuagem' })).toContainText('10:00')

  await page.locator('.cms-agenda-viewswitch').getByRole('button', { name: 'Lista', exact: true }).click()
  await expect(page.locator('.cms-agenda')).toHaveAttribute('data-view', 'list')
  await expect(page.locator('.cms-agenda-list h3')).toContainText(paddedDay)
  await expect(page.locator('.cms-agenda-list .cms-agenda-item')).toContainText('10:00 – 11:00')

  expect(state.gets.length).toBeGreaterThanOrEqual(4)
  expect(state.gets.every(range => Number.isFinite(range.from) && Number.isFinite(range.to) && range.to > range.from && range.to - range.from <= 93 * 86400000)).toBeTruthy()

  const spans = state.gets.map(range => Math.round((range.to - range.from) / 86400000))
  expect(spans).toEqual(expect.arrayContaining([7, 1, 30]))

  await page.locator('.cms-agenda-nav').getByRole('button', { name: 'Próximo', exact: true }).click()
  await expect.poll(() => state.gets.length).toBeGreaterThanOrEqual(5)
  const firstListStart = state.gets.find(range => Math.round((range.to - range.from) / 86400000) === 30)
  const last = state.gets[state.gets.length - 1]
  expect(last.from).toBeGreaterThan(firstListStart.from)

  await page.setViewportSize({ width: 390, height: 844 })
  await expect.poll(() => page.locator('.cms-agenda').evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
  await expect.poll(() => page.locator('.cms-agenda-viewswitch').evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
})

test('compromisso perto da meia-noite permanece no dia local correto', async ({ page }) => {
  const { year, month, lastDay } = previousMonthWindow()
  const start = zonedIso(year, month, lastDay, 23, 30)
  const end = zonedIso(year, month, lastDay, 23, 59)
  await mockWorkspace(page, { appointments: [{ id: 72, title: 'Fechamento do estúdio', startsAt: start, endsAt: end, notes: '', cancelled: false }] })
  await openAgenda(page)
  await page.locator('.cms-agenda-nav').getByRole('button', { name: 'Anterior', exact: true }).click()
  const chip = page.locator('.cms-agenda-chip').filter({ hasText: '23:30' })
  await expect(chip).toContainText('Fechamento do estúdio')
  await chip.locator('..').click()
  await expect(page.locator('.cms-agenda')).toHaveAttribute('data-view', 'day')
  await expect(page.locator('.cms-agenda-nav strong')).toContainText(`${String(lastDay).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year}`)
  await expect(page.locator('.cms-agenda-item').filter({ hasText: 'Fechamento do estúdio' })).toContainText('23:30 – 23:59')
})

test('cria, trata conflito, edita e exclui compromisso no fuso da agenda', async ({ page }) => {
  const state = await mockWorkspace(page, { conflictOnce: true })
  await openAgenda(page)
  await page.getByRole('button', { name: 'Novo compromisso', exact: true }).click()
  await expect(page.getByRole('form', { name: 'Compromisso' })).toBeVisible()
  await page.getByLabel('Título', { exact: true }).fill('Sessão de teste')
  await page.getByLabel('Início', { exact: true }).fill('2027-02-10T09:30')
  await page.getByLabel('Fim', { exact: true }).fill('2027-02-10T10:30')
  await page.getByRole('button', { name: 'Salvar compromisso', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Já existe um compromisso ativo neste horário.')
  expect(state.posts).toHaveLength(1)

  await page.getByRole('button', { name: 'Salvar compromisso', exact: true }).click()
  await expect.poll(() => state.posts.length).toBe(2)
  expect(state.posts[1]).toEqual({ title: 'Sessão de teste', startsAt: zonedIso(2027, 2, 10, 9, 30), endsAt: zonedIso(2027, 2, 10, 10, 30), notes: '', cancelled: false })
  await expect(page.locator('.cms-agenda-chip').filter({ hasText: 'Sessão de teste' })).toContainText('09:30')

  await page.locator('.cms-agenda-viewswitch').getByRole('button', { name: 'Dia', exact: true }).click()
  await page.locator('.cms-agenda-item').filter({ hasText: 'Sessão de teste' }).click()
  await page.getByLabel('Título', { exact: true }).fill('Sessão revisada')
  await page.getByRole('button', { name: 'Salvar compromisso', exact: true }).click()
  await expect.poll(() => state.puts.length).toBe(1)
  expect(state.puts[0].payload.title).toBe('Sessão revisada')
  await expect(page.locator('.cms-agenda-item').filter({ hasText: 'Sessão revisada' })).toBeVisible()

  await page.locator('.cms-agenda-item').filter({ hasText: 'Sessão revisada' }).click()
  await page.getByRole('button', { name: 'Excluir', exact: true }).click()
  await page.getByRole('button', { name: 'Confirmar exclusão', exact: true }).click()
  await expect.poll(() => state.deletes).toEqual([91])
  await expect(page.getByText('Nenhum compromisso neste dia.')).toBeVisible()
})

test('leitor consulta compromissos sem editar nem excluir', async ({ page }) => {
  const today = zonedParts(new Date())
  await mockWorkspace(page, {
    permissions: { canEditWork: false },
    appointments: [{ id: 73, title: 'Consulta interna', startsAt: zonedIso(Number(today.year), Number(today.month), 15, 14), endsAt: zonedIso(Number(today.year), Number(today.month), 15, 15), notes: 'Privado', cancelled: false }],
  })
  await openAgenda(page)
  await expect(page.getByRole('button', { name: 'Novo compromisso', exact: true })).toHaveCount(0)
  await page.locator('.cms-agenda-chip').filter({ hasText: 'Consulta interna' }).locator('..').click()
  await page.locator('.cms-agenda-item').filter({ hasText: 'Consulta interna' }).click()
  await expect(page.getByLabel('Título', { exact: true })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Salvar compromisso', exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Excluir', exact: true })).toHaveCount(0)
})

test('mostra erro de carregamento, permite tentar novamente e exibe estado vazio', async ({ page }) => {
  const state = await mockWorkspace(page, { failGet: true })
  await openAgenda(page)
  await expect(page.getByRole('alert')).toContainText('Não foi possível concluir a operação.')
  await expect(page.getByRole('button', { name: 'Tentar novamente', exact: true })).toBeVisible()
  state.failGet = false
  await page.getByRole('button', { name: 'Tentar novamente', exact: true }).click()
  await expect(page.getByText('Nenhum compromisso neste mês.')).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
})
