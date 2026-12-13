// 作业三 · 工程心理学学习智能体 —— 公开配置
// 这里只放「项目码」（公开信息，等同网址）。任何 API key / 下载密钥都不能出现在前端。
// 项目码在 https://attention-lab-production.up.railway.app/hw3 的「我的项目」里查看。
window.CONFIG = {
  LAB: 'https://attention-lab-production.up.railway.app', // 课程大模型代理（老师保管 key）
  PROJECT: 'JPHGYS',   // 6 位项目码
  VERSION: 'v2',       // v1 → 改 → v2；日志按版本分开，老师能核对每版提示词
  TEMPERATURE: 0.2,    // 越低越稳；知识问答 0.2–0.5
  MAX_TOKENS: 700,     // 单次回答上限（≤ 2000）
  KEEP_TURNS: 4,       // 多轮对话只带最近 4 轮，减少 token 与串题
  RETRIEVAL: true,     // v2：按问题检索相关知识卡（v1 为 false，全量发送）
};
