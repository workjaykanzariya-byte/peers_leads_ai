import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { auth, get, post } from './api'

const AuthCtx = createContext(null)

export function AuthProvider({ children }) {
  const [state, setState] = useState({ loading: true, user: null, workspaces: [] })

  const refresh = useCallback(async () => {
    if (!auth.token) { setState({ loading: false, user: null, workspaces: [] }); return }
    try {
      const me = await get('/me')
      if (!auth.workspace && me.workspaces[0]) auth.workspace = String(me.workspaces[0].id)
      setState({ loading: false, user: me.user, workspaces: me.workspaces })
    } catch {
      setState({ loading: false, user: null, workspaces: [] })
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
  const setup = async (data) => {
    const r = await post('/setup', data)
    auth.token = r.token
    await refresh()
  }
  const logout = async () => {
    try { await post('/logout') } catch { /* ignore */ }
    auth.token = null
    auth.workspace = null
    setState({ loading: false, user: null, workspaces: [] })
  }
  const switchWorkspace = (id) => { auth.workspace = String(id); window.location.reload() }

  return (
    <AuthCtx.Provider value={{ ...state, login, setup, logout, refresh, switchWorkspace, workspaceId: Number(auth.workspace) }}>
      {children}
    </AuthCtx.Provider>
  )
}

export const useAuth = () => useContext(AuthCtx)
