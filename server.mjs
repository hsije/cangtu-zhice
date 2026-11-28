/**
 * 仓图智策 · 生产/演示服务器
 * ------------------------------------------------------------------
 * 设计原则：Web 服务 Key 永远不出现在浏览器。
 *
 *  - 浏览器只会拿到「JS API Key + 安全密钥」（高德 JS API 机制决定必须可见），
 *    该 Key 依靠高德控制台的域名白名单保护。
 *  - POI 检索、骑行规划等服务端接口一律走 /api/amap/* 反向代理，
 *    由本进程在出口处拼接 Web 服务 Key。
 *
 * 零依赖：只用 Node 内置模块。Node >= 18。
 * 启动：node server.mjs
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));

/* ---------------- .env（极简解析，避免引入 dotenv） ---------------- */
function loadEnv(file) {
  try {
    const txt = fs.readFileSync(path.join(ROOT, file), 'utf8');
    for (const line of txt.split(/\r?\n/)) {
      const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
      if (!m) continue;
      const val = m[2].replace(/^['"]|['"]$/g, '');
      if (process.env[m[1]] === undefined) process.env[m[1]] = val;
    }
  } catch { /* 没有 .env 时依赖真实环境变量 */ }
}
loadEnv('.env');

const PORT = Number(process.env.PORT || 8899);
const HOST = process.env.HOST || '0.0.0.0';
const JS_KEY = (process.env.AMAP_JS_KEY || '').trim();
const SEC_CODE = (process.env.AMAP_SECURITY_CODE || '').trim();
const WEB_KEY = (process.env.AMAP_WEB_KEY || '').trim();
const WEB_KEY_ALT = (process.env.AMAP_WEB_KEY_ALT || '').trim(); // 可选：备用 Key 做轮换
const AMAP_ORIGIN = 'https://restapi.amap.com';

if (!JS_KEY || !WEB_KEY) {
  console.warn('[warn] 缺少 AMAP_JS_KEY / AMAP_WEB_KEY，请复制 .env.example 为 .env 并填写');
}

/* 高德 JS SDK 会把「安全密钥」以 jscode= 参数发往 restapi.amap.com。
   如果 Web 服务 Key 与安全密钥是同一串字符，那么 Web Key 等于公开，
   服务端代理就失去了意义。启动时明确告警，/api/health 也会回报该状态。 */
const WEB_KEY_SHARED = Boolean(WEB_KEY && SEC_CODE && WEB_KEY === SEC_CODE);
if (WEB_KEY_SHARED) {
  console.warn('[warn] AMAP_WEB_KEY 与 AMAP_SECURITY_CODE 相同 —— 该 Key 会随 jscode 出现在浏览器流量里');
  console.warn('       请在控制台单独创建一个「Web 服务」类型的 Key，只填到 AMAP_WEB_KEY');
}

/* ---------------- 只允许转发这些高德接口 ---------------- */
const ALLOWED_PATHS = new Set([
  '/v3/place/around',
  '/v3/place/text',
  '/v3/geocode/geo',
  '/v3/geocode/regeo',
  '/v3/direction/walking',
  '/v3/direction/driving',
  '/v4/direction/bicycling',
  '/v3/assistant/coordinate/convert',
  '/v3/config/district'
]);

/* ---------------- 简易限流：防止代理被当成免费网关 ---------------- */
const RATE_WINDOW = 60_000;
const RATE_MAX = Number(process.env.RATE_MAX || 150);
const hits = new Map();

function rateLimited(ip) {
  const now = Date.now();
  const rec = hits.get(ip);
  if (!rec || now - rec.start > RATE_WINDOW) {
    hits.set(ip, { start: now, n: 1 });
    return false;
  }
  rec.n += 1;
  return rec.n > RATE_MAX;
}
setInterval(() => {
  const now = Date.now();
  for (const [ip, rec] of hits) if (now - rec.start > RATE_WINDOW * 2) hits.delete(ip);
}, RATE_WINDOW).unref();

/* ---------------- 静态资源 ---------------- */
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2'
};
const BLOCKED = [/^\./, /^\.env/, /^server\.mjs$/, /^Dockerfile$/, /^render\.yaml$/, /^node_modules/];

function safePath(urlPath) {
  const clean = decodeURIComponent(urlPath.split('?')[0]);
  const rel = clean === '/' ? 'index.html' : clean.replace(/^\/+/, '');
  if (BLOCKED.some((re) => re.test(rel))) return null;
  const abs = path.resolve(ROOT, rel);
  if (!abs.startsWith(ROOT + path.sep) && abs !== ROOT) return null; // 防目录穿越
  return abs;
}

function headers(res, extra = {}) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
  for (const [k, v] of Object.entries(extra)) res.setHeader(k, v);
}

