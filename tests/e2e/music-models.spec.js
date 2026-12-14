import { test, expect } from '@playwright/test'
import { LAYOUT_PRESETS, buildPresetPageSchema } from '../../src/layout/layoutPresets.js'

for (const id of ['drummer-live', 'musician-session']) {
  test(`${id}: portfólio demonstrativo navegável sem dados de outro artista`, async ({ page }, testInfo) => {
    const preset=LAYOUT_PRESETS.find(model=>model.id===id)
    expect(preset).toBeTruthy()
    expect(preset.family).toMatch(/creative|professional/)
    const schema=buildPresetPageSchema(preset)
    expect(schema.engine).toBe('modular')
    expect(schema.pages[0].sections.map(section=>section.type)).toContain('service-list')
    for(const width of [1440,390]){
      await page.setViewportSize({width,height:850})
      await page.goto('/?layout_preview=1&studio_demo='+id)
      const site=page.locator('[data-site-engine="modular"]')
      await expect(site).toHaveAttribute('data-site-recipe',id)
      await expect(site.locator('.modular-hero h1')).toContainText(id==='drummer-live'?'Baterista de exemplo':'Músico de exemplo')
      if(id==='drummer-live'){
        await expect(site.locator('.modular-hero img').first()).not.toHaveJSProperty('naturalWidth',0)
        await page.screenshot({path:testInfo.outputPath(id+'-opening-'+width+'.png'),animations:'disabled'})
      }
      await expect(site.locator('.modular-gallery .modular-collection')).toHaveCount(2)
      await expect(site.locator('.modular-gallery .modular-work')).toHaveCount(id==='drummer-live'?6:2)
      await expect(site.locator('.modular-gallery img').first()).toHaveJSProperty('complete',true)
      await expect(site.locator('.modular-gallery img').first()).not.toHaveJSProperty('naturalWidth',0)
      if(id==='drummer-live'){
        const photos=site.locator('.modular-gallery .modular-work img')
        await expect(photos).toHaveCount(6)
        for(let i=0;i<6;i++){
          const photo=photos.nth(i)
          await photo.scrollIntoViewIfNeeded()
          await expect(photo).not.toHaveJSProperty('naturalWidth',0)
          await expect(photo).toHaveAttribute('src',/^\/music-demo\/(scene|session)-0[1-3]\.jpg$/)
        }
      }
      await expect(site.locator('.modular-gallery h2')).toContainText('demonstrativos')
      await expect(site.getByText('(00) 0000-0000')).toHaveCount(0)
      await expect(site.getByText('Endereço demonstrativo')).toHaveCount(0)
      await expect(site.locator('.modular-about h2')).toHaveCSS('overflow-wrap','anywhere')
      const about=await site.locator('.modular-about h2').boundingBox()
      expect(about.width).toBeGreaterThan(width===390?180:300)
      await site.locator('.modular-about').screenshot({path:testInfo.outputPath(id+'-about-'+width+'.png'),animations:'disabled'})
      await expect(site.locator('.adaptive-contact .form-contato')).toHaveCount(0)
      await page.screenshot({path:testInfo.outputPath(id+'-'+width+'.png'),fullPage:false,animations:'disabled'})
      if(id==='musician-session'){
        const choices=site.getByRole('group',{name:'Selecionar item da coleção'}).first()
        await expect(choices.getByRole('button')).toHaveCount(3)
        await choices.getByRole('button').nth(1).click()
        await expect(site.locator('.modular-gallery .modular-work h3').first()).toContainText('Repertório para show')
      }
      await expect(site.getByText('Shows e turnês', {exact:true}).first()).toHaveCount(id==='drummer-live'?1:0)
      expect(await site.innerText()).not.toMatch(/augusto|may[a-z]* reis|bia campos/i)
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2)).toBe(true)
    }
  })
}

test('contato do músico encaminha ao formulário público do painel, sem envio paralelo',async({page})=>{
  const preset=LAYOUT_PRESETS.find(model=>model.id==='drummer-live')
  const schema=buildPresetPageSchema(preset)
  const contact=schema.pages[0].sections.find(section=>section.type==='contact')
  const formUrl='/f/11111111-1111-4111-8111-111111111111/'
  contact.settings.cta_url=formUrl
  await page.route('**/api/portfolio/**',route=>route.fulfill({json:{
    categorias:[],referencias:[],frames:[],redes:[],
    sobre:{nome:'Músico de teste',bio:'Biografia autorizada',email:'contato@example.test'},
    layout:{...preset.settings,page_schema:schema},
  }}))
  await page.goto('/',{waitUntil:'domcontentloaded'})
  const section=page.locator('.adaptive-contact')
  await expect(section.getByRole('link',{name:/Enviar mensagem pelo formulário/})).toHaveAttribute('href',formUrl)
  await expect(section.locator('.form-contato')).toHaveCount(0)
  await expect(section.getByRole('link',{name:/contato@example.test/})).toHaveAttribute('href','mailto:contato@example.test')
})
