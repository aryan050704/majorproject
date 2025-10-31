import { useEffect, useMemo, useState } from 'react'
import { getDashboardOverview, listHistory } from '../lib/api'

export default function EvaluationPage() {
  const [overview, setOverview] = useState(null)
  const [recent, setRecent] = useState([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    async function load() {
      setError('')
      try {
        const [ov, hist] = await Promise.all([
          getDashboardOverview().catch(()=>null),
          listHistory({ page:1, limit: 25 }).catch(()=>({ items:[], total:0 }))
        ])
        setOverview(ov)
        setRecent(hist.items || [])
      } catch (e) {
        setError(e.message)
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [])

  const stats = useMemo(() => {
    const items = recent || []
    const safe = (v) => (typeof v === 'number' && isFinite(v) ? v : 0)

    let n = 0
    let sumSavedPct = 0
    let sumCosine = 0
    let accepts = 0
    let rated = 0

    for (const it of items) {
      const m = it.metrics || {}
      if (m.tokens_saved_pct != null) { sumSavedPct += Number(m.tokens_saved_pct) || 0; n++ }
      if (m.cosine != null) { sumCosine += Number(m.cosine) || 0 }
      if (it.feedback?.accepted === true) accepts++
      if (typeof it.feedback?.rating === 'number') rated++
    }

    const avgSavedPct = n ? (sumSavedPct / n) : 0
    const avgCosine = items.length ? (sumCosine / items.length) : 0
    const acceptanceRate = items.length ? (accepts / items.length * 100) : 0

    const costSaved = safe(overview?.totals?.cost_saved_usd)

    return { avgSavedPct: Number(avgSavedPct.toFixed(2)), avgCosine: Number(avgCosine.toFixed(3)), acceptanceRate: Number(acceptanceRate.toFixed(1)), costSaved }
  }, [recent, overview])

  return (
    <div className="grid" style={{ gridTemplateColumns:'repeat(12, 1fr)' }}>
      <div className="card" style={{ gridColumn:'span 12' }}>
        <h2 className="section-title">Evaluation</h2>
        {error && <div className="card" style={{ background:'#1b223f', borderColor:'rgba(231,76,60,0.4)' }}>{error}</div>}
        {loading && <div className="muted">Loading…</div>}
      </div>

      <div className="card" style={{ gridColumn:'span 3' }}>
        <h3>Avg Tokens Saved %</h3>
        <div className="metric">{stats.avgSavedPct}</div>
      </div>
      <div className="card" style={{ gridColumn:'span 3' }}>
        <h3>Avg Cosine Similarity</h3>
        <div className="metric">{stats.avgCosine || '-'}</div>
      </div>
      <div className="card" style={{ gridColumn:'span 3' }}>
        <h3>Acceptance Rate %</h3>
        <div className="metric">{stats.acceptanceRate}</div>
      </div>
      <div className="card" style={{ gridColumn:'span 3' }}>
        <h3>Total Cost Saved (USD)</h3>
        <div className="metric">{stats.costSaved ?? '-'}</div>
      </div>

      <div className="card" style={{ gridColumn:'span 12' }}>
        <h3>Recent Evaluations</h3>
        <div className="list">
          {recent.length === 0 && <div className="muted">No recent items.</div>}
          {recent.map((it, i) => {
            const m = it.metrics || {}
            const saved = m.tokens_saved_pct != null ? m.tokens_saved_pct : '-'
            const cos = m.cosine != null ? m.cosine : (it.semantic_score ?? '-')
            const acc = it.feedback?.accepted === true ? 'Accepted' : it.feedback?.accepted === false ? 'Rejected' : '-'
            return (
              <div key={it.id || i} className="row" style={{ justifyContent:'space-between', borderBottom:'1px solid rgba(255,255,255,0.06)', padding:'8px 0' }}>
                <div style={{ maxWidth:'48%', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }} title={it.original?.prompt || it.original || ''}>
                  <span className="pill">{it.mode || 'Mode'}</span> <span className="pill">{it.goal || 'Goal'}</span> <span className="pill">{it.domain || 'Domain'}</span>
                </div>
                <div className="row">
                  <span className="pill">saved %: {saved}</span>
                  <span className="pill">cos: {cos}</span>
                  <span className="pill">{acc}</span>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
