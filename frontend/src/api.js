import axios from 'axios'

const api = axios.create({
  baseURL: '/api',
})

export function formatApiError(err, fallback = 'Something went wrong. Please try again.') {
  const detail = err?.response?.data?.detail
  if (typeof detail === 'string' && detail.trim()) return detail
  if (Array.isArray(detail) && detail.length > 0) {
    return detail
      .map((item) => {
        const field = Array.isArray(item?.loc) ? item.loc[item.loc.length - 1] : ''
        const msg = item?.msg || 'Invalid input'
        return field && field !== 'body' ? `${field}: ${msg}` : msg
      })
      .join(' · ')
  }
  if (err?.code === 'ECONNABORTED') return 'Request timed out. Please try again.'
  if (err?.message && !err.message.startsWith('Request failed with status code')) return err.message
  return fallback
}

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('twiggy_token')
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

export async function streamGenieChat({ message, history, weatherHint, onEvent }) {
  const token = localStorage.getItem('twiggy_token')
  const res = await fetch('/api/chat/stream', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({
      message,
      history,
      weather_hint: weatherHint || null,
    }),
  })

  if (!res.ok) {
    const errText = await res.text()
    throw new Error(errText || `Chat request failed (${res.status})`)
  }

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const parts = buffer.split('\n\n')
    buffer = parts.pop() || ''

    for (const part of parts) {
      const lines = part.split('\n')
      let eventType = 'message'
      let dataStr = ''
      for (const line of lines) {
        if (line.startsWith('event:')) eventType = line.slice(6).trim()
        else if (line.startsWith('data:')) dataStr += line.slice(5).trim()
      }
      if (dataStr) {
        try {
          onEvent(eventType, JSON.parse(dataStr))
        } catch {
          // ignore malformed chunk
        }
      }
    }
  }
}

export default api
