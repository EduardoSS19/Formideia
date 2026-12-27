import { test, expect } from '@playwright/test'

const site = { id: 21, name: 'Ateliê Horizonte', account: 'Conta A', role: 'owner', domains: [] }

function totals(items, discount) {
  const subtotal = items.reduce((sum, item) => sum + item.quantity * item.unitCents, 0)
  return { subtotalCents: subtotal, totalCents: subtotal - discount }
}

function makeRow(proposal) {
  return { ...proposal, ...totals(proposal.items, proposal.discountCents), currency: 'BRL', deliveries: (proposal.deliveries || []).map(delivery => ({ ...delivery })) }
}

function seed() {
  return [
    makeRow({
      id: 41, title: 'Identidade visual', recipient: 'Marina Costa', status: 'sent', validUntil: '2026-12-31',
      items: [{ description: 'Logotipo principal', quantity: 1, unitCents: 80000 }, { description: 'Manual de marca', quantity: 1, unitCents: 20000 }],
      discountCents: 5000, notes: 'Inclui duas rodadas de ajuste.',
      deliveries: [{ id: 1, recipient: 'marina@example.test', status: 'sent', error: '', createdAt: '2026-12-10T12:00:00Z' }],
    }),
    makeRow({
      id: 42, title: 'Ensaio de marca', recipient: 'Estúdio Norte', status: 'draft', validUntil: '',
      items: [{ description: 'Ensaio fotográfico', quantity: 1, unitCents: 35000 }], discountCents: 0, notes: '', deliveries: [],
    }),
    makeRow({
      id: 43, title: 'Consultoria de portfólio', recipient: 'Clara Reis', status: 'accepted', validUntil: '2027-01-15',
      items: [{ description: 'Sessão online', quantity: 3, unitCents: 40000 }], discountCents: 0, notes: 'Três encontros.', deliveries: [],
    }),
  ]
}

