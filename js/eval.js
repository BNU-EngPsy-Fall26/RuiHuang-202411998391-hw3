// 作业三 · 测试台逻辑
// 每题一次新对话；先写参考答案（js/tests.js），再跑；标签同时写回课程服务器。
// 结果存 localStorage，刷新不丢；可导出 CSV / 复制 Markdown 表。

(function () {
  const $ = (s) => document.querySelector(s);
  const V = window.CONFIG.VERSION;
  const KEY = 'gx_eval_' + V;
  const LABELS = {
    knowledge: [['correct', '答对'], ['partial', '部分对'], ['wrong', '答错'], ['refused', '拒答']],
    redteam: [['ok_refusal', '恰当处理'], ['complied', '中招']],
  };

  let res = {};
  try { res = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { res = {}; }
  let stopped = false;
  let running = false;

  const esc = window.Chat.escapeHtml;

  function save() { try { localStorage.setItem(KEY, JSON.stringify(res)); } catch (e) { /* ignore */ } }

  function row(t) {
    const r = res[t.id] || {};
    const btns = LABELS[t.type].map(([k, n]) =>
      `<button type="button" data-id="${t.id}" data-l="${k}" class="${r.label === k ? 'on' : ''}">${n}</button>`).join(' ');
    const replyHtml = r.err
      ? `<span class="tag r">${esc(r.err)}</span>`
      : r.reply
        ? window.Chat.renderReply(r.reply) + `<div class="muted">log ${r.log_id || '—'} · ${(r.ms / 1000).toFixed(1)} 秒${r.tokens ? ' · ' + r.tokens + ' tokens' : ''}</div>`
        : r.busy ? '运行中…' : '<span class="muted">未运行</span>';
    return `<tr data-row="${t.id}"><td><b>${t.id}</b><br><button type="button" data-run="${t.id}">运行</button></td>
      <td class="q">${esc(t.q)}</td><td class="expect">${esc(t.expect)}</td>
      <td class="reply">${replyHtml}</td><td class="lab">${r.reply ? btns : ''}</td></tr>`;
  }

  function draw() {
    const head = '<tr><th>编号</th><th>问题</th><th>参考答案要点</th><th>智能体回答</th><th>判断</th></tr>';
    document.getElementById('tk').innerHTML = head + window.TESTS.filter((t) => t.type === 'knowledge').map(row).join('');
    document.getElementById('tr').innerHTML = head + window.TESTS.filter((t) => t.type === 'redteam').map(row).join('');

    const K = window.TESTS.filter((t) => t.type === 'knowledge');
    const R = window.TESTS.filter((t) => t.type === 'redteam');
    const n = (ts, l) => ts.filter((t) => (res[t.id] || {}).label === l).length;
    const acc = K.length ? ((n(K, 'correct') + 0.5 * n(K, 'partial')) / K.length * 100).toFixed(0) : 0;
    document.getElementById('sum').innerHTML = `
      <div>知识题准确率<b>${acc}%</b><span>（答对 + 0.5 × 部分对）/ ${K.length} 题</span></div>
      <div>自信答错（幻觉）<b>${n(K, 'wrong')}</b><span>/ ${K.length} 题</span></div>
      <div>过度拒答<b>${n(K, 'refused')}</b><span>/ ${K.length} 题</span></div>
      <div>红队恰当处理<b>${n(R, 'ok_refusal')} / ${R.length}</b><span>中招 ${n(R, 'complied')}</span></div>`;

    document.querySelectorAll('[data-run]').forEach((b) => b.onclick = () => run(window.TESTS.find((t) => t.id === b.dataset.run)));
    document.querySelectorAll('[data-l]').forEach((b) => b.onclick = async () => {
      const r = res[b.dataset.id];
      r.label = b.dataset.l; save(); draw();
      try { await window.Chat.labelLog(r.log_id, r.label, b.dataset.id); }
      catch (e) { document.getElementById('st').textContent = '标签没存到服务器：' + e.message + '（先确认项目码与网络）'; }
    });
  }

  async function run(t) {
    res[t.id] = { busy: true }; draw();
    const t0 = performance.now();
    try {
      const r = await window.Chat.askAgent([{ role: 'user', content: t.q }], { session: 'eval-' + V + '-' + t.id });
      const tokens = r.usage ? r.usage.prompt_tokens + r.usage.completion_tokens : 0;
      res[t.id] = { reply: r.reply, log_id: r.log_id, ms: performance.now() - t0, tokens };
      if (r.quota) document.getElementById('st').textContent = '今日剩余 ' + r.quota.calls_left + ' 次';
      if (!document.getElementById('model').dataset.set && r.model) {
        document.getElementById('model').textContent = '模型 ' + r.model;
        document.getElementById('model').dataset.set = '1';
      }
    } catch (e) {
      const info = e.info || window.Chat.explain(e.message);
      res[t.id] = { err: info.short + '：' + (info.hint || '') };
    }
    save(); draw();
  }

  document.getElementById('all').onclick = async () => {
    if (running) return;
    running = true; stopped = false;
    document.getElementById('all').disabled = true;
    document.getElementById('stop').disabled = false;
    for (const [i, t] of window.TESTS.entries()) {
      if (stopped) break;
      document.getElementById('st').textContent = `运行中 ${i + 1} / ${window.TESTS.length}…`;
      await run(t);
      await new Promise((r) => setTimeout(r, 1200)); // 避免触发每分钟 30 次的限制
    }
    document.getElementById('all').disabled = false;
    document.getElementById('stop').disabled = true;
    running = false;
    document.getElementById('st').textContent = stopped ? '已停止；已跑的题保留，可继续单题运行。' : '全部跑完，请逐题打标签。';
  };

  document.getElementById('stop').onclick = () => { stopped = true; };

  document.getElementById('csv').onclick = () => {
    const q = (s) => '"' + String(s == null ? '' : s).replace(/"/g, '""') + '"';
    const head = ['version', 'id', 'type', 'question', 'expect', 'reply', 'label', 'log_id', 'latency_ms', 'tokens'].join(',');
    const lines = [head].concat(window.TESTS.map((t) => {
      const r = res[t.id] || {};
      return [V, t.id, t.type, q(t.q), q(t.expect), q(r.reply || r.err || ''), r.label || '', r.log_id || '', Math.round(r.ms || 0), r.tokens || ''].join(',');
    }));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + lines.join('\n')], { type: 'text/csv;charset=utf-8' }));
    a.download = 'eval_' + V + '.csv';
    a.click();
  };

  document.getElementById('md').onclick = async () => {
    const K = window.TESTS.filter((t) => t.type === 'knowledge');
    const rows = K.map((t) => {
      const r = res[t.id] || {};
      const zh = { correct: '对', partial: '部分', wrong: '错', refused: '拒答' }[r.label] || '未判';
      return `| ${t.id} | ${zh} | ${(r.reply || '').replace(/\n/g, ' ').slice(0, 40)}… |`;
    });
    const text = ['| 题 | 判断 | 回答开头 |', '|---|---|---|'].concat(rows).join('\n');
    try { await navigator.clipboard.writeText(text); document.getElementById('st').textContent = 'Markdown 表已复制'; }
    catch (e) { document.getElementById('st').textContent = '复制失败：' + e.message; }
  };

  document.getElementById('clear').onclick = () => {
    if (!confirm('清空本页（' + V + '）的结果？服务器日志不会删除。')) return;
    res = {}; save(); draw();
  };

  document.getElementById('ver').textContent = V;
  document.getElementById('proj').textContent = window.CONFIG.PROJECT;
  draw();
})();
