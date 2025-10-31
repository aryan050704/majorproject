const API = 'http://localhost:3000'

async function optimize() {
  const prompt = document.getElementById('prompt').value.trim()
  const mode = document.getElementById('mode').value
  const goal = document.getElementById('goal').value
  const out = document.getElementById('out')
  out.textContent = 'Optimizing...'
  try {
    const res = await fetch(`${API}/api/optimize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt, mode, goal, tones: [] })
    })
    const data = await res.json()
    if (!res.ok) throw new Error(data.details || data.error || 'Request failed')
    out.textContent = data?.chosen?.prompt || JSON.stringify(data, null, 2)
  } catch (e) {
    out.textContent = 'Error: ' + e.message
  }
}

async function analyze() {
  const prompt = document.getElementById('prompt').value.trim()
  const out = document.getElementById('analysis')
  out.textContent = 'Analyzing...'
  try {
    const res = await fetch(`${API}/api/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt })
    })
    const data = await res.json()
    if (!res.ok) throw new Error(data.details || data.error || 'Request failed')
    out.textContent = JSON.stringify(data.metrics, null, 2)
  } catch (e) {
    out.textContent = 'Error: ' + e.message
  }
}

document.getElementById('opt').addEventListener('click', optimize)

document.getElementById('analyze').addEventListener('click', analyze)
