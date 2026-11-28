#!/usr/bin/env node
/**
 * 交付前密钥体检：扫描仓库内所有文本文件，发现疑似高德 Key 直接报警。
 * 白名单：.env（本地私密文件，不入库）、.env.example（值为空）。
 * 用法：node scripts/check-secrets.mjs
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const SKIP_DIRS = new Set(['node_modules', '.git', '.cache']);
const SKIP_FILES = new Set(['.env', '.env.local', '.env.production']);

// 高德 Key 形态：32 位十六进制
const KEY_RE = /\b[0-9a-f]{32}\b/g;

const findings = [];

function walk(dir) {
  for (const name of fs.readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const abs = path.join(dir, name);
    const st = fs.statSync(abs);
    if (st.isDirectory()) { walk(abs); continue; }
    if (SKIP_FILES.has(name)) continue;
    if (st.size > 2 * 1024 * 1024) continue;
    if (!/\.(html|js|mjs|cjs|ts|json|md|ya?ml|txt|css|env|example|sh)$/.test(name) && !name.startsWith('.env')) continue;

    const lines = fs.readFileSync(abs, 'utf8').split(/\r?\n/);
    lines.forEach((line, i) => {
      for (const m of line.matchAll(KEY_RE)) {
        findings.push({ file: path.relative(ROOT, abs), line: i + 1, key: m[0] });
      }
    });
  }
}

walk(ROOT);

if (!findings.length) {
  console.log('PASS  未发现明文 Key');
  process.exit(0);
}

console.error(`FAIL  发现 ${findings.length} 处疑似明文 Key：`);
for (const f of findings) console.error(`  ${f.file}:${f.line}  ${f.key.slice(0, 6)}…${f.key.slice(-4)}`);
console.error('\n前端只允许 JS Key（靠域名白名单保护），Web 服务 Key 必须留在服务端环境变量里。');
process.exit(1);
