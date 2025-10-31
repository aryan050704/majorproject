// rules/compression.js
// Lightweight prompt compression: remove fillers, shorten phrases, dedupe, normalize lists.

const PHRASES = [
  [/\bplease\b/gi, ''],
  [/\bkindly\b/gi, ''],
  [/\bthank you( in advance)?\b/gi, ''],
  [/\bas soon as possible\b/gi, 'ASAP'],
  [/\bin order to\b/gi, 'to'],
  [/\bdue to the fact that\b/gi, 'because'],
  [/\bi would like to\b/gi, 'I want to'],
  [/\bI am writing to\b/gi, ''],
  [/\bshould you have any questions\b/gi, 'questions?'],
  [/\bat this point in time\b/gi, 'now'],
  [/\bfor the purpose of\b/gi, 'for'],
  [/\bthere is\b/gi, ''],
  [/\bthere are\b/gi, ''],
];

// Domain packs for B2B use-cases
const PACKS = {
  email: [
    [/\bhope you are doing well\b/gi, ''],
    [/\bthis is to inform you that\b/gi, ''],
    [/\bplease find attached\b/gi, 'attached'],
    [/\blooking forward to your response\b/gi, 'awaiting response'],
  ],
  support: [
    [/\bwe apologize for the inconvenience\b/gi, 'sorry for the inconvenience'],
    [/\bour team is working on\b/gi, 'we are working on'],
    [/\bissue has been escalated\b/gi, 'escalated'],
  ],
  product: [
    [/\bcutting-edge\b/gi, 'modern'],
    [/\bstate-of-the-art\b/gi, 'advanced'],
    [/\butilize\b/gi, 'use'],
  ],
};

function normalizeQuotes(text) {
  return text.replace(/[“”]/g, '"').replace(/[‘’]/g, "'");
}

function normalizeWhitespace(text) {
  return text.replace(/[\t ]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
}

function bulletize(text) {
  // Convert long lines into bullets if separated by . or ;
  const lines = text.split(/\n+/);
  const out = [];
  for (const line of lines) {
    const chunks = line.split(/(?<=\.)\s+|;\s+/).map(s=>s.trim()).filter(Boolean);
    if (chunks.length > 2 && chunks.join(' ').length > 100) {
      out.push(...chunks.map(c => `- ${c.replace(/\.$/, '')}`));
    } else {
      out.push(line);
    }
  }
  return out.join('\n');
}

function dedupeSentences(text) {
  const seen = new Set();
  const sentences = text.split(/(?<=[.!?])\s+/);
  const out = [];
  for (const s of sentences) {
    const k = s.toLowerCase().trim();
    if (!seen.has(k)) { seen.add(k); out.push(s); }
  }
  return out.join(' ');
}

function applyCompression(text, domain) {
  let t = normalizeQuotes(text);
  for (const [pat, rep] of PHRASES) t = t.replace(pat, rep);
  if (domain && PACKS[domain]) {
    for (const [pat, rep] of PACKS[domain]) t = t.replace(pat, rep);
  }
  t = t.replace(/\s{2,}/g, ' ');
  t = bulletize(t);
  t = dedupeSentences(t);
  t = normalizeWhitespace(t);
  // Remove repeated words e.g., "very very" -> "very"
  t = t.replace(/\b(\w+)\s+\1\b/gi, '$1');
  return t.trim();
}

module.exports = { applyCompression };