async function mockWorkspace(page, { rows = seed(), permissions = { canEditWork: true }, emailEnabled = true, failSendOnce = false, loseSendResponse = false } = {}) {
  const completed = new Map()
  const state = {
    rows: rows.map(row => makeRow(row)),
    posts: [], puts: [], deletes: [], sends: [], queries: [], listCalls: 0,
    failSendOnce,
  }
  await page.addInitScript(() => {
    window.__printed = 0
    window.print = () => { window.__printed += 1 }
  })
  await page.route('**/api/cms/sites/', route => route.fulfill({ json: { sites: [site] } }))
  await page.route('**/api/cms/sites/21/overview/', route => route.fulfill({
    json: { works: { total: 0, published: 0, drafts: 0 }, permissions },
  }))
  await page.route(url => url.pathname.startsWith('/api/cms/sites/21/proposals/'), async route => {
    const request = route.request()
    const method = request.method()
    const parsed = new URL(request.url())
    const pathname = parsed.pathname
    if (method === 'GET') {
      state.listCalls += 1
      state.queries.push(Object.fromEntries(parsed.searchParams))
      const q = (parsed.searchParams.get('q') || '').trim().toLowerCase()
      const status = parsed.searchParams.get('status') || 'all'
      const offset = Number(parsed.searchParams.get('offset') || 0)
      let list = state.rows.filter(row => !q || `${row.title} ${row.recipient}`.toLowerCase().includes(q))
      if (status !== 'all') list = list.filter(row => row.status === status)
      return route.fulfill({ json: { results: list.slice(offset, offset + 30), hasMore: list.length > offset + 30, emailEnabled } })
    }
    const sendMatch = pathname.match(/\/proposals\/(\d+)\/send\/$/)
    if (sendMatch && method === 'POST') {
      const id = Number(sendMatch[1])
      const proposal = state.rows.find(row => row.id === id)
      const payload = request.postDataJSON()
      state.sends.push({ id, payload })
      if (!proposal) return route.fulfill({ status: 404, json: { error: 'not_found' } })
      const key = `${id}:${payload.idempotencyKey}`
      if (completed.has(key)) {
        return route.fulfill({ json: { delivery: completed.get(key), proposal: makeRow(proposal), duplicate: true } })
      }
      if (state.failSendOnce) {
        state.failSendOnce = false
        const delivery = { id: 90, recipient: payload.recipient, status: 'failed', error: 'smtp unavailable', createdAt: '2026-12-14T12:00:00Z' }
        proposal.deliveries = [delivery, ...proposal.deliveries.filter(entry => entry.id !== delivery.id)]
        return route.fulfill({ status: 502, json: { error: 'email_failed', delivery } })
      }
      const delivery = { id: 90, recipient: payload.recipient, status: 'sent', error: '', createdAt: '2026-12-14T12:01:00Z' }
      proposal.deliveries = [delivery, ...proposal.deliveries.filter(entry => entry.id !== delivery.id)]
      if (proposal.status === 'draft') proposal.status = 'sent'
      completed.set(key, delivery)
      if (loseSendResponse) {
        loseSendResponse = false
        return route.abort()
      }
      return route.fulfill({ json: { delivery, proposal: makeRow(proposal) } })
    }
    if (method === 'POST') {
      const payload = request.postDataJSON()
      state.posts.push(payload)
      const created = makeRow({ id: 51, ...payload, deliveries: [] })
      state.rows.unshift(created)
      return route.fulfill({ status: 201, json: created })
    }
    const id = Number(pathname.split('/').filter(Boolean).pop())
    if (method === 'PUT') {
      const payload = request.postDataJSON()
      state.puts.push({ id, payload })
      const index = state.rows.findIndex(row => row.id === id)
      if (index < 0) return route.fulfill({ status: 404, json: { error: 'not_found' } })
      const updated = makeRow({ ...state.rows[index], ...payload })
      state.rows[index] = updated
      return route.fulfill({ json: updated })
    }
    if (method === 'DELETE') {
      state.deletes.push(id)
      state.rows = state.rows.filter(row => row.id !== id)
      return route.fulfill({ json: { deleted: true } })
    }
    return route.fulfill({ status: 405, json: { error: 'method_not_allowed' } })
  })
  return state
}

