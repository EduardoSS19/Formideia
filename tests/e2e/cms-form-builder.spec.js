import { test, expect } from '@playwright/test'

const site = { id: 21, name: 'Site Alfa', account: 'Conta A', role: 'owner', domains: [] }

async function mockWorkspace(page, { forms = [], permissions = { canEditWork: true } } = {}) {
  const state = { forms: forms.map(form => ({ ...form, fields: form.fields.map(field => ({ ...field, options: [...field.options] })) })), posts: [], puts: [], deletes: [] }
  await page.route('**/api/cms/sites/', route => route.fulfill({ json: { sites: [site] } }))
  await page.route('**/api/cms/sites/21/overview/', route => route.fulfill({
    json: { works: { total: 0, published: 0, drafts: 0 }, permissions },
  }))
  await page.route(url => url.pathname.startsWith('/api/cms/sites/21/forms/'), async route => {
    const request = route.request()
    const method = request.method()
    if (method === 'GET') {
      const offset = Number(new URL(request.url()).searchParams.get('offset') || 0)
      return route.fulfill({ json: { results: state.forms.slice(offset, offset + 30), hasMore: state.forms.length > offset + 30 } })
    }
    const payload = request.postDataJSON()
    if (method === 'POST') {
      state.posts.push(payload)
      const created = { id: 61, ...payload }
      state.forms.push(created)
      return route.fulfill({ status: 201, json: created })
    }
    const id = Number(new URL(request.url()).pathname.split('/').filter(Boolean).pop())
    if (method === 'PUT') {
      state.puts.push(payload)
      const index = state.forms.findIndex(form => form.id === id)
      if (index >= 0) state.forms[index] = { id, ...payload }
      return route.fulfill({ json: { id, ...payload } })
    }
    if (method === 'DELETE') {
      state.deletes.push(id)
      state.forms = state.forms.filter(form => form.id !== id)
      return route.fulfill({ json: { deleted: true } })
    }
    return route.fulfill({ status: 405, json: { error: 'method_not_allowed' } })
  })
  return state
}

