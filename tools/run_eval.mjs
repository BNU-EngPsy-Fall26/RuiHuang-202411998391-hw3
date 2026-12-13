// 作业三 · 无头跑测试集：与 eval.html 用同一套 prompt / 同一套 API，方便复现与生成 CSV。
// 用法：node tools/run_eval.mjs [v1|v2]
// 特点：断点续跑——tools/out_<version>.json 里已有回答的题会跳过，只补跑失败/未跑的题。
// 输出：tools/out_<version>.json（每题回答、log_id、用时、tokens），以及终端摘要。

import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';

const version = process.argv[2] || 'v1';
const root = path.resolve(import.meta.dirname, '..');
const outFile = path.join(root, 'tools', `out_${version}.json`);

const ctx = { window: {}, console, fetch, AbortController, setTimeout, clearTimeout, Date, Math, JSON };
vm.createContext(ctx);

for (const f of ['config.js', 'persona.js', 'knowledge.js', 'skill.js', 'agent.js', 'chat.js', 'tests.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, 'js', f), 'utf8'), ctx, { filename: f });
}

const W = ctx.window;
const tests = W.TESTS;

// 读取已有结果，按 id 建索引
let prev = [];
if (fs.existsSync(outFile)) {
  try { prev = JSON.parse(fs.readFileSync(outFile, 'utf8')); } catch (e) { prev = []; }
}
const done = new Map(prev.filter((r) => r.reply && !r.error).map((r) => [r.id, r]));

console.log(`version=${version} project=${W.CONFIG.PROJECT} retrieval=${W.CONFIG.RETRIEVAL}`);
console.log('system chars:', W.Agent.buildSystem('').meta.chars, '| 已有回答:', done.size, '/', tests.length);

async function askWithRetry(t, attempt = 1) {
  try {
    return await W.Chat.askAgent([{ role: 'user', content: t.q }], { session: 'eval-' + version + '-' + t.id, version });
  } catch (e) {
    const retryable = !e.info || e.info.retryable !== false;
    if (attempt < 3 && retryable) {
      console.log(`${t.id} 第 ${attempt} 次失败（${e.message}），10 秒后重试`);
      await new Promise((r) => setTimeout(r, 10000));
      return askWithRetry(t, attempt + 1);
    }
    throw e;
  }
}

for (const t of tests) {
  if (done.has(t.id)) {
    console.log(`${t.id} skip（已有回答）`);
    continue;
  }
  const t0 = Date.now();
  try {
    const r = await askWithRetry(t);
    done.set(t.id, {
      version, id: t.id, type: t.type, question: t.q, expect: t.expect,
      reply: r.reply, log_id: r.log_id, latency_ms: Date.now() - t0,
      usage: r.usage, meta: r.meta,
    });
    console.log(`${t.id} ok ${Date.now() - t0}ms tokens=${r.usage ? r.usage.prompt_tokens + r.usage.completion_tokens : '?'} log=${r.log_id}`);
  } catch (e) {
    done.set(t.id, { version, id: t.id, type: t.type, question: t.q, expect: t.expect, error: e.message, detail: e.info || null });
    console.log(`${t.id} ERROR ${e.message} ${JSON.stringify(e.info || {})}`);
  }
  // 写完一题就落盘，避免中途失败丢结果
  const ordered = tests.map((x) => done.get(x.id)).filter(Boolean);
  fs.writeFileSync(outFile, JSON.stringify(ordered, null, 2), 'utf8');
  await new Promise((r) => setTimeout(r, 2500));
}

const ordered = tests.map((x) => done.get(x.id)).filter(Boolean);
fs.writeFileSync(outFile, JSON.stringify(ordered, null, 2), 'utf8');
console.log(`saved ${outFile} (${ordered.length} items, ${ordered.filter((x) => x.reply).length} answered)`);
