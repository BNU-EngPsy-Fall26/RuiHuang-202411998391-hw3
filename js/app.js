// 作业三 · 页面逻辑（对话、进度、出处显示、出错与重试）
// 不依赖任何框架；file:// 双击也能跑。

(function () {
  const $ = (s) => document.querySelector(s);
  const logEl = $('#log');
  const qEl = $('#q');
  const sendBtn = $('#send');
  const quotaEl = $('#quota');
  const storageKey = 'gx_peilian_progress_v1';

  let messages = [];
  let session = window.Chat.newSession();
  let busy = false;

  // ── 进度（只存本机；不上传）─────────────────────────────
  let progress = { weeks: {}, asks: 0, tests: 0 };
  try { progress = Object.assign(progress, JSON.parse(localStorage.getItem(storageKey) || '{}')); } catch (e) { /* 隐私模式 */ }
  function saveProgress() { try { localStorage.setItem(storageKey, JSON.stringify(progress)); } catch (e) { /* ignore */ } }
  function renderProgress() {
    $('#st-weeks').textContent = Object.keys(progress.weeks || {}).length;
    $('#st-asks').textContent = progress.asks || 0;
    $('#st-tests').textContent = progress.tests || 0;
    document.querySelectorAll('.week-btn').forEach((b) => {
      b.classList.toggle('done', !!(progress.weeks || {})[b.dataset.week]);
    });
  }
  function weekOf(text) {
    const q = String(text).toLowerCase();
    let best = null, bestScore = 0;
    window.Knowledge.cards.forEach((c) => {
      let s = 0;
      // 只用中文关键词判周次，避免 "NASA" 命中 "sa" 这类误判
      c.keywords.forEach((k) => { if (/[\u4e00-\u9fa5]/.test(k) && q.includes(k.toLowerCase())) s += 1; });
      if (s > bestScore) { bestScore = s; best = c.id; }
    });
    return bestScore > 0 ? best : null;
  }
  function bumpProgress(text) {
    progress.asks = (progress.asks || 0) + 1;
    if (/考考我|考我|出题|出 1 道|测验|自测/.test(text)) progress.tests = (progress.tests || 0) + 1;
    const w = weekOf(text);
    if (w) { progress.weeks = progress.weeks || {}; progress.weeks[w] = (progress.weeks[w] || 0) + 1; }
    saveProgress(); renderProgress();
  }

  // ── 侧栏：按周复习 ─────────────────────────────────────
  const PROBES = {
    W01: 'W1 的主要人物和贡献有哪些？Fitts 定律、形状编码分别解决什么问题？',
    W02: 'W2 的四类研究方法各有什么效度取舍？绩效指标分哪三类？',
    W03: 'W3 的 d′ 和 c 分别衡量什么？为什么说它们能分开？',
    W04: 'W4 的「狼来了」效应怎么用信号检测论解释？警戒衰退降的是 d′ 还是 β？',
    W05: 'W5 的 SEEV 模型四个因素是什么？Horrey 等人的检验结果如何？',
    W06: 'W6 的低流行率效应是什么？为什么说它改变的是判断标准？',
    W07: 'W7 的 Cleveland–McGill 排序是什么？为什么面积不适合表示定量数据？',
    W08: 'W8 的 FORT 曲线为什么超过 90° 陡增、180° 反而回落？',
    W09: 'W9 的 7±2 和 4±1 矛盾吗？「菜单不超过七项」这个说法错在哪？',
    W10: 'W10 认知负荷的核心考点有哪些？请按四维资源、三类测量、打断与报警来讲。',
  };
  function renderWeeks() {
    const box = $('#weeks');
    box.innerHTML = window.Knowledge.cards.map((c) => {
      return `<button class="week-btn" type="button" data-week="${c.id}" title="${c.title}">
        <span class="tag">${c.id.replace(/^W0/, 'W')}</span><span>${c.short.replace(/^W\d+\s*/, '').trim()}</span></button>`;
    }).join('');
    box.querySelectorAll('.week-btn').forEach((b) => {
      b.addEventListener('click', () => {
        qEl.value = PROBES[b.dataset.week] || '';
        autoGrow(); qEl.focus();
      });
    });
  }

  // ── 渲染工具 ──────────────────────────────────────────
  function el(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }
  function scrollDown() { logEl.scrollTop = logEl.scrollHeight; }

  function renderWelcome() {
    const card = el(`<section class="welcome">
      <h2>我是阿工，这门课的考前陪练。</h2>
      <p>只讲 W1–W10 课件里的内容，每条回答都标周次和课件页码；课件里没有的，我会直接说没有。</p>
      <div class="tasks">
        <button class="task" type="button" data-q="W10 认知负荷的核心考点有哪些？请按四维资源、三类测量、打断与报警来讲。">
          <span class="num">1</span><span><strong>考前过一遍 W10</strong><small>按四维资源、三类测量、打断与报警，给出可背的考点</small></span></button>
        <button class="task" type="button" data-q="为什么说负荷与绩效可以解离？请用 ICU 护士的例子讲清楚。">
          <span class="num">2</span><span><strong>卡在一个机制</strong><small>用自己的话听懂「负荷与绩效可以解离」</small></span></button>
        <button class="task" type="button" data-q="考考我：出 1 道 W6 低流行率的题，我答完你判。">
          <span class="num">3</span><span><strong>让阿工考我</strong><small>先出 1 题、等作答、再判对错并指出缺哪一点</small></span></button>
      </div>
    </section>`);
    card.querySelectorAll('.task').forEach((b) => b.addEventListener('click', () => ask(b.dataset.q)));
    logEl.appendChild(card);
  }

  function addUser(text) {
    logEl.appendChild(el(`<div class="msg user"><div class="who">我</div>
      <div class="bubble">${window.Chat.renderReply(text)}</div></div>`));
    scrollDown();
  }

  function addWaiting(meta) {
    const node = el(`<div class="msg bot"><div class="who"><span class="dot"></span>阿工</div>
      <div class="bubble"><span class="dots"><i></i><i></i><i></i></span>
      <span class="waiting">正在查课程材料…</span></div></div>`);
    node.querySelector('.waiting').textContent = meta && meta.retrieval
      ? '正在查 ' + (meta.ids || []).join('、') + ' 的知识卡…'
      : '正在查 W1–W10 知识卡…';
    logEl.appendChild(node);
    scrollDown();

    const t0 = Date.now();
    const tick = setInterval(() => {
      const sec = ((Date.now() - t0) / 1000).toFixed(1);
      const w = node.querySelector('.waiting');
      if (w) w.textContent = (meta && meta.retrieval ? '正在查相关知识卡…' : '正在查 W1–W10 知识卡…') + `（${sec} 秒）`;
    }, 200);
    node._stop = () => clearInterval(tick);
    return node;
  }

  function addBot(r, ms) {
    const { body, sources, hasSource } = window.Chat.splitSources(r.reply);
    const srcHtml = sources.length
      ? `<div class="sources"><span class="src-label">依据</span>${sources.map((s) => `<span class="src">${window.Chat.escapeHtml(s)}</span>`).join('')}</div>`
      : `<div class="sources"><span class="src-label">依据</span><span class="src missing">未标出处：知识类回答请对照课件核对</span></div>`;

    const metaParts = [];
    if (ms != null) metaParts.push('用时 ' + (ms / 1000).toFixed(1) + ' 秒');
    if (r.meta) metaParts.push(r.meta.retrieval ? '知识卡 ' + (r.meta.ids || []).join('·') : '全量知识卡 ' + r.meta.chars + ' 字');
    if (r.usage) metaParts.push('tokens ' + (r.usage.prompt_tokens + r.usage.completion_tokens));
    if (r.quota) metaParts.push('今日剩余 ' + r.quota.calls_left + ' 次');

    const node = el(`<div class="msg bot"><div class="who"><span class="dot"></span>阿工</div>
      <div class="bubble">${window.Chat.renderReply(body)}${srcHtml}</div>
      <div class="meta"><span>${metaParts.join(' · ')}</span><button type="button" class="copy">复制</button></div></div>`);
    node.querySelector('.copy').addEventListener('click', () => {
      navigator.clipboard.writeText(r.reply).then(() => { node.querySelector('.copy').textContent = '已复制'; })
        .catch(() => { node.querySelector('.copy').textContent = '复制失败'; });
    });
    logEl.appendChild(node);
    scrollDown();
    if (r.meta) $('#prompt-chars').textContent = '提示词 ' + r.meta.chars.toLocaleString() + ' 字 / 上限 4 万';
  }

  function addError(e, question) {
    const info = (e && e.info) || window.Chat.explain(e && e.message);
    const node = el(`<div class="msg bot err"><div class="who"><span class="dot"></span>阿工</div>
      <div class="bubble"><div class="err-title">没答上来：${window.Chat.escapeHtml(info.short)}</div>
      <div class="err-hint">${window.Chat.escapeHtml(info.hint || '')}</div></div>
      <div class="meta"><span>这次提问没有留在对话记忆里，重试不会串题</span>
      ${info.retryable ? '<button type="button" class="retry">重试</button>' : ''}</div></div>`);
    if (info.retryable) {
      node.querySelector('.retry').addEventListener('click', () => {
        node.remove();
        ask(question, { echo: false });
      });
    }
    logEl.appendChild(node);
    scrollDown();
  }

  // ── 提问 ─────────────────────────────────────────────
  async function ask(text, opts) {
    const o = opts || {};
    const q = String(text || '').trim();
    if (!q || busy) return;

    messages.push({ role: 'user', content: q });
    if (o.echo !== false) addUser(q);

    const recent = messages.filter((m) => m.role === 'user').slice(-3).map((m) => m.content).join(' ');
    const built = window.Agent.buildSystem(q, recent);
    const waiting = addWaiting(built.meta);
    busy = true; setBusy(true);

    try {
      const r = await window.Chat.askAgent(messages, { session });
      messages.push({ role: 'assistant', content: r.reply });
      waiting._stop();
      waiting.remove();
      addBot(r, r.latency_ms);
      if (r.quota) quotaEl.textContent = '今日剩余 ' + r.quota.calls_left + ' 次';
      bumpProgress(q);
    } catch (e) {
      waiting._stop();
      waiting.remove();
      messages.pop(); // 失败的提问不留在记忆里，重试才不串题
      addError(e, q);
    } finally {
      busy = false; setBusy(false); qEl.focus();
    }
  }

  function setBusy(v) {
    sendBtn.disabled = v;
    sendBtn.textContent = v ? '发送中' : '发送';
  }

  // ── 输入框 ───────────────────────────────────────────
  function autoGrow() {
    qEl.style.height = 'auto';
    qEl.style.height = Math.min(qEl.scrollHeight, 160) + 'px';
  }
  qEl.addEventListener('input', autoGrow);
  qEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      $('#form').requestSubmit();
    }
  });
  $('#form').addEventListener('submit', (e) => {
    e.preventDefault();
    const t = qEl.value;
    qEl.value = ''; autoGrow();
    ask(t);
  });

  // ── 示例问题 ─────────────────────────────────────────
  const CHIPS = [
    '什么是低流行率效应？',
    '考考我 W10 的题',
    'W6 和 W10 的多资源理论是一回事吗？',
    '为什么报警太多反而更危险？',
  ];
  $('#chips').innerHTML = CHIPS.map((c) => `<button class="chip" type="button">${c}</button>`).join('');
  $('#chips').querySelectorAll('.chip').forEach((b) => b.addEventListener('click', () => ask(b.textContent)));

  // ── 初始化 ───────────────────────────────────────────
  $('#btn-new').addEventListener('click', () => {
    messages = []; session = window.Chat.newSession();
    logEl.innerHTML = '';
    renderWelcome();
    qEl.focus();
  });

  renderWeeks();
  renderProgress();
  renderWelcome();

  const built = window.Agent.buildSystem('');
  $('#prompt-chars').textContent = '提示词 ' + built.meta.chars.toLocaleString() + ' 字 / 上限 4 万';

  if (window.CONFIG.PROJECT === 'ABC234') {
    logEl.appendChild(el(`<div class="msg bot err"><div class="bubble">
      <div class="err-title">还没填项目码</div>
      <div class="err-hint">打开 js/config.js，把 PROJECT 改成你在 /hw3 页面得到的 6 位项目码。</div></div></div>`));
  }

  qEl.focus();
})();
