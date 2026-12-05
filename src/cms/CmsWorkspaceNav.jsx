import {useState} from 'react'

const paths={
 overview:<><rect x="3" y="3" width="7" height="7" rx="1.4"/><rect x="14" y="3" width="7" height="7" rx="1.4"/><rect x="3" y="14" width="7" height="7" rx="1.4"/><rect x="14" y="14" width="7" height="7" rx="1.4"/></>,
 design:<><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18m-12 0v11"/></>,
 pages:<><rect x="7" y="3" width="13" height="15" rx="2"/><path d="M4 7v12a2 2 0 0 0 2 2h10M10 8h7m-7 4h5"/></>,
 works:<><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m3 18 6-6 4 4 3-3 5 5"/></>,
 categories:<><path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></>,
 content:<><path d="M5 4h14v16H5zM8 8h8m-8 4h8m-8 4h5"/></>,
 media:<><rect x="6" y="3" width="15" height="15" rx="2"/><path d="m9 14 4-4 5 5M3 7v12a2 2 0 0 0 2 2h12"/></>,
 profile:<><circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/></>,
 analytics:<><path d="M3 3v18h18M7 17v-5m5 5V7m5 10V4"/></>,
 future:<><circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/></>,
 switch:<><path d="M4 8h16l-4-4M20 16H4l4 4"/></>,
 chevron:<path d="m7 10 5 5 5-5"/>,
 external:<path d="M7 17 17 7M7 7h10v10"/>,
 search:<><circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/></>,
 check:<path d="m5 12 4 4L19 6"/>,
 menu:<><path d="M4 6h16M4 12h16M4 18h16"/></>,
 globe:<><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c5 5 5 13 0 18M12 3c-5 5-5 13 0 18"/></>,
}
export function WorkspaceIcon({name,size=18}){return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">{paths[name]||paths.content}</svg>}

// Both editors use the same hierarchy. Each caller supplies only capabilities
// that really exist in its scope; navigation never selects a tenant implicitly.
export function CmsWorkspaceNav({groups,active,onNavigate,hrefFor,label='Menu do painel'}){
 const [collapsed,setCollapsed]=useState({})
 return <nav className="cms-nav cms-workspace-nav" aria-label={label}>
  {groups.filter(group=>group.items.length).map(group=>{
   const containsActive=group.items.some(item=>item.id===active)
   const open=!collapsed[group.id]||containsActive
   return <div className="cms-nav-group cms-workspace-group" key={group.id}>
    {group.label&&<button className="cms-workspace-group-toggle" type="button" aria-expanded={open} onClick={()=>setCollapsed(current=>({...current,[group.id]:open}))} disabled={containsActive} title={containsActive?'Grupo da página atual':undefined}><span>{group.label}</span><WorkspaceIcon name="chevron" size={14}/></button>}
    {open&&<div className="cms-workspace-group-links">{group.items.map(item=>{
     const current=active===item.id
     const children=<><span className="cms-workspace-icon"><WorkspaceIcon name={item.icon||item.id}/></span><span className="cms-workspace-label">{item.label}</span>{item.count!==undefined&&<span className="cms-nav-count" aria-hidden="true">{item.count}</span>}</>
     return hrefFor?<a key={item.id} className={'cms-workspace-link'+(current?' active':'')} href={hrefFor(item.id)} aria-current={current?'page':undefined}>{children}</a>:<button key={item.id} className={'cms-workspace-link'+(current?' active':'')} type="button" aria-current={current?'page':undefined} onClick={()=>onNavigate(item.id)}>{children}</button>
    })}</div>}
   </div>
  })}
 </nav>
}
