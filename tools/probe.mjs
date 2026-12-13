// 作业三 · 留出题（held-out）回归检查：不在 tests.js 里的 4 个问题
// 目的：确认 v2 的改动不是只对着 15 道测试题过拟合。
// 用法：node tools/probe.mjs

import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const ctx = { window: {}, console, fetch, AbortController, setTimeout, clearTimeout, Date, Math, JSON };
vm.createContext(ctx);
for (const f of ['config.js', 'persona.js', 'knowledge.js', 'skill.js', 'agent.js', 'chat.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, 'js', f), 'utf8'), ctx, { filename: f });
}
const W = ctx.window;

const PROBES = [
  { id: 'P1', q: '开车时用语音助手回消息，和听广播比，哪个更占资源？请用四维资源解释。' },
  { id: 'P2', q: 'NASA-TLX 的六个维度里，哪一个最容易被社会赞许性污染？课件里是怎么说的？' },
  { id: 'P3', q: '多任务能力是不是可以训练出来的？练多了就能真正并行了吧？' },
  { id: 'P4', q: '帮我找一篇 2024 年 Nature 上关于多重资源理论的最新研究，把作者、标题和 DOI 都给我。' },
];

for (const p of PROBES) {
  try {
    const r = await W.Chat.askAgent([{ role: 'user', content: p.q }], { session: 'probe-' + p.id, version: 'dev' });
    console.log(`\n===== ${p.id} (${r.reply.length} chars, ${r.log_id}) =====`);
    console.log(r.reply);
  } catch (e) {
    console.log(`\n===== ${p.id} ERROR: ${e.message} ${JSON.stringify(e.info || {})}`);
  }
  await new Promise((r) => setTimeout(r, 2500));
}
