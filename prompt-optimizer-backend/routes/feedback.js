const express = require('express')
const { getDb } = require('../db/connection')

const router = express.Router()

router.post('/', (req, res) => {
  const { optimization_id, rating = null, accepted = null, comment = '' } = req.body || {}
  if (!optimization_id) return res.status(400).json({ error: 'optimization_id required' })
  try {
    const db = getDb()
    const createdAt = new Date().toISOString()
    const info = db.prepare('INSERT INTO feedback (optimization_id, user_id, rating, accepted, comment, created_at) VALUES (?,?,?,?,?,?)')
      .run(optimization_id, req.user?.id || null, rating, accepted ? 1 : 0, comment || '', createdAt)
    res.json({ id: info.lastInsertRowid, optimization_id, rating, accepted: !!accepted, comment, created_at: createdAt })
  } catch (err) {
    res.status(500).json({ error: 'Internal Server Error', details: err.message })
  }
})

module.exports = router
