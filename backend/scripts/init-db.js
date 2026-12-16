/**
 * 数据库初始化脚本（backend/scripts/init-db.js）
 * ------------------------------------------------------------
 * 作用：一键完成「建库 + 建表 +（可选）写入演示数据」，
 *      避免同学手动去 Navicat 里逐条执行 SQL 时漏表、字符集选错。
 *
 * 用法：
 *   npm run init-db         仅建库建表（幂等，可重复执行）
 *   npm run init-db:seed    建表后额外写入演示账号与示例提示词
 *
 * 注意：
 *   1. 连接时先不指定 database —— 因为库可能还不存在；
 *   2. 必须开启 multipleStatements，schema.sql 里有多条语句；
 *   3. 已存在的表不会被覆盖，脚本不会删你的数据（安全）。
 */

const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');
const config = require('../src/config');

const shouldSeed = process.argv.includes('--seed');

/**
 * 演示数据：账号 demo / 123456，口令都是 123456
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
  const { host, port, user, password, database } = config.db;

  console.log(`\n[1/3] 连接 MySQL：${user}@${host}:${port}`);
  // 不指定 database，因为目标库可能还没创建
  const connection = await mysql.createConnection({
    host,
    port,
    user,
    password,
    multipleStatements: true, // schema.sql 内含多条语句
    charset: 'utf8mb4_general_ci',
  });

  try {
    console.log('[2/3] 执行建库建表脚本 src/db/schema.sql');
    const schemaPath = path.resolve(__dirname, '../src/db/schema.sql');
    const schemaSql = fs.readFileSync(schemaPath, 'utf8');
    await connection.query(schemaSql);

    // 切到目标库，方便后续插入演示数据
    await connection.query(`USE \`${database}\``);

    // 老库升级：comment.parent_id 是后来加的字段，建表语句改用 IF NOT EXISTS 不会补列，
    // 这里显式检查一次并 ALTER，保证「已经建过库」的同学执行 npm run init-db 也能升级
    const upgraded = await upgradeCommentTable(connection, database);
    if (upgraded) console.log('  · 已为 comment 表补充 parent_id 字段（支持回复）');

    const commentReadUpgraded = await upgradeCommentReadColumn(connection, database);
    if (commentReadUpgraded) {
      console.log('  · 已为 comment 表补充 is_read 字段（我的留言未读红点，历史留言视为已读）');
    }

    const userUpgraded = await upgradeUserTable(connection, database);
    if (userUpgraded) console.log('  · 已为 user 表补充 nickname / avatar_url 字段（资料编辑）');

    if (shouldSeed) {
      console.log('[3/3] 写入演示数据');
      await seed(connection);
    } else {
      console.log('[3/3] 已跳过演示数据（如需写入请执行 npm run init-db:seed）');
    }

    // 打印每张表的记录数，确认脚本确实生效
    const [tables] = await connection.query(
      `SELECT 'user' AS name, COUNT(*) AS total FROM \`user\`
       UNION ALL SELECT 'prompt', COUNT(*) FROM \`prompt\`
       UNION ALL SELECT 'collection', COUNT(*) FROM \`collection\`
       UNION ALL SELECT 'comment', COUNT(*) FROM \`comment\``
    );

    console.log('\n数据库初始化完成，当前数据量：');
    tables.forEach((row) => console.log(`  - ${row.name.padEnd(12)} ${row.total} 条`));
    console.log('\n下一步：npm run dev 启动后端服务\n');
  } finally {
    await connection.end();
  }
}

/**
 * 老库升级：给 comment 表补 parent_id（评论支持回复）
 * ------------------------------------------------------------
 * schema.sql 用的是 CREATE TABLE IF NOT EXISTS，对已经存在的表不会补列，
 * 所以升级过的库需要在这里显式 ALTER 一次。字段已存在则直接跳过，可重复执行。
 *
 * @returns {Promise<boolean>} 是否真的执行了升级
 */
