import { useMemo, useState } from 'react'
import { optimizePrompt, toggleFavorite, submitFeedback } from '../lib/api.js'
import CopyButton from '../components/CopyButton.jsx'

export default function OptimizePage() {
  const [prompt, setPrompt] = useState('')
  const [profile, setProfile] = useState('neutral')
  const [mode, setMode] = useState('Quality')
  const [goal, setGoal] = useState('Professional')
  const [tones, setTones] = useState([])
  const [domain, setDomain] = useState('general')
  const [format, setFormat] = useState('plain') // plain | bullets | steps | keyvalue
  const [maxSentences, setMaxSentences] = useState(0)
  const [protectTerms, setProtectTerms] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [actionMsg, setActionMsg] = useState('')
  const [result, setResult] = useState(null)
  const [savedId, setSavedId] = useState(null)
  const [rating, setRating] = useState(0)
  const tokensEfficiency = useMemo(() => {
    if (!result) return 0
    const v = Number(result.metrics.tokens_saved_pct)
    return isNaN(v) ? 0 : v
  }, [result])

  function renderDiff(a, b) {
    const aa = (a||'').split(/\s+/)
    const bb = (b||'').split(/\s+/)
    const out = []
    let i=0, j=0
    while (i<aa.length || j<bb.length) {
      if (i<aa.length && j<bb.length && aa[i] === bb[j]) { out.push(aa[i]+' '); i++; j++; continue }
      if (j<bb.length && !aa.slice(i, i+5).includes(bb[j])) { out.push(<span key={`add-${i}-${j}`} style={{ background:'rgba(46,204,113,0.15)' }}>{bb[j]+' '}</span>); j++; continue }
      if (i<aa.length) { out.push(<span key={`del-${i}-${j}`} style={{ background:'rgba(231,76,60,0.15)', textDecoration:'line-through' }}>{aa[i]+' '}</span>); i++; continue }
    }
    return <div style={{ whiteSpace:'pre-wrap' }}>{out}</div>
  }

  async function onSubmit(e) {
    e.preventDefault()
    setLoading(true)
    setError('')
    setResult(null)
    try {
      const data = await optimizePrompt({
        prompt,
        profile,
        mode,
        goal,
        tones,
        domain: domain === 'general' ? undefined : domain,
        format,
        max_sentences: Number(maxSentences)||0,
        protect_terms: protectTerms.split(',').map(s=>s.trim()).filter(Boolean)
      })
      setResult(data)
      setSavedId(data.saved_id || null)
      setActionMsg('')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  function toggleTone(t) {
    setTones(prev => prev.includes(t) ? prev.filter(x=>x!==t) : [...prev, t])
  }

  async function onFavorite() {
    if (!savedId) return
    try { await toggleFavorite(savedId, true); setActionMsg('Added to Favorites') } catch (e) { setError(e.message) }
  }

  async function onAccept() {
    if (!savedId) return
    try { await submitFeedback({ optimization_id: savedId, accepted: true, rating }); setActionMsg('Feedback submitted: Accepted') } catch (e) { setError(e.message) }
  }

  async function onReject() {
    if (!savedId) return
    try { await submitFeedback({ optimization_id: savedId, accepted: false, rating }); setActionMsg('Feedback submitted: Rejected') } catch (e) { setError(e.message) }
  }

  return (
    <div className="grid" style={{ gridTemplateColumns: 'repeat(12, 1fr)' }}>
      <div className="card" style={{ gridColumn: 'span 6' }}>
        <h2 className="section-title">Optimize Prompt</h2>
        <form onSubmit={onSubmit} className="list">
          <div>
            <label>Prompt</label>
            <textarea rows={10} placeholder="Enter your prompt..." value={prompt} onChange={e => setPrompt(e.target.value)} />
          </div>
          <div className="row">
            <div style={{ flex: 1 }}>
              <label>Profile</label>
              <select value={profile} onChange={e => setProfile(e.target.value)}>
                <option value="neutral">neutral</option>
                <option value="concise">concise</option>
                <option value="formal">formal</option>
                <option value="creative">creative</option>
              </select>
            </div>
            <div style={{ flex: 1 }}>
              <label>Mode</label>
              <select value={mode} onChange={e=>setMode(e.target.value)}>
                <option>Quality</option>
                <option>Fast</option>
              </select>
            </div>
            <div style={{ flex: 1 }}>
              <label>Goal</label>
              <select value={goal} onChange={e=>setGoal(e.target.value)}>
                <option>Professional</option>
                <option>Concise</option>
                <option>Creative</option>
                <option>Business tone</option>
              </select>
            </div>
            <div style={{ flex: 1 }}>
              <label>Domain</label>
              <select value={domain} onChange={e=>setDomain(e.target.value)}>
                <option value="general">General</option>
                <option value="email">Email</option>
                <option value="support">Support</option>
                <option value="product">Product</option>
              </select>
            </div>
            <div style={{ flex: 1 }}>
              <label>Format</label>
              <select value={format} onChange={e=>setFormat(e.target.value)}>
                <option value="plain">Plain</option>
                <option value="bullets">Bullets</option>
                <option value="steps">Steps</option>
                <option value="keyvalue">Key:Value</option>
              </select>
            </div>
            <div style={{ flex: 1 }}>
              <label>Max Sentences</label>
              <input type="number" min={0} placeholder="0 = no limit" value={maxSentences} onChange={e=>setMaxSentences(e.target.value)} />
            </div>
            <div style={{ flex: 1 }}>
              <label>Protect keywords (comma separated)</label>
              <input type="text" placeholder="e.g., GDPR, SOC2, 2025-12-31" value={protectTerms} onChange={e=>setProtectTerms(e.target.value)} />
            </div>
            <button className="btn" type="submit" disabled={loading || !prompt.trim()}>
              {loading ? 'Optimizing…' : 'Optimize'}
            </button>
          </div>
          <div className="row" style={{ flexWrap:'wrap' }}>
            <label>Tone (optional):</label>
            {['Friendly','Formal','Casual','Urgent','Confident','Empathetic'].map(t => (
              <button key={t} type="button" className="btn secondary" onClick={()=>toggleTone(t)} style={{ opacity: tones.includes(t)?1:0.6 }}>
                {t}
              </button>
            ))}
          </div>
          {error && <div className="card" style={{ background:'#1b223f', borderColor:'rgba(231,76,60,0.4)' }}>{error}</div>}
          {actionMsg && <div className="card" style={{ background:'#102a18', borderColor:'rgba(46,204,113,0.4)' }}>{actionMsg}</div>}
        </form>
      </div>

      <div className="card" style={{ gridColumn: 'span 6' }}>
        <h2 className="section-title">Result</h2>
        {!result && <div className="muted">Submit a prompt to see results.</div>}
        {result && (
          <div className="list">
            <div className="grid" style={{ gridTemplateColumns: 'repeat(12, 1fr)' }}>
              <div className="card" style={{ gridColumn: 'span 6' }}>
                <h3>Original</h3>
                <div className="row" style={{ justifyContent:'space-between' }}>
                  <div className="metric">{result.original.tokens}</div>
                  <div className="muted">tokens</div>
                </div>
                <div className="row" style={{ gap:8, margin:'8px 0' }}>
                  <CopyButton text={result.original.prompt}>Copy</CopyButton>
                  <a className="btn secondary" download="original.txt" href={`data:text/plain;charset=utf-8,${encodeURIComponent(result.original.prompt)}`}>Download</a>
                </div>
                <div className="code">{result.original.prompt}</div>
              </div>
              <div className="card" style={{ gridColumn: 'span 6' }}>
                <h3>Chosen ({result.chosen.source})</h3>
                <div className="row" style={{ justifyContent:'space-between' }}>
                  <div className="metric">{result.chosen.tokens}</div>
                  <div className="muted">tokens</div>
                </div>
                <div style={{ color:'#8aa1c0' }}>reason: {result.chosen.reason}, semantic: {result.chosen.semantic_score?.toFixed?.(2) ?? result.chosen.semantic_score}</div>
                <div className="row" style={{ gap:8, margin:'8px 0' }}>
                  <CopyButton text={result.chosen.prompt}>Copy</CopyButton>
                  <a className="btn secondary" download="optimized.txt" href={`data:text/plain;charset=utf-8,${encodeURIComponent(result.chosen.prompt)}`}>Download</a>
                </div>
                <div className="code" style={{ marginTop:8 }}>{result.chosen.prompt}</div>
              </div>
            </div>

            <div className="grid" style={{ gridTemplateColumns: 'repeat(12, 1fr)' }}>
              <div className="card" style={{ gridColumn: 'span 4' }}>
                <h3>Tokens Saved %</h3>
                <div className="metric">{tokensEfficiency}%</div>
              </div>
              <div className="card" style={{ gridColumn: 'span 4' }}>
                <h3>Latency (ms)</h3>
                <div className="metric">{result.metrics.time_ms}</div>
              </div>
              <div className="card" style={{ gridColumn: 'span 4' }}>
                <h3>LLM Calls</h3>
                <div className="metric">{result.metrics.llm_calls}</div>
              </div>
              <div className="card" style={{ gridColumn: 'span 4' }}>
                <h3>Efficiency Score</h3>
                <div className="metric">{result.metrics.efficiency_score ?? '-'}</div>
              </div>
              <div className="card" style={{ gridColumn: 'span 4' }}>
                <h3>Cost Saved (USD)</h3>
                <div className="metric">{result.metrics.cost_saved_usd ?? '-'}</div>
              </div>
            </div>

            <div className="card">
              <h3>Candidates</h3>
              <div className="list">
                {result.optimized.map((c, idx) => (
                  <div key={idx} className="card" style={{ background:'#0f1834' }}>
                    <div className="row" style={{ justifyContent:'space-between' }}>
                      <div><strong>{c.source}</strong> — {c.tokens} tokens</div>
                      <div>semantic: {c.semantic_score?.toFixed?.(2) ?? c.semantic_score} {c.latency_ms ? `· ${c.latency_ms} ms` : ''}</div>
                    </div>
                    <div className="code" style={{ marginTop:8 }}>{c.prompt}</div>
                    {c.applied_rules?.length ? (
                      <div style={{ color:'#8aa1c0', marginTop:6 }}>applied rules: {c.applied_rules.join(', ')}</div>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>

            <div className="grid" style={{ gridTemplateColumns: 'repeat(12, 1fr)' }}>
              <div className="card" style={{ gridColumn:'span 6' }}>
                <h3>Actions</h3>
                <div className="row" style={{ gap:8 }}>
                  <CopyButton text={result.chosen.prompt}>Copy</CopyButton>
                  <a className="btn secondary" download="optimized.txt" href={`data:text/plain;charset=utf-8,${encodeURIComponent(result.chosen.prompt)}`}>Export</a>
                  <button className="btn" type="button" onClick={onFavorite} disabled={!savedId}>Add to Favorites</button>
                </div>
                {!savedId && <div style={{ color:'var(--muted)', marginTop:6 }}>Run optimize to enable favorites</div>}
              </div>
              <div className="card" style={{ gridColumn:'span 6' }}>
                <h3>Feedback</h3>
                <div className="row" style={{ gap:8, marginBottom:8 }}>
                  <label>Rating</label>
                  <select value={rating} onChange={e=>setRating(Number(e.target.value))}>
                    <option value={0}>None</option>
                    <option value={1}>1</option>
                    <option value={2}>2</option>
                    <option value={3}>3</option>
                    <option value={4}>4</option>
                    <option value={5}>5</option>
                  </select>
                </div>
                <div className="row" style={{ gap:8 }}>
                  <button className="btn" type="button" onClick={onAccept} disabled={!savedId}>Accept</button>
                  <button className="btn secondary" type="button" onClick={onReject} disabled={!savedId}>Reject</button>
                </div>
                {!savedId && <div style={{ color:'var(--muted)', marginTop:6 }}>Run optimize to submit feedback</div>}
              </div>
            </div>

            <div className="grid" style={{ gridTemplateColumns: 'repeat(12, 1fr)' }}>
              <div className="card" style={{ gridColumn:'span 12' }}>
                <h3>Diff (Original → Optimized)</h3>
                {renderDiff(result.original.prompt, result.chosen.prompt)}
              </div>
            </div>

            <div className="grid" style={{ gridTemplateColumns: 'repeat(12, 1fr)' }}>
              <div className="card" style={{ gridColumn:'span 6' }}>
                <h3>Structured JSON</h3>
                <div className="row" style={{ gap:8, margin:'8px 0' }}>
                  <CopyButton text={JSON.stringify(result.structured.json, null, 2)}>Copy</CopyButton>
                  <a className="btn secondary" download="structured.json" href={`data:application/json,${encodeURIComponent(JSON.stringify(result.structured.json, null, 2))}`}>Download</a>
                </div>
                <pre className="code">{JSON.stringify(result.structured.json, null, 2)}</pre>
              </div>
              <div className="card" style={{ gridColumn:'span 6' }}>
                <h3>Structured XML</h3>
                <CopyButton text={result.structured.xml}>Copy</CopyButton>
                <pre className="code" style={{ marginTop:8 }}>{result.structured.xml}</pre>
              </div>
            </div>

            <div className="card">
              <h3>Provenance</h3>
              <div style={{ color:'#8aa1c0' }}>sources used: {result.provenance.sources_used.join(', ')}</div>
              <div className="grid" style={{ gridTemplateColumns:'repeat(12, 1fr)', marginTop:8 }}>
                {Object.entries(result.provenance.rule_trace || {}).map(([k, v]) => (
                  <div key={k} className="card" style={{ gridColumn:'span 4', background:'#0f1834' }}>
                    <div><strong>{k}</strong></div>
                    <div style={{ color: v==='success' ? '#2ecc71' : '#e67e22' }}>{typeof v === 'string' ? v : JSON.stringify(v)}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}


