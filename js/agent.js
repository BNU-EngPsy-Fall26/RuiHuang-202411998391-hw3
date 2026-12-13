// 作业三 · 系统提示词拼装
// 三段：人设（AGENT_MD）+ 课程知识卡（W1–W10）+ 深挖技能（W10）。
// v1：全量知识卡（约 1.1 万字），保证不漏；v2：按问题检索相关知识卡（见 config.RETRIEVAL）。
// 上限：三段合计 ≤ 40000 字，后台会拒绝更长的 system。

window.Agent = (function () {
  // question：这一轮的提问；context：最近几轮用户说过的话（多轮追问时用来补线索，
  // 例如「那这个例子里的三路测量指什么？」单看这一句检索不到 W10）。
  function buildSystem(question, context) {
    const cfg = window.CONFIG;
    const query = [question, context].filter(Boolean).join(' ');
    let cardsText, meta;

    if (cfg.RETRIEVAL) {
      const r = window.Knowledge.select(query);
      cardsText = r.text;
      meta = { retrieval: true, ids: r.ids, fallback: r.fallback };
    } else {
      cardsText = window.Knowledge.all();
      meta = { retrieval: false, ids: window.Knowledge.cards.map((c) => c.id), fallback: false };
    }

    const system = [
      window.PERSONA,
      '# 课程知识卡',
      cardsText,
      '# 深挖技能',
      window.SKILL,
    ].join('\n\n');

    meta.chars = system.length;
    meta.over = system.length > 40000;
    return { system, meta };
  }

  return { buildSystem };
})();