async function upgradeCommentTable(connection, database) {
  const [columns] = await connection.query(
    `SELECT COUNT(*) AS total
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'comment' AND COLUMN_NAME = 'parent_id'`,
    [database]
  );
  if (Number(columns[0].total) > 0) return false;

  await connection.query(
    'ALTER TABLE `comment` ADD COLUMN `parent_id` INT UNSIGNED NULL ' +
      "COMMENT '回复的评论 id；NULL=直接评论' AFTER `prompt_id`"
  );
  await connection.query('ALTER TABLE `comment` ADD KEY `idx_comment_parent` (`parent_id`)');
  await connection.query(
    'ALTER TABLE `comment` ADD CONSTRAINT `fk_comment_parent` ' +
      'FOREIGN KEY (`parent_id`) REFERENCES `comment` (`id`) ON DELETE CASCADE'
  );
  return true;
}

/**
 * 老库升级：给 comment 表补 is_read（我的留言未读红点）
 * 历史留言默认全部置为已读，避免升级后用户一登录就看到几十条「未读」。
 * @returns {Promise<boolean>} 是否真的执行了升级
 */
async function upgradeCommentReadColumn(connection, database) {
  const [columns] = await connection.query(
    `SELECT COUNT(*) AS total
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'comment' AND COLUMN_NAME = 'is_read'`,
    [database]
  );
  if (Number(columns[0].total) > 0) return false;

  await connection.query(
    "ALTER TABLE `comment` ADD COLUMN `is_read` TINYINT(1) NOT NULL DEFAULT 0 " +
      "COMMENT '0=未读 1=已读（提示词作者查看留言后置为已读）' AFTER `parent_id`"
  );
  await connection.query('UPDATE `comment` SET `is_read` = 1');
  return true;
}

/**
 * 老库升级：给 user 表补 nickname / avatar_url（资料编辑）
 */
async function upgradeUserTable(connection, database) {
  const [columns] = await connection.query(
    `SELECT COLUMN_NAME
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'user'
       AND COLUMN_NAME IN ('nickname', 'avatar_url')`,
    [database]
  );

  let changed = false;
  if (!columns.some((row) => row.COLUMN_NAME === 'nickname')) {
    await connection.query(
      "ALTER TABLE `user` ADD COLUMN `nickname` VARCHAR(30) NULL " +
        "COMMENT '显示姓名，空时页面回退显示 username' AFTER `username`"
    );
    changed = true;
  }
  if (!columns.some((row) => row.COLUMN_NAME === 'avatar_url')) {
    await connection.query(
      "ALTER TABLE `user` ADD COLUMN `avatar_url` VARCHAR(500) NULL " +
        "COMMENT '头像地址（相对或绝对 URL）' AFTER `nickname`"
    );
    changed = true;
  }
  return changed;
}

/**
 * 写入演示用户与提示词
 * 已存在同名用户则跳过，保证脚本可重复执行
 */
async function seed(connection) {
  const userIds = [];

  for (const item of DEMO_USERS) {
    const [rows] = await connection.execute('SELECT id FROM `user` WHERE username = ?', [
      item.username,
    ]);
    if (rows.length > 0) {
      userIds.push(rows[0].id);
      console.log(`  · 用户 ${item.username} 已存在，跳过`);
      continue;
    }
    const hash = await bcrypt.hash(item.password, 10);
    const [result] = await connection.execute(
      'INSERT INTO `user` (username, password) VALUES (?, ?)',
      [item.username, hash]
    );
    userIds.push(result.insertId);
    console.log(`  · 创建用户 ${item.username}（密码 123456）`);
  }

  const [existing] = await connection.execute('SELECT COUNT(*) AS total FROM `prompt`');
  if (existing[0].total > 0) {
    console.log('  · prompt 表已有数据，跳过演示提示词');
    return;
  }

  for (const item of DEMO_PROMPTS) {
    await connection.execute(
      `INSERT INTO \`prompt\`
        (user_id, title, category, content, note, image_url, platform, is_public)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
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
  console.error('  1) 确认 MySQL 服务已启动（Windows 服务里看 MySQL80 / XAMPP 控制面板）');
  console.error('  2) 确认 backend/.env 已从 .env.example 复制并填好 DB_USER / DB_PASSWORD');
  console.error('  3) 确认该账号有 CREATE DATABASE 权限（课程作业用 root 即可）');
  process.exit(1);
});
