/**
 * 演示用户（模拟真实在用的班级同学）
 * ------------------------------------------------------------
 * 说明：
 *   - 前两个 demo / alice 是原有账号，脚本会复用（已存在则不重复创建）
 *   - 其余为模拟同学，密码统一，便于答辩时切换账号演示权限与关注
 *   - 用户名只允许字母数字下划线，所以用拼音命名
 */

const DEMO_PASSWORD = '123456';

const users = [
  { username: 'demo', password: DEMO_PASSWORD }, // 0 人工智能应用专业，主力演示账号
  { username: 'alice', password: DEMO_PASSWORD }, // 1 有私有提示词，演示权限
  { username: 'lin_zeyu', password: DEMO_PASSWORD }, // 2 AI 专业，RAG 与 Agent 方向
  { username: 'chen_mo', password: DEMO_PASSWORD }, // 3 计算机科学与技术，系统与网络
  { username: 'su_wan', password: DEMO_PASSWORD }, // 4 数字媒体技术，游戏文案
  { username: 'huang_qi', password: DEMO_PASSWORD }, // 5 会计学，财务数据分析
  { username: 'zhou_yan', password: DEMO_PASSWORD }, // 6 研究生，NLP
  { username: 'xu_kai', password: DEMO_PASSWORD }, // 7 前端开发实习
  { username: 'tang_yi', password: DEMO_PASSWORD }, // 8 产品运营，文案
  { username: 'wu_hao', password: DEMO_PASSWORD }, // 9 后端开发，数据库
  { username: 'he_ling', password: DEMO_PASSWORD }, // 10 游戏策划
  { username: 'guo_rui', password: DEMO_PASSWORD }, // 11 数据科学，统计
];

module.exports = { users, DEMO_PASSWORD };
