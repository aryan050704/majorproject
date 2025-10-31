import { useEffect, useState } from 'react'
import { listHistory, toggleFavorite } from '../lib/api'
import CopyButton from '../components/CopyButton'

export default function FavoritesPage() {
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function load() {
    setLoading(true)
    setError('')
    try {
      const res = await listHistory({})
      setItems((res.items || []).filter(x => x.favorite))
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  async function onFav(id) {
    await toggleFavorite(id, false)
    load()
  }

  return (
    <div className="grid" style={{ gridTemplateColumns:'260px 1fr' }}>
      <div></div>
      <div className="list">
        <h2 className="section-title">Favorites</h2>
        {error && <div className="card" style={{ background:'#1b223f', borderColor:'rgba(231,76,60,0.4)' }}>{error}</div>}
        <div className="list">
          {items.map(it => (
            <div key={it.id} className="card" style={{ background:'#0f1834' }}>
              <div className="row" style={{ justifyContent:'space-between' }}>
                <div>
                  <div><strong>{it.title || 'Untitled'}</strong></div>
                  <div style={{ color:'var(--muted)', fontSize:12 }}>{new Date(it.createdAt).toLocaleString()} · {it.mode} · {it.goal}</div>
                </div>
                <div className="row">
                  <button className="btn secondary" onClick={()=>onFav(it.id)}>Unfavorite</button>
                  <CopyButton text={it.chosen?.text || ''}>Copy</CopyButton>
                </div>
              </div>
              <div className="code" style={{ marginTop:8 }}>{it.chosen?.text || ''}</div>
            </div>
          ))}
          {!items.length && !loading && <div className="muted">No favorites yet</div>}
        </div>
      </div>
    </div>
  )
}
