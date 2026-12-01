import { useState, useEffect, useCallback } from 'react'
import toast from 'react-hot-toast'
import api from '../lib/api'
import { queryClient } from '../lib/queryClient'
import { AuthContext } from './auth-store'
import { getToken, setToken, clearToken } from '../lib/session'

export function AuthProvider({ children }) {
  const [user, setUser]       = useState(null)
  const [loading, setLoading] = useState(() => !!getToken())

  // Load profile if a token exists
  useEffect(() => {
    const token = getToken()
    if (!token) return              // no token → loading already false, nothing to do
    let active = true
    api.get('/auth/profile')
      .then(r => { if (active) setUser(r.data.user) })
      // Only a server that rejects the session ends it — a slow start or a dropped connection keeps
      // the saved sign-in, so the next try works without signing in again
      .catch((err) => { if (err.response?.status === 401) clearToken() })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  const login = useCallback(async (email, password) => {
    const { data } = await api.post('/auth/login', { email, password })
    setToken(data.token)
    queryClient.clear()          // drop any cached data from a previous account
    setUser(data.user)
    return data
  }, [])

  const register     = useCallback(async (payload) => (await api.post('/auth/register', payload)).data, [])
  const verifyEmail  = useCallback(async (email, code) => {
    const { data } = await api.post('/auth/verify-email', { email, code })
    setToken(data.token)
    queryClient.clear()          // start the new session with a clean cache
    setUser(data.user)
    return data
  }, [])
  const resendCode     = useCallback(async (email) => (await api.post('/auth/resend-code', { email })).data, [])
  const forgotPassword = useCallback(async (email) => (await api.post('/auth/forgot-password', { email })).data, [])
  const resetPassword  = useCallback(async (email, code, newPassword) => (await api.post('/auth/reset-password', { email, code, newPassword })).data, [])

  const logout = useCallback(() => {
    clearToken()   // the light/dark choice is the device's, so it stays
    queryClient.clear()          // wipe cached queries so nothing bleeds into the next login
    setUser(null)
  }, [])

  // The server ended the session mid-use (expired, password changed, account deactivated)
  useEffect(() => {
    const ended = (e) => {
      if (!getToken()) return
      logout()
      toast.error(e.detail && /deactivated/i.test(e.detail) ? e.detail : 'Your session has ended. Please sign in again.', { id: 'session-ended' })
    }
    window.addEventListener('esk:session-ended', ended)
    return () => window.removeEventListener('esk:session-ended', ended)
  }, [logout])

  return (
    <AuthContext.Provider value={{
      user, setUser, loading,
      login, register, verifyEmail, resendCode, forgotPassword, resetPassword, logout,
    }}>
      {children}
    </AuthContext.Provider>
  )
}