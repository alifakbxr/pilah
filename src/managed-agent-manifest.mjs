// P3: Remote Managed Agent Manifest Generator (antigravity-preview-09-2026)
// Zero external dependencies; validates IDs, tools, and domain allowlists strictly.

const SAFE_ID = /^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$/;
const SAFE_DOMAIN = /^(?:\*\.)?[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;
const ALLOWED_TOOLS = new Set(['code_execution', 'google_search', 'url_context']);

export function generateManagedAgentManifest({
  id,
  description,
  baseAgent = 'antigravity-preview-09-2026',
  tools = ['code_execution'],
  allowlistDomains = [],
} = {}) {
  if (typeof id !== 'string' || !SAFE_ID.test(id)) {
    throw new Error('Manifest id must be lowercase alphanumeric/hyphen (3-64 chars)');
  }
  if (typeof description !== 'string' || !description.trim() || description.length > 240 || /[\r\n]/.test(description)) {
    throw new Error('Manifest description must be a bounded single-line string');
  }
  if (!Array.isArray(tools) || tools.length === 0 || tools.some(t => !ALLOWED_TOOLS.has(t))) {
    throw new Error('Manifest tools must be a non-empty subset of code_execution, google_search, url_context');
  }
  if (!Array.isArray(allowlistDomains) || allowlistDomains.length > 30) {
    throw new Error('allowlistDomains must be an array of at most 30 domains');
  }
  for (const domain of allowlistDomains) {
    if (typeof domain !== 'string' || !SAFE_DOMAIN.test(domain)) {
      throw new Error(`Unsafe or invalid allowlist domain: ${domain}`);
    }
  }

  const lines = [
    `id: ${JSON.stringify(id)}`,
    `description: ${JSON.stringify(description.trim())}`,
    `base_agent: ${baseAgent}`,
    'tools:',
    ...tools.map(t => `  - type: ${JSON.stringify(t)}`),
    'environment:',
    '  type: "remote"',
    '  sources: []',
    '  network:',
    '    allowlist:',
    ...(allowlistDomains.length
      ? allowlistDomains.map(d => `      - domain: ${JSON.stringify(d)}`)
      : ['      []']),
  ];
  return lines.join('\n') + '\n';
}
