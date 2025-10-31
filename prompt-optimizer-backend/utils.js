 // utils.js

/**
 * Utility functions for Prompt Optimizer
 * - Token counting
 * - Jaccard similarity
 * - JSON/XML converters
 */

const xml = require("xml-js");

/** 🔹 Estimate token count (simple heuristic) */
function countTokens(text = "") {
  if (!text) return 0;
  // Approximate: 1 token ≈ 0.75 words
  const words = text.trim().split(/\s+/);
  return Math.ceil(words.length / 0.75);
}

/** 🔹 Compute Jaccard similarity between two strings */
function jaccard(a, b) {
  const setA = new Set(a.toLowerCase().split(/\s+/));
  const setB = new Set(b.toLowerCase().split(/\s+/));
  const intersection = new Set([...setA].filter(x => setB.has(x)));
  const union = new Set([...setA, ...setB]);
  const score = union.size === 0 ? 0 : intersection.size / union.size;
  return parseFloat(score.toFixed(3));
}

/** 🔹 Convert plain text to JSON-like structure */
function toJSONStructure(prompt) {
  return {
    type: "prompt",
    content: prompt,
    length: prompt.length,
    timestamp: new Date().toISOString(),
  };
}

/** 🔹 Convert plain text to XML string */
function toXMLStructure(prompt) {
  const obj = {
    prompt: {
      _attributes: { length: prompt.length },
      _text: prompt,
    },
  };
  return xml.js2xml(obj, { compact: true, spaces: 2 });
}

/** 🔹 Generate simple fingerprint (optional) */
function seededFingerprint(text) {
  let hash = 0;
  for (let i = 0; i < text.length; i++) {
    hash = (hash << 5) - hash + text.charCodeAt(i);
    hash |= 0;
  }
  return `fp_${Math.abs(hash)}`;
}

/** 🔹 Semantic validation with Jaccard and optional cosine similarity */
async function validateSemantic(original, candidate) {
  const jaccardScore = jaccard(original, candidate);
  const jacThreshold = parseFloat(process.env.SEMANTIC_THRESHOLD) || 0.7;
  const embThreshold = parseFloat(process.env.EMBEDDING_THRESHOLD) || jacThreshold;

  let cosineScore = 0;
  let passed = jaccardScore >= jacThreshold;

  // Optional Python microservice hook for cosine similarity
  if (process.env.USE_PY_EMBEDDINGS === 'true') {
    try {
      const axios = require('axios');
      const response = await axios.post(process.env.PY_EMBEDDINGS_URL || 'http://localhost:8001/embeddings', {
        texts: [original, candidate]
      }, { timeout: 5000 });

      if (response.data && response.data.similarity) {
        cosineScore = response.data.similarity;
        passed = cosineScore >= embThreshold;
      }
    } catch (error) {
      console.warn('[SEMANTIC] Python embeddings service unavailable, using Jaccard only:', error.message);
    }
  } else if (process.env.USE_HF_EMBEDDINGS === 'true' && process.env.HF_API_KEY) {
    // Hugging Face Inference API for embeddings
    try {
      const axios = require('axios');
      const model = process.env.HF_EMBEDDING_MODEL || 'sentence-transformers/all-MiniLM-L6-v2';
      const url = `https://api-inference.huggingface.co/models/${model}`;
      const headers = { Authorization: `Bearer ${process.env.HF_API_KEY}` };
      // Request embeddings for both texts
      const [e1, e2] = await Promise.all([
        axios.post(url, { inputs: original }, { headers, timeout: 8000 }),
        axios.post(url, { inputs: candidate }, { headers, timeout: 8000 }),
      ]);
      const v1 = Array.isArray(e1.data?.[0]) ? e1.data[0] : e1.data;
      const v2 = Array.isArray(e2.data?.[0]) ? e2.data[0] : e2.data;
      if (Array.isArray(v1) && Array.isArray(v2) && v1.length === v2.length) {
        const dot = v1.reduce((acc, x, i) => acc + x * v2[i], 0);
        const n1 = Math.sqrt(v1.reduce((acc, x) => acc + x * x, 0));
        const n2 = Math.sqrt(v2.reduce((acc, x) => acc + x * x, 0));
        cosineScore = n1 && n2 ? dot / (n1 * n2) : 0;
        passed = cosineScore >= embThreshold;
      }
    } catch (error) {
      console.warn('[SEMANTIC] HF embeddings call failed, using Jaccard only:', error.message);
    }
  }

  return {
    jaccard: jaccardScore,
    cosine: Number(cosineScore.toFixed ? cosineScore.toFixed(3) : cosineScore),
    passed,
    threshold: embThreshold
  };
}

module.exports = {
  countTokens,
  jaccard,
  toJSONStructure,
  toXMLStructure,
  seededFingerprint,
  validateSemantic,
};

