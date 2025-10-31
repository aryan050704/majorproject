import { useEffect, useState } from 'react'
import { getSettings, saveSettings } from '../lib/api'

export default function SettingsPage() {
  const [form, setForm] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    (async () => {
      try { setForm(await getSettings()) } catch (e) { setError(e.message) }
    })()
  }, [])

  async function onSave(partial) {
    const next = { ...(form||{}), ...(partial||{}) }
    setForm(next)
    setSaving(true)
    setError('')
    try { await saveSettings(next) } catch (e) { setError(e.message) } finally { setSaving(false) }
  }

  if (!form) return <div className="card">Loading settings… {error && <span style={{color:'#e74c3c'}}>{error}</span>}</div>

  return (
    <div className="grid" style={{ gridTemplateColumns:'260px 1fr' }}>
      <div></div>
      <div className="list">
        <h2 className="section-title">Settings</h2>
        {error && <div className="card" style={{ background:'#1b223f', borderColor:'rgba(231,76,60,0.4)' }}>{error}</div>}
        <div className="grid" style={{ gridTemplateColumns:'repeat(12, 1fr)' }}>
          <div className="card" style={{ gridColumn:'span 6' }}>
            <h3>Optimization Preferences</h3>
            <div className="list">
              <div>
                <label>Default Mode</label>
                <select value={form.defaultMode||''} onChange={e=>onSave({ defaultMode: e.target.value })}>
                  <option>Quality</option>
                  <option>Fast</option>
                </select>
              </div>
              <div>
                <label>Default Goal</label>
                <select value={form.defaultGoal||''} onChange={e=>onSave({ defaultGoal: e.target.value })}>
                  <option>Professional</option>
                  <option>Concise</option>
                  <option>Creative</option>
                  <option>Business tone</option>
                </select>
              </div>
              <div className="row">
                <label><input type="checkbox" checked={!!form.autosaveEnabled} onChange={e=>onSave({ autosaveEnabled: e.target.checked })}/> Auto-save to history</label>
              </div>
              <div className="row">
                <label><input type="checkbox" checked={!!form.showWordCount} onChange={e=>onSave({ showWordCount: e.target.checked })}/> Show word count</label>
              </div>
            </div>
          </div>
          <div className="card" style={{ gridColumn:'span 6' }}>
            <h3>Appearance</h3>
            <div className="list">
              <div>
                <label>Theme</label>
                <select value={form.appearance?.theme||'light'} onChange={e=>onSave({ appearance:{ ...(form.appearance||{}), theme:e.target.value } })}>
                  <option>light</option>
                  <option>dark</option>
                </select>
              </div>
              <div>
                <label>Density</label>
                <select value={form.appearance?.density||'comfortable'} onChange={e=>onSave({ appearance:{ ...(form.appearance||{}), density:e.target.value } })}>
                  <option>comfortable</option>
                  <option>compact</option>
                </select>
              </div>
            </div>
          </div>
        </div>
        <div className="row" style={{ justifyContent:'flex-end' }}>
          <button className="btn" disabled={saving}>{saving ? 'Saving…' : 'Saved'}</button>
        </div>
      </div>
    </div>
  )
}
