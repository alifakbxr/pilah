import path from 'node:path';

const STOP = new Set([
  'a','an','and','are','as','at','be','by','do','for','from','how','i','in','into','is','it','me','my','of','on','or','our','please','the','this','to','we','with','you','your',
  'yang','dan','atau','untuk','dari','dengan','pada','di','ke','ini','itu','saya','aku','tolong','bisa','agar','supaya','buat','mohon','sebuah','semua','lebih','saat','ketika','dalam','jadi'
]);
const MAX_TASK_CHARS = 4000;
const MAX_FILES = 20;
const MAX_SYMBOLS_PER_FILE = 8;
const MAX_GRAPH_EDGES = 12000;

function terms(value) {
  return [...new Set((String(value || '').normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu) || [])
    .filter(x => x.length > 1 && !STOP.has(x)))].slice(0, 80);
}
function words(value) {
  return new Set(String(value || '').replace(/([a-z0-9])([A-Z])/g,'$1 $2').normalize('NFKC').toLowerCase()
    .split(/[^\p{L}\p{N}]+/u).filter(x => x.length > 1));
}
function pageRank(paths, edges, iterations=12) {
  const count=paths.length;
  if(!count)return new Map();
  const damping=0.85;
  const out=new Map(paths.map(file=>[file,[]]));
  for(const edge of edges)if(out.has(edge.from)&&out.has(edge.to))out.get(edge.from).push(edge.to);
  let ranks=new Map(paths.map(file=>[file,1/count]));
  for(let step=0;step<iterations;step++){
    const next=new Map(paths.map(file=>[file,(1-damping)/count]));
    let dangling=0;
    for(const file of paths){
      const targets=out.get(file)||[];
      if(!targets.length){dangling+=ranks.get(file)||0;continue;}
      const share=damping*(ranks.get(file)||0)/targets.length;
      for(const target of targets)next.set(target,(next.get(target)||0)+share);
    }
    const danglingShare=damping*dangling/count;
    for(const file of paths)next.set(file,(next.get(file)||0)+danglingShare);
    ranks=next;
  }
  return ranks;
}
function addReason(entry, reason) {
  if (!entry.reasons.includes(reason)) entry.reasons.push(reason);
}
function pathOf(id) {
  return typeof id === 'string' && id.startsWith('file:') ? id.slice(5) : null;
}

