/**
 * 数据库初始化脚本（backend/scripts/init-db.js）—— PostgreSQL（Supabase）版
 * ------------------------------------------------------------
 * 作用：一键完成「建表 +（可选）写入演示数据」，
 *      避免手动去 Supabase SQL Editor 逐条执行 SQL 时漏表。
 *
 * 用法：
 *   npm run init-db         仅建表（幂等，可重复执行）
 *   npm run init-db:seed    建表后额外写入演示账号与示例提示词
 *
 * 说明：
 *   1. 连接串来自 backend/.env 的 DATABASE_URL（Supabase → Connect → URI）；
 *   2. schema.sql 里有多条语句，这里用 pg 的 simple query 一次性执行；
 *   3. 已存在的表不会被覆盖，脚本不会删数据（安全）；
 *   4. 这是面向 Supabase 全新数据库的脚本，早期 MySQL 版本的「老库升级列」
 *      逻辑已不再需要（表结构从一开始就按最新字段建）。
 */

const fs = require('fs');
const path = require('path');
const { Client } = require('pg');
const bcrypt = require('bcryptjs');
const config = require('../src/config');

const shouldSeed = process.argv.includes('--seed');

/**
 * 演示数据：账号 demo / alice，口令都是 123456
 * 密码在插入前用 bcrypt 现场加密，脚本里不出现任何明文存储逻辑
 */
const DEMO_USERS = [
  { username: 'demo', password: '123456' },
  { username: 'alice', password: '123456' },
];

/**
 * 示例提示词，特意包含 {{变量名}} 占位符，方便答辩演示「变量填充预览」功能
 */
const DEMO_PROMPTS = [
  {
    userIndex: 0,
    title: 'RAG 知识库问答助手（带引用约束）',
    category: 'RAG 知识库',
    platform: '通用大模型',
    isPublic: 1,
    content: `你是一名严谨的知识库问答助手，只能依据【检索到的资料】回答问题。
检索资料：
{{检索内容}}

用户问题：{{用户问题}}

回答要求：
1. 只使用资料中的信息，资料未提及的内容必须回答“资料中未找到相关信息”；
2. 先给结论，再列出依据的原文片段；
3. 若资料之间相互矛盾，请指出冲突点，不要自行合并；
4. 回答控制在 {{字数限制}} 字以内，使用简体中文。`,
    note: '课程 RAG 实验用：把向量库召回结果填进 {{检索内容}}，可有效抑制模型胡编。',
  },
  {
    userIndex: 0,
    title: '智能体任务规划器（ReAct 风格）',
    category: '智能体',
    platform: '扣子',
    isPublic: 1,
    content: `你是任务规划智能体，需要把用户目标拆解成可执行步骤。

用户目标：{{目标}}
可用工具：{{工具列表}}
最大步数：{{最大步数}}

请严格按以下格式输出：
思考：分析当前还缺什么信息
行动：选择工具名称，并给出调用参数（JSON）
观察：等待工具返回结果（不要自己编造）

达成目标后输出「最终答案：」，并说明依据。`,
    note: '在扣子里配合「插件调用」节点使用，{{工具列表}} 建议用顿号分隔。',
  },
  {
    userIndex: 1,
    title: '代码审查助手（前端 Vue3）',
    category: '代码提示词',
    platform: '腾讯元器',
    isPublic: 1,
    content: `你是一位资深前端代码审查员，请审查下面这段 {{框架名称}} 代码。

代码：
\`\`\`
{{代码片段}}
\`\`\`

审查维度：响应式数据使用是否正确、是否有内存泄漏（定时器/监听未清理）、
是否有性能隐患（大列表未虚拟滚动）、命名与注释是否清晰。

输出格式：
- 【严重】必须修复的问题（附修改后的代码）
- 【建议】可优化的点（一句话说明理由）
- 【亮点】写得好的地方`,
    note: '答辩时可现场演示：把 {{框架名称}} 填成 Vue3，粘贴代码后一键复制。',
  },
  {
    userIndex: 1,
    title: '实验报告摘要润色（私有示例）',
    category: '文本创作',
    platform: '通用大模型',
    isPublic: 0,
    content: `请把下面的实验记录改写成 300 字以内的中文摘要，保持客观、不使用第一人称。

实验记录：
{{实验记录}}

要求：包含实验目的、方法、关键结果、结论四部分，不添加原文没有的数据。`,
    note: '这条设为私有，用于演示权限控制：换个账号登录后列表里看不到它。',
  },
];

