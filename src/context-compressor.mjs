import { createHash } from 'node:crypto';

const PROTECTED_DIRECTIVE_RE = /\b(?:MUST|NEVER|REQUIRED|FORBIDDEN|DO NOT|PROHIBITED|CRITICAL|WARNING|SECURITY)\b/i;
const NEGATION_RE = /\b(?:not|no|never|without|neither|nor|cannot|can't|won't|don't|mustn't|shouldn't|except|unless)\b/i;
const ERROR_OR_TRACE_RE = /(?:\b(?:Error|Exception|FAIL|AssertionError|TypeError|ReferenceError|SyntaxError|Traceback|Fatal error)\b|^\s*at\s+\S+\s*\()/i;
const STRUCTURED_OR_CONFIG_RE = /^\s*(?:\|.*\|$|[\{\[\<]|[\w.-]+\s*[:=]\s*\S+)/;
const PATH_OR_CMD_RE = /(?:\/[\w.-]+\/[\w./-]+|[A-Za-z0-9_.-]+\.(?:mjs|js|ts|tsx|py|go|rs|php|json|md|sql|sh)|`[^`]+`|\$\s*\w+)/;
const FILLER_PHRASES_RE = [
  /\b(?:In order to|Please note that|It is important to note that|It should be noted that|Make sure that you|Be sure to)\s+/gi,
  /\b(?:essentially|basically|fundamentally|significantly|actually|literally)\s+/gi,
  /\b(?:as well as)\b/gi
];
const ARTICLE_FILLER_RE = /\b(?:the|a|an)\s+(?=[a-z])/gi;

function estTokens(chars) {
  return chars > 0 ? Math.max(1, Math.ceil(chars / 4)) : 0;
}

/**
 * Splits text into alternating prose and fenced code segments.
 * Handles 3+ backtick and tilde (~~~) fences AND unclosed trailing fences safely
 * so code inside incomplete fences is never compressed.
 */
function splitCodeFences(text) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const segments = [];
  let buf = [];
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;

  for (const line of lines) {
    const m = line.match(/^\s*(`{3,}|~{3,})(.*)$/);
    if (!inFence && m) {
      if (buf.length) {
        segments.push({ type: 'prose', content: buf.join('\n') });
        buf = [];
      }
      inFence = true;
      fenceChar = m[1][0];
      fenceLen = m[1].length;
      buf.push(line);
    } else if (inFence && m && m[1][0] === fenceChar && m[1].length >= fenceLen && !m[2].trim()) {
      buf.push(line);
      segments.push({ type: 'code', content: buf.join('\n') });
      buf = [];
      inFence = false;
      fenceChar = '';
      fenceLen = 0;
    } else {
      buf.push(line);
    }
  }
  if (buf.length) {
    segments.push({ type: inFence ? 'code' : 'prose', content: buf.join('\n') });
  }
  return segments;
}

/**
 * Context & instruction compressor with protected-span preservation.
 * Preserves fenced code blocks (including tilde and unclosed fences), inline code,
 * file paths, commands, error/stack lines, tables, JSON/XML, negations, and safety directives.
 * Reports budget_overflow instead of silently truncating protected content.
 */
