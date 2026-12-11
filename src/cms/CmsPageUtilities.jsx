import {CmsImagePicker} from './CmsImageBrowser.jsx'

export {CmsImagePicker}

export function CmsPageSeo({page,onChange}){
 const seo=page?.seo||{}
 const change=(key,value)=>{const next={...seo,[key]:value};onChange(next)}
 const title=seo.title||page?.title||'Seu site'
 const description=seo.description||'Descrição do site'
 return <details className="cms-page-seo"><summary>Como esta página aparece nas buscas e redes sociais</summary><p>Personalize o título, descrição e imagem de compartilhamento. As alterações vão ao ar ao salvar a estrutura. Não garante posição no Google.</p><label>Título para buscas e compartilhamento<input value={seo.title||''} maxLength={70} onChange={e=>change('title',e.target.value)} placeholder={page?.title||'Título do site'}/><small>{(seo.title||'').length}/70</small></label><label>Descrição para buscas<textarea value={seo.description||''} maxLength={160} rows={3} onChange={e=>change('description',e.target.value)} placeholder="Explique brevemente o que esta página oferece."/><small>{(seo.description||'').length}/160</small></label><label>Imagem de compartilhamento<input value={seo.image_url||''} maxLength={500} onChange={e=>change('image_url',e.target.value)} placeholder="https://…"/></label><CmsImagePicker currentUrl={seo.image_url||''} onSelect={url=>change('image_url',url)} onRemove={()=>change('image_url','')}/><div className="cms-social-preview"><small>Simulação de compartilhamento</small>{seo.image_url&&/^https?:\/\/|^\/(media|static)\//.test(seo.image_url)&&<img src={seo.image_url} alt="" loading="lazy"/>}<strong>{title}</strong><p>{description}</p><small>Prévia aproximada · redes sociais podem cortar textos e imagens.</small></div></details>
}
