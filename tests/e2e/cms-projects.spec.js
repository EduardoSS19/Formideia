import { test, expect } from '@playwright/test'

const site = { id: 21, name: 'Ateliê Horizonte', account: 'Conta A', role: 'owner', domains: [] }
const projectsPath = '/api/cms/sites/21/projects/'
const project = {
  id: 41, title: 'Identidade visual', status: 'active', dueDate: '2020-04-04',
  notes: 'Notas do projeto', tasks: [{ label: 'Briefing', done: false }],
  clientId: null, clientName: '', collectionId: null, collectionTitle: '',
}

async function openWorkspace(page, { canEdit = true, failLoad = false } = {}) {
  let rows = [project]
  const writes = []
  const queries = []
  await page.route('**/api/cms/sites/', route => route.fulfill({ json: { sites: [site] } }))
  await page.route('**/api/cms/sites/21/overview/', route => route.fulfill({
    json: { works: { total: 0 }, permissions: { canEditWork: canEdit } },
  }))
  await page.route('**/api/cms/sites/21/clients/?*', route => {
    const query = new URL(route.request().url()).searchParams.get('q')
    return route.fulfill({ json: { results: query === 'Marina' ? [{ id: 3, name: 'Marina Costa' }] : [], hasMore: false } })
  })
  await page.route('**/api/cms/sites/21/collections/', route => route.fulfill({
    json: { results: [{ id: 7, title: 'Seleção editorial' }, { id: 8, title: 'Acervo' }] },
  }))
  await page.route(url => url.pathname.startsWith(projectsPath), route => {
    const request = route.request()
    const method = request.method()
    if (method === 'GET') {
      if (failLoad) return route.fulfill({ status: 500, json: {} })
      const filters = new URL(request.url()).searchParams
      queries.push(Object.fromEntries(filters))
      return route.fulfill({ json: {
        results: rows.filter(row => (
          (!filters.has('status') || row.status === filters.get('status')) &&
          `${row.title} ${row.clientName}`.toLowerCase().includes(filters.get('q') || '')
        )),
        hasMore: false,
      } })
    }
    if (method === 'DELETE') {
      rows = []
      writes.push({ method })
      return route.fulfill({ json: { deleted: true } })
    }
    const data = request.postDataJSON()
    writes.push({ method, data })
    const saved = { ...data, id: 41, clientName: data.clientId ? 'Marina Costa' : '', collectionTitle: data.collectionId ? 'Seleção editorial' : '' }
    rows = [saved]
    return route.fulfill({ status: method === 'POST' ? 201 : 200, json: saved })
  })
  await page.goto('/painel/?workspace=sites&site=21&view=projects', { waitUntil: 'domcontentloaded' })
  return { writes, queries, recover: () => { failLoad = false } }
}

test('filtra projetos e mostra prazos e progresso', async ({ page, browserName }) => {
  const { queries } = await openWorkspace(page)
  const skipLink = page.getByRole('link', { name: 'Ir para o conteúdo do painel' })
  await expect(skipLink).toHaveCSS('pointer-events', 'none')
  // WebKit emulation can skip links in sequential keyboard navigation.
  if (browserName === 'webkit') await skipLink.focus()
  else await page.keyboard.press('Tab')
  await expect(skipLink).toBeFocused()
  await expect(skipLink).toHaveCSS('pointer-events', 'auto')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('main')).toBeFocused()
  const card = page.getByRole('button', { name: 'Abrir Identidade visual' })
  await expect(card).toContainText('Atrasado · 04/04/2020')
  await expect(card).toContainText('0/1 tarefas')
  const filters = page.getByRole('group', { name: 'Filtrar por situação' })
  await filters.getByRole('button', { name: 'Em revisão' }).click()
  await expect(page.getByRole('heading', { name: 'Nenhum projeto corresponde aos filtros' })).toBeVisible()
  await filters.getByRole('button', { name: 'Todos', exact: true }).click()
  await page.getByRole('textbox', { name: 'Buscar projetos' }).fill('identidade')
  await expect.poll(() => queries.at(-1)).toMatchObject({ q: 'identidade', offset: '0' })
  await expect(card).toBeVisible()
})