function sendJson(res, code, obj) {
  headers(res, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.writeHead(code);
  res.end(JSON.stringify(obj));
}

/* ---------------- 路由 ---------------- */
const server = http.createServer(async (req, res) => {
  const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || 'unknown';
  const url = new URL(req.url, 'http://localhost');

  /* 运行时配置：只暴露 JS Key 与安全密钥 */
  if (url.pathname === '/api/config.js') {
    headers(res, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
    res.writeHead(200);
    res.end(
      'window.__CZG_CONFIG=' +
        JSON.stringify({ jsKey: JS_KEY, securityCode: SEC_CODE, apiBase: '/api/amap' }) +
        ';'
    );
    return;
  }

  /* 健康检查：只回状态，不回密钥 */
  if (url.pathname === '/api/health') {
    return sendJson(res, 200, {
      ok: true,
      mapKey: Boolean(JS_KEY),
      webKey: Boolean(WEB_KEY),
      webKeyIsolated: Boolean(WEB_KEY) && !WEB_KEY_SHARED,
      uptime: Math.round(process.uptime())
    });
  }

  /* 高德反向代理 */
  if (url.pathname.startsWith('/api/amap/')) {
    const upstreamPath = url.pathname.slice('/api/amap'.length);
    if (!ALLOWED_PATHS.has(upstreamPath)) return sendJson(res, 404, { error: 'path_not_allowed' });
    if (!WEB_KEY) return sendJson(res, 503, { error: 'web_key_missing' });
    if (rateLimited(ip)) return sendJson(res, 429, { error: 'rate_limited' });

    const params = new URLSearchParams(url.searchParams);
    params.delete('key');
    params.delete('jscode');
    params.set('key', WEB_KEY);
    if (WEB_KEY_ALT && params.get('page')) {
      /* 预留多 Key 轮换位，默认不触发 */
    }

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 9000);
    try {
      const upstream = await fetch(`${AMAP_ORIGIN}${upstreamPath}?${params}`, {
        signal: ctrl.signal,
        headers: { 'User-Agent': 'cangtu-zhice/1.0' }
      });
      const body = await upstream.text();
      headers(res, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.writeHead(upstream.status);
      res.end(body);
    } catch (e) {
      sendJson(res, 504, { error: 'upstream_timeout' });
    } finally {
      clearTimeout(timer);
    }
    return;
  }

  if (url.pathname.startsWith('/api/')) return sendJson(res, 404, { error: 'not_found' });

  /* 静态文件 */
  const abs = safePath(url.pathname);
  if (!abs) return sendJson(res, 403, { error: 'forbidden' });

  fs.stat(abs, (err, st) => {
    if (err || !st.isFile()) {
      headers(res, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.writeHead(404);
      return res.end('404');
    }
    const ext = path.extname(abs).toLowerCase();
    const isHtml = ext === '.html';
    headers(res, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': isHtml ? 'no-cache' : 'public, max-age=3600'
    });
    res.writeHead(200);
    fs.createReadStream(abs).pipe(res);
  });
});

server.listen(PORT, HOST, () => {
  console.log(`仓图智策 running  http://127.0.0.1:${PORT}/index.html`);
  console.log(`  JS Key : ${JS_KEY ? '已注入（可见，靠域名白名单保护）' : '缺失'}`);
  console.log(`  Web Key: ${WEB_KEY ? '仅服务端持有（浏览器不可见）' : '缺失'}`);
  if (WEB_KEY_SHARED) console.log('  隔离状态: 未隔离 —— Web Key 与安全密钥相同，浏览器可通过 jscode 看到它');
});
