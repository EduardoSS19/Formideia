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
      await expect(site.locator('.modular-gallery .modular-work')).toHaveCount(id==='drummer-live'?3:1)
      await expect(site.locator('.modular-gallery img').first()).toHaveJSProperty('complete',true)
      await expect(site.locator('.modular-gallery img').first()).not.toHaveJSProperty('naturalWidth',0)
      await expect(site.locator('.modular-gallery h2')).toContainText('demonstrativos')
      await expect(site.getByText('(00) 0000-0000')).toHaveCount(0)
      await expect(site.getByText('Endereço demonstrativo')).toHaveCount(0)
      await page.screenshot({path:testInfo.outputPath(id+'-'+width+'.png'),fullPage:false,animations:'disabled'})
      if(id==='musician-session'){
        const choices=site.getByRole('group',{name:'Selecionar item da coleção'})
        await expect(choices.getByRole('button')).toHaveCount(3)
        await choices.getByRole('button').nth(1).click()
        await expect(site.locator('.modular-gallery .modular-work h3')).toContainText('Repertório para show')
      }
      await expect(site.getByText('Shows e turnês', {exact:true}).first()).toHaveCount(id==='drummer-live'?1:0)
      expect(await site.innerText()).not.toMatch(/augusto|may[a-z]* reis|bia campos/i)
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2)).toBe(true)
    }
  })
}
