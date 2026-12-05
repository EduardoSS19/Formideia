import {createContext,useContext} from 'react'

// Explicit, immutable scope for an editor mounted under a single site.
// No global fetch interception or implicit fallback for tenant requests.
export const CmsSiteContext=createContext(null)
export function useCmsSite(){
 const site=useContext(CmsSiteContext)
 const prefix=site?'/api/cms/sites/'+encodeURIComponent(String(site.id))+'/':'/api/cms/'
 return {site,endpoint:path=>prefix+path,previewEndpoint:site?prefix+'preview/':'/api/portfolio/',previewSuffix:site?'&tenant_preview='+encodeURIComponent(String(site.id)):''}
}