export function compressContextText(text, { level = 'standard', maxChars = 0 } = {}) {
  if (typeof text !== 'string') throw new Error('text must be a string');
  if (!['light', 'standard', 'dense'].includes(level)) throw new Error('level must be light, standard, or dense');

  const rawChars = text.length;
  if (!rawChars) {
    return {
      output: '',
      raw_chars: 0,
      compressed_chars: 0,
      raw_tokens_est: 0,
      compressed_tokens_est: 0,
      saved_pct: 0,
      preserved_protected_blocks: 0,
      budget_overflow: false
    };
  }

  const segments = splitCodeFences(text);
  const outSegments = [];
  let protectedBlocks = 0;

  for (const seg of segments) {
    if (seg.type === 'code') {
      outSegments.push({ protected: true, content: seg.content });
      protectedBlocks++;
      continue;
    }

    const lines = seg.content.split('\n');
    const keptLines = [];
    for (const line of lines) {
      const trimmed = line.trim();
      if (/^[-=*_]{3,}$/.test(trimmed)) continue;
      if (!trimmed) {
        if (keptLines.length && keptLines[keptLines.length - 1] !== '') keptLines.push('');
        continue;
      }

      const isProtected =
        PROTECTED_DIRECTIVE_RE.test(line) ||
        ERROR_OR_TRACE_RE.test(line) ||
        STRUCTURED_OR_CONFIG_RE.test(line);

      if (isProtected) {
        keptLines.push(line.trimEnd());
        protectedBlocks++;
        continue;
      }

      const inlineTokens = [];
      let masked = line.replace(/`[^`]+`/g, (m) => {
        const key = `__CODE_${inlineTokens.length}__`;
        inlineTokens.push(m);
        return key;
      });

      for (const re of FILLER_PHRASES_RE) {
        masked = masked.replace(re, '');
      }
      masked = masked.replace(/\b(?:in order to)\b/gi, 'to');
      masked = masked.replace(/\b(?:due to the fact that|because of the fact that)\b/gi, 'because');
      masked = masked.replace(/\b(?:at this point in time|at the present time)\b/gi, 'now');

      if (level === 'dense' && !PATH_OR_CMD_RE.test(line) && !NEGATION_RE.test(line)) {
        masked = masked.replace(ARTICLE_FILLER_RE, '');
        masked = masked.replace(/\s{2,}/g, ' ').trim();
      } else {
        masked = masked.replace(/[ \t]{2,}/g, ' ').trimEnd();
      }

      masked = masked.replace(/__CODE_(\d+)__/g, (_, i) => inlineTokens[Number(i)]);
      if (masked.trim()) keptLines.push(masked);
    }

    while (keptLines.length && keptLines[0] === '') keptLines.shift();
    while (keptLines.length && keptLines[keptLines.length - 1] === '') keptLines.pop();
    const joined = keptLines.join('\n');
    if (joined) outSegments.push({ protected: false, content: joined });
  }

  let output = outSegments.map((s) => s.content).join('\n');
  let budgetOverflow = false;
  if (maxChars > 0 && output.length > maxChars) {
    // Never silently truncate protected/critical blocks; report overflow explicitly.
    budgetOverflow = true;
  }

  const compressedChars = output.length;
  const savedChars = Math.max(0, rawChars - compressedChars);
  const savedPct = rawChars > 0 ? Math.round((savedChars / rawChars) * 1000) / 10 : 0;

  return {
    output,
    raw_chars: rawChars,
    compressed_chars: compressedChars,
    raw_tokens_est: estTokens(rawChars),
    compressed_tokens_est: estTokens(compressedChars),
    saved_pct: savedPct,
    preserved_protected_blocks: protectedBlocks,
    budget_overflow: budgetOverflow
  };
}

/**
 * Deduplicates repeated context fragments across turns using SHA-256 content fingerprints.
 * Replaces repeated fragments (>200 chars) with a compact backreference.
 */
export function deduplicateContextFragments(fragments = [], { minChars = 120 } = {}) {
  if (!Array.isArray(fragments)) throw new Error('fragments must be an array');
  const seen = new Map();
  let rawChars = 0;
  let outChars = 0;
  let deduplicatedCount = 0;

  const result = fragments.map((frag, index) => {
    const content = String(frag?.content || '');
    const id = String(frag?.id || `fragment-${index}`);
    const range = frag?.range ? `:${frag.range}` : '';
    rawChars += content.length;

    if (content.length >= minChars) {
      const digest = createHash('sha256').update(content).digest('hex').slice(0, 8);
      if (seen.has(digest)) {
        const firstRef = seen.get(digest);
        const refText = `[Already in context: ${firstRef} (sha256:${digest})]`;
        outChars += refText.length;
        deduplicatedCount++;
        return { ...frag, content: refText, deduplicated: true, sha256: digest };
      }
      seen.set(digest, `${id}${range}`);
    }

    outChars += content.length;
    return { ...frag, deduplicated: false };
  });

  const savedChars = Math.max(0, rawChars - outChars);
  return {
    fragments: result,
    deduplicated_count: deduplicatedCount,
    raw_tokens_est: estTokens(rawChars),
    optimized_tokens_est: estTokens(outChars),
    saved_pct: rawChars > 0 ? Math.round((savedChars / rawChars) * 1000) / 10 : 0
  };
}