test('cria, vincula, edita e exclui projeto; recarregar preserva tarefas', async ({ page }) => {
  const { writes } = await openWorkspace(page)
  await page.getByRole('button', { name: 'Novo projeto', exact: true }).click()
  await page.getByRole('button', { name: 'Criar projeto' }).click()
  await expect(page.getByText('Informe um título para o projeto.')).toBeVisible()
  await page.getByLabel('Título do projeto').fill('Campanha editorial')
  await page.getByRole('button', { name: 'Escolher cliente' }).click()
  await page.getByRole('textbox', { name: 'Buscar cliente' }).fill('Marina')
  await page.getByRole('button', { name: 'Marina Costa' }).click()
  await page.getByRole('button', { name: 'Escolher coleção' }).click()
  await page.getByRole('textbox', { name: 'Buscar coleção' }).fill('editorial')
  await expect(page.getByRole('button', { name: 'Acervo', exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Seleção editorial' }).click()
  await page.getByRole('button', { name: 'Adicionar tarefa' }).click()
  await page.getByRole('textbox', { name: 'Tarefa 1', exact: true }).fill('Revisar briefing')
  await page.getByRole('checkbox', { name: 'Concluir tarefa 1' }).check()
  await page.getByRole('button', { name: 'Criar projeto' }).click()
  await expect(page.getByText('Projeto criado.', { exact: true })).toBeVisible()
  expect(writes).toEqual([{
    method: 'POST', data: {
      title: 'Campanha editorial', status: 'planning', dueDate: null, notes: '',
      tasks: [{ label: 'Revisar briefing', done: true }], clientId: 3, collectionId: 7,
    },
  }])

  await page.reload()
  await page.getByRole('button', { name: 'Abrir Campanha editorial' }).click()
  await expect(page.getByRole('checkbox', { name: 'Concluir tarefa 1' })).toBeChecked()
  await expect(page.getByRole('textbox', { name: 'Tarefa 1', exact: true })).toHaveValue('Revisar briefing')
  await page.getByRole('group', { name: 'Situação do projeto' }).getByRole('button', { name: 'Em revisão' }).click()
  await page.getByRole('button', { name: 'Salvar alterações' }).click()
  await expect(page.getByText('Alterações salvas.', { exact: true })).toBeVisible()
  expect(writes[1]).toMatchObject({ method: 'PUT', data: { status: 'review', clientId: 3, collectionId: 7 } })
  await page.getByRole('button', { name: 'Excluir', exact: true }).click()
  await page.getByRole('button', { name: 'Confirmar exclusão' }).click()
  await expect(page.getByText('Projeto excluído.', { exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Seu primeiro projeto começa aqui' })).toBeVisible()
  expect(writes[2]).toEqual({ method: 'DELETE' })
})

test('recupera erro e respeita somente leitura sem oferecer upload em 390 px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const { recover, writes } = await openWorkspace(page, { canEdit: false, failLoad: true })
  await expect(page.getByRole('heading', { name: 'Não foi possível carregar os projetos' })).toBeVisible()
  recover()
  await page.getByRole('button', { name: 'Tentar novamente' }).click()
  await expect(page.getByRole('button', { name: 'Novo projeto' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Abrir Identidade visual' }).click()
  await expect(page.getByText('Somente leitura')).toBeVisible()
  await expect(page.getByLabel('Título do projeto')).toBeDisabled()
  await expect(page.getByRole('heading', { name: 'Anexos privados' })).toBeVisible()
  await expect(page.locator('input[type=file]')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Salvar alterações' })).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1)
  expect(writes).toEqual([])
})
