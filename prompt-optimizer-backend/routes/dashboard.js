const express = require('express')
const { getDb } = require('../db/connection')

const router = express.Router()

router.get('/overview', (req, res) => {
  try {
    const db = getDb()
    const totals = db.prepare('SELECT COUNT(*) as cnt FROM optimizations').get().cnt
    const savedAvg = db.prepare('SELECT AVG(tokens_saved_pct) as avg FROM optimizations').get().avg || 0
    const priceIn = Number(process.env.PRICE_INPUT_PER_1K || 0.15) // $ per 1K input tokens
    const priceOut = Number(process.env.PRICE_OUTPUT_PER_1K || 0.60) // $ per 1K output tokens
    // Approximate original as input cost and optimized as input cost after
    const rows = db.prepare('SELECT original_tokens, optimized_tokens FROM optimizations').all()
    const costOriginal = rows.reduce((acc, r) => acc + ((r.original_tokens || 0) / 1000) * priceIn, 0)
    const costOptimized = rows.reduce((acc, r) => acc + ((r.optimized_tokens || 0) / 1000) * priceIn, 0)
    const costSaved = Number((costOriginal - costOptimized).toFixed(4))
    const today = new Date().toISOString().slice(0,10)
    const todayCount = db.prepare("SELECT COUNT(*) as cnt FROM optimizations WHERE substr(created_at,1,10) = ?").get(today).cnt

    const recent = db.prepare('SELECT id, created_at, mode, goal, chosen_source, optimized_tokens, original_tokens, tokens_saved_pct FROM optimizations ORDER BY id DESC LIMIT 10').all()

    res.json({
      totals: { optimizations: totals, today: todayCount },
      averages: { tokens_saved_pct: Number(savedAvg.toFixed(2)) },
      cost: { saved_estimate: costSaved, currency: 'USD', assumptions: { price_input_per_1k: priceIn, price_output_per_1k: priceOut } },
      recent
    })
  } catch (err) {
    res.status(500).json({ error: 'Internal Server Error', details: err.message })
  }
})

module.exports = router