async function openForms(page) {
  await page.goto('/painel/?workspace=sites&site=21&view=forms', { waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('heading', { name: 'Formulários.', exact: true })).toBeVisible()
}

test('monta um formulário pela biblioteca visual, reordena por teclado e arraste e envia o contrato da API', async ({ page }) => {
  const state = await mockWorkspace(page, {
    forms: [{
      id: 41,
      title: 'Briefing inicial',
      introduction: 'Conte um pouco sobre o projeto.',
      fields: [{ key: 'f_seed', label: 'Qual seu nome?', kind: 'text', required: false, options: [] }],
    }],
  })
  await openForms(page)
  await expect(page.locator('.cms-fb-card')).toHaveCount(1)

  await page.getByRole('button', { name: 'Novo formulário' }).click()
  await expect(page.locator('.cms-fb-save-state')).toContainText('Novo formulário')
  await page.locator('#cms-form-title').fill('Briefing de marca')
  await page.getByPlaceholder('Contexto, objetivo e o que você espera das respostas.').fill('Queremos entender o território da sua marca.')
  await expect(page.locator('.cms-fb-save-state')).toContainText('Alterações não salvas')

  const firstQuestion = page.locator('.cms-fb-question').first()
  await firstQuestion.getByLabel(/Texto da pergunta/).fill('Como você descreve seu negócio?')
  await firstQuestion.getByRole('button', { name: 'Múltipla escolha', exact: true }).click()
  await firstQuestion.getByLabel('Opção 1', { exact: true }).fill('Design')
  await firstQuestion.getByLabel('Opção 2', { exact: true }).fill('Fotografia')
  await firstQuestion.getByRole('button', { name: 'Adicionar opção' }).click()
  await firstQuestion.getByLabel('Opção 3', { exact: true }).fill('Outro')
  await firstQuestion.getByRole('switch', { name: /Resposta obrigatória/ }).click()
  await expect(firstQuestion.getByRole('switch', { name: /Resposta obrigatória/ })).toHaveAttribute('aria-checked', 'true')

  await page.getByRole('button', { name: 'Adicionar pergunta de e-mail' }).click()
  const secondQuestion = page.locator('.cms-fb-question').nth(1)
  await secondQuestion.getByLabel(/Texto da pergunta/).fill('Qual seu e-mail?')
  await secondQuestion.getByRole('switch', { name: /Resposta obrigatória/ }).click()

  await firstQuestion.getByRole('button', { name: /Como você descreve/ }).click()
  await firstQuestion.getByRole('button', { name: 'Duplicar pergunta' }).click()
  await expect(page.locator('.cms-fb-question')).toHaveCount(3)
  await expect(page.locator('.cms-fb-question').nth(1)).toContainText('Como você descreve seu negócio? (cópia)')

  // Alternativa por teclado: a pergunta duplicada desce uma posição.
  await page.locator('.cms-fb-question').nth(1).getByRole('button', { name: /Como você descreve/ }).focus()
  await page.keyboard.press('Alt+ArrowDown')
  await expect(page.locator('.cms-fb-question').nth(2)).toContainText('Como você descreve seu negócio? (cópia)')

  // Arraste a primeira pergunta para a segunda posição.
  const dragSource = page.locator('.cms-fb-question').first().locator('.cms-fb-drag')
  await dragSource.scrollIntoViewIfNeeded()
  await dragSource.dragTo(page.locator('.cms-fb-question').nth(1))
  await expect(page.locator('.cms-fb-question').first()).toContainText('Qual seu e-mail?')
  await expect(page.locator('.cms-fb-question').nth(1)).toContainText('Como você descreve seu negócio?')
  await expect(page.locator('.cms-fb-question').last()).toContainText('Como você descreve seu negócio? (cópia)')

  await page.getByRole('button', { name: 'Criar formulário' }).click()
  await expect(page.locator('.cms-fb-notice')).toContainText('Formulário criado.')
  expect(state.posts).toHaveLength(1)
  const payload = state.posts[0]
  expect(Object.keys(payload).sort()).toEqual(['fields', 'introduction', 'title'])
  expect(payload.title).toBe('Briefing de marca')
  expect(payload.introduction).toBe('Queremos entender o território da sua marca.')
  expect(payload.fields).toHaveLength(3)
  expect(payload.fields[0].kind).toBe('email')
  expect(payload.fields[0].required).toBe(true)
  expect(payload.fields[1]).toMatchObject({ label: 'Como você descreve seu negócio?', kind: 'select', required: true, options: ['Design', 'Fotografia', 'Outro'] })
  expect(payload.fields[2]).toMatchObject({ label: 'Como você descreve seu negócio? (cópia)', kind: 'select', required: true })
  expect(payload.fields.every(field => Object.keys(field).sort().join(',') === 'key,kind,label,options,required')).toBe(true)
  expect(payload.fields.every(field => /^f_[a-zA-Z0-9_]{1,48}$/.test(field.key))).toBe(true)
  await expect(page.locator('.cms-fb-card').filter({ hasText: 'Briefing de marca' })).toBeVisible()
})

test('edita um modelo existente, valida a prévia responsiva e confirma exclusão', async ({ page }) => {
  const state = await mockWorkspace(page, {
    forms: [{
      id: 41,
      title: 'Diagnóstico do projeto',
      introduction: 'Responda com calma. Você pode revisar antes de salvar.',
      fields: [
        { key: 'f_nome', label: 'Qual seu nome?', kind: 'text', required: true, options: [] },
        { key: 'f_area', label: 'Área de atuação', kind: 'select', required: false, options: ['Design', 'Fotografia'] },
      ],
    }],
  })
  await openForms(page)
  await page.locator('.cms-fb-card').click()
  await expect(page.locator('.cms-fb-save-state')).toContainText('Tudo salvo')

  const title = page.locator('#cms-form-title')
  await title.fill('Diagnóstico do projeto revisado')
  await expect(page.locator('.cms-fb-save-state')).toContainText('Alterações não salvas')

  await page.getByRole('button', { name: 'Prévia' }).click()
  const dialog = page.getByRole('dialog', { name: /Diagnóstico do projeto revisado/ })
  await expect(dialog).toBeVisible()
  await dialog.getByLabel('Qual seu nome?').fill('Maya')
  await dialog.getByLabel('Área de atuação').selectOption('Design')
  await dialog.getByRole('button', { name: 'Enviar respostas' }).click()
  await expect(dialog.getByRole('status')).toContainText('Nenhuma resposta foi enviada')
  await dialog.getByRole('button', { name: 'Celular' }).click()
  await expect(page.locator('.cms-fb-preview-stage')).toHaveAttribute('data-device', 'mobile')
  await expect.poll(() => page.locator('.cms-fb-preview-window').evaluate(element => element.getBoundingClientRect().width)).toBeLessThan(600)
  await dialog.getByRole('button', { name: 'Fechar prévia' }).click()
  await expect(dialog).toBeHidden()

  await page.getByRole('button', { name: 'Salvar alterações' }).click()
  await expect(page.locator('.cms-fb-notice')).toContainText('Formulário atualizado.')
  expect(state.puts).toHaveLength(1)
  expect(state.puts[0].title).toBe('Diagnóstico do projeto revisado')
  expect(state.puts[0].fields[0].key).toBe('f_nome')

  await page.locator('.cms-fb-card').filter({ hasText: 'Diagnóstico do projeto revisado' }).click()
  await page.getByRole('button', { name: 'Excluir formulário' }).click()
  await page.getByRole('button', { name: 'Confirmar exclusão' }).click()
  await expect(page.locator('.cms-fb-notice')).toContainText('Formulário excluído.')
  expect(state.deletes).toEqual([41])
  await expect(page.getByRole('heading', { name: 'Comece pelo primeiro briefing' })).toBeVisible()
})

test('exibe carregamento, erro recuperável e estado vazio sem perder a navegação', async ({ page }) => {
  let attempts = 0
  let fail = true
  await page.route('**/api/cms/sites/', route => route.fulfill({ json: { sites: [site] } }))
  await page.route('**/api/cms/sites/21/overview/', route => route.fulfill({ json: { works: { total: 0 }, permissions: { canEditWork: true } } }))
  await page.route(url => url.pathname.startsWith('/api/cms/sites/21/forms/'), async route => {
    attempts += 1
    if (fail) {
      await new Promise(resolve => setTimeout(resolve, 350))
      return route.fulfill({ status: 500, json: { error: 'temporary' } })
    }
    return route.fulfill({ json: { results: [], hasMore: false } })
  })

  await page.goto('/painel/?workspace=sites&site=21&view=forms', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.cms-fb-skeleton')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Não foi possível carregar' })).toBeVisible()
  fail = false
  await page.getByRole('button', { name: 'Tentar novamente' }).click()
  await expect(page.getByRole('heading', { name: 'Comece pelo primeiro briefing' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Criar primeiro formulário' })).toBeVisible()
  expect(attempts).toBeGreaterThanOrEqual(2)
})

test('modo somente leitura mantém consulta e prévia sem ações de edição', async ({ page }) => {
  await mockWorkspace(page, {
    permissions: { canEditWork: false },
    forms: [{
      id: 41,
      title: 'Briefing do cliente',
      introduction: 'Formulário aprovado.',
      fields: [{ key: 'f_texto', label: 'Conte sobre a marca', kind: 'text', required: false, options: [] }],
    }],
  })
  await openForms(page)
  await expect(page.getByRole('button', { name: 'Novo formulário' })).toHaveCount(0)
  await page.locator('.cms-fb-card').click()
  await expect(page.locator('.cms-fb-readonly')).toContainText('Somente leitura')
  await expect(page.getByRole('button', { name: 'Salvar alterações' })).toHaveCount(0)
  await expect(page.locator('.cms-fb-palette')).toHaveCount(0)
  await expect(page.locator('#cms-form-title')).toBeDisabled()
  await page.getByRole('button', { name: 'Prévia' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await expect(page.getByRole('dialog').getByLabel('Conte sobre a marca')).toBeVisible()
})
