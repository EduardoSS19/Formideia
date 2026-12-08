import {useState} from 'react'
import './BeforeAfter.css'

export function BeforeAfter({before,after,title='',ratio='landscape'}){
 const [position,setPosition]=useState(50)
 if(!before||!after)return <div className="portfolio-comparison-incomplete">{before&&<img src={before} alt={title+' — antes'} loading="lazy"/>}{after&&<img src={after} alt={title+' — depois'} loading="lazy"/>}</div>
 return <figure className={'portfolio-comparison ratio-'+ratio}>
  <div className="portfolio-comparison-stage" style={{'--comparison-position':position+'%'}}>
   <img className="portfolio-comparison-base" src={after} alt={title+' — depois'} loading="lazy" draggable={false}/>
   <img className="portfolio-comparison-overlay" src={before} alt={title+' — antes'} loading="lazy" draggable={false}/>
   <span className="portfolio-comparison-label before">Antes</span><span className="portfolio-comparison-label after">Depois</span>
   <span className="portfolio-comparison-divider" aria-hidden="true"><span>‹ ›</span></span>
   <input type="range" min="0" max="100" value={position} onChange={event=>setPosition(Number(event.target.value))} aria-label={'Comparar antes e depois'+(title?': '+title:'')} aria-valuetext={position+'% antes; '+(100-position)+'% depois'} />
  </div>
  <figcaption>Arraste para comparar ou use as setas do teclado.</figcaption>
 </figure>
}