async function openProposals(page) {
  await page.goto('/painel/?workspace=sites&site=21&view=proposals', { waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('heading', { name: 'Propostas e orçamentos.' })).toBeVisible()
}

test('lista, pesquisa e filtra propostas no servidor', async ({ page, hasTouch }) => {
  const state = await mockWorkspace(page)
  await openProposals(page)

  const cards = page.locator('.cms-prop-card')
  await expect(cards).toHaveCount(3)
  await expect(cards.filter({ hasText: 'Identidade visual' })).toContainText(/950,00/)
  await expect(cards.filter({ hasText: 'Identidade visual' })).toContainText('Enviada')
  await expect(cards.filter({ hasText: 'Identidade visual' })).toContainText('Enviada para marina@example.test')
  await expect(cards.filter({ hasText: 'Ensaio de marca' })).toContainText('Sem validade')

  const accepted = page.locator('.cms-prop-chips').getByRole('button', { name: 'Aceita', exact: true })
  await accepted.scrollIntoViewIfNeeded()
  if (hasTouch) await accepted.tap()
  else await accepted.click()
  await expect(accepted).toHaveAttribute('aria-pressed', 'true')
  await expect(cards).toHaveCount(1)
  await expect(cards.first()).toContainText('Consultoria de portfólio')
  await expect.poll(() => state.queries.at(-1)).toMatchObject({ status: 'accepted', offset: '0' })

  await page.getByRole('button', { name: 'Limpar filtros' }).click()
  await expect(cards).toHaveCount(3)
  await page.getByPlaceholder('Buscar por título ou destinatário').fill('marina')
  await expect(cards).toHaveCount(1)
  await expect(cards.first()).toContainText('Identidade visual')
  await expect.poll(() => state.queries.at(-1)).toMatchObject({ q: 'marina', offset: '0' })
  await page.getByRole('button', { name: 'Limpar busca' }).click()
  await expect(cards).toHaveCount(3)
})

test('cria, pré-visualiza, imprime e envia uma proposta com confirmação', async ({ page }) => {
  const state = await mockWorkspace(page)
  await openProposals(page)
  await page.getByRole('button', { name: 'Nova proposta' }).click()
  await expect(page.locator('.cms-prop-save-state')).toContainText('Nova proposta')

  await page.locator('#cms-proposal-title').fill('Direção de arte')
  await page.locator('.cms-prop-fields input').nth(1).fill('Ateliê Sul')
  await page.locator('.cms-prop-item input').first().fill('Painel de referências')
  await page.locator('.cms-prop-item input[inputmode="decimal"]').fill('1200,00')
  await page.getByRole('button', { name: 'Adicionar item' }).click()
  await expect(page.locator('.cms-prop-item')).toHaveCount(2)
  await page.locator('.cms-prop-item').nth(1).locator('input').first().fill('Acompanhamento')
  await page.locator('.cms-prop-item').nth(1).locator('input[type="number"]').fill('2')
  await page.locator('.cms-prop-item').nth(1).locator('input[inputmode="decimal"]').fill('450,00')
  await page.locator('.cms-prop-discount input').fill('100,00')
  await expect(page.locator('.cms-prop-summary-total')).toContainText(/2.000,00/)
  await expect(page.locator('.cms-prop-save-state')).toContainText('Alterações não salvas')

  await page.locator('.cms-prop-toolbar-actions').getByRole('button', { name: 'Criar proposta' }).click()
  await expect(page.locator('.cms-prop-notice')).toContainText('Proposta criada')
  expect(state.posts).toHaveLength(1)
  expect(Object.keys(state.posts[0]).sort()).toEqual(['discountCents', 'items', 'notes', 'recipient', 'status', 'title', 'validUntil'])
  expect(state.posts[0]).toMatchObject({ title: 'Direção de arte', recipient: 'Ateliê Sul', discountCents: 10000, status: 'draft' })
  expect(state.posts[0].items).toEqual([
    { description: 'Painel de referências', quantity: 1, unitCents: 120000 },
    { description: 'Acompanhamento', quantity: 2, unitCents: 45000 },
  ])

  await page.locator('.cms-prop-toolbar-actions').getByRole('button', { name: 'Prévia', exact: true }).click()
  const preview = page.getByRole('dialog', { name: /Direção de arte/ })
  await expect(preview).toBeVisible()
  await expect(preview.locator('.cms-prop-sheet-table')).toContainText('Painel de referências')
  await expect(preview.locator('.cms-prop-sheet-total')).toContainText(/2.000,00/)
  const print = preview.getByRole('button', { name: /Imprimir \/ salvar em PDF/ })
  await expect(preview.getByRole('button', { name: 'Fechar prévia' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(print).toBeFocused()
  await print.click()
  expect(await page.evaluate(() => window.__printed)).toBe(1)
  await preview.getByRole('button', { name: 'Fechar prévia' }).click()
  await expect(preview).toBeHidden()
  await expect(page.getByRole('button', { name: 'Prévia', exact: true })).toBeFocused()

  await page.getByRole('button', { name: 'Enviar por e-mail' }).click()
  const dialog = page.getByRole('dialog', { name: 'Enviar proposta por e-mail' })
  await expect(dialog).toBeVisible()
  await expect(dialog.locator('.cms-prop-send-summary')).toContainText('Ateliê Sul')
  await dialog.getByLabel('E-mail do destinatário').fill('financeiro@atelie-sul.test')
  await dialog.getByRole('button', { name: 'Enviar proposta' }).click()
  await expect(page.locator('.cms-prop-notice')).toContainText('Proposta enviada para financeiro@atelie-sul.test')
  expect(state.sends).toHaveLength(1)
  expect(state.sends[0].id).toBe(51)
  expect(Object.keys(state.sends[0].payload).sort()).toEqual(['idempotencyKey', 'recipient'])
  expect(state.sends[0].payload.recipient).toBe('financeiro@atelie-sul.test')
  expect(state.sends[0].payload.idempotencyKey).toMatch(/^[a-z0-9-]{8,64}$/i)
  await expect(page.locator('.cms-prop-history-list')).toContainText('financeiro@atelie-sul.test')
  await expect(page.locator('.cms-prop-history-list')).toContainText('Enviada')
  await expect(page.locator('.cms-prop-document-side .cms-prop-chip')).toContainText('Enviada')
})

test('edita, reordena valores e confirma a exclusão', async ({ page }) => {
  const state = await mockWorkspace(page)
  await openProposals(page)
  await page.getByRole('button', { name: 'Abrir Identidade visual' }).click()
  await expect(page.locator('#cms-proposal-title')).toHaveValue('Identidade visual')

  await page.locator('#cms-proposal-title').fill('Identidade visual revisada')
  await page.locator('.cms-prop-item').first().locator('input[inputmode="decimal"]').fill('900,00')
  await page.getByRole('button', { name: 'Remover item 2' }).click()
  await expect(page.locator('.cms-prop-item')).toHaveCount(1)
  await page.locator('.cms-prop-summary-total').click()
  await page.locator('.cms-prop-toolbar-actions').getByRole('button', { name: 'Salvar alterações' }).click()
  await expect(page.locator('.cms-prop-notice')).toContainText('Alterações salvas')
  expect(state.puts).toHaveLength(1)
  expect(state.puts[0].id).toBe(41)
  expect(state.puts[0].payload).toMatchObject({ title: 'Identidade visual revisada', discountCents: 5000, status: 'sent' })
  expect(state.puts[0].payload.items).toEqual([{ description: 'Logotipo principal', quantity: 1, unitCents: 90000 }])

  await page.getByRole('button', { name: 'Excluir', exact: true }).click()
  await page.getByRole('button', { name: 'Confirmar exclusão' }).click()
  await expect(page.getByRole('heading', { name: 'Propostas e orçamentos.' })).toBeVisible()
  await expect(page.locator('.cms-prop-notice')).toContainText('Proposta excluída')
  expect(state.deletes).toEqual([41])
  await expect(page.locator('.cms-prop-card')).toHaveCount(2)
})

test('registra falha de envio e repete com a mesma chave sem duplicar', async ({ page }) => {
  const state = await mockWorkspace(page, { failSendOnce: true })
  await openProposals(page)
  await page.getByRole('button', { name: 'Abrir Ensaio de marca' }).click()
  await page.getByRole('button', { name: 'Enviar por e-mail' }).click()
  const dialog = page.getByRole('dialog', { name: 'Enviar proposta por e-mail' })
  await dialog.getByLabel('E-mail do destinatário').fill('contato@estudio-norte.test')
  await dialog.getByRole('button', { name: 'Enviar proposta' }).click()
  await expect(dialog.getByRole('alert')).toContainText('O envio falhou')
  await expect(page.locator('.cms-prop-history-list')).toContainText('Falhou')
  await expect(page.locator('.cms-prop-history-list')).toContainText('smtp unavailable')
  await dialog.getByRole('button', { name: 'Tentar novamente' }).click()
  await expect(page.locator('.cms-prop-notice')).toContainText('Proposta enviada')
  expect(state.sends).toHaveLength(2)
  expect(state.sends[0].payload.idempotencyKey).toBe(state.sends[1].payload.idempotencyKey)
  await expect(page.locator('.cms-prop-history-list')).toContainText('Enviada')
})

test('envio desativado mantém prévia e impressão disponíveis', async ({ page }) => {
  const state = await mockWorkspace(page, { emailEnabled: false })
  await openProposals(page)
  await page.getByRole('button', { name: 'Abrir Ensaio de marca' }).click()
  const send = page.getByRole('button', { name: 'Enviar por e-mail' })
  await expect(send).toBeDisabled()
  await expect(page.locator('.cms-prop-hint')).toContainText('Envio por e-mail desativado')
  await expect(page.locator('.cms-prop-readonly').filter({ hasText: 'Envio desativado' })).toBeVisible()
  await page.locator('.cms-prop-toolbar-actions').getByRole('button', { name: 'Prévia', exact: true }).click()
  await expect(page.getByRole('dialog', { name: /Ensaio de marca/ })).toBeVisible()
  await page.getByRole('button', { name: /Imprimir \/ salvar em PDF/ }).click()
  expect(await page.evaluate(() => window.__printed)).toBe(1)
  expect(state.sends).toHaveLength(0)
})

test('recupera uma confirmação perdida após recarregar sem criar novo envio', async ({ page }) => {
  const state = await mockWorkspace(page, { loseSendResponse: true })
  await openProposals(page)
  const open = async () => {
    await page.getByRole('button', { name: 'Abrir Ensaio de marca' }).click()
    await page.getByRole('button', { name: 'Enviar por e-mail' }).click()
    return page.getByRole('dialog', { name: 'Enviar proposta por e-mail' })
  }
  const dialog = await open()
  await dialog.getByLabel('E-mail do destinatário').fill('contato@example.test')
  await dialog.getByRole('button', { name: 'Enviar proposta' }).click()
  await expect(dialog.getByRole('alert')).toContainText('Não foi possível obter a confirmação')
  await page.reload()
  const restored = await open()
  await expect(restored.getByLabel('E-mail do destinatário')).toHaveValue('contato@example.test')
  await restored.getByRole('button', { name: 'Tentar novamente' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'nada foi reenviado' })).toBeVisible()
  expect(state.sends).toHaveLength(2)
  expect(state.sends[0].payload).toEqual(state.sends[1].payload)
  await expect(page.locator('.cms-prop-history-list li')).toHaveCount(1)
})

test('valida título, itens, quantidade e desconto antes de salvar', async ({ page }) => {
  const state = await mockWorkspace(page)
  await openProposals(page)
  await page.getByRole('button', { name: 'Nova proposta' }).click()
  await page.locator('.cms-prop-toolbar-actions').getByRole('button', { name: 'Criar proposta' }).click()
  await expect(page.locator('#cms-proposal-title-error')).toContainText('Informe um título')
  await expect(page.locator('.cms-prop-item .cms-prop-field-error').filter({ hasText: 'Descreva este item.' })).toBeVisible()
  await expect(page.locator('.cms-prop-alert')).toContainText('Revise os campos destacados')

  await page.locator('#cms-proposal-title').fill('Proposta de teste')
  await page.locator('.cms-prop-item input[type="number"]').fill('0')
  await page.locator('.cms-prop-item input[inputmode="decimal"]').fill('abc')
  await page.locator('.cms-prop-toolbar-actions').getByRole('button', { name: 'Criar proposta' }).click()
  await expect(page.locator('.cms-prop-item .cms-prop-field-error').filter({ hasText: 'Use de 1 a 10.000.' })).toBeVisible()
  await expect(page.locator('.cms-prop-item .cms-prop-field-error').filter({ hasText: 'Use um valor como 150,00.' })).toBeVisible()

  await page.locator('.cms-prop-item input').first().fill('Execução')
  await page.locator('.cms-prop-item input[type="number"]').fill('1')
  await page.locator('.cms-prop-item input[inputmode="decimal"]').fill('100,00')
  await page.locator('.cms-prop-discount input').fill('200,00')
  await page.locator('.cms-prop-toolbar-actions').getByRole('button', { name: 'Criar proposta' }).click()
  await expect(page.locator('.cms-prop-discount .cms-prop-field-error')).toContainText('O desconto deve caber no subtotal')

  await page.locator('.cms-prop-discount input').fill('10,00')
  await page.locator('.cms-prop-toolbar-actions').getByRole('button', { name: 'Criar proposta' }).click()
  await expect(page.locator('.cms-prop-notice')).toContainText('Proposta criada')
  expect(state.posts).toHaveLength(1)
  expect(state.posts[0]).toMatchObject({ title: 'Proposta de teste', discountCents: 1000 })
})

test('recupera erro de carregamento e respeita somente leitura', async ({ page }) => {
  await page.route('**/api/cms/sites/', route => route.fulfill({ json: { sites: [site] } }))
  await page.route('**/api/cms/sites/21/overview/', route => route.fulfill({ json: { works: { total: 0 }, permissions: { canEditWork: false } } }))
  const state = { failing: true }
  await page.route(url => url.pathname.startsWith('/api/cms/sites/21/proposals/'), route => {
    if (state.failing) return route.fulfill({ status: 500, json: { error: 'server_error' } })
    return route.fulfill({ json: { results: seed(), hasMore: false, emailEnabled: true } })
  })
  await page.goto('/painel/?workspace=sites&site=21&view=proposals', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.cms-prop-empty-error')).toContainText('Não foi possível carregar as propostas')
  state.failing = false
  await page.getByRole('button', { name: 'Tentar novamente' }).click()
  await expect(page.locator('.cms-prop-card')).toHaveCount(3)
  await expect(page.getByRole('button', { name: 'Nova proposta' })).toHaveCount(0)

  await page.getByRole('button', { name: 'Abrir Identidade visual' }).click()
  await expect(page.locator('.cms-prop-readonly').filter({ hasText: 'Somente leitura' })).toBeVisible()
  await expect(page.locator('#cms-proposal-title')).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Salvar alterações' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Enviar por e-mail' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Excluir', exact: true })).toHaveCount(0)
  await expect(page.locator('.cms-prop-history-list')).toContainText('marina@example.test')
})

test('mantém biblioteca, editor e prévia utilizáveis em 390 px', async ({ page }) => {
  await mockWorkspace(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await openProposals(page)
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(await overflow()).toBeLessThanOrEqual(1)
  await page.getByRole('button', { name: 'Abrir Identidade visual' }).click()
  await expect(page.locator('#cms-proposal-title')).toBeVisible()
  expect(await overflow()).toBeLessThanOrEqual(1)
  await page.getByRole('button', { name: 'Enviar por e-mail' }).click()
  await expect(page.getByRole('dialog', { name: 'Enviar proposta por e-mail' })).toBeVisible()
  expect(await overflow()).toBeLessThanOrEqual(1)
  await page.getByRole('button', { name: 'Cancelar' }).click()
  await page.locator('.cms-prop-toolbar-actions').getByRole('button', { name: 'Prévia', exact: true }).click()
  await expect(page.getByRole('dialog', { name: /Identidade visual/ })).toBeVisible()
  expect(await overflow()).toBeLessThanOrEqual(1)
})

test('exporta uma proposta longa em PDF', async ({ page, browserName }, testInfo) => {
  test.skip(browserName !== 'chromium', 'O Playwright só exporta PDF pelo Chromium.')
  const proposal = makeRow({
    ...seed()[0],
    items: Array.from({ length: 50 }, (_, index) => ({
      description: `Etapa ${String(index + 1).padStart(2, '0')} — desenvolvimento e revisão da campanha editorial`,
      quantity: 1,
      unitCents: 10000,
    })),
    notes: 'CONFIRMACAO FINAL DA ENTREGA',
  })
  await mockWorkspace(page, { rows: [proposal] })
  await openProposals(page)
  await page.getByRole('button', { name: 'Abrir Identidade visual' }).click()
  await page.getByRole('button', { name: 'Prévia', exact: true }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  const path = testInfo.outputPath('proposta-longa.pdf')
  const pdf = await page.pdf({ path, preferCSSPageSize: true, tagged: true })
  const pages = pdf.toString('latin1').match(/\/Type\s*\/Page\b/g) || []
  expect(pages.length).toBeGreaterThan(1)
  expect(pages.length).toBeLessThanOrEqual(4)
})
