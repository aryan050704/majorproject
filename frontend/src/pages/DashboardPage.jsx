import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { fetchMetrics, fetchHealth, getDashboardOverview, optimizePrompt } from '../lib/api.js'

function StatCard({ title, value, subtitle, color }) {
  return (
    <div className="card">
      <h3>{title}</h3>
      <div className="metric" style={{ color }}>{value}</div>
      {subtitle && <div style={{ color:'#8aa1c0', marginTop:6 }}>{subtitle}</div>}
    </div>
  )
}

export default function DashboardPage() {
  const navigate = useNavigate()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [overview, setOverview] = useState(null)
  const [quickPrompt, setQuickPrompt] = useState('')
  const [quickOut, setQuickOut] = useState('')
  const [quickLoading, setQuickLoading] = useState(false)

  async function load() {
    setError('')
    try {
      const [m, h, o] = await Promise.all([fetchMetrics(), fetchHealth(), getDashboardOverview().catch(()=>null)])
      setData({ ...m, health: h })
      setOverview(o)
    } catch (e) {
      setError(e.message)
      // Route fallback: if dashboard fails to load, redirect user to Optimize
      try { navigate('/optimize', { replace: true }) } catch {}
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
    const id = setInterval(load, 5000)
    return () => clearInterval(id)
  }, [])

  const avgTokensSavedPct = useMemo(() => {
    if (!data || !data.total_requests) return 0
    return Number(((data.tokens_saved || 0) / data.total_requests).toFixed(2))
  }, [data])

  return (
    <div className="grid" style={{ gridTemplateColumns: 'repeat(12, 1fr)' }}>
      <div className="card" style={{ gridColumn:'span 12' }}>
        <h2 className="section-title">System Metrics</h2>
        {loading && <div>Loading…</div>}
        {error && <div className="card" style={{ background:'#1b223f', borderColor:'rgba(231,76,60,0.4)' }}>{error}</div>}
        {data && (
          <div className="grid" style={{ gridTemplateColumns: 'repeat(12, 1fr)', marginTop: 8 }}>
            <div style={{ gridColumn:'span 3' }}><StatCard title="Total Requests" value={data.total_requests} color="#5b8cff" /></div>
            <div style={{ gridColumn:'span 3' }}><StatCard title="Total Errors" value={data.total_errors} color="#e74c3c" subtitle={`Error rate ${data.error_rate}%`} /></div>
            <div style={{ gridColumn:'span 3' }}><StatCard title="LLM Calls" value={data.llm_calls} color="#9b59b6" /></div>
            <div style={{ gridColumn:'span 3' }}><StatCard title="Avg Latency" value={`${data.avg_time_ms} ms`} color="#2ecc71" /></div>
            <div style={{ gridColumn:'span 3' }}><StatCard title="Cumulative Saved %" value={`${(data.tokens_saved||0).toFixed ? data.tokens_saved.toFixed(2) : data.tokens_saved}%`} color="#f1c40f" subtitle="Sum of per-request saved %" /></div>
            <div style={{ gridColumn:'span 3' }}><StatCard title="Avg Saved %" value={`${avgTokensSavedPct}%`} color="#f39c12" subtitle="Cumulative % / requests" /></div>
            <div style={{ gridColumn:'span 6' }} className="card">
              <h3>Uptime</h3>
              <div className="metric">{Math.max(0, Math.floor((data.uptime_seconds||0)))}s</div>
              <div style={{ color:'#8aa1c0' }}>Last updated: {data.last_updated}</div>
            </div>
            <div style={{ gridColumn:'span 6' }} className="card">
              <h3>Health</h3>
              {data.health ? (
                <div>
                  <div className="metric" style={{ color:'#2ecc71' }}>OK</div>
                  <div style={{ color:'#8aa1c0' }}>uptime: {Math.floor(data.health.uptime)}s</div>
                </div>
              ) : (
                <div className="metric" style={{ color:'#e67e22' }}>Unknown</div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* KPI cards from overview */}
      {overview && (
        <div className="card" style={{ gridColumn:'span 12' }}>
          <h2 className="section-title">Usage Overview</h2>
          <div className="grid" style={{ gridTemplateColumns:'repeat(12, 1fr)' }}>
            <div style={{ gridColumn:'span 3' }}><StatCard title="Total items" value={overview.totals.optimizations} color="#5b8cff" /></div>
            <div style={{ gridColumn:'span 3' }}><StatCard title="Today" value={overview.totals.today} color="#5b8cff" /></div>
            <div style={{ gridColumn:'span 3' }}><StatCard title="Avg Saved %" value={`${overview.averages.tokens_saved_pct}%`} color="#f39c12" /></div>
            <div style={{ gridColumn:'span 3' }}><StatCard title="Cost Saved" value={`₹${overview.cost.saved_estimate}`} color="#2ecc71" /></div>
          </div>
        </div>
      )}

      {/* Quick Optimize widget */}
      <div className="card" style={{ gridColumn:'span 6' }}>
        <h3>Quick Optimize</h3>
        <textarea rows={4} placeholder="Paste text to optimize..." value={quickPrompt} onChange={e=>setQuickPrompt(e.target.value)} />
        <div className="row" style={{ marginTop:8 }}>
          <button className="btn" disabled={quickLoading || !quickPrompt.trim()} onClick={async()=>{
            setQuickLoading(true)
            try { const r = await optimizePrompt({ prompt: quickPrompt, mode:'Fast', goal:'Concise' }); setQuickOut(r?.chosen?.prompt||''); }
            catch(e){ setQuickOut('Error: '+e.message) }
            finally{ setQuickLoading(false) }
          }}>{quickLoading ? 'Optimizing…':'Optimize'}</button>
        </div>
        {quickOut && <pre className="code" style={{ marginTop:8 }}>{quickOut}</pre>}
      </div>

      {/* Recent list */}
      {overview && (
        <div className="card" style={{ gridColumn:'span 6' }}>
          <h3>Recent Items</h3>
          <div className="list">
            {overview.recent.map((r)=> (
              <div key={r.id} className="row" style={{ justifyContent:'space-between' }}>
                <div style={{ color:'#8aa1c0' }}>{new Date(r.created_at).toLocaleString()} · {r.mode}/{r.goal}</div>
                <div>{r.tokens_saved_pct?.toFixed ? r.tokens_saved_pct.toFixed(2) : r.tokens_saved_pct}%</div>
              </div>
            ))}
            {!overview.recent.length && <div className="muted">No data</div>}
          </div>
        </div>
      )}
    </div>
  )
}


