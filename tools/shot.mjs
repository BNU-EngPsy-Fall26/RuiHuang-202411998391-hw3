// 作业三 · 浏览器冒烟测试 + 截图（开发用，不参与网页运行）
// 用法：node tools/shot.mjs
// 做三件事：① 用 Edge 无头打开 index.html，抓控制台报错；② 真实问一句并截图；③ 再追问一句验证多轮记忆。
// 依赖：本机 Edge（msedge.exe）+ Node 内置 WebSocket / fetch（Node ≥ 22）。

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const port = 9333;
const profile = path.join(root, 'tools', '.edge-profile');
const url = 'file:///' + path.join(root, 'index.html').replace(/\\/g, '/');

fs.mkdirSync(path.join(root, 'docs'), { recursive: true });

const proc = spawn(edge, [
  '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
  '--remote-debugging-port=' + port, '--user-data-dir=' + profile,
  '--window-size=1440,940', url,
], { stdio: 'ignore' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getTarget() {
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/json/list`);
      const list = await r.json();
      const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) return page;
    } catch (e) { /* 还没起来 */ }
    await sleep(250);
  }
  throw new Error('连不上 Edge 调试端口');
}

const target = await getTarget();
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

let seq = 0;
const pending = new Map();
const errors = [];
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
  if (m.method === 'Runtime.exceptionThrown') errors.push('exception: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push('console.error: ' + m.params.args.map((a) => a.value || a.description).join(' '));
  if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errors.push('log: ' + m.params.entry.text);
};
function send(method, params = {}) {
  return new Promise((res) => {
    const id = ++seq;
    pending.set(id, res);
    ws.send(JSON.stringify({ id, method, params }));
  });
}
async function evalJs(expression) {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 300));
  return r.result?.result?.value;
}
async function shot(file) {
  const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  fs.writeFileSync(path.join(root, 'docs', file), Buffer.from(r.result.data, 'base64'));
  console.log('saved docs/' + file);
}

await send('Runtime.enable');
await send('Log.enable');
await send('Page.enable');
await sleep(1200);

// 1) 首页截图
await shot('app-home.png');

// 2) 问一句：真实走 API
const ok = await evalJs(`(() => {
  const q = document.querySelector('#q');
  q.value = '为什么说负荷与绩效可以解离？请用 ICU 护士的例子讲清楚。';
  q.dispatchEvent(new Event('input'));
  document.querySelector('#form').requestSubmit();
  return true;
})()`);
console.log('submitted:', ok);
console.log('browser meta:', await evalJs(`JSON.stringify(window.Agent.buildSystem('为什么说负荷与绩效可以解离？请用 ICU 护士的例子讲清楚。').meta)`));

let answered = false;
for (let i = 0; i < 120; i++) {
  await sleep(500);
  const state = await evalJs(`(() => {
    const bots = [...document.querySelectorAll('.msg.bot')];
    const last = bots[bots.length - 1];
    if (!last) return 'none';
    if (last.classList.contains('err')) return 'error';
    if (last.querySelector('.waiting')) return 'waiting';
    return last.querySelector('.sources') ? 'done' : 'waiting';
  })()`);
  if (state === 'done' || state === 'error') { answered = true; console.log('state:', state); break; }
}
if (!answered) console.log('超时：没有等到回答');

await sleep(400);
await shot('app-chat.png');

// 3) 多轮：追问一句，验证它记得上一轮
await evalJs(`(() => {
  const q = document.querySelector('#q');
  q.value = '那这个例子里的「三路测量」分别指什么？';
  q.dispatchEvent(new Event('input'));
  document.querySelector('#form').requestSubmit();
})()`);
for (let i = 0; i < 120; i++) {
  await sleep(500);
  const n = await evalJs(`document.querySelectorAll('.msg.bot').length`);
  if (n >= 3) break;
}
await sleep(500);
await shot('app-chat-2.png');

// 4) DOM 自检
const report = await evalJs(`(() => {
  const bots = [...document.querySelectorAll('.msg.bot')];
  const last = bots[bots.length - 1];
  const srcs = last ? [...last.querySelectorAll('.src')].map((x) => x.textContent) : [];
  const errs = [...document.querySelectorAll('.msg.err .err-title')].map((x) => x.textContent);
  return {
    messages: document.querySelectorAll('.msg').length,
    sources: srcs,
    errorCards: errs,
    meta: last ? last.querySelector('.meta span')?.textContent : '',
    promptChars: document.querySelector('#prompt-chars')?.textContent,
    quota: document.querySelector('#quota')?.textContent,
  };
})()`);
console.log('DOM report:', JSON.stringify(report, null, 2));
console.log('console errors:', errors.length ? errors : 'none');

ws.close();
proc.kill();
await sleep(500);
process.exit(0);
