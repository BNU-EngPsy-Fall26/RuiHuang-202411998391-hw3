// 把人工判分写回服务器，并生成 eval_<version>.csv
// 用法：node tools/export_eval.mjs v1
// 前提：tools/out_<version>.json 与 tools/labels_<version>.json 已存在。

import fs from 'node:fs';
import path from 'node:path';

const version = process.argv[2] || 'v1';
const root = path.resolve(import.meta.dirname, '..');

const out = JSON.parse(fs.readFileSync(path.join(root, 'tools', `out_${version}.json`), 'utf8'));
const labels = JSON.parse(fs.readFileSync(path.join(root, 'tools', `labels_${version}.json`), 'utf8'));

const configSrc = fs.readFileSync(path.join(root, 'js', 'config.js'), 'utf8');
const LAB = configSrc.match(/LAB:\s*'([^']+)'/)[1];
const PROJECT = configSrc.match(/PROJECT:\s*'([^']+)'/)[1];

// 1) 标签写回服务器（有 log_id 的才写）
for (const r of out) {
  if (!r.log_id || !labels[r.id]) continue;
  const res = await fetch(LAB + '/api/hw3/label', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ project: PROJECT, log_id: r.log_id, label: labels[r.id].label, note: labels[r.id].note }),
  });
  const text = await res.text();
  console.log(`${r.id} label=${labels[r.id].label} -> ${res.status} ${text.slice(0, 120)}`);
}

// 2) 生成 CSV
const q = (s) => '"' + String(s == null ? '' : s).replace(/"/g, '""') + '"';
const head = ['version', 'id', 'type', 'question', 'expect', 'reply', 'label', 'label_note', 'log_id', 'latency_ms', 'prompt_chars', 'prompt_tokens', 'completion_tokens'].join(',');
const lines = [head].concat(out.map((r) => [
  r.version || version,
  r.id,
  r.type,
  q(r.question),
  q(r.expect),
  q(r.reply || r.error || ''),
  labels[r.id] ? labels[r.id].label : '',
  q(labels[r.id] ? labels[r.id].note : ''),
  r.log_id || '',
  Math.round(r.latency_ms || 0),
  r.meta ? r.meta.chars : '',
  r.usage ? r.usage.prompt_tokens : '',
  r.usage ? r.usage.completion_tokens : '',
].join(',')));

const file = path.join(root, `eval_${version}.csv`);
fs.writeFileSync(file, '\ufeff' + lines.join('\n') + '\n', 'utf8');
console.log('saved', file);
