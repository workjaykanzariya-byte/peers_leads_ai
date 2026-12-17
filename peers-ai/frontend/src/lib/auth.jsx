import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { auth, get, post } from './api'

const AuthCtx = createContext(null)

// Coming from Peers Leads through the app switcher: the sign-in arrives in the address (#token=…&ws=…) and is removed right away.
function pickUpSwitchToken() {
  const m = location.hash.match(/token=([^&]+)/)
  if (!m) return
  auth.token = decodeURIComponent(m[1])
  const w = location.hash.match(/ws=(\d+)/)
  if (w) auth.workspace = w[1]
  history.replaceState(null, '', location.pathname + location.search)
}
pickUpSwitchToken()

export function AuthProvider({ children }) {
  const [state, setState] = useState({ loading: true, user: null, workspaces: [], canBuild: false })

  const refresh = useCallback(async () => {
    if (!auth.token) { setState({ loading: false, user: null, workspaces: [], canBuild: false }); return }
    try {
      const me = await get('/me')
      if (!auth.workspace && me.workspaces[0]) auth.workspace = String(me.workspaces[0].id)
      setState({ loading: false, user: me.user, workspaces: me.workspaces, canBuild: me.can_build })
    } catch {
      setState({ loading: false, user: null, workspaces: [], canBuild: false })
    }
  }, [])

  useEffect(() => { refresh() }, [refresh])

  useEffect(() => {
    const theme = state.user?.theme || 'light'
    const dark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
    document.documentElement.classList.toggle('dark', dark)
  }, [state.user?.theme])

  const login = async (email, password) => {
    const r = await post('/login', { email, password })
    auth.token = r.token
    await refresh()
  }
  const logout = async () => {
    try { await post('/logout') } catch { /* ignore */ }
    auth.token = null
    auth.workspace = null
    setState({ loading: false, user: null, workspaces: [], canBuild: false })
  }
  const switchWorkspace = (id) => { auth.workspace = String(id); window.location.reload() }

  return (
    <AuthCtx.Provider value={{ ...state, login, logout, refresh, switchWorkspace, workspaceId: Number(auth.workspace) }}>
      {children}
    </AuthCtx.Provider>
  )
}

export const useAuth = () => useContext(AuthCtx)
