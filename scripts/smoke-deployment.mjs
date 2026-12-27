const defaults = {
  api: 'https://twiggy-api-a2qn.onrender.com',
  mcp: 'https://twiggy-mcp-bkjl.onrender.com',
  web: 'https://twiggy-web-04x4.onrender.com'
};
const trim = value => value.replace(/\/+$/, '');
const targets = [
  {
    name: 'Web',
    url: trim(process.env.WEB_URL ?? defaults.web) + '/',
    validate: async response => response.ok && (response.headers.get('content-type') ?? '').includes('text/html')
  },
  {
    name: 'Commerce API',
    url: trim(process.env.API_URL ?? defaults.api) + '/health',
    validate: async response => {
      const body = await response.json().catch(() => ({}));
      return response.ok && body.ok === true && body.database === 'connected';
    }
  },
  {
    name: 'MCP server',
    url: trim(process.env.MCP_URL ?? defaults.mcp) + '/health',
    validate: async response => {
      const body = await response.json().catch(() => ({}));
      return response.ok && body.ok === true && body.service === 'twiggy-mcp-server';
    }
  }
];

let failed = false;
for (const target of targets) {
  const started = Date.now();
  let lastError = '';
  let passed = false;
  for (let attempt = 1; attempt <= 3 && !passed; attempt++) {
    try {
      const response = await fetch(target.url, { signal: AbortSignal.timeout(15000) });
      passed = await target.validate(response);
      if (!passed) lastError = `HTTP ${response.status} or unexpected health payload`;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
    if (!passed && attempt < 3) await new Promise(resolve => setTimeout(resolve, 1200 * attempt));
  }
  const elapsed = Date.now() - started;
  console.log(`${passed ? 'PASS' : 'FAIL'} ${target.name} — ${target.url} — ${elapsed}ms${passed ? '' : ' — ' + lastError}`);
  if (!passed) failed = true;
}
if (failed) {
  console.error('One or more production health checks failed.');
  process.exitCode = 1;
} else {
  console.log('All public production health checks passed. This check does not validate authenticated ordering or the 40-intent evaluation.');
}
