import { createContext, useContext, useEffect, useLayoutEffect, useRef } from 'react'

// Register unsaved editors with the workspace, including in-flight uploads.
// Never persist private drafts in browser storage or publish automatically.
export const CmsDraftContext = createContext(null)

export function useCmsDraftGuard(dirty, busy = false) {
  const registry = useContext(CmsDraftContext)
  const token = useRef(Symbol('cms-draft'))
  useLayoutEffect(() => {
    if (!registry) return
    const key = token.current
    registry.current.set(key, { dirty: Boolean(dirty), busy: Boolean(busy) })
    return () => registry.current.delete(key)
  }, [registry, dirty, busy])
  // Also protect refresh/closing a tab, even in isolated editor tests.
  useEffect(() => {
    if (!dirty && !busy) return
    const beforeUnload = event => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', beforeUnload)
    return () => window.removeEventListener('beforeunload', beforeUnload)
  }, [dirty, busy])
}
