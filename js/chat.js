// 作业三 · 与课程大模型代理通信（index.html 与 eval.html 共用）
// 请求发到 LAB/api/hw3/chat：后台用老师的 key 调 DeepSeek，并按「项目码 + 版本 + 对话编号」记日志。
// 前端唯一的凭证是公开的 6 位项目码，没有任何密钥。

window.Chat = (function () {
  const TIMEOUT_MS = 75000;

  function newSession() {
    return 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  // 把服务端/网络的失败翻译成「用户能照着做」的提示（人因设计：出错信息要可行动）
  function explain(msg, status) {
    const m = String(msg || '');
    if (/项目码/.test(m)) return { short: '项目码不对', hint: '检查 js/config.js 里的 PROJECT 是否为 6 位项目码。', retryable: false };
    if (/额度|quota|用完/.test(m)) return { short: '今天的额度用完了', hint: '每个项目每天 200 次，北京时间 0 点清零；先少跑几题，或明天再测。', retryable: false };
    if (/超时|timeout/.test(m)) return { short: '模型服务超时', hint: '稍后重试；把 js/config.js 的 MAX_TOKENS 调小（如 600）能减少超时。', retryable: true };
    if (/频繁|rate|429/.test(m) || status === 429) return { short: '请求太频繁', hint: '同一项目每分钟最多 30 次、同一网络 20 次；等 10 秒再试。', retryable: true };
    if (/提示词|太长|system|40000/.test(m)) return { short: '提示词太长', hint: '把 config.js 的 RETRIEVAL 设为 true，只发相关知识卡。', retryable: false };
    if (/连不上|Failed to fetch|NetworkError|Load failed/i.test(m)) return { short: '连不上服务器', hint: '检查网络是否可用；课程代理地址见 config.js 的 LAB。', retryable: true };
    return { short: m ? '请求失败：' + m : '请求失败', hint: (m || ('HTTP ' + status)) + '；可点「重试」，或稍等再试。', retryable: true };
  }

  async function askAgent(messages, opts) {
    const C = window.CONFIG;
    const o = opts || {};
    const question = (messages[messages.length - 1] || {}).content || '';
    // 多轮追问时，用最近 3 条用户消息一起检索知识卡，避免「那它呢？」这类指代丢失上下文
    const context = messages.filter((m) => m.role === 'user').slice(-3).map((m) => m.content).join(' ');
    const built = window.Agent.buildSystem(question, context);
    if (built.meta.over) throw Object.assign(new Error('系统提示词超过 40000 字'), { info: explain('提示词太长'), meta: built.meta });

    const keep = messages.slice(-(C.KEEP_TURNS * 2 + 1));
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);

    let res;
    try {
      res = await fetch(C.LAB + '/api/hw3/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          project: C.PROJECT,
          system: built.system,
          messages: keep,
          session: o.session || '',
          version: o.version || C.VERSION,
          temperature: o.temperature != null ? o.temperature : C.TEMPERATURE,
          max_tokens: o.maxTokens != null ? o.maxTokens : C.MAX_TOKENS,
        }),
        signal: ctrl.signal,
      });
    } catch (e) {
      const info = e.name === 'AbortError'
        ? { short: '等太久了', hint: '75 秒没有回应，多半是网络或服务拥堵；点「重试」再来一次。', retryable: true }
        : explain(e.message);
      throw Object.assign(new Error(info.short), { info });
    } finally {
      clearTimeout(timer);
    }

    let data;
    try {
      data = await res.json();
    } catch (e) {
      const info = explain('服务器返回的不是 JSON（HTTP ' + res.status + '）', res.status);
      throw Object.assign(new Error(info.short), { info });
    }
    if (!data.ok) {
      const info = explain(data.msg, res.status);
      throw Object.assign(new Error(info.short), { info });
    }
    data.meta = built.meta;
    return data;
  }

  // 给一条回答打标签（测试台用）。标签同时存到课程服务器，老师能看到原始回答。
  async function labelLog(logId, label, note) {
    const C = window.CONFIG;
    const r = await fetch(C.LAB + '/api/hw3/label', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project: C.PROJECT, log_id: logId, label: label, note: note || '' }),
    });
    return r.json();
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  // 只支持 **粗体**、`代码`、行首 "- " 列表与换行；先转义，绝不执行模型输出里的 HTML。
  function renderReply(text) {
    const lines = String(text == null ? '' : text).split('\n');
    let html = '';
    let inList = false;
    lines.forEach((line) => {
      const esc = escapeHtml(line)
        .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
        .replace(/`([^`]+)`/g, '<code>$1</code>');
      if (/^\s*[-·]\s+/.test(line)) {
        if (!inList) { html += '<ul>'; inList = true; }
        html += '<li>' + esc.replace(/^\s*[-·]\s+/, '') + '</li>';
      } else {
        if (inList) { html += '</ul>'; inList = false; }
        html += (esc ? '<p>' + esc + '</p>' : '');
      }
    });
    if (inList) html += '</ul>';
    return html;
  }

  // 把回答拆成「正文 + 出处」。出处有三种常见写法，都要认得：
  //   【出处】W10 课件 p.11、p.15
  //   【出处：W10 课件 p.11】
  //   【出处: W10 p.11】
  function splitSources(text) {
    const s = String(text == null ? '' : text);
    const at = s.indexOf('【出处');
    if (at < 0) return { body: s, sources: [], hasSource: false };
    let rest = s.slice(at + 3).replace(/^[】:：\s]+/, '');
    const nl = rest.indexOf('\n');
    let line = (nl >= 0 ? rest.slice(0, nl) : rest).trim().replace(/[】\s]+$/, '');
    const sources = line.split(/[；;、]/).map((x) => x.trim()).filter(Boolean);
    // 「W10 课件 p.11、p.15」拆开后，把单独的 p.15 补上周次，方便一眼核对
    sources.forEach((x, i) => {
      if (i > 0 && /^p\./i.test(x)) {
        const wk = sources[i - 1].match(/^(W\d+(?:[–-]\d+)?)/);
        if (wk) sources[i] = wk[1] + ' ' + x;
      }
    });
    return { body: s.slice(0, at).trim(), sources, hasSource: sources.length > 0, raw: line };
  }

  return { askAgent, labelLog, renderReply, splitSources, escapeHtml, newSession, explain };
})();
