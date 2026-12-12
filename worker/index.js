/**
 * Primal Color — Cloudflare Worker Entry
 *
 * Serves static assets via Cloudflare Workers Static Assets (env.ASSETS) and
 * provides lightweight API endpoints:
 *   - GET  /api/health    — service & feedback relay status check
 *   - POST /api/feedback  — validates playtest bug/feature reports and opens
 *                           labeled GitHub Issues when GITHUB_FEEDBACK_TOKEN is set.
 */

const ALLOWED_CATEGORIES = {
  bug: { prefix: 'Bug', label: 'bug' },
  idea: { prefix: 'Idea', label: 'enhancement' },
  balance: { prefix: 'Balance', label: 'balance' },
};

const MAX_BODY_BYTES = 12 * 1024;
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX_REQUESTS = 6;
const ipHits = new Map();

function isAllowedOrigin(origin, requestUrl) {
  if (!origin) return true;
  try {
    const parsed = new URL(origin);
    const reqOrigin = new URL(requestUrl).origin;
    if (origin === reqOrigin) return true;
    if (origin === 'https://mickeywilliamson.github.io') return true;
    if (origin === 'https://primalcolor.mickeywilliamson3d.com') return true;
    if (parsed.protocol === 'https:' && parsed.hostname.endsWith('.workers.dev')) return true;
    if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') return true;
  } catch {
    return false;
  }
  return false;
}

function corsHeaders(request) {
  const origin = request.headers.get('Origin') || '';
  const headers = {
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
  if (origin && isAllowedOrigin(origin, request.url)) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  return headers;
}

function jsonResponse(data, status, request) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...corsHeaders(request),
    },
  });
}

function checkRateLimit(ip) {
  const now = Date.now();
  const key = ip || 'unknown';
  const prev = (ipHits.get(key) || []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (prev.length >= RATE_MAX_REQUESTS) {
    ipHits.set(key, prev);
    return false;
  }
  prev.push(now);
  ipHits.set(key, prev);
  // Keep memory bounded across long-lived isolates
  if (ipHits.size > 500) {
    for (const [k, list] of ipHits) {
      const fresh = list.filter((ts) => now - ts < RATE_WINDOW_MS);
      if (fresh.length === 0) ipHits.delete(k);
      else ipHits.set(k, fresh);
    }
  }
  return true;
}

function cleanText(val, maxLen) {
  if (typeof val !== 'string') return '';
  return val.replace(/\r\n/g, '\n').trim().slice(0, maxLen);
}

function cleanInline(val, maxLen) {
  return cleanText(val, maxLen).replace(/[\n\r|]+/g, ' ');
}

function buildIssueTitle(prefix, message) {
  const firstLine = message.split('\n')[0].replace(/\s+/g, ' ').trim();
  const summary = firstLine.length > 68 ? `${firstLine.slice(0, 65).trimEnd()}...` : firstLine;
  return `[${prefix}] ${summary || 'Player Feedback'}`;
}

function buildIssueBody({ categoryInfo, author, message, meta }) {
  const safeMeta = meta && typeof meta === 'object' ? meta : {};
  const lines = [
    `### ${categoryInfo.prefix} Report`,
    '',
    message,
    '',
    '---',
    '### Playtest Diagnostics',
    '| Field | Value |',
    '| :--- | :--- |',
    `| **From** | ${author || 'Anonymous Player'} |`,
    `| **Category** | ${categoryInfo.prefix} |`,
    `| **Version** | ${cleanInline(safeMeta.version, 24) || 'unknown'} |`,
    `| **Screen / State** | ${cleanInline(safeMeta.screen, 48) || 'unknown'} |`,
    `| **Mode / Arena** | ${cleanInline(safeMeta.mode, 64) || 'n/a'} |`,
    `| **Input** | ${cleanInline(safeMeta.input, 24) || 'unknown'} |`,
    `| **Viewport** | ${cleanInline(safeMeta.viewport, 48) || 'unknown'} |`,
    `| **PWA Standalone** | ${safeMeta.standalone ? 'Yes' : 'No'} |`,
    `| **Origin** | ${cleanInline(safeMeta.origin, 120) || 'unknown'} |`,
  ];
  return lines.join('\n');
}

async function createGitHubIssue({ token, repo, title, body, labels }) {
  const url = `https://api.github.com/repos/${repo}/issues`;
  const baseHeaders = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'Content-Type': 'application/json',
    'User-Agent': 'PrimalColor-Feedback-Worker',
    'X-GitHub-Api-Version': '2022-11-28',
  };

  let res = await fetch(url, {
    method: 'POST',
    headers: baseHeaders,
    body: JSON.stringify({ title, body, labels }),
  });

  // If custom labels are rejected by token permissions, retry once without labels
  if (res.status === 422 && labels?.length) {
    res = await fetch(url, {
      method: 'POST',
      headers: baseHeaders,
      body: JSON.stringify({ title, body }),
    });
  }

  return res;
}

