const STOP = new Set([
  'a','an','and','are','as','at','be','been','being','by','can','could',
  'did','do','does','doing','for','from','had','has','have','having','how',
  'i','if','in','into','is','it','its','may','might','me','my','of','on',
  'or','our','ours','please','should','the','their','them','there','these',
  'this','those','to','was','we','were','what','when','where','which',
  'who','will','with','would','you','your',
  'agar','akan','aku','anda','atau','bagi','bahwa','belum','bisa','buat',
  'dan','dari','dengan','di','dia','dalam','guna','ia','ini','itu','jadi',
  'jika','juga','ke','kepada','ketika','karena','kami','kamu','kan','kita',
  'lebih','maka','maupun','melalui','memang','mereka','oleh','pada','para',
  'saat','saja','saya','sebagai','secara','sebuah','semua','serta','sudah',
  'supaya','tak','telah','tentang','terhadap','tidak','untuk','yang',
  'tolong','mohon','bantu','bantuan','orang','lain',
  'build','implement','create','make','write','add','fix','run','change',
  'modify','edit','update','using','use','work','working','task','project',
  'application','system','one','two','single','known','small','simple',
  'local','isolated','several','many','multiple','before','after','please'
]);

const MAX_TASK_CHARS = 4000;
const MAX_SKILLS = 200;
const MAX_RESULTS = 2;

const WORD_MAP = new Map([
  ['dependencies', 'dependency'],
  ['dependensi', 'dependency'],
  ['ketergantungan', 'dependency'],
  ['dependent', 'dependency'],
  ['dependents', 'dependency'],
  ['dampak', 'impact'],
  ['pengaruh', 'impact'],
  ['terdampak', 'affected'],
  ['blast-radius', 'impact'],
  ['lintas', 'cross'],
  ['beberapa', 'multiple'],
  ['mengubah', 'change'],
  ['perubahan', 'change'],
  ['diubah', 'change'],
  ['ubah', 'change'],
  ['refactoring', 'refactor'],
  ['refactored', 'refactor'],
  ['menelusuri', 'trace'],
  ['telusuri', 'trace'],
  ['penelusuran', 'trace'],
  ['tracing', 'trace'],
  ['traced', 'trace'],
  ['menganalisis', 'analyze'],
  ['analisis', 'analyze'],
  ['analisa', 'analyze'],
  ['analysis', 'analyze'],
  ['analyses', 'analyze'],
  ['memetakan', 'map'],
  ['pemetaan', 'map'],
  ['mapping', 'map'],
  ['mapped', 'map'],
  ['konteks', 'context'],
  ['kode', 'code'],
  ['berkas', 'file'],
  ['mencari', 'find'],
  ['cari', 'find'],
  ['mengambil', 'retrieve'],
  ['ambil', 'retrieve'],
  ['retrieval', 'retrieve'],
  ['relevant', 'relevant'],
  ['relevan', 'relevant'],
  ['ketidakpastian', 'uncertainty'],
  ['ketidakjelasan', 'uncertainty'],
  ['uncertain', 'uncertainty'],
  ['unclear', 'uncertainty'],
  ['komponen', 'component'],
  ['halaman', 'page'],
  ['tampilan', 'interface'],
  ['pengguna', 'user'],
  ['akun', 'account'],
  ['keamanan', 'security'],
  ['izin', 'permission'],
  ['hak', 'permission'],
  ['mengakses', 'access'],
  ['akses', 'access'],
  ['masuk', 'login'],
  ['perbaiki', 'fix'],
  ['memperbaiki', 'fix'],
  ['tambahkan', 'add'],
  ['pengujian', 'testing'],
  ['migrasi', 'migration'],
  ['basis', 'database'],
  ['indeks', 'index'],
  ['otomatis', 'automation']
]);