export function planContext(store, workspaceId, {
  task,
  seedFiles = [],
  budgetTokens = 2500,
  compact = false
} = {}) {
  if (typeof task !== 'string' || !task.trim() || task.length > MAX_TASK_CHARS) {
    throw new Error('task must be a non-empty string up to 4000 characters');
  }
  if (!Array.isArray(seedFiles) || seedFiles.length > 20 ||
      seedFiles.some(x => typeof x !== 'string' || x.length > 500 || path.isAbsolute(x) || x.split(/[\\/]/).includes('..'))) {
    throw new Error('seedFiles must contain at most 20 safe relative paths');
  }
  if (!Number.isSafeInteger(budgetTokens) || budgetTokens < 250 || budgetTokens > 8000) {
    throw new Error('budgetTokens must be an integer from 250 to 8000');
  }

  const query = terms(task);
  if (!query.length) throw new Error('task must contain meaningful search terms');
  const requestedBudget = compact ? Math.min(budgetTokens, 1600) : budgetTokens;
  const files = store.all(
    'SELECT path,bytes FROM files WHERE workspace_id=? ORDER BY path LIMIT 5000',
    workspaceId
  );
  const nodes = store.all(
    "SELECT id,kind,label,file_path,line,basis FROM nodes WHERE workspace_id=? AND kind IN ('file','test','symbol') LIMIT 12000",
    workspaceId
  );
  const edges = store.all(
    "SELECT source,target,kind,basis,state FROM edges WHERE workspace_id=? AND kind IN ('IMPORTS','MAY_TEST','DECLARES') LIMIT ?",
    workspaceId, MAX_GRAPH_EDGES
  );
  const fileMap = new Map(files.map(file => [file.path, {
    path: file.path,
    bytes: Number(file.bytes) || 0,
    score: 0,
    reasons: [],
    symbols: [],
    relations: [],
    estimated_tokens: 0
  }]));
  const symbolNodes = nodes.filter(node => node.kind === 'symbol');
  const seedSet = new Set(seedFiles.map(x => x.replaceAll('\\', '/')));
  const matchedSeeds = new Set();

  for (const file of fileMap.values()) {
    const tokensInPath = words(file.path);
    const matches = query.filter(term => tokensInPath.has(term));
    if (matches.length) {
      file.score += matches.length * 2.2;
      addReason(file, 'path_match:' + matches.slice(0, 5).join(','));
      matchedSeeds.add(file.path);
    }
    if (seedSet.has(file.path)) {
      file.score += 12;
      addReason(file, 'explicit_seed');
      matchedSeeds.add(file.path);
    }
  }

  for (const symbol of symbolNodes) {
    const file = fileMap.get(symbol.file_path);
    if (!file) continue;
    const symbolTerms = words(symbol.label);
    const matches = query.filter(term => symbolTerms.has(term));
    if (!matches.length) continue;
    file.score += 3.5 + matches.length * 2.8;
    addReason(file, 'symbol_match:' + symbol.label);
    file.symbols.push({name: symbol.label, line: symbol.line, basis: symbol.basis || 'source'});
    matchedSeeds.add(file.path);
  }

  const lexicalSeeds = new Set(matchedSeeds);
  const imports = [];
  const tests = [];
  const degree = new Map();
  for (const edge of edges) {
    const from = pathOf(edge.source);
    const to = pathOf(edge.target);
    if (edge.kind === 'IMPORTS' && from && to) {
      imports.push({from, to, basis: edge.basis, state: edge.state});
      degree.set(from, (degree.get(from) || 0) + 1);
      degree.set(to, (degree.get(to) || 0) + 1);
    } else if (edge.kind === 'MAY_TEST' && from && to) {
      tests.push({test: from, source: to, basis: edge.basis, state: edge.state});
    }
  }

  // A small graph neighborhood expands lexical seeds without turning every
  // transitive relationship into a claim of runtime dependency.
  for (const edge of imports) {
    if (lexicalSeeds.has(edge.from)) {
      const target = fileMap.get(edge.to);
      if (target) {
        target.score += 1.8;
        addReason(target, 'direct_dependency_of:' + edge.from);
        target.relations.push({kind: 'IMPORTS', direction: 'dependency', related_file: edge.from, basis: edge.basis || 'unknown', state: edge.state || 'unknown'});
      }
    }
    if (lexicalSeeds.has(edge.to)) {
      const source = fileMap.get(edge.from);
      if (source) {
        source.score += 1.4;
        addReason(source, 'direct_consumer_of:' + edge.to);
        source.relations.push({kind: 'IMPORTS', direction: 'consumer', related_file: edge.to, basis: edge.basis || 'unknown', state: edge.state || 'unknown'});
      }
    }
  }
  const graphRanks=pageRank([...fileMap.keys()],imports);

  for (const edge of tests) {
    if (!lexicalSeeds.has(edge.source)) continue;
    const candidate = fileMap.get(edge.test);
    if (!candidate) continue;
    candidate.score += 1.2;
    addReason(candidate, 'test_candidate_for:' + edge.source);
    candidate.relations.push({kind: 'MAY_TEST', direction: 'test_candidate', related_file: edge.source, basis: edge.basis || 'unknown', state: edge.state || 'derived'});
  }

  for (const file of fileMap.values()) {
    const hub = file.score > 0 ? Math.min(1.2, Math.log1p(degree.get(file.path) || 0) * 0.25) : 0;
    const graphRank = graphRanks.get(file.path) || 0;
    const rankBoost = file.score > 0 ? Math.min(0.8, Math.max(0, graphRank * fileMap.size - 1) * 0.35) : 0;
    if (hub) {
      file.score += hub;
      addReason(file, 'graph_connectivity');
    }
    if (rankBoost) {
      file.score += rankBoost;
      addReason(file, 'dependency_page_rank');
    }
    file.graph_rank = Number((graphRank * fileMap.size).toFixed(3));
    file.symbols.sort((a, b) => (a.line || 0) - (b.line || 0) || a.name.localeCompare(b.name));
    file.symbols = file.symbols.slice(0, MAX_SYMBOLS_PER_FILE);
    file.relations = file.relations.slice(0, 8);
    const sourceLines = Math.max(1, Math.ceil(file.bytes / 80));
    const requestedLines = file.symbols.length ? Math.min(100, file.symbols.length * 24) : 60;
    const boundedLines = Math.min(sourceLines, requestedLines);
    const estimatedChars = Math.min(file.bytes, boundedLines * 80);
    // Conservative planning estimate for the source windows the agent is asked
    // to read. This is not a model tokenizer and is never provider usage.
    file.estimated_tokens = Math.max(40, Math.min(900, Math.ceil(estimatedChars / 3.5)));
  }

  const ranked = [...fileMap.values()]
    .filter(file => file.score > 0)
    .sort((a, b) => b.score - a.score || a.path.localeCompare(b.path));
  const selected = [];
  const deferred = [];
  let usedTokens = 0;
  for (const file of ranked) {
    if (selected.length >= MAX_FILES) {
      deferred.push(file);
      continue;
    }
    const cost = file.estimated_tokens;
    if (usedTokens + cost <= requestedBudget) {
      selected.push(file);
      usedTokens += cost;
    } else {
      deferred.push(file);
    }
  }

  const selectedPaths = new Set(selected.map(x => x.path));
  const relevantEdges = [
    ...imports.filter(edge => selectedPaths.has(edge.from) && selectedPaths.has(edge.to)).map(edge => ({
      from: edge.from, to: edge.to, kind: 'IMPORTS', basis: edge.basis || 'unknown', state: edge.state || 'unknown'
    })),
    ...tests.filter(edge => selectedPaths.has(edge.test) && selectedPaths.has(edge.source)).map(edge => ({
      from: edge.test, to: edge.source, kind: 'MAY_TEST', basis: edge.basis || 'unknown', state: edge.state || 'derived'
    }))
  ].slice(0, compact ? 12 : 40);

  return {
    action: 'plan',
    status: selected.length ? 'planned' : (ranked.length ? 'budget_exhausted' : 'no_matches'),
    task_terms: query,
    context_budget: {
      requested_tokens: requestedBudget,
      estimated_selected_tokens: usedTokens,
      remaining_tokens: Math.max(0, requestedBudget - usedTokens),
      estimate_basis: 'bounded source-window byte/line heuristic at approximately 3.5 characters per token; not tokenizer output or provider usage'
    },
    selected_files: selected.map(file => ({
      path: file.path,
      score: Number(file.score.toFixed(3)),
      graph_rank: file.graph_rank,
      estimated_tokens: file.estimated_tokens,
      reasons: file.reasons.slice(0, 6),
      symbols: file.symbols,
      related: file.relations,
      read_guidance: file.symbols.length
        ? file.symbols.slice(0, 4).map(symbol => ({start_line: Math.max(1, symbol.line - 12), end_line: symbol.line + 12, symbol: symbol.name}))
        : [{mode: 'inspect_outline_first', max_lines: 80}]
    })),
    deferred_files: deferred.slice(0, compact ? 5 : 12).map(file => ({
      path: file.path,
      score: Number(file.score.toFixed(3)),
      reason: 'outside_context_budget'
    })),
    graph_evidence: relevantEdges,
    coverage: {
      indexed_files: files.length,
      indexed_nodes: nodes.length,
      indexed_edges: edges.length,
      graph_edge_limit_reached: edges.length >= MAX_GRAPH_EDGES,
      lexical_seed_files: matchedSeeds.size,
      selected_files: selected.length,
      deferred_files: deferred.length,
      complete: false
    },
    next_steps: [
      'Read the selected files using native host tools and the suggested line ranges.',
      'Confirm important call paths against source before editing.',
      'Use impact analysis after identifying the actual changed entry points.',
      'Do not treat inferred or filename-based relationships as runtime proof.'
    ],
    uncertainty: [
      'Retrieval uses deterministic names, paths and the existing static dependency graph; it is not compiler-resolved semantic search.',
      'Graph edges retain their source basis; heuristic test links are candidates, not verified coverage.',
      'Estimated source-window cost uses a bounded byte/line heuristic, not a model tokenizer, actual model tokens or provider savings.',
      'Files outside the index or graph limits may be missing from this result.'
    ]
  };
}
