const ANSI_RE = /\x1b\[[0-9;]*[A-Za-z]/g;
const ERROR_LINE_RE = /(?:\b(?:error|err!|fail(?:ed|ure)?|exception|fatal|panic|traceback|assertionerror|typeerror|referenceerror|syntaxerror|uncaught|not ok)\b|^\s*(?:✖|✘|×|✗|at\s+\S+\s*\(|TS\d{4}:|E\d{4}:))/i;
const SUMMARY_LINE_RE = /^(?:\s*(?:ℹ|#)?\s*(?:tests?|suites?|pass(?:ed)?|fail(?:ed)?|skipped|duration_ms|Test Suites|Ran \d+ tests|OK|FAILED|\d+ passed|\d+ failed)\b|Summary:|Total:)/i;
const PASS_NOISE_RE = /^\s*(?:✔|✓|ok\s+\d+|PASS\s+|\.{3,}|\[ok\])/;
const PROGRESS_NOISE_RE = /^\s*(?:downloading|fetching|resolving|unpacking|compiling\s+\S+\.\.\.|\[[=\-#\s>]+\]\s*\d+%|\d+%\s+building|npm notice|npm http)/i;

const VALID_KINDS = new Set(['auto', 'git_status', 'git_diff', 'test_output', 'build_log', 'search_output', 'generic']);

export function stripAnsi(text) {
  return String(text ?? '').replace(ANSI_RE, '');
}

export function detectOutputKind(text) {
  const sample = stripAnsi(text).slice(0, 4000);
  if (/^diff --git\s+a\//m.test(sample) || /^@@\s+-\d+(?:,\d+)?\s+\+\d+(?:,\d+)?\s+@@/m.test(sample)) return 'git_diff';
  if (/^(?:On branch |Changes not staged for commit:|Untracked files:|##\s+\S+|(?:[ MADRCU?!]{2})\s+\S+)/m.test(sample) && !/^[^:\n]+:\d+:/m.test(sample)) return 'git_status';
  if (/(?:^|\n)\s*(?:✔|✖|ok\s+\d+|not ok\s+\d+|PASS\s+|FAIL\s+|ℹ\s+tests\s+\d+|Test Suites:|\d+\s+passed)/m.test(sample)) return 'test_output';
  if (/(?:^|\n)[^\s:][^:\n]{1,200}:\d+(?::\d+)?:\s*/m.test(sample) && !/\b(?:error|warning)\s+TS\d+/i.test(sample)) return 'search_output';
  if (/(?:error\s+TS\d+|npm ERR!|Build failed|webpack|vite\s+v|tsc\b|cargo\s+build|go\s+build|Compiling\s+)/i.test(sample)) return 'build_log';
  return 'generic';
}

function dedupeConsecutive(lines) {
  const out = [];
  let prev = null, count = 0;
  const flush = () => {
    if (prev === null) return;
    out.push(count > 1 ? `${prev} (×${count})` : prev);
  };
  for (const line of lines) {
    if (line === prev) { count++; continue; }
    flush();
    prev = line;
    count = 1;
  }
  flush();
  return out;
}

function foldHeadTail(lines, maxLines) {
  if (lines.length <= maxLines) return { lines, truncated: false };
  const headCount = Math.max(2, Math.floor(maxLines * 0.6));
  const tailCount = Math.max(2, maxLines - headCount - 1);
  const omitted = lines.length - headCount - tailCount;
  return {
    lines: [
      ...lines.slice(0, headCount),
      `... [${omitted} lines omitted] ...`,
      ...lines.slice(lines.length - tailCount)
    ],
    truncated: true
  };
}

function filterGitStatus(lines) {
  const header = [];
  const groups = new Map();
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (!line.trim()) continue;
    if (line.startsWith('## ') || line.startsWith('On branch ')) { header.push(line); continue; }
    const m = line.match(/^([ MADRCU?!]{2})\s+(.+)$/);
    if (!m) { if (header.length < 4) header.push(line); continue; }
    const status = m[1].trim() || '?';
    const filePath = m[2].trim();
    const slash = filePath.lastIndexOf('/');
    const dir = slash > 0 ? filePath.slice(0, slash) : '.';
    const key = `${status}:${dir}`;
    if (!groups.has(key)) groups.set(key, { status, dir, files: [] });
    groups.get(key).files.push(slash > 0 ? filePath.slice(slash + 1) : filePath);
  }
  const out = [...header];
  for (const g of groups.values()) {
    const preview = g.files.slice(0, 6).join(', ');
    const more = g.files.length > 6 ? ` (+${g.files.length - 6} more)` : '';
    out.push(`[${g.status}] ${g.dir}/ (${g.files.length}): ${preview}${more}`);
  }
  return out.length ? out : lines;
}

function filterGitDiff(lines) {
  const out = [];
  let unchangedContext = 0;
  const flushContext = () => {
    if (unchangedContext > 2) out.push(`  ... (${unchangedContext} unchanged context lines)`);
    unchangedContext = 0;
  };
  for (const raw of lines) {
    if (/^(?:diff --git |index |---\s|\+\+\+\s|@@\s|new file mode|deleted file mode|rename )/.test(raw)) {
      flushContext();
      out.push(raw);
      continue;
    }
    if (raw.startsWith('+') || raw.startsWith('-')) {
      flushContext();
      out.push(raw);
      continue;
    }
    unchangedContext++;
  }
  flushContext();
  return out;
}

function filterTestOutput(lines) {
  const out = [];
  let passedCollapsed = 0;
  let inFailureContext = 0;
  const flushPassed = () => {
    if (passedCollapsed > 0) {
      out.push(`[collapsed ${passedCollapsed} passing output lines]`);
      passedCollapsed = 0;
    }
  };
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (!line) { if (inFailureContext > 0) inFailureContext--; continue; }
    if (ERROR_LINE_RE.test(line)) {
      flushPassed();
      out.push(line);
      inFailureContext = 6;
      continue;
    }
    if (SUMMARY_LINE_RE.test(line)) {
      flushPassed();
      out.push(line);
      inFailureContext = 0;
      continue;
    }
    if (inFailureContext > 0) {
      out.push(line);
      inFailureContext--;
      continue;
    }
    if (PASS_NOISE_RE.test(line)) {
      passedCollapsed++;
      continue;
    }
    out.push(line);
  }
  flushPassed();
  return dedupeConsecutive(out);
}

function filterBuildLog(lines) {
  const out = [];
  let noiseSkipped = 0;
  let inErrorContext = 0;
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (!line) continue;
    if (ERROR_LINE_RE.test(line) || /\bwarning\b/i.test(line)) {
      out.push(line);
      inErrorContext = 4;
      continue;
    }
    if (inErrorContext > 0) {
      out.push(line);
      inErrorContext--;
      continue;
    }
    if (PROGRESS_NOISE_RE.test(line)) {
      noiseSkipped++;
      continue;
    }
    if (SUMMARY_LINE_RE.test(line) || /\b(?:built in|compiled|succeeded|done in)\b/i.test(line)) {
      out.push(line);
    } else {
      noiseSkipped++;
    }
  }
  if (noiseSkipped > 0) out.unshift(`[filtered ${noiseSkipped} non-diagnostic build lines]`);
  return dedupeConsecutive(out);
}

function filterSearchOutput(lines) {
  const byFile = new Map();
  const other = [];
  for (const raw of lines) {
    const m = raw.match(/^([^\s:][^:\n]{0,240}):(\d+)(?::\d+)?:\s*(.*)$/);
    if (!m) { if (raw.trim()) other.push(raw.trimEnd()); continue; }
    const [, file, lineNo, snippet] = m;
    if (!byFile.has(file)) byFile.set(file, []);
    byFile.get(file).push(`L${lineNo}: ${snippet.trim().slice(0, 140)}`);
  }
  const out = [];
  for (const [file, hits] of byFile.entries()) {
    const shown = hits.slice(0, 6);
    const more = hits.length > 6 ? ` (+${hits.length - 6} more matches)` : '';
    out.push(`${file} (${hits.length} matches)${more}`);
    for (const h of shown) out.push(`  ${h}`);
  }
  if (other.length) out.push(...dedupeConsecutive(other).slice(0, 10));
  return out;
}

export function filterToolOutput(rawText, { kind = 'auto', maxLines = 80, maxChars = 6000 } = {}) {
  if (typeof rawText !== 'string') throw new Error('rawText must be a string');
  if (!VALID_KINDS.has(kind)) throw new Error('Invalid output filter kind');
  if (!Number.isSafeInteger(maxLines) || maxLines < 10 || maxLines > 500) throw new Error('maxLines must be 10-500');
  if (!Number.isSafeInteger(maxChars) || maxChars < 200 || maxChars > 40000) throw new Error('maxChars must be 200-40000');

  const cleaned = stripAnsi(rawText).replace(/\r\n/g, '\n');
  const rawLines = cleaned.split('\n');
  const resolvedKind = kind === 'auto' ? detectOutputKind(cleaned) : kind;

  let filteredLines;
  if (resolvedKind === 'git_status') filteredLines = filterGitStatus(rawLines);
  else if (resolvedKind === 'git_diff') filteredLines = filterGitDiff(rawLines);
  else if (resolvedKind === 'test_output') filteredLines = filterTestOutput(rawLines);
  else if (resolvedKind === 'build_log') filteredLines = filterBuildLog(rawLines);
  else if (resolvedKind === 'search_output') filteredLines = filterSearchOutput(rawLines);
  else filteredLines = dedupeConsecutive(rawLines.map(l => l.trimEnd()).filter(Boolean));

  // Preserve all error/failure lines even when folding
  const errorLines = filteredLines.filter(l => ERROR_LINE_RE.test(l));
  const folded = foldHeadTail(filteredLines, maxLines);
  let outputLines = folded.lines;
  let truncated = folded.truncated;

  if (truncated && errorLines.length) {
    const present = new Set(outputLines);
    const missingErrors = errorLines.filter(e => !present.has(e)).slice(0, 20);
    if (missingErrors.length) {
      outputLines = [...outputLines, '--- preserved diagnostics ---', ...missingErrors];
    }
  }

  let output = outputLines.join('\n');
  if (output.length > maxChars) {
    const head = Math.floor(maxChars * 0.65);
    const tail = Math.max(80, maxChars - head - 40);
    output = `${output.slice(0, head)}\n... [${output.length - head - tail} chars omitted] ...\n${output.slice(output.length - tail)}`;
    truncated = true;
  }

  const rawChars = rawText.length;
  const filteredChars = output.length;
  const savedChars = Math.max(0, rawChars - filteredChars);
  const savedPct = rawChars > 0 ? Math.round((savedChars / rawChars) * 1000) / 10 : 0;

  return {
    kind: resolvedKind,
    output,
    truncated,
    stats: {
      raw_chars: rawChars,
      filtered_chars: filteredChars,
      raw_lines: rawLines.length,
      filtered_lines: output ? output.split('\n').length : 0,
      saved_chars: savedChars,
      saved_pct: savedPct,
      preserved_error_lines: errorLines.length
    }
  };
}

const DEFAULT_MASK_EXEMPT_TOOLS = new Set([
  'activate_skill',
  'ask_user',
  'enter_plan_mode',
  'exit_plan_mode',
  'pilah_verify',
  'pilah_evidence'
]);

function estTokensApprox(text) {
  return text ? Math.max(1, Math.round(String(text).length / 3.8)) : 0;
}

/**
 * Hybrid Backward Scanned FIFO Tool Output Masking (adapted from gemini-cli toolOutputMaskingService).
 * Protects the latest turn, exempt high-signal tools, and outputs containing errors,
 * while masking older bulky tool outputs once protection & prunable thresholds are exceeded.
 */
export function maskToolOutputHistory(turns, {
  protectionThresholdTokens = 50000,
  minPrunableTokens = 30000,
  protectLatestTurn = true,
  exemptTools = DEFAULT_MASK_EXEMPT_TOOLS,
} = {}) {
  if (!Array.isArray(turns)) throw new Error('turns must be an array');
  const exempt = exemptTools instanceof Set ? exemptTools : new Set(exemptTools || []);
  const cloned = turns.map(t => ({ ...t }));
  const total = cloned.length;
  if (total === 0) return { turns: cloned, maskedCount: 0, tokensSaved: 0, protectedTokens: 0 };

  let keptTokens = 0;
  const prunableIndices = [];
  let prunableTokens = 0;

  for (let i = total - 1; i >= 0; i--) {
    const turn = cloned[i];
    const tool = String(turn.tool || '');
    const content = typeof turn.output === 'string' ? turn.output : '';
    const tokens = estTokensApprox(content);
    const isLatest = protectLatestTurn && i === total - 1;
    const isExempt = exempt.has(tool) || turn.alreadyMasked === true || ERROR_LINE_RE.test(content);

    if (isLatest || isExempt || keptTokens < protectionThresholdTokens) {
      keptTokens += tokens;
    } else if (tokens > 80) {
      prunableIndices.push({ index: i, tokens, chars: content.length, tool: tool || 'tool' });
      prunableTokens += tokens;
    }
  }

  if (prunableTokens < minPrunableTokens) {
    return { turns: cloned, maskedCount: 0, tokensSaved: 0, protectedTokens: keptTokens };
  }

  let maskedCount = 0;
  let tokensSaved = 0;
  for (const item of prunableIndices) {
    const placeholder = `[tool_output_masked: ${item.tool} | ${item.tokens} tokens | ${item.chars} chars]`;
    const saved = Math.max(0, item.tokens - estTokensApprox(placeholder));
    if (saved > 0) {
      cloned[item.index].output = placeholder;
      cloned[item.index].alreadyMasked = true;
      maskedCount++;
      tokensSaved += saved;
    }
  }

  return {
    turns: cloned,
    maskedCount,
    tokensSaved,
    protectedTokens: keptTokens
  };
}
