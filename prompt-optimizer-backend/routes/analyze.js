const express = require('express')
const { getDb } = require('../db/connection')
const { countTokens, jaccard } = require('../utils')

const router = express.Router()

function redundancyRatio(text) {
  if (!text?.trim()) return 0
  const words = text.toLowerCase().match(/\b[\w']+\b/g) || []
  if (words.length === 0) return 0
  const uniq = new Set(words)
  return 1 - (uniq.size / words.length)
}

function readabilityScore(text) {
  const words = (text.match(/\b[\w']+\b/g) || []).length
  const sentences = (text.match(/[.!?]+/g) || []).length || 1
  const avg = words / sentences
  const score = Math.max(0, Math.min(100, 100 - Math.abs(avg - 20) * 5))
  return Number(score.toFixed(2))
}

router.post('/', async (req, res) => {
  const { prompt = '', candidate = '' } = req.body || {}
  try {
    const originalTokens = countTokens(prompt)
    const candidateTokens = countTokens(candidate)
    const redundancy = redundancyRatio(prompt)
    const readability = readabilityScore(prompt)
    const semantic = jaccard(prompt, candidate || prompt)

    const features = {
      originalTokens,
      candidateTokens,
      redundancy,
      readability,
      semantic
    }
    // Simple efficiency score baseline
    const tokensSaved = Math.max(0, (originalTokens - candidateTokens) / Math.max(1, originalTokens))
    const efficiencyScore = Math.round(100 * (0.5 * tokensSaved + 0.3 * semantic + 0.2 * (1 - redundancy)))

    res.json({
      features,
      metrics: {
        tokens_saved_pct: Number((tokensSaved * 100).toFixed(2)),
        semantic_similarity_pct: Number((semantic * 100).toFixed(2)),
        efficiency_score: efficiencyScore
      }
    })
  } catch (err) {
    res.status(500).json({ error: 'Internal Server Error', details: err.message })
  }
})

module.exports = router