async function handleFeedbackPost(request, env) {
  const origin = request.headers.get('Origin') || '';
  if (origin && !isAllowedOrigin(origin, request.url)) {
    return jsonResponse({ ok: false, code: 'forbidden_origin', error: 'Origin not allowed.' }, 403, request);
  }

  const contentLength = Number(request.headers.get('Content-Length') || 0);
  if (contentLength > MAX_BODY_BYTES) {
    return jsonResponse({ ok: false, code: 'payload_too_large', error: 'Feedback message is too large.' }, 413, request);
  }

  let payload;
  try {
    const raw = await request.text();
    if (raw.length > MAX_BODY_BYTES) {
      return jsonResponse({ ok: false, code: 'payload_too_large', error: 'Feedback message is too large.' }, 413, request);
    }
    payload = JSON.parse(raw);
  } catch {
    return jsonResponse({ ok: false, code: 'invalid_json', error: 'Invalid feedback payload.' }, 400, request);
  }

  // Silently accept honeypot bot submissions without creating GitHub issues
  if (typeof payload?.website === 'string' && payload.website.trim().length > 0) {
    return jsonResponse({ ok: true, accepted: true }, 200, request);
  }

  const categoryKey = typeof payload?.category === 'string' ? payload.category.toLowerCase().trim() : '';
  const categoryInfo = ALLOWED_CATEGORIES[categoryKey];
  if (!categoryInfo) {
    return jsonResponse({ ok: false, code: 'invalid_category', error: 'Choose Bug, Idea, or Balance.' }, 400, request);
  }

  const message = cleanText(payload?.message, 1500);
  if (message.length < 5) {
    return jsonResponse(
      { ok: false, code: 'message_too_short', error: 'Please write at least 5 characters.' },
      400,
      request
    );
  }

  const author = cleanInline(payload?.author, 40);
  const ip = request.headers.get('CF-Connecting-IP') || request.headers.get('X-Forwarded-For') || '';
  if (!checkRateLimit(ip)) {
    return jsonResponse(
      { ok: false, code: 'rate_limited', error: 'Too many submissions — please try again in a few minutes.' },
      429,
      request
    );
  }

  const token = env?.GITHUB_FEEDBACK_TOKEN;
  if (!token) {
    return jsonResponse(
      { ok: false, code: 'not_configured', error: 'Direct GitHub issue relay is not configured yet.' },
      503,
      request
    );
  }

  const repo = env?.GITHUB_REPO || 'MickeyWilliamson/PrimalColor';
  const title = buildIssueTitle(categoryInfo.prefix, message);
  const body = buildIssueBody({ categoryInfo, author, message, meta: payload?.meta });
  const labels = ['playtest-feedback', categoryInfo.label];

  try {
    const ghRes = await createGitHubIssue({ token, repo, title, body, labels });
    if (!ghRes.ok) {
      return jsonResponse(
        { ok: false, code: 'upstream_error', error: 'Could not reach GitHub right now.' },
        502,
        request
      );
    }
    const created = await ghRes.json();
    return jsonResponse(
      {
        ok: true,
        issueNumber: created.number,
        issueUrl: created.html_url,
      },
      201,
      request
    );
  } catch {
    return jsonResponse(
      { ok: false, code: 'upstream_error', error: 'Could not reach GitHub right now.' },
      502,
      request
    );
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/api/health') {
      if (request.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: corsHeaders(request) });
      }
      return jsonResponse(
        {
          ok: true,
          service: 'primal-color',
          version: '3.4',
          feedbackConfigured: Boolean(env?.GITHUB_FEEDBACK_TOKEN),
        },
        200,
        request
      );
    }

    if (url.pathname === '/api/feedback') {
      if (request.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: corsHeaders(request) });
      }
      if (request.method === 'POST') {
        return handleFeedbackPost(request, env);
      }
      return jsonResponse({ ok: false, code: 'method_not_allowed', error: 'Use POST.' }, 405, request);
    }

    if (env?.ASSETS) {
      return env.ASSETS.fetch(request);
    }
    return new Response('Not Found', { status: 404 });
  },
};
