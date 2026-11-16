import axios from 'axios'
import toast from 'react-hot-toast'

// The free hosting plan puts the server to sleep after a quiet spell; the first request then
// waits 30–60 s while it starts. So: a generous timeout, automatic retries for reads, and one
// friendly notice instead of an error.
const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1',
  timeout: 45000, // 45 seconds
})

// Attach token on every request
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('esk-token')
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

const WAKE_TOAST = 'server-waking'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const isNetworkOrTimeout = (err) => !err.response && (err.code === 'ECONNABORTED' || err.code === 'ERR_NETWORK' || err.message === 'Network Error')
const isSafeToRetry = (config) => ['get', 'head', 'options'].includes((config.method || 'get').toLowerCase())

api.interceptors.response.use(
  (res) => { toast.dismiss(WAKE_TOAST); return res },
  async (err) => {
    const config = err.config || {}

    // Server asleep or connection dropped: retry reads twice, telling the user what is happening
    if (isNetworkOrTimeout(err) && isSafeToRetry(config) && (config.__retries || 0) < 2) {
      config.__retries = (config.__retries || 0) + 1
      toast.loading('Connecting to the server… this can take up to a minute after a quiet period.', { id: WAKE_TOAST })
      await sleep(2000 * config.__retries)
      return api(config)
    }
    toast.dismiss(WAKE_TOAST)

    // The session ended (expired, password changed, account deactivated): sign out cleanly.
    // Sign-in, registration and code endpoints answer 401 for a wrong password — not a session end.
    const url = config.url || ''
    const authAttempt = /\/auth\/(login|register|verify-email|resend-code|forgot-password|reset-password)/.test(url)
    if (err.response?.status === 401 && !authAttempt && localStorage.getItem('esk-token')) {
      window.dispatchEvent(new CustomEvent('esk:session-ended', { detail: err.response?.data?.message || '' }))
    }
    return Promise.reject(err)
  },
)

// Message for a request that never reached the server (after the retries above)
export const connectionMessage = (err) => (err?.code === 'ECONNABORTED'
  ? 'The server is taking long to respond — it may still be starting. Please try again in a moment.'
  : 'Unable to reach the server. Check your connection and try again.')

export default api
