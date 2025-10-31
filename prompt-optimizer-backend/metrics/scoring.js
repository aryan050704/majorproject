const { countTokens, jaccard } = require('../utils')

function readabilityScore(text) {
  const words = (text.match(/\b[\w']+\b/g) || []).length
  const sentences = (text.match(/[.!?]+/g) || []).length || 1
  const avg = words / sentences
  const score = Math.max(0, Math.min(1, 1 - Math.min(1, Math.abs(avg - 20) / 20)))
  return score
}

function scoreCandidate(original, candidate, weights = { brevity:0.5, semantic:0.4, readability:0.1 }) {
  const origT = countTokens(original)
  const candT = countTokens(candidate)
  const brevity = Math.max(0, (origT - candT) / Math.max(1, origT))
  const semantic = jaccard(original, candidate)
  const readability = readabilityScore(candidate)
  const score = (weights.brevity * brevity) + (weights.semantic * semantic) + (weights.readability * readability)
  return { brevity, semantic, readability, score, origT, candT }
}

module.exports = { scoreCandidate }
