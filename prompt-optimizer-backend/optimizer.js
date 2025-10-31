 
// optimizer.js
const { applyRules } = require('./rule_engine');
const { countTokens, jaccard, toJSONStructure, toXMLStructure, validateSemantic } = require('./utils');
const { applyCompression } = require('./rules/compression');
const { scoreCandidate } = require('./metrics/scoring');
const geminiAdapter = require('./llm_adapters/gemini');
const hfAdapter = require('./llm_adapters/hf_inference');

async function optimize(reqBody) {
  const start = Date.now();
  let llmCalls = 0;

  // 1️⃣ Validate input
  if (!reqBody || !reqBody.prompt) {
    throw new Error("Missing 'prompt' field in request body.");
  }

  const prompt = reqBody.prompt.trim();
  if (prompt.length === 0) throw new Error("Prompt cannot be empty.");

  // 2️⃣ Preprocess (normalize spaces, punctuation)
  const preprocessed = preprocessPrompt(prompt);

  // Redundancy estimator (type-token ratio complement)
  function redundancyRatio(text) {
    const words = text.toLowerCase().match(/\b[\w']+\b/g) || [];
    if (words.length === 0) return 0;
    const uniq = new Set(words);
    return 1 - (uniq.size / words.length);
  }
  const redundancy = redundancyRatio(preprocessed);

  // 3️⃣ Local rule-based optimization + compression
  const profile = (reqBody.profile || 'neutral').toLowerCase();
  const mode = (reqBody.mode || 'Quality').toLowerCase();
  const goal = (reqBody.goal || 'Professional').toLowerCase();
  const format = (reqBody.format || 'plain').toLowerCase(); // plain | bullets | steps | keyvalue
  const maxSentences = Math.max(0, parseInt(reqBody.max_sentences || 0, 10)); // 0 = no limit
  const maxWords = Math.max(0, parseInt(reqBody.max_words || 0, 10)); // 0 = no limit
  const tones = Array.isArray(reqBody.tones) ? reqBody.tones.filter(Boolean) : [];
  const protectTerms = Array.isArray(reqBody.protect_terms) ? reqBody.protect_terms.filter(Boolean).map(s=>String(s).toLowerCase()) : [];
  const legacy = (process.env.LEGACY_OPTIMIZER === 'true') || (reqBody.legacy === true);
  const localRule = applyRules(preprocessed, { profile });
  const domain = reqBody.domain || reqBody.goal?.toLowerCase().includes('professional') ? 'email' : undefined;
  const compressed = applyCompression(localRule.candidate || preprocessed, domain);
  const localCandidate = {
    candidate: compressed,
    applied_rules: [...(localRule.applied_rules || []), 'compression']
  };

  // 4️⃣ LLM-based optimization (parallel calls)
  // Budget: encourage shorter outputs using env ratio
  const originalTokens = countTokens(prompt);
  const isShortInput = legacy ? false : (originalTokens <= 60);
  // Dynamic ratio: higher redundancy -> lower ratio (more aggressive); Mode influences ratio too
  let baseRatio = Math.min(0.99, Math.max(0.3, parseFloat(process.env.LLM_MAX_OUTPUT_RATIO) || 0.6));
  if (mode === 'fast') baseRatio = Math.min(baseRatio, 0.55);
  if (goal.includes('concise')) baseRatio = Math.min(baseRatio, 0.5);
  const dynAdjust = Math.max(-0.2, Math.min(0.2, (redundancy - 0.2) * 0.5));
  let ratio = Math.min(baseRatio, Math.max(0.35, baseRatio - dynAdjust));
  const minTokens = Math.max(10, parseInt(process.env.LLM_MIN_OUTPUT_TOKENS || '30', 10));
  // For short inputs, be less aggressive to avoid losing meaning
  if (!legacy && isShortInput) ratio = Math.max(ratio, 0.85);
  const llmMaxTokens = Math.max(minTokens, Math.floor(originalTokens * ratio));

  // Style hints based on controls
  const styleHints = [];
  if (profile === 'concise' || goal.includes('concise')) styleHints.push('concise');
  if (profile === 'formal' || goal.includes('professional') || goal.includes('business')) styleHints.push('formal');
  if (profile === 'creative' || goal.includes('creative')) styleHints.push('clear and engaging');
  if (tones.length) styleHints.push(`tone: ${tones.join(', ')}`);
  if (domain === 'email') styleHints.push('email style: subject omitted, start directly with content, short bullets');
  if (domain === 'support') styleHints.push('support style: action items first, clear steps, no fluff');
  if (domain === 'product') styleHints.push('product style: specs first, key benefits in bullets');

  const fmtHint = legacy
    ? 'Prefer bullets or numbered lists when useful.'
    : (isShortInput ? 'Output as 1-2 concise sentences.' : (
        format === 'bullets' ? 'Output as bullet points.' :
        format === 'steps' ? 'Output as numbered steps.' :
        format === 'keyvalue' ? 'Output as key: value lines.' :
        'Output as concise paragraphs.'
      ));
  const sentHint = maxSentences > 0 ? `Limit to at most ${maxSentences} sentences.` : '';
  const instruction = `Rewrite the following text with the following constraints:\n- strictly preserve meaning, facts, constraints, and action items\n- do NOT add new information\n- retain critical numbers, dates, names and requirements\n- target length <= ${llmMaxTokens} tokens\n- ${fmtHint}\n- style: ${styleHints.join('; ') || 'concise and professional'}\n- ${sentHint}\n\n--- ORIGINAL ---\n`;

  const llmInput = instruction + prompt;
  // Temperature by mode/goal
  let temp = 0.3;
  if (mode === 'fast') temp = 0.2;
  if (profile === 'creative' || goal.includes('creative')) temp = Math.max(temp, 0.5);
  const llmCandidates = await Promise.allSettled([
    geminiAdapter.callAdapter(llmInput, { temperature: temp, max_tokens: llmMaxTokens }),
    hfAdapter.callAdapter(llmInput, { temperature: temp, max_tokens: llmMaxTokens })
  ]);

  // 5️⃣ Process LLM results and count calls
  const candidates = [
    {
      source: "local",
      prompt: localCandidate.candidate,
      tokens: countTokens(localCandidate.candidate),
      applied_rules: localCandidate.applied_rules,
      semantic_score: 0, // Will be computed below
    }
  ];

  // Process Gemini result
  if (llmCandidates[0].status === 'fulfilled' && llmCandidates[0].value.ok) {
    const geminiResult = llmCandidates[0].value;
    llmCalls++;
    candidates.push({
      source: "gemini",
      prompt: geminiResult.text,
      tokens: geminiResult.tokens,
      applied_rules: [],
      semantic_score: 0, // Will be computed below
      latency_ms: geminiResult.latencyMs,
    });
  }

  // Process HF result
  if (llmCandidates[1].status === 'fulfilled' && llmCandidates[1].value.ok) {
    const hfResult = llmCandidates[1].value;
    llmCalls++;
    candidates.push({
      source: "hf_inference",
      prompt: hfResult.text,
      tokens: hfResult.tokens,
      applied_rules: [],
      semantic_score: 0, // Will be computed below
      latency_ms: hfResult.latencyMs,
    });
  }

  // Add salience-pruned candidate only if explicitly enabled
  if (process.env.ENABLE_SALIENCE === 'true') {
    try {
      const salBudget = Math.min(originalTokens, llmMaxTokens);
      const salText = saliencePrune(prompt, salBudget);
      if (salText && salText.length > 0) {
        candidates.push({
          source: 'salience',
          prompt: clampAndClean(salText),
          tokens: countTokens(salText),
          applied_rules: ['salience_pruning'],
          semantic_score: 0,
        });
      }
    } catch (_) {}
  }

  // Helper: strict clamp by token and character budgets and clean artifacts
  function clampAndClean(text) {
    if (!text) return '';
    // Remove extraneous markers often produced by models
    let t = String(text)
      // normalize existing bullets only when they exist; do not strip leading letters
      .replace(/^\s*[-*]\s+/gm, '- ')
      .replace(/<param:\s*"?|"?\s*>/gi, '')
      .replace(/---\s*ORIGINAL\s*---[\s\S]*/i, '') // drop echoed original
      .replace(/[\u{1F300}-\u{1FAFF}]/gu, '') // remove emojis
      .trim();

    // Character budget based on original avg chars/token
    const avgCharsPerTok = Math.max(1, Math.floor(prompt.length / Math.max(1, originalTokens)));
    const allowedTokens = Math.min(originalTokens, llmMaxTokens);
    const charBudget = allowedTokens * avgCharsPerTok;
    // Soft clamp characters to avoid model rambling; do a gentle trim only if absurdly long
    if (t.length > charBudget * 1.5) {
      t = t.slice(0, Math.floor(charBudget * 1.2));
      const cut = t.lastIndexOf('.') !== -1 ? t.lastIndexOf('.')+1 : t.lastIndexOf('\n');
      if (cut > 0) t = t.slice(0, cut);
    }
    // Final whitespace normalize
    t = t.replace(/[\t ]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
    return t;
  }

  // Helper: content-aware cap — preserve key sentences under budget
  // Robust sentence segmenter: avoid splitting on abbreviations/acronyms like B.E., Ph.D., e.g., i.e., U.S.A.
  function segmentSentences(text) {
    const s = String(text);
    const out = [];
    let cur = '';
    function isAbbrev(str) {
      const t = str.trim();
      if (!t) return false;
      const lower = t.toLowerCase();
      const common = ['e.g.', 'i.e.', 'mr.', 'mrs.', 'dr.', 'prof.', 'vs.', 'etc.', 'approx.'];
      if (common.some(a => lower.endsWith(a))) return true;
      // Acronym/degree patterns: B.E., M.E., M.Sc., Ph.D., U.S.A.
      if (/([A-Z]\.){2,}$/.test(t)) return true; // X.X. or X.X.X.
      if (/[A-Z]\. ?[A-Z]\.$/.test(t)) return true; // B.E.
      if (/[A-Z]\. ?[a-z]{1,3}\.$/.test(t)) return true; // M.Sc.
      if (/Ph\. ?D\.$/i.test(t)) return true;
      return false;
    }
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      cur += ch;
      if ((ch === '.' || ch === '!' || ch === '?')) {
        // Look ahead for whitespace/newline
        const next = s.slice(i + 1, i + 2);
        if (/\s|$/.test(next)) {
          // Check if current buffer ends with abbreviation
          const tail = cur.slice(Math.max(0, cur.length - 12));
          if (isAbbrev(tail)) continue; // don't split
          // Otherwise, end sentence
          out.push(cur.trim());
          cur = '';
          // skip following whitespace
          while (i + 1 < s.length && /\s/.test(s[i + 1])) i++;
        }
      } else if (ch === '\n') {
        // Hard break on blank line only
        if (i + 1 < s.length && s[i + 1] === '\n') {
          if (cur.trim()) { out.push(cur.trim()); cur = ''; }
        }
      }
    }
    if (cur.trim()) out.push(cur.trim());
    return out.filter(Boolean);
  }

  function contentAwareCap(original, candidateText, budgetTokens) {
    const origWords = new Set((original || '').toLowerCase().match(/\b[\w']+\b/g) || []);
    const sentences = segmentSentences(candidateText);
    const importantRe = /(\bmust\b|\bshould\b|\brequire(d|ment)s?\b|\bdeadline\b|\bensure\b|\binclude\b|\bexclude\b|\bnot\b|\bnever\b|\bwithin\b|\bbefore\b|\bafter\b|\bsteps?\b|\bconstraints?\b)/i;
    const hasNumber = (s) => /\d/.test(s);
    const properCount = (s) => (s.match(/\b[A-Z][a-z]+\b/g) || []).length;
    function scoreSentence(s) {
      const words = (s.toLowerCase().match(/\b[\w']+\b/g) || []);
      const overlap = words.length ? words.filter(w => origWords.has(w)).length / words.length : 0;
      let score = overlap * 1.0;
      if (importantRe.test(s)) score += 2.0;
      if (hasNumber(s)) score += 1.0;
      if (properCount(s) >= 2) score += 0.5;
      // prefer sentences containing protect terms
      if (protectTerms.length) {
        const low = s.toLowerCase();
        for (const t of protectTerms) if (t && low.includes(t)) { score += 3.0; break; }
      }
      // prefer shorter sentences slightly
      const toks = countTokens(s);
      score += Math.max(0, 0.5 - Math.min(0.5, toks / 80));
      return score;
    }
    const meta = sentences.map((s, idx) => ({ idx, s, score: scoreSentence(s), tokens: countTokens(s) }));
    // Always keep the first sentence
    const keep = new Set([0, meta.length-1].filter(i => i >= 0 && i < meta.length));
    // Mark critically important sentences
    meta.forEach(m => {
      const low = m.s.toLowerCase();
      const hasProtect = protectTerms.some(t => t && low.includes(t));
      if (importantRe.test(m.s) || hasNumber(m.s) || hasProtect) keep.add(m.idx);
    });
    // Fill remaining budget by highest score while preserving original order
    const orderedByScore = [...meta].sort((a,b) => b.score - a.score);
    let used = 0;
    // count tokens for already kept
    for (const i of keep) used += meta[i]?.tokens || 0;
    // ensure distribution: try to pick from each third of the document
    const thirds = [[],[],[]];
    meta.forEach(m => { thirds[Math.min(2, Math.floor((m.idx / Math.max(1, meta.length)) * 3))].push(m) });
    for (const bucket of thirds) {
      const best = [...bucket].sort((a,b)=>b.score-a.score).find(m=>!keep.has(m.idx));
      if (best && used + best.tokens <= budgetTokens) { keep.add(best.idx); used += best.tokens; }
    }
    for (const m of orderedByScore) {
      if (keep.has(m.idx)) continue;
      if (used + m.tokens <= budgetTokens) { keep.add(m.idx); used += m.tokens; }
    }
    // Build output in original order
    const selected = meta.filter(m => keep.has(m.idx)).sort((a,b) => a.idx - b.idx).map(m => m.s);
    // If format demands bullets/steps, programmatically enforce here
    if (format === 'bullets') return selected.map(l => l.startsWith('- ') ? l : `- ${l.replace(/^[-*\d.\s]+/, '')}`).join('\n');
    if (format === 'steps') return selected.map((l,i) => `${i+1}. ${l.replace(/^[-*\d.\s]+/, '')}`).join('\n');
    if (format === 'keyvalue') return selected.map(l => l.includes(':') ? l : `${l.split(' ').slice(0,3).join(' ')}: ${l.split(' ').slice(3).join(' ')}`.replace(/:\s*$/, ': value')).join('\n');
    return selected.join(' ');
  }

  // Helper: split into sections (blank lines/headings)
  function splitSections(text) {
    return String(text)
      .split(/\n\s*\n+/)
      .map(s => s.trim())
      .filter(Boolean);
  }

  // Helper: salience scoring (FrugalPrompt-style): tf-idf-ish + numerics + entities + protect terms
  function sentenceSalience(original, s) {
    const low = s.toLowerCase();
    const words = (low.match(/\b[\w']+\b/g) || []).filter(w => w.length > 2);
    const origWords = (original.toLowerCase().match(/\b[\w']+\b/g) || []).filter(w => w.length > 2);
    const freq = new Map();
    for (const w of origWords) freq.set(w, (freq.get(w)||0)+1);
    let score = 0;
    for (const w of words) {
      const f = freq.get(w) || 0;
      score += 1 / (1 + f); // rarer words get more weight
    }
    if (/\d/.test(s)) score += 2; // numbers/dates
    const proper = (s.match(/\b[A-Z][a-z]+\b/g) || []).length;
    if (proper >= 2) score += 1; // named entities
    for (const k of protectTerms) if (k && low.includes(k)) { score += 3; break; }
    // prefer concise sentences slightly
    const toks = countTokens(s);
    score += Math.max(0, 0.5 - Math.min(0.5, toks / 80));
    return score;
  }

  // Build a salience-pruned candidate with section coverage
  function saliencePrune(original, budgetTokens) {
    const sections = splitSections(original);
    const keepSentences = [];
    // ensure ≥1 sentence per section by picking highest salience sentence from each
    for (const sec of sections.length ? sections : [original]) {
      const sents = segmentSentences(sec);
      if (sents.length === 0) continue;
      const best = sents
        .map(s => ({ s, sc: sentenceSalience(original, s), tok: countTokens(s) }))
        .sort((a,b) => b.sc - a.sc)[0];
      if (best) keepSentences.push(best);
    }
    // pool remaining sentences globally and add by salience until budget
    const allSents = segmentSentences(original)
      .map(s => ({ s, sc: sentenceSalience(original, s), tok: countTokens(s) }));
    // avoid duplicates already kept
    const keptSet = new Set(keepSentences.map(x => x.s));
    const rest = allSents.filter(x => !keptSet.has(x.s)).sort((a,b) => b.sc - a.sc);
    const budget = Math.max(10, budgetTokens);
    let used = keepSentences.reduce((a,b)=>a + b.tok, 0);
    for (const r of rest) {
      if (used + r.tok > budget) continue;
      keepSentences.push(r);
      used += r.tok;
      if (used >= budget) break;
    }
    // restore original order
    const byIndex = new Map();
    const orig = segmentSentences(original);
    keepSentences.forEach(k => { const idx = orig.indexOf(k.s); if (idx !== -1) byIndex.set(idx, k.s); });
    const ordered = [...byIndex.keys()].sort((a,b)=>a-b).map(i => byIndex.get(i));
    return ordered.join(' ');
  }

  // Helper: extract key terms from original for coverage scoring
  const STOP = new Set(['the','a','an','and','or','but','if','then','else','for','to','of','in','on','at','by','with','as','is','are','be','was','were','this','that','these','those','it','its','from','into','over','under','about','we','you','they','i']);
  function extractKeyTerms(text) {
    const words = (text.toLowerCase().match(/\b[\w']+\b/g) || []).filter(w => !STOP.has(w) && w.length > 2);
    const freq = new Map();
    for (const w of words) freq.set(w, (freq.get(w)||0) + 1);
    const ranked = [...freq.entries()].sort((a,b) => b[1]-a[1]).slice(0, 25).map(([w])=>w);
    // ensure numbers are included
    const nums = (text.match(/\b\d[\d./-]*\b/g) || []);
    return Array.from(new Set([...ranked, ...nums.map(n=>n.toLowerCase())]));
  }
  const keyTerms = extractKeyTerms(prompt);
  function coverageScore(text) {
    if (!keyTerms.length) return 1;
    const low = String(text).toLowerCase();
    let hit = 0; for (const k of keyTerms) { if (k && low.includes(k)) hit++; }
    return hit / keyTerms.length;
  }

  // 6️⃣ Clamp and compute semantic scores and reranker scores for all candidates
  for (const candidate of candidates) {
    candidate.prompt = clampAndClean(candidate.prompt);
    candidate.tokens = countTokens(candidate.prompt);
    const semanticResult = await validateSemantic(prompt, candidate.prompt);
    candidate.semantic_score = semanticResult.jaccard;
    candidate.semantic_passed = semanticResult.passed;
    candidate.coverage = coverageScore(candidate.prompt);
    const weights = (() => {
      try {
        const raw = process.env.RERANK_WEIGHTS || '';
        const obj = Object.fromEntries(raw.split(',').map(kv => kv.trim()).filter(Boolean).map(kv => kv.split(':')).map(([k,v])=>[k.trim(), parseFloat(v)]));
        let w = { brevity: obj.brevity ?? 0.45, semantic: obj.semantic ?? 0.4, readability: obj.readability ?? 0.1, coverage: obj.coverage ?? 0.05 };
        if (goal.includes('concise')) w = { brevity: Math.max(w.brevity, 0.6), semantic: Math.min(w.semantic, 0.35), readability: w.readability };
        if (goal.includes('creative')) w = { brevity: Math.min(w.brevity, 0.4), semantic: w.semantic, readability: Math.max(w.readability, 0.2) };
        if (goal.includes('professional') || goal.includes('business')) w = { brevity: Math.max(w.brevity, 0.5), semantic: Math.max(w.semantic, 0.45), readability: w.readability };
        return w;
      } catch { return { brevity:0.5, semantic:0.4, readability:0.1 }; }
    })();
    const s = scoreCandidate(prompt, candidate.prompt, weights);
    // incorporate coverage explicitly
    candidate.score = s.score + (candidate.coverage * (s.weights?.coverage || 0.05));
    candidate.score = s.score;
    candidate.metrics = { ...(candidate.metrics||{}), brevity: s.brevity, readability: s.readability, coverage: candidate.coverage };
  }

  // 7️⃣ Enforce token budget: discard over-budget candidates
  const allowedTokens = Math.min(originalTokens, llmMaxTokens);
  const withinBudget = candidates.filter(c => c.tokens <= allowedTokens);

  // Selection heuristic: use reranker among candidates that pass semantic floor and are within budget
  const validCandidates = legacy ? withinBudget : withinBudget.filter(c => c.semantic_passed);
  let chosenCandidate = null;
  if (validCandidates.length > 0) {
    chosenCandidate = validCandidates.reduce((best, cur) => (cur.score > (best.score ?? -1) ? cur : best));
  } else {
    // Build a near-original salvage candidate: plain paragraph, gentle compression, high fidelity
    const salvageBudget = Math.max(Math.floor(originalTokens * 0.9), Math.min(originalTokens, llmMaxTokens));
    const plain = segmentSentences(prompt).join(' ').replace(/[ \t]+/g,' ').trim();
    const salvaged = contentAwareCap(prompt, plain, salvageBudget);
    chosenCandidate = {
      source: 'salvage_near_original',
      prompt: salvaged,
      tokens: countTokens(salvaged),
      applied_rules: ['salvage_near_original'],
      semantic_score: 1,
      semantic_passed: true,
      score: 0
    };
  }

  // Prefer not to increase length; if chosen is longer than allowed, try the top-scored not-longer one
  if (chosenCandidate.tokens > allowedTokens) {
    const notLonger = validCandidates.filter(c => c.tokens <= allowedTokens);
    if (notLonger.length > 0) {
      chosenCandidate = notLonger.reduce((best, cur) => (cur.score > (best.score ?? -1) ? cur : best));
    }
  }

  if (legacy) {
    // Legacy final cap: simple boundary truncation to fit original token budget
    if (chosenCandidate.tokens > originalTokens) {
      let t = chosenCandidate.prompt.trim();
      const avgCharsPerTok = Math.max(1, Math.floor(prompt.length / Math.max(1, originalTokens)));
      const charBudget = originalTokens * avgCharsPerTok;
      if (t.length > charBudget) t = t.slice(0, charBudget);
      let tok = countTokens(t);
      while (tok > originalTokens && t.length > 0) {
        let cut = t.lastIndexOf('.');
        if (cut === -1) cut = t.lastIndexOf('\n');
        if (cut === -1) cut = t.lastIndexOf(' ');
        if (cut <= 0) break;
        t = t.slice(0, cut).trim();
        tok = countTokens(t);
      }
      t = t.replace(/[\t ]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
      chosenCandidate.prompt = t;
      chosenCandidate.tokens = countTokens(t);
    }
  } else {
    // FINAL HARD CAP: never allow chosen tokens to exceed original tokens
    if (chosenCandidate.tokens > originalTokens) {
      let t = contentAwareCap(prompt, chosenCandidate.prompt, originalTokens);
      // Double-check and hard cut if heuristic still overflows
      if (countTokens(t) > originalTokens) {
        const words = t.split(/\s+/);
        // approximate cut to fit
        const approxKeep = Math.max(1, Math.floor(originalTokens * 0.75));
        t = words.slice(0, approxKeep).join(' ');
      }
      chosenCandidate.prompt = t.trim();
      chosenCandidate.tokens = countTokens(chosenCandidate.prompt);
    }
  }

  // For short inputs, avoid over-shrinking: enforce a minimum ratio floor
  if (!legacy && isShortInput) {
    const minKeepRatio = 0.8; // keep at least 80% of original tokens for short intros
    const minTokensKeep = Math.floor(originalTokens * minKeepRatio);
    if (chosenCandidate.tokens < minTokensKeep) {
      // Rebuild with a larger budget using section-aware cap
      let t = chosenCandidate.prompt;
      const sections = t.split(/\n\s*\n+/).map(s=>s.trim()).filter(Boolean);
      const biggerBudget = Math.max(minTokensKeep, Math.min(originalTokens, Math.floor(originalTokens * 0.95)));
      if (sections.length > 1) {
        const per = Math.max(6, Math.floor(biggerBudget / sections.length));
        const rebuilt = [];
        for (const sec of sections) rebuilt.push(contentAwareCap(prompt, sec, per));
        t = rebuilt.join('\n');
      } else {
        t = contentAwareCap(prompt, prompt, biggerBudget); // use original to rebuild near-original
      }
      chosenCandidate.prompt = t;
      chosenCandidate.tokens = countTokens(t);
    }
  }

  // Final repair for short inputs: if output is fragmented or coverage is low, rebuild as a single paragraph
  if (!legacy) {
    function looksFragmented(text) {
      const lines = String(text).split(/\n+/).map(s=>s.trim()).filter(Boolean);
      const tiny = lines.filter(l => l.replace(/^(\-\s+|\d+\.\s+)/,'').trim().length <= 3).length;
      return lines.length >= 3 && (tiny / Math.max(1, lines.length) > 0.3);
    }
    if (isShortInput) {
      const cov = coverageScore(chosenCandidate.prompt);
      if (looksFragmented(chosenCandidate.prompt) || cov < 0.6) {
        // Gentle compress: remove double spaces, keep abbreviations, no bullets
        const sents = segmentSentences(prompt);
        const scored = sents.map(s => ({ s, tokens: countTokens(s) }));
        const joined = scored.map(x=>x.s).join(' ').replace(/[ \t]+/g,' ').trim();
        const rebuilt = joined;
        chosenCandidate.prompt = rebuilt;
        chosenCandidate.tokens = countTokens(rebuilt);
      }
    }
  }

  // Enforce sentence limit if requested
  function limitSentences(text, max) {
    if (!max || max <= 0) return text;
    const parts = String(text).split(/(?<=[.!?])\s+/);
    const trimmed = parts.slice(0, max).join(' ').trim();
    return trimmed.length ? trimmed : text;
  }
  chosenCandidate.prompt = limitSentences(chosenCandidate.prompt, maxSentences);
  chosenCandidate.tokens = countTokens(chosenCandidate.prompt);

  // Enforce output format lightly (post-process lines)
  function enforceFormat(text) {
    const lines = String(text).split(/\n+/).map(s=>s.trim()).filter(Boolean);
    if (format === 'bullets') {
      return lines.map(l => l.startsWith('- ') ? l : `- ${l.replace(/^[-*\d.\s]+/, '')}`).join('\n');
    }
    if (format === 'steps') {
      return lines.map((l,i) => `${i+1}. ${l.replace(/^[-*\d.\s]+/, '')}`).join('\n');
    }
    if (format === 'keyvalue') {
      return lines.map(l => l.includes(':') ? l : `${l.split(' ').slice(0,3).join(' ')}: ${l.split(' ').slice(3).join(' ')}`.replace(/:\s*$/, ': value')).join('\n');
    }
    return text;
  }
  // For short inputs, avoid forcing bullets/steps; keep plain sentences
  if (!legacy && !isShortInput) {
    chosenCandidate.prompt = enforceFormat(chosenCandidate.prompt);
    chosenCandidate.tokens = countTokens(chosenCandidate.prompt);
  }

  // Repair: merge tiny fragment lines into previous line to avoid broken abbreviations in bullets/steps
  function repairFragments(text) {
    if (!(format === 'bullets' || format === 'steps')) return text;
    const rows = String(text).split(/\n+/);
    const out = [];
    for (let i = 0; i < rows.length; i++) {
      const line = rows[i].trim();
      const content = line.replace(/^(-\s+|\d+\.\s+)/, '').trim();
      // If extremely short (<=3 chars) and looks like a fragment, merge into previous
      if (out.length > 0 && content.length > 0 && content.length <= 3 && /^[A-Za-z]\.?$/.test(content)) {
        out[out.length - 1] = out[out.length - 1].replace(/\s*$/, '') + content.replace(/^(?=[A-Za-z])/, '')
          .replace(/^([A-Za-z])$/, '.$1') // if single letter, ensure dot join
          .replace(/^([A-Za-z])\.$/, '.$1');
        continue;
      }
      out.push(line);
    }
    return out.join('\n');
  }
  if (!legacy && !isShortInput) {
    chosenCandidate.prompt = repairFragments(chosenCandidate.prompt);
    chosenCandidate.tokens = countTokens(chosenCandidate.prompt);
  }

  // Bullet capitalization and article repair based on original's first sentence
  function repairBulletCasing(text, original) {
    if (!(format === 'bullets' || /\n-\s/.test(text))) return text;
    const origFirst = segmentSentences(original)[0] || '';
    const origStartsThe = origFirst.trim().toLowerCase().startsWith('the ');
    const rows = String(text).split(/\n+/);
    const fixed = rows.map((line, idx) => {
      if (!/^(-\s+|\d+\.\s+)/.test(line)) return line;
      const prefix = line.match(/^(-\s+|\d+\.\s+)/)?.[0] || '- ';
      let content = line.slice(prefix.length);
      // capitalize first letter
      content = content.replace(/^([a-z])/, (m) => m.toUpperCase());
      // if first bullet lost leading 'T' and original started with 'The'
      if (idx === 0 && origStartsThe && /^He\b/.test(content)) {
        content = 'The' + content.slice(2);
      }
      return prefix + content;
    });
    return fixed.join('\n');
  }
  chosenCandidate.prompt = repairBulletCasing(chosenCandidate.prompt, prompt);
  chosenCandidate.tokens = countTokens(chosenCandidate.prompt);

  // Enforce max words if requested
  if (maxWords > 0) {
    const words = chosenCandidate.prompt.split(/\s+/);
    if (words.length > maxWords) {
      const trimmed = words.slice(0, maxWords).join(' ').trim();
      chosenCandidate.prompt = trimmed;
      chosenCandidate.tokens = countTokens(trimmed);
    }
  }

  // Absolute final cap: ensure chosen tokens <= originalTokens using section-aware content selection
  const finalBudget = Math.min(originalTokens, allowedTokens);
  if (chosenCandidate.tokens > finalBudget) {
    // Section-aware: split candidate by blank lines/headings and ensure coverage across sections
    let t = chosenCandidate.prompt;
    const sections = t.split(/\n\s*\n+/).map(s=>s.trim()).filter(Boolean);
    if (sections.length > 1) {
      const per = Math.max(6, Math.floor(finalBudget / sections.length));
      const rebuilt = [];
      for (const sec of sections) {
        rebuilt.push(contentAwareCap(prompt, sec, per));
      }
      t = rebuilt.join('\n');
    } else {
      t = contentAwareCap(prompt, t, finalBudget);
    }
    // Salvage pass: if key-term coverage too low, append top-missing sentences from original within budget
    const curCov = coverageScore(t);
    if (curCov < 0.6) {
      const missing = keyTerms.filter(k => k && !t.toLowerCase().includes(k));
      if (missing.length) {
        const origSent = segmentSentences(prompt);
        const picks = [];
        for (const s of origSent) {
          const low = s.toLowerCase();
          if (missing.some(k => low.includes(k))) { picks.push(s); if (picks.length >= 3) break; }
        }
        const appended = (format==='bullets'? picks.map(x=>`- ${x}`): picks).join('\n');
        let candidateText = (t + (appended? ('\n'+appended): '')).trim();
        // ensure still within budget by trimming least-important extra sentences
        if (countTokens(candidateText) > finalBudget) {
          candidateText = contentAwareCap(prompt, candidateText, finalBudget);
        }
        t = candidateText;
      }
    }
    chosenCandidate.prompt = t;
    chosenCandidate.tokens = countTokens(t);
  }
  // For short inputs, avoid over-shrinking: enforce a minimum ratio floor
  if (!legacy && isShortInput) {
    const minKeepRatio = 0.8; // keep at least 80% of original tokens for short intros
    const minTokensKeep = Math.floor(originalTokens * minKeepRatio);
    if (chosenCandidate.tokens < minTokensKeep) {
      // Rebuild with a larger budget using section-aware cap
      let t = chosenCandidate.prompt;
      const sections = t.split(/\n\s*\n+/).map(s=>s.trim()).filter(Boolean);
      const biggerBudget = Math.max(minTokensKeep, Math.min(originalTokens, Math.floor(originalTokens * 0.95)));
      if (sections.length > 1) {
        const per = Math.max(6, Math.floor(biggerBudget / sections.length));
        const rebuilt = [];
        for (const sec of sections) rebuilt.push(contentAwareCap(prompt, sec, per));
        t = rebuilt.join('\n');
      } else {
        t = contentAwareCap(prompt, prompt, biggerBudget); // use original to rebuild near-original
      }
      chosenCandidate.prompt = t;
      chosenCandidate.tokens = countTokens(t);
    }
  }

  // Final reduction guard: ensure chosen is strictly shorter under a target ratio
  try {
    const forceEnabled = String(process.env.FORCE_REDUCTION || '').toLowerCase() === 'true';
    const forceRatioRaw = parseFloat(process.env.FORCE_MAX_RATIO || process.env.LLM_MAX_OUTPUT_RATIO || '0.6');
    const forceRatio = Math.min(0.95, Math.max(0.3, isNaN(forceRatioRaw) ? 0.6 : forceRatioRaw));
    if (forceEnabled) {
      const cap = Math.max(10, Math.floor(originalTokens * forceRatio));
      if (chosenCandidate.tokens > cap || chosenCandidate.tokens >= originalTokens) {
        let t = contentAwareCap(prompt, chosenCandidate.prompt, cap);
        // If still not below original, trim again by a small margin
        if (countTokens(t) >= originalTokens) {
          const tighter = Math.max(10, Math.floor(originalTokens * Math.max(0.3, forceRatio - 0.05)));
          t = contentAwareCap(prompt, t, tighter);
        }
        chosenCandidate.prompt = t.trim();
        chosenCandidate.tokens = countTokens(chosenCandidate.prompt);
      }
    }
  } catch (_) {}

  // 8️⃣ Build structured response
  const result = {
    original: { prompt, tokens: originalTokens },
    optimized: candidates,
    chosen: {
      source: chosenCandidate.source,
      prompt: chosenCandidate.prompt,
      tokens: chosenCandidate.tokens,
      reason: chosenCandidate.semantic_passed 
        ? `reranker_max_${chosenCandidate.source}` 
        : `fallback_${chosenCandidate.source}`,
      semantic_score: chosenCandidate.semantic_score,
    },
    structured: {
      json: toJSONStructure(chosenCandidate.prompt),
      xml: toXMLStructure(chosenCandidate.prompt),
    },
    metrics: {
      tokens_saved_pct: (Math.max(0, (originalTokens - chosenCandidate.tokens)) / Math.max(1, originalTokens) * 100).toFixed(2),
      time_ms: Date.now() - start,
      llm_calls: llmCalls,
      redundancy: Number(redundancy.toFixed(3)),
    },
    provenance: {
      sources_used: candidates.map(c => c.source),
      rule_trace: { 
        local: localCandidate.applied_rules,
        gemini: llmCandidates[0].status === 'fulfilled' ? 'success' : 'failed',
        hf_inference: llmCandidates[1].status === 'fulfilled' ? 'success' : 'failed',
      },
      budget: { originalTokens, llmMaxTokens, allowedTokens, dynamic_ratio: ratio },
    },
  };

  // Efficiency score (0-100): brevity 0.6, semantic 0.35, readability 0.05
  try {
    const weights = { brevity: 0.6, semantic: 0.35, readability: 0.05 };
    const s = scoreCandidate(prompt, result.chosen.prompt, weights);
    result.metrics.efficiency_score = Math.round(100 * s.score);
  } catch (_) {}

  // Cost estimation (USD) using env pricing per 1K tokens
  try {
    const priceIn = Number(process.env.PRICE_INPUT_PER_1K || 0.15);
    const priceOut = Number(process.env.PRICE_OUTPUT_PER_1K || 0.60);
    const inOriginal = (originalTokens / 1000) * priceIn;
    const inOptimized = (chosenCandidate.tokens / 1000) * priceIn;
    const saved = Math.max(0, inOriginal - inOptimized);
    result.metrics.cost_original_usd = Number(inOriginal.toFixed(6));
    result.metrics.cost_optimized_usd = Number(inOptimized.toFixed(6));
    result.metrics.cost_saved_usd = Number(saved.toFixed(6));
  } catch (_) {}

  return result;
}

// Helper — Preprocess input
function preprocessPrompt(text) {
  return text
    .replace(/\s+/g, " ")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/\b(please|kindly|thank you( in advance)?)\b/gi, "")
    .trim();
}

module.exports = { optimize };
