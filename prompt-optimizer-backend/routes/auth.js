const express = require('express')
const bcrypt = require('bcryptjs')
const jwt = require('jsonwebtoken')
const { getDb } = require('../db/connection')

const router = express.Router()

router.post('/signup', (req, res) => {
  const { email, password, role } = req.body || {}
  if (!email || !password) return res.status(400).json({ error: 'email and password required' })
  const db = getDb()
  const exists = db.prepare('SELECT id FROM users WHERE email = ?').get(email)
  if (exists) return res.status(409).json({ error: 'email exists' })
  const hash = bcrypt.hashSync(password, 10)
  const createdAt = new Date().toISOString()
  const info = db.prepare('INSERT INTO users (email, password_hash, role, created_at) VALUES (?,?,?,?)').run(email, hash, role || 'user', createdAt)
  const id = info.lastInsertRowid
  const token = jwt.sign({ id, role: role || 'user' }, process.env.JWT_SECRET || 'dev_secret', { expiresIn: '7d' })
  return res.json({ id, email, role: role || 'user', token })
})

router.post('/login', (req, res) => {
  const { email, password } = req.body || {}
  if (!email || !password) return res.status(400).json({ error: 'email and password required' })
  const db = getDb()
  const row = db.prepare('SELECT id, password_hash, role FROM users WHERE email = ?').get(email)
  if (!row) return res.status(401).json({ error: 'invalid credentials' })
  if (!bcrypt.compareSync(password, row.password_hash)) return res.status(401).json({ error: 'invalid credentials' })
  const token = jwt.sign({ id: row.id, role: row.role }, process.env.JWT_SECRET || 'dev_secret', { expiresIn: '7d' })
  return res.json({ id: row.id, email, role: row.role, token })
})

module.exports = router
