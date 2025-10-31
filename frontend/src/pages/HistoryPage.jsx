import { useEffect, useState } from 'react'
import { listHistory, deleteHistory, clearHistory, exportHistory, exportHistoryCsv, toggleFavorite } from '../lib/api'
import CopyButton from '../components/CopyButton'

export default function HistoryPage() {
  const [items, setItems] = useState([])
  const [total, setTotal] = useState(0)
  const [query, setQuery] = useState('')
  const [mode, setMode] = useState('')
  const [goal, setGoal] = useState('')
  const [page, setPage] = useState(1)
  const [limit] = useState(10)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function load(p = page) {
    setLoading(true)
    setError('')
    try {
      const res = await listHistory({ query, mode, goal, page: p, limit })
      setItems(res.items || [])
      setTotal(res.total || 0)
      setPage(res.page || 1)
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load(1) }, [])

  async function onDelete(id) {
    await deleteHistory(id)
    load()
  }

  async function onClear() {
    if (!confirm('Clear all history?')) return
    await clearHistory()
    load(1)
  }

  async function onFav(id, fav) {
    await toggleFavorite(id, fav)
    load(page)
  }

  async function onExport(scope='all') {
    const data = await exportHistory(scope)
    const blob = new Blob([JSON.stringify(data, null, 2)], { type:'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `history-${scope}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  async function onExportCsv(scope='all') {
    const blob = await exportHistoryCsv(scope)
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `history-${scope}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const totalPages = Math.max(1, Math.ceil(total / limit))

  return (
    <div className="grid" style={{ gridTemplateColumns:'260px 1fr' }}>
      <div></div>
      <div className="list">
        <div className="row" style={{ justifyContent:'space-between' }}>
          <h2 className="section-title">History</h2>
          <div className="row">
            <button className="btn secondary" onClick={() => onExport('all')}>Export All</button>
            <button className="btn secondary" onClick={() => onExportCsv('all')}>Export CSV</button>
            <button className="btn secondary" onClick={onClear}>Clear History</button>
          </div>
        </div>
        <div className="row">
          <input placeholder="Search history..." value={query} onChange={e=>setQuery(e.target.value)} />
          <select value={mode} onChange={e=>setMode(e.target.value)}>
            <option value="">All modes</option>
            <option>Quality</option>
            <option>Fast</option>
          </select>
          <select value={goal} onChange={e=>setGoal(e.target.value)}>
            <option value="">All goals</option>
            <option>Professional</option>
            <option>Concise</option>
            <option>Creative</option>
            <option>Business tone</option>
          </select>
          <button className="btn" onClick={()=>load(1)}>Search</button>
        </div>
        {error && <div className="card" style={{ background:'#1b223f', borderColor:'rgba(231,76,60,0.4)' }}>{error}</div>}
        <div className="card">
          <div style={{ fontSize:12, color:'var(--muted)', marginBottom:8 }}>{total} items</div>
          <div className="list">
            {items.map(it => (
              <div key={it.id} className="card" style={{ background:'#0f1834' }}>
                <div className="row" style={{ justifyContent:'space-between' }}>
                  <div>
                    <div><strong>{it.title || 'Untitled'}</strong></div>
                    <div style={{ color:'var(--muted)', fontSize:12 }}>{new Date(it.createdAt).toLocaleString()} · {it.mode} · {it.goal}</div>
                  </div>
                  <div className="row">
                    <button className="btn secondary" onClick={()=>onFav(it.id, !it.favorite)}>{it.favorite ? 'Unfavorite' : 'Favorite'}</button>
                    <CopyButton text={it.chosen?.text || ''}>Copy</CopyButton>
                    <button className="btn secondary" onClick={()=>onDelete(it.id)}>Delete</button>
                  </div>
                </div>
                <div className="row" style={{ gap:16, marginTop:8 }}>
                  <div className="metric">{it.original?.tokens ?? 0}</div>
                  <div className="muted">→</div>
                  <div className="metric">{it.chosen?.tokens ?? 0}</div>
                  <div style={{ color:'var(--muted)' }}>saved {it.metrics?.tokens_saved_pct}% · {it.chosen?.source}</div>
                </div>
                <div className="code" style={{ marginTop:8 }}>{it.chosen?.text || ''}</div>
              </div>
            ))}
            {!items.length && <div className="muted">No results</div>}
          </div>
          <div className="row" style={{ justifyContent:'space-between', marginTop:12 }}>
            <button className="btn secondary" disabled={page<=1} onClick={()=>load(page-1)}>Prev</button>
            <div style={{ color:'var(--muted)' }}>Page {page} / {totalPages}</div>
            <button className="btn secondary" disabled={page>=totalPages} onClick={()=>load(page+1)}>Next</button>
          </div>
        </div>
      </div>
    </div>
  )
}
