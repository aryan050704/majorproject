const API_BASE = import.meta.env.VITE_API_BASE || 'http://localhost:3000'

export async function optimizePrompt(payload) {
  const res = await fetch(`${API_BASE}/api/optimize`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Request failed' }))
    throw new Error(err.details || err.error || 'Optimization failed')
  }
  return res.json()
}

export async function fetchMetrics() {
  const res = await fetch(`${API_BASE}/metrics`)
  if (!res.ok) throw new Error('Failed to load metrics')
  return res.json()
}

export async function fetchHealth() {
  const res = await fetch(`${API_BASE}/healthz`)
  if (!res.ok) throw new Error('Backend unhealthy')
  return res.json()
}

// History
export async function listHistory({ query='', mode='', goal='', page=1, limit=10 } = {}) {
  const params = new URLSearchParams({ query, mode, goal, page: String(page), limit: String(limit) })
  const res = await fetch(`${API_BASE}/api/history?${params.toString()}`)
  if (!res.ok) throw new Error('Failed to load history')
  return res.json()
}

export async function deleteHistory(id) {
  const res = await fetch(`${API_BASE}/api/history/${id}`, { method: 'DELETE' })
  if (!res.ok) throw new Error('Failed to delete item')
  return res.json()
}

export async function clearHistory() {
  const res = await fetch(`${API_BASE}/api/history`, { method: 'DELETE' })
  if (!res.ok) throw new Error('Failed to clear history')
  return res.json()
}

export async function exportHistory(scope='all') {
  const res = await fetch(`${API_BASE}/api/export?scope=${encodeURIComponent(scope)}`)
  if (!res.ok) throw new Error('Export failed')
  return res.json()
}

export async function exportHistoryCsv(scope='all') {
  const res = await fetch(`${API_BASE}/api/export?scope=${encodeURIComponent(scope)}&format=csv`)
  if (!res.ok) throw new Error('CSV export failed')
  const blob = await res.blob()
  return blob
}

// Favorites
export async function toggleFavorite(id, fav=true) {
  const method = fav ? 'POST' : 'DELETE'
  const url = fav ? `${API_BASE}/api/favorites/${id}` : `${API_BASE}/api/favorites/${id}`
  const res = await fetch(url, { method })
  if (!res.ok) throw new Error('Failed to update favorite')
  return res.json()
}

// Settings
export async function getSettings() {
  const res = await fetch(`${API_BASE}/api/settings`)
  if (!res.ok) throw new Error('Failed to load settings')
  return res.json()
}

export async function saveSettings(payload) {
  const res = await fetch(`${API_BASE}/api/settings`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload || {})
  })
  if (!res.ok) throw new Error('Failed to save settings')
  return res.json()
}

// Stats
export async function getHistoryStats() {
  const res = await fetch(`${API_BASE}/api/history/stats`)
  if (!res.ok) throw new Error('Failed to load stats')
  return res.json()
}

export async function getDashboardOverview() {
  const res = await fetch(`${API_BASE}/api/dashboard/overview`)
  if (!res.ok) throw new Error('Failed to load overview')
  return res.json()
}

// Feedback
export async function submitFeedback({ optimization_id, rating=null, accepted=null, comment='' }) {
  const res = await fetch(`${API_BASE}/api/feedback`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ optimization_id, rating, accepted, comment })
  })
  if (!res.ok) {
    const err = await res.json().catch(()=>({ error:'Request failed' }))
    throw new Error(err.details || err.error || 'Failed to submit feedback')
  }
  return res.json()
}


