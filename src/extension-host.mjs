const ID_RE = /^[a-z0-9][a-z0-9._-]{1,63}$/;
const SEMVER_RE = /^\d+\.\d+\.\d+$/;

export const ALLOWED_EXTENSION_PERMISSIONS = Object.freeze([
  'output_filter',
  'integrity_analyzer',
  'context_enricher',
  'hook_observer'
]);
const PERM_SET = new Set(ALLOWED_EXTENSION_PERMISSIONS);

export class ExtensionHost {
  constructor() {
    this._extensions = new Map();
    this._outputFilters = new Map();
    this._integrityAnalyzers = new Map();
    this._contextEnrichers = new Map();
    this._hookObservers = new Map();
    this._errors = [];
  }

  register(manifest, setupFn) {
    if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
      throw new Error('Extension manifest must be an object');
    }
    const { id, version, permissions = [] } = manifest;
    if (typeof id !== 'string' || !ID_RE.test(id)) {
      throw new Error('Invalid extension id (must be lowercase alphanumeric/._-, 2-64 chars)');
    }
    if (typeof version !== 'string' || !SEMVER_RE.test(version)) {
      throw new Error('Extension version must be valid semver (x.y.z)');
    }
    if (!Array.isArray(permissions) || permissions.some(p => !PERM_SET.has(p))) {
      throw new Error(`Invalid extension permissions; allowed: ${ALLOWED_EXTENSION_PERMISSIONS.join(', ')}`);
    }
    if (typeof setupFn !== 'function') {
      throw new Error('Extension setupFn must be a function');
    }
    if (this._extensions.has(id)) {
      throw new Error(`Extension "${id}" is already registered`);
    }

    const granted = new Set(permissions);
    const disposers = [];
    const assertPerm = perm => {
      if (!granted.has(perm)) throw new Error(`Extension "${id}" lacks required permission "${perm}"`);
    };

    const ctx = Object.freeze({
      id,
      version,
      addOutputFilter: fn => {
        assertPerm('output_filter');
        if (typeof fn !== 'function') throw new Error('Output filter must be a function');
        const key = `${id}:${disposers.length}`;
        this._outputFilters.set(key, { extensionId: id, fn });
        disposers.push(() => this._outputFilters.delete(key));
      },
      addIntegrityAnalyzer: fn => {
        assertPerm('integrity_analyzer');
        if (typeof fn !== 'function') throw new Error('Integrity analyzer must be a function');
        const key = `${id}:${disposers.length}`;
        this._integrityAnalyzers.set(key, { extensionId: id, fn });
        disposers.push(() => this._integrityAnalyzers.delete(key));
      },
      addContextEnricher: fn => {
        assertPerm('context_enricher');
        if (typeof fn !== 'function') throw new Error('Context enricher must be a function');
        const key = `${id}:${disposers.length}`;
        this._contextEnrichers.set(key, { extensionId: id, fn });
        disposers.push(() => this._contextEnrichers.delete(key));
      },
      addHookObserver: fn => {
        assertPerm('hook_observer');
        if (typeof fn !== 'function') throw new Error('Hook observer must be a function');
        const key = `${id}:${disposers.length}`;
        this._hookObservers.set(key, { extensionId: id, fn });
        disposers.push(() => this._hookObservers.delete(key));
      },
      onDispose: fn => {
        if (typeof fn === 'function') disposers.push(fn);
      }
    });

    try {
      setupFn(ctx);
    } catch (err) {
      for (const d of disposers.reverse()) { try { d(); } catch {} }
      throw err;
    }

    this._extensions.set(id, {
      id,
      version,
      permissions: [...granted],
      registered_at: new Date().toISOString(),
      disposers
    });
    return { id, version, permissions: [...granted], active: true };
  }

  dispose(id) {
    const entry = this._extensions.get(id);
    if (!entry) return false;
    for (const d of entry.disposers.reverse()) {
      try { d(); } catch (err) { this._recordError(id, 'dispose', err); }
    }
    this._extensions.delete(id);
    return true;
  }

  _recordError(extensionId, phase, err) {
    this._errors.push({
      extension_id: extensionId,
      phase,
      message: String(err?.message || err).slice(0, 200),
      at: new Date().toISOString()
    });
    if (this._errors.length > 50) this._errors.shift();
  }

  runOutputFilters(text, meta = {}) {
    let current = String(text ?? '');
    for (const { extensionId, fn } of this._outputFilters.values()) {
      try {
        const next = fn(current, meta);
        if (typeof next === 'string') current = next;
      } catch (err) {
        this._recordError(extensionId, 'output_filter', err);
      }
    }
    return current;
  }

  runIntegrityAnalyzers(snapshot) {
    const advisories = [];
    for (const { extensionId, fn } of this._integrityAnalyzers.values()) {
      try {
        const out = fn(snapshot);
        if (out !== undefined && out !== null) advisories.push({ extension_id: extensionId, advisory: out });
      } catch (err) {
        this._recordError(extensionId, 'integrity_analyzer', err);
      }
    }
    return advisories;
  }

  runHookObservers(event) {
    for (const { extensionId, fn } of this._hookObservers.values()) {
      try {
        fn(event);
      } catch (err) {
        this._recordError(extensionId, 'hook_observer', err);
      }
    }
  }

  list() {
    return [...this._extensions.values()].map(({ id, version, permissions, registered_at }) => ({
      id, version, permissions, registered_at
    }));
  }

  recentErrors() {
    return [...this._errors];
  }
}
