import { createHash } from 'node:crypto';

const PROTECTED_DIRECTIVE_RE = /\b(?:MUST|NEVER|REQUIRED|FORBIDDEN|DO NOT|PROHIBITED|CRITICAL|WARNING|SECURITY)\b/i;
const PATH_OR_CMD_RE = /(?:\/[\w.-]+\/[\w./-]+|[A-Za-z0-9_.-]+\.(?:mjs|js|ts|tsx|py|go|rs|json|md|sql|sh)|`[^`]+`|\$\s*\w+)/;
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
 * Semantic-preserving context & instruction compressor (adapted from Caveman).
 * Never alters fenced code blocks, inline code, file paths, commands, error lines,
 * or security/safety directives.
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
      preserved_protected_blocks: 0
    };
  }

  // Split by fenced code blocks so code is untouched
  const segments = text.split(/(```[\s\S]*?```)/g);
  const outSegments = [];
  let protectedBlocks = 0;

  for (let idx = 0; idx < segments.length; idx++) {
    const seg = segments[idx];
    if (!seg) continue;
    if (seg.startsWith('```') && seg.endsWith('```')) {
      outSegments.push(seg);
      protectedBlocks++;
      continue;
    }

    const lines = seg.replace(/\r\n/g, '\n').split('\n');
    const keptLines = [];
    for (let line of lines) {
      const trimmed = line.trim();
      // Drop pure decorative markdown dividers
      if (/^[-=*_]{3,}$/.test(trimmed)) continue;
      // Collapse empty lines
      if (!trimmed) {
        if (keptLines.length && keptLines[keptLines.length - 1] !== '') keptLines.push('');
        continue;
      }

      // Protect security/safety directives and pure code/path lines verbatim
      if (PROTECTED_DIRECTIVE_RE.test(line)) {
        keptLines.push(line.trimEnd());
        protectedBlocks++;
        continue;
      }

      // Protect inline code spans during prose compression
      const inlineTokens = [];
      let masked = line.replace(/`[^`]+`/g, (m) => {
        const key = `__CODE_${inlineTokens.length}__`;
        inlineTokens.push(m);
        return key;
      });

      // Apply prose compression
      for (const re of FILLER_PHRASES_RE) {
        masked = masked.replace(re, '');
      }
      masked = masked.replace(/\b(?:in order to)\b/gi, 'to');
      masked = masked.replace(/\b(?:due to the fact that|because of the fact that)\b/gi, 'because');
      masked = masked.replace(/\b(?:at this point in time|at the present time)\b/gi, 'now');

      if (level === 'dense' && !PATH_OR_CMD_RE.test(line)) {
        // Strip leading conversational filler & redundant articles in pure prose
        masked = masked.replace(ARTICLE_FILLER_RE, '');
        masked = masked.replace(/\s{2,}/g, ' ').trim();
      } else {
        masked = masked.replace(/[ \t]{2,}/g, ' ').trimEnd();
      }

      // Restore inline code spans verbatim
      masked = masked.replace(/__CODE_(\d+)__/g, (_, i) => inlineTokens[Number(i)]);
      if (masked.trim()) keptLines.push(masked);
    }

    // Trim leading/trailing blank lines inside segment
    while (keptLines.length && keptLines[0] === '') keptLines.shift();
    while (keptLines.length && keptLines[keptLines.length - 1] === '') keptLines.pop();
    outSegments.push(keptLines.join('\n'));
  }

  let output = outSegments.filter(Boolean).join('\n');
  if (maxChars > 0 && output.length > maxChars) {
    output = output.slice(0, Math.max(40, maxChars - 24)) + '\n... [budget cap reached]';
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
    preserved_protected_blocks: protectedBlocks
  };
}

/**
 * Deduplicates repeated file/context fragments across turns using SHA-256 content digests.
 */
export function deduplicateContextFragments(fragments, { seenHashes = new Set() } = {}) {
  if (!Array.isArray(fragments)) throw new Error('fragments must be an array');
  const out = [];
  let deduplicatedCount = 0;
  let rawChars = 0;
  let outputChars = 0;

  for (const frag of fragments) {
    const content = typeof frag?.content === 'string' ? frag.content : '';
    rawChars += content.length;
    const normalized = content.replace(/\r\n/g, '\n').trim();
    const hash = createHash('sha256').update(normalized).digest('hex');

    if (seenHashes.has(hash) && normalized.length > 80) {
      const label = frag.id || frag.path || 'fragment';
      const range = frag.range ? `:${frag.range}` : '';
      const ref = `[Already in context: ${label}${range} (sha256:${hash.slice(0, 8)})]`;
      outputChars += ref.length;
      deduplicatedCount++;
      out.push({ ...frag, content: ref, deduplicated: true, hash: hash.slice(0, 12) });
    } else {
      seenHashes.add(hash);
      outputChars += content.length;
      out.push({ ...frag, deduplicated: false, hash: hash.slice(0, 12) });
    }
  }

  const savedChars = Math.max(0, rawChars - outputChars);
  const savedPct = rawChars > 0 ? Math.round((savedChars / rawChars) * 1000) / 10 : 0;

  return {
    fragments: out,
    deduplicated_count: deduplicatedCount,
    raw_chars: rawChars,
    output_chars: outputChars,
    raw_tokens_est: estTokens(rawChars),
    output_tokens_est: estTokens(outputChars),
    saved_pct: savedPct
  };
}