async function main() {
  const { url } = config.db;
  const useSsl = !/sslmode=disable/i.test(url);

  console.log('\n[1/3] 连接 Supabase Postgres（DATABASE_URL）');
  const client = new Client({
    connectionString: url,
    ssl: useSsl ? { rejectUnauthorized: false } : false,
  });
  await client.connect();

  try {
    console.log('[2/3] 执行建表脚本 src/db/schema.sql');
    const schemaPath = path.resolve(__dirname, '../src/db/schema.sql');
    const schemaSql = fs.readFileSync(schemaPath, 'utf8');
    await client.query(schemaSql);

    if (shouldSeed) {
      console.log('[3/3] 写入演示数据');
      await seed(client);
    } else {
      console.log('[3/3] 已跳过演示数据（如需写入请执行 npm run init-db:seed）');
    }

    // 打印每张表的记录数，确认脚本确实生效
    const { rows: tables } = await client.query(
      `SELECT 'user' AS name, COUNT(*)::int AS total FROM "user"
       UNION ALL SELECT 'prompt', COUNT(*)::int FROM "prompt"
       UNION ALL SELECT 'collection', COUNT(*)::int FROM "collection"
       UNION ALL SELECT 'comment', COUNT(*)::int FROM "comment"`
    );

    console.log('\n数据库初始化完成，当前数据量：');
    tables.forEach((row) => console.log(`  - ${row.name.padEnd(12)} ${row.total} 条`));
    console.log('\n下一步：npm run dev 启动后端服务\n');
  } finally {
    await client.end();
  }
}

/**
 * 写入演示用户与提示词
 * 已存在同名用户则跳过，保证脚本可重复执行
 */
async function seed(client) {
  const userIds = [];

  for (const item of DEMO_USERS) {
    const { rows } = await client.query('SELECT id FROM "user" WHERE username = $1', [
      item.username,
    ]);
    if (rows.length > 0) {
      userIds.push(rows[0].id);
      console.log(`  · 用户 ${item.username} 已存在，跳过`);
      continue;
    }
    const hash = await bcrypt.hash(item.password, 10);
    const inserted = await client.query(
      'INSERT INTO "user" (username, password) VALUES ($1, $2) RETURNING id',
      [item.username, hash]
    );
    userIds.push(inserted.rows[0].id);
    console.log(`  · 创建用户 ${item.username}（密码 123456）`);
  }

  const existing = await client.query('SELECT COUNT(*)::int AS total FROM "prompt"');
  if (existing.rows[0].total > 0) {
    console.log('  · prompt 表已有数据，跳过演示提示词');
    return;
  }

  for (const item of DEMO_PROMPTS) {
    await client.query(
      `INSERT INTO "prompt"
         (user_id, title, category, content, note, image_url, platform, is_public)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        userIds[item.userIndex],
        item.title,
        item.category,
        item.content,
        item.note,
        null,
        item.platform,
        item.isPublic,
      ]
    );
    console.log(`  · 新增提示词：${item.title}`);
  }
}

main().catch((error) => {
  console.error('\n数据库初始化失败：', error.message);
  console.error('排查建议：');
  console.error('  1) 确认 backend/.env 的 DATABASE_URL 已填好 Supabase 连接串（含密码）');
  console.error('  2) 确认本机网络能访问 Supabase（连接串域名是 *.pooler.supabase.com）');
  console.error('  3) 确认 Supabase 项目未被暂停（免费项目长期不访问会被暂停，控制台可恢复）');
  process.exit(1);
});