const GROUPS = [
  ['auth','authentication','login','signin','masuk','otentikasi'],
  ['authorization','authorize','permission','access','akses','hakakses','izin','otorisasi'],
  ['user','users','pengguna','akun','account','accounts','customer','pelanggan'],
  ['database','databases','db','basisdata','sql','postgres','postgresql','mysql','migration','migrations','schema','skema','migrasi'],
  ['frontend','ui','interface','tampilan','antarmuka','view','component','components','komponen','halaman','panel','page'],
  ['backend','server','api','endpoint','controller','controllers','layanan','service','services'],
  ['validation','validate','validator','validasi','form','forms','input'],
  ['security','secure','vulnerability','vulnerabilities','keamanan','audit','threat','ancaman'],
  ['testing','test','tests','pengujian','ujian','uji','tes','e2e','browser','playwright','otomatis','automatic','automation'],
  ['documentation','docs','document','readme','dokumentasi','panduan','petunjuk'],
  ['deploy','deployment','release','hosting','publishing','rilis','terbitkan','produksi'],
  ['performance','optimize','optimization','optimasi','performa','kinerja','latency','cache'],
  ['bug','debug','debugging','error','issue','masalah'],
  ['image','images','gambar','foto','photo','media'],
  ['workflow','pipeline','automate','otomatisasi','alur','ci','cd','actions'],
  ['dependency','dependencies','dependensi','ketergantungan','dependent','dependents'],
  ['impact','dampak','pengaruh','affected','affect','effect','effects','blast','radius','terdampak'],
  ['context','konteks'],
  ['trace','tracing','traced','telusuri','penelusuran'],
  ['refactor','refactoring'],
  ['retrieve','retrieval','find','search','lookup','pencarian'],
  ['map','mapping','mapped','pemetaan'],
  ['change','changing','changed','perubahan','mengubah']
];

const ALIAS = new Map();
for (const group of GROUPS) {
  for (const word of group) ALIAS.set(word, group);
}

const GENERIC_MATCH_TERMS = new Set([
  'code','file','cross','multiple','change','uncertainty','uncertain',
  'project','task','application','system','work','one','single','known',
  'small','simple','local','isolated','several','many','before','after'
]);

function normalizeToken(token) {
  let value = token.toLowerCase().normalize('NFKC');
  if (WORD_MAP.has(value)) return WORD_MAP.get(value);

  if (value.length > 4 && value.endsWith('ies')) {
    value = value.slice(0, -3) + 'y';
  } else if (value.length > 4 && value.endsWith('s') && !value.endsWith('ss')) {
    value = value.slice(0, -1);
  }

  return value;
}

function terms(value) {
  const raw = String(value || '').toLowerCase().normalize('NFKC');
  const tokens = raw.match(/[\p{L}\p{N}]+(?:[+#]+)?/gu) || [];

  return tokens
    .map(normalizeToken)
    .filter(token => token.length > 1 && !STOP.has(token));
}

function match(queryTerm, skillTerms) {
  const aliases = ALIAS.get(queryTerm) || [queryTerm];

  for (const alias of aliases) {
    if (skillTerms.has(alias)) return alias === queryTerm ? 1 : 0.72;
  }

  return 0;
}

function fieldScore(query, fieldTerms, weight) {
  let score = 0;
  let matched = 0;
  let exact = 0;

  for (const queryTerm of query) {
    const strength = match(queryTerm, fieldTerms);
    if (!strength) continue;

    score += weight * (weight > 2 && strength !== 1 ? 0.25 : strength);
    matched++;
    if (strength === 1) exact++;
  }

  return { score, matched, exact };
}

function detectTaskIntent(task) {
  const raw = String(task || '').toLowerCase().normalize('NFKC');

  const crossFile = /\b(?:cross[\s-]*file|across\s+(?:multiple\s+)?files?|multi[\s-]*files?|multiple\s+files?|several\s+files?|more\s+than\s+one\s+file|lintas\s+(?:file|berkas)|antar\s*file|beberapa\s+(?:file|berkas)|lebih\s+dari\s+satu\s+(?:file|berkas))\b/u.test(raw);

  const dependency = /\b(?:dependenc(?:y|ies)|dependensi|ketergantungan|dependent\s+files?|dependency\s+(?:map|mapping|graph))\b/u.test(raw);

  const impact = /\b(?:impact|blast[\s-]*radius|affected\s+files?|change\s+impact|dampak|pengaruh|terdampak|cakupan\s+dampak)\b/u.test(raw);

  const context = /\b(?:codebase\s+context|code\s+context|context\s+retrieval|retrieve.{0,40}code|relevant\s+code\s+context|konteks\s+(?:kode|proyek|codebase)|cari\s+konteks|ambil\s+konteks|pencarian\s+konteks)\b/u.test(raw);

  const uncertainty = /\b(?:uncertain|uncertainty|unclear|unknown\s+dependenc(?:y|ies)|ambiguous|tidak\s+pasti|belum\s+jelas|ketidakpastian|ketidakjelasan)\b/u.test(raw);

  const investigation = /\b(?:trace|tracing|map|mapping|analy[sz]e|analysis|review|assess|refactor|refactoring|change|changing|modify|modifying|telusuri|menelusuri|analisis|analisa|menganalisis|memetakan|perubahan|mengubah|meninjau|menilai)\b/u.test(raw);

  const routine = /\b(?:typo|spelling\s+mistake|button\s+label|label\s+text|isolated\s+heading|heading\s+text\s+only|rename\s+(?:one\s+)?local\s+variable|single\s+variable|ganti\s+(?:teks|label)|ubah\s+(?:teks|label)|salah\s+ketik|satu\s+label|judul\s+saja)\b/u.test(raw);

  const evidence = [
    crossFile,
    dependency,
    impact,
    context,
    uncertainty,
    investigation
  ].filter(Boolean).length;

  const pilahEligible =
    (crossFile && (dependency || impact || context || uncertainty || investigation)) ||
    (dependency && (context || impact || investigation)) ||
    (impact && investigation);

  return {
    cross_file: crossFile,
    dependency,
    impact,
    context,
    uncertainty,
    investigation,
    routine,
    pilah_eligible: pilahEligible,
    evidence
  };
}

function isPilahSkill(skill) {
  return skill.name === 'pilah' ||
    skill.name.startsWith('pilah:') ||
    /\bPILAH\b/i.test(skill.description);
}

export function rankSkills({
  task,
  skills = [],
  usage = {},
  maxResults = MAX_RESULTS,
  threshold = 1.2,
  allowRoutine = false
} = {}) {
  if (typeof task !== 'string' || task.length > MAX_TASK_CHARS) {
    throw Error('task must be a string up to 4000 characters');
  }
  if (!Array.isArray(skills) || skills.length > MAX_SKILLS) {
    throw Error('skills must contain at most 200 entries');
  }
  if (!usage || typeof usage !== 'object' || Array.isArray(usage) ||
      (Object.getPrototypeOf(usage) !== Object.prototype &&
       Object.getPrototypeOf(usage) !== null)) {
    throw Error('usage must be a plain object');
  }
  if (!Number.isSafeInteger(maxResults) || maxResults < 1 || maxResults > MAX_RESULTS) {
    throw Error('maxResults must be 1 or 2');
  }
  if (typeof threshold !== 'number' || !Number.isFinite(threshold) ||
      threshold < 1 || threshold > 20) {
    throw Error('threshold must be between 1 and 20');
  }

  const intent = detectTaskIntent(task);

  if (intent.routine && !allowRoutine &&
      !intent.cross_file && !intent.dependency && !intent.impact && !intent.context) {
    return {
      status: 'skipped',
      reason: 'Routine isolated text or naming change; Skill discovery is unnecessary.',
      recommendations: []
    };
  }

  const query = [...new Set(terms(task))];
  if (!query.length) {
    return {
      status: 'skipped',
      reason: 'No meaningful task terms were found.',
      recommendations: []
    };
  }

  if (!allowRoutine && query.length < 3) {
    return {
      status: 'skipped',
      reason: 'Task description is too short for reliable Skill matching.',
      recommendations: []
    };
  }

  const ranked = [];

  for (const skill of skills) {
    if (skill?.disableModelInvocation === true) continue;

    if (!skill ||
        typeof skill.name !== 'string' ||
        skill.name.length > 128 ||
        !/^[a-z0-9]+(?:-[a-z0-9]+)*(?::[a-z0-9]+(?:-[a-z0-9]+)*)?$/.test(skill.name) ||
        typeof skill.description !== 'string' ||
        skill.description.length > 1024) {
      continue;
    }

    const pilah = isPilahSkill(skill);
    if (pilah && !intent.pilah_eligible) continue;

    const skillQuery = query.filter(term =>
      !GENERIC_MATCH_TERMS.has(term) || (pilah && term === 'uncertainty')
    );
    if (skillQuery.length < 2) continue;

    const nameTerms = new Set(terms(skill.name.replace(/[-:]/g, ' ')));
    const descriptionTerms = new Set(terms(skill.description));

    const nameScore = fieldScore(skillQuery, nameTerms, 4.2);
    const descriptionScore = fieldScore(skillQuery, descriptionTerms, 1.35);

    const matched = new Set(
      skillQuery.filter(term => match(term, nameTerms) || match(term, descriptionTerms))
    );
    const coverage = matched.size / skillQuery.length;

    const usageCount =
      Number.isSafeInteger(usage[skill.name.toLowerCase()]) &&
      usage[skill.name.toLowerCase()] > 0
        ? Math.min(usage[skill.name.toLowerCase()], 1000)
        : 0;

    const usageBoost = Math.min(0.6, Math.log1p(usageCount) * 0.12);
    const workspaceBoost = skill.source === 'workspace' ? 0.2 : 0;

    const browserIntent = skillQuery.some(term =>
      ['browser', 'playwright'].includes(term)
    );
    const browserSupport = [...nameTerms, ...descriptionTerms].some(term =>
      ['browser', 'playwright', 'e2e'].includes(term)
    );
    const browserPenalty = browserIntent && !browserSupport ? 2.5 : 0;

    const intentBoost = pilah && intent.pilah_eligible
      ? Math.min(2.4, intent.evidence * 0.8)
      : 0;

    const rawScore =
      nameScore.score +
      descriptionScore.score +
      intentBoost;

    const score = Math.max(
      0,
      Math.min(
        10,
        rawScore / Math.max(2, Math.sqrt(skillQuery.length)) * 2 +
          usageBoost +
          workspaceBoost -
          browserPenalty
      )
    );

    if (score < threshold || matched.size < 2 || coverage < 0.18) continue;

    const strongPilahEvidence =
      pilah &&
      intent.pilah_eligible &&
      intent.evidence >= 2 &&
      matched.size >= 2 &&
      coverage >= 0.2 &&
      score >= 1.6;

    const confidence =
      (matched.size >= 3 && coverage >= 0.3 && score >= 1.5) ||
      strongPilahEvidence
        ? 'high'
        : matched.size >= 2 && coverage >= 0.2
          ? 'medium'
          : 'low';

    if (confidence === 'low') continue;

    ranked.push({
      name: skill.name,
      description: skill.description,
      source: skill.source || 'unknown',
      score: Number(score.toFixed(3)),
      confidence,
      matched_terms: matched.size,
      coverage: Number(coverage.toFixed(3)),
      match_basis: {
        name_terms: nameScore.matched,
        description_terms: descriptionScore.matched,
        exact_name_terms: nameScore.exact,
        usage_count: usageCount,
        ...(pilah ? {
          intent: {
            eligible: intent.pilah_eligible,
            evidence: intent.evidence,
            cross_file: intent.cross_file,
            dependency: intent.dependency,
            impact: intent.impact,
            context: intent.context,
            uncertainty: intent.uncertainty,
            investigation: intent.investigation
          }
        } : {})
      }
    });
  }

  ranked.sort((a, b) =>
    b.score - a.score ||
    b.matched_terms - a.matched_terms ||
    a.name.localeCompare(b.name)
  );

  const recommendations = ranked.slice(0, maxResults);

  if (!recommendations.length) {
    return {
      status: 'no_match',
      reason: 'No Skill met the deterministic relevance and intent requirements.',
      recommendations: []
    };
  }

  return {
    status: 'recommended',
    confidence: recommendations[0].confidence,
    reason: 'Matched meaningful task terms, bounded bilingual synonyms, and task-specific intent.',
    recommendations
  };
}
