/**
 * 丰富演示数据灌库脚本（backend/scripts/seed-rich.js）
 * ------------------------------------------------------------
 * 作用：把站点填充成「已经在用的真实课程社区」：
 *   · 12 个模拟用户（复用已有 demo / alice）
 *   · 5 个分类 × 20 条公开提示词 = 100 条，内容覆盖游戏、记账、计算机课程、AI 课程、求职写作
 *   · 额外 5 条私有草稿（每类 1 条），用于演示权限控制
 *   · 关注关系、收藏、评论，让个人主页与详情页有真实数据
 *   · 8 段私信对话（含未读消息），让私信页打开就有内容可演示
 *
 * 用法：npm run seed:rich
 * 注意：会清空 prompt / collection / comment / follow / message 五张表（保留 user），重复执行安全。
 */

const path = require('path');
const bcrypt = require('bcryptjs');
const { Client } = require('pg');
const config = require('../src/config');

const { users, DEMO_PASSWORD } = require('./seed-data/users');
const rag = require('./seed-data/prompts-rag');
const agent = require('./seed-data/prompts-agent');
const code = require('./seed-data/prompts-code');
const writing = require('./seed-data/prompts-writing');
const data = require('./seed-data/prompts-data');

const CATEGORY_FILES = [rag, agent, code, writing, data];

/**
 * 每分类 1 条私有草稿：让「权限控制」在真实数据里也有样本
 * 作者索引对应 users 数组（0=demo, 1=alice）
 */
const PRIVATE_DRAFTS = [
  {
    a: 1,
    t: '实验报告摘要润色（私有草稿）',
    p: '通用大模型',
    body: `请把下面的实验记录改写成 300 字以内的中文摘要，保持客观、不使用第一人称。

实验记录：
{{实验记录}}

要求：包含实验目的、方法、关键结果、结论四部分，不添加原文没有的数据。`,
    note: '还没调好，先设为私有。换账号登录后列表里看不到这条，用于演示 is_public 权限。',
  },
  {
    a: 1,
    t: '我的错题归类助手（私有草稿）',
    p: '扣子',
    body: `你是我的错题管理员，请把这道错题归入知识树。

题目：{{题目}}
我的错误：{{错误原因}}
知识点范围：{{知识范围}}

输出：一级知识点、二级知识点、错误类型（概念/计算/审题/表述）、复习优先级。`,
    note: '私有：还在调整分类体系。',
  },
  {
    a: 0,
    t: '课程项目分工草稿（私有）',
    p: '扣子',
    body: `帮我按下面要求做小组分工。

作业要求：{{作业要求}}
成员：{{成员与特长}}
截止：{{截止时间}}

输出任务表：任务 / 负责人 / 交付物 / 截止时间 / 依赖。`,
    note: '私有：小组内部还没最终确定，先不放出来。',
  },
  {
    a: 0,
    t: '面试八股速记卡（私有）',
    p: '通用大模型',
    body: `把这段知识点整理成面试速记卡。

知识点：{{知识点}}
目标岗位：{{岗位}}

输出：一句话定义、三个关键词、一个常见追问、一个易错点。`,
    note: '私有：自己整理用。',
  },
  {
    a: 1,
    t: '数据清洗草稿（私有）',
    p: '通用大模型',
    body: `帮我写 pandas 清洗代码。

字段：{{字段说明}}
问题：{{数据问题}}
输出要求：{{输出要求}}

要求：带注释、处理缺失值与重复值、输出前后行数对比。`,
    note: '私有：等实验数据确认后再公开。',
  },
];

const COMMENT_POOL = [
  '这个约束写得很细，直接拿来用了，谢谢！',
  '试了一下，把“不要编造”写进提示词之后效果明显好很多。',
  '变量设计挺巧的，我改成了自己项目里的字段。',
  '请问 {{字数限制}} 一般填多少比较合适？我填 300 感觉有点紧。',
  '课程答辩就用的这个思路，老师还问了我提示词怎么调。',
  '补充一点：如果模型输出格式不对，可以再加一句“只输出 JSON，不要解释”。',
  '收藏了，下周实验正好要用。',
  '我觉得第二段要求可以再收紧一点，不然模型容易自由发挥。',
  '照着改了半小时，输出稳定多了。',
  '这个平台（{{平台}}）上跑和本地跑结果差异大吗？',
  '建议再加一个“不确定就说不确定”的兜底。',
  '写得很清楚，比课件上的例子实用。',
];

/**
 * 私信演示对话
 * ------------------------------------------------------------
 * 结构：[第一个用户索引, 第二个用户索引, [[发送方(0=第一个/1=第二个), 内容], ...], 是否有未读]
 * 用户索引对应 users 数组：0=demo 1=alice 2=lin_zeyu 3=chen_mo 4=su_wan
 *                        5=huang_qi 6=zhou_yan 7=xu_kai 8=tang_yi 9=wu_hao 10=he_ling 11=guo_rui
 *
 * unread=true 表示这段对话的「最后一条」保留未读状态，
 * 用 demo 登录时顶栏红点和左侧未读角标就有数字可看。
 */
const CHAT_SCRIPTS = [
  {
    pair: [0, 2],
    turns: [
      [1, '你那条「课程课件答疑」的提示词能借我看看吗？我们组下周答辩'],
      [0, '可以啊，广场里搜 RAG 知识库第一条就是'],
      [0, '记得把 {{课程名}} 换成你们那门课，不然它会按我的课件答'],
      [1, '找到了，变量设计挺清晰的'],
      [1, '我加了句「资料里没有就说不确定」，稳多了'],
      [0, '对，这句很关键，不加它老是硬编'],
      [1, '谢啦，回头请你喝奶茶'],
    ],
  },
  {
    pair: [0, 9],
    turns: [
      [1, '你那条私有提示词是故意不公开的吗？'],
      [0, '草稿，还在调分类体系，调好再放出来'],
      [1, '我还以为权限出 bug 了，列表里看不到'],
      [0, '哈哈正好，答辩可以拿它演示 is_public'],
      [1, '那我等你的公开版，记得说一声'],
    ],
    unread: true,
  },
  {
    pair: [0, 4],
    turns: [
      [1, '你玩星露谷吗？我写了个酒馆老板 NPC 的提示词'],
      [0, '玩！那条我收藏了，语气挺像的'],
      [1, '下次想加个「根据好感度改变语气」的变量'],
      [0, '这个好，配 {{好感度}} 和 {{当前剧情}} 两个占位符就够'],
    ],
  },
  {
    pair: [0, 10],
    turns: [
      [1, '数值平衡那条我跑出来结果有点飘'],
      [0, '你把「只输出表格」写死了吗'],
      [1, '写了，但模型还是给我加一段解释'],
      [0, '再加一句「不要任何解释文字，第一行就是表头」'],
      [1, '好，我这就试试'],
      [0, '还不行就把温度调低点，反正只是做数值表'],
    ],
  },
  {
    pair: [0, 7],
    turns: [
      [1, '前端那个 Vue3 列表三态的提示词是你写的？'],
      [0, '是，加载/空/错误三个状态都让它一起生成'],
      [1, '正好我们组要用，我改成 React 版了'],
      [0, '改的时候注意把「不要省略骨架屏」加上，不然它会漏'],
      [1, '好，我加上了，顺便把 loading 的延迟也写进要求里'],
    ],
    unread: true,
  },
  {
    pair: [1, 2],
    turns: [
      [0, '你关注的那篇 RAG 论文能发我一下吗'],
      [1, '我整理到「论文摘要润色」那条的备注里了，你看下'],
      [0, '看到了，谢谢'],
    ],
  },
  {
    pair: [3, 7],
    turns: [
      [1, '你那条慢 SQL 优化的提示词怎么用的'],
      [0, '先 explain，重点看 type 和 rows，再把执行计划丢给模型'],
      [1, '我这边有个接口要 3 秒，试试看'],
      [0, '索引没走上的话先别加缓存，治标不治本'],
    ],
  },
  {
    pair: [4, 10],
    turns: [
      [1, '支线剧情那条帮我看看？总感觉写出来很平'],
      [0, '冲突要写具体，别只说「有趣」，给它一个明确的阻碍'],
      [1, '懂了，我把「玩家失败会怎样」也加进去'],
      [0, '对，有代价才有张力'],
    ],
  },
];

/** 本地时间格式化为 MySQL DATETIME 字符串（避免 toISOString 的 UTC 偏移） */function formatDateTime(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
    `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  );
}

/** 生成「距今 days 天 + 随机小时」的时间，让列表有真实的时间梯度 */
function timeAgo(days) {
  const d = new Date(Date.now() - days * 24 * 3600 * 1000);
  d.setHours(9 + Math.floor(Math.random() * 11));
  d.setMinutes(Math.floor(Math.random() * 60));
  return formatDateTime(d);
}

/** 批量插入助手：rows 为二维数组 [[col1值, col2值, ...], ...] */
async function insertMany(client, table, columns, rows) {
  if (!rows.length) return;
  const columnSql = columns.map((c) => `"${c}"`).join(', ');
  const rowPlaceholders = [];
  const params = [];
  let p = 1;
  rows.forEach((row) => {
    rowPlaceholders.push(`(${row.map(() => `$${p++}`).join(', ')})`);
    params.push(...row);
  });
  await client.query(
    `INSERT INTO "${table}" (${columnSql}) VALUES ${rowPlaceholders.join(', ')}`,
    params
  );
}

async function ensureUsers(client) {
  const ids = [];
  for (const user of users) {
    const { rows } = await client.query('SELECT id FROM "user" WHERE username = $1', [
      user.username,
    ]);
    if (rows.length > 0) {
      ids.push(rows[0].id);
      continue;
    }
    const hash = await bcrypt.hash(user.password || DEMO_PASSWORD, 10);
    const inserted = await client.query(
      'INSERT INTO "user" (username, password) VALUES ($1, $2) RETURNING id',
      [user.username, hash]
    );
    ids.push(inserted.rows[0].id);
    console.log(`  · 创建用户 ${user.username}`);
  }
  return ids;
}

/** 组装全部提示词（100 条公开 + 5 条私有草稿） */
function buildPrompts() {
  const list = [];

  CATEGORY_FILES.forEach((file, fileIndex) => {
    file.items.forEach((item, index) => {
      list.push({
        // 作者用轮转分配：保证 12 个人主页都有 6~10 条内容，
        // 不会出现"某个同学主页只有 1 条"这种不像真实社区的情况
        author: (fileIndex * 5 + index) % users.length,
        title: item.t,
        category: file.category,
        content: item.body,
        note: item.note,
        platform: item.p,
        isPublic: item.pub === 0 ? 0 : 1,
        // 时间打散：文件之间错开，文件内逐条变旧
        days: 1 + fileIndex * 2 + index * 0.7 + Math.random() * 0.6,
      });
    });
  });

  PRIVATE_DRAFTS.forEach((item, index) => {
    list.push({
      author: item.a,
      title: item.t,
      category: CATEGORY_FILES[index % CATEGORY_FILES.length].category,
      content: item.body,
      note: item.note,
      platform: item.p,
      isPublic: 0,
      days: 0.5 + index * 1.2,
    });
  });

  return list;
}

async function main() {
  console.log('\n连接 Supabase Postgres（DATABASE_URL）');

  const conn = new Client({
    connectionString: config.db.url,
    ssl: /sslmode=disable/i.test(config.db.url) ? false : { rejectUnauthorized: false },
  });
  await conn.connect();

  try {
    console.log('[1/6] 校准用户 ...');
    const userIds = await ensureUsers(conn);

    console.log('[2/6] 清理旧的提示词/收藏/评论/关注/私信（保留用户）...');
    // Postgres 没有 FOREIGN_KEY_CHECKS 开关；TRUNCATE 可一次列出多张表并 CASCADE + 重置自增
    await conn.query(
      'TRUNCATE TABLE "comment", "collection", "follow", "message", "prompt" RESTART IDENTITY CASCADE'
    );

    console.log('[3/6] 写入提示词 ...');
    const prompts = buildPrompts();
    const promptIds = [];

    for (const item of prompts) {
      const { rows } = await conn.query(
        `INSERT INTO "prompt"
           (user_id, title, category, content, note, image_url, platform, is_public, create_time)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING id`,
        [
          userIds[item.author],
          item.title,
          item.category,
          item.content,
          item.note,
          null,
          item.platform,
          item.isPublic,
          timeAgo(item.days),
        ]
      );
      promptIds.push({ id: rows[0].id, author: item.author, isPublic: item.isPublic });
    }
    console.log(`  · 共写入 ${promptIds.length} 条提示词`);

    console.log('[4/6] 生成关注关系 ...');
    const followPairs = [];
    const seenFollow = new Set();
    userIds.forEach((followerId, index) => {
      // 每人关注 3~6 人，跳过自己
      const count = 3 + Math.floor(Math.random() * 4);
      let added = 0;
      let guard = 0;
      while (added < count && guard < 50) {
        guard += 1;
        const targetIndex = Math.floor(Math.random() * userIds.length);
        if (targetIndex === index) continue;
        const followingId = userIds[targetIndex];
        const key = `${followerId}-${followingId}`;
        if (seenFollow.has(key)) continue;
        seenFollow.add(key);
        followPairs.push([followerId, followingId, timeAgo(1 + Math.random() * 20)]);
        added += 1;
      }
    });
    await insertMany(conn, 'follow', ['follower_id', 'following_id', 'create_time'], followPairs);
    console.log(`  · 生成 ${followPairs.length} 条关注关系`);

    console.log('[5/6] 生成收藏与评论 ...');
    // 收藏：随机 160 条，同一用户对同一提示词不会重复
    const collectionRows = [];
    const seenCollect = new Set();
    for (let i = 0; i < 160; i += 1) {
      const userId = userIds[Math.floor(Math.random() * userIds.length)];
      const prompt = promptIds[Math.floor(Math.random() * promptIds.length)];
      const key = `${userId}-${prompt.id}`;
      if (seenCollect.has(key)) continue;
      seenCollect.add(key);
      collectionRows.push([userId, prompt.id, timeAgo(Math.random() * 25)]);
    }
    await insertMany(conn, 'collection', ['user_id', 'prompt_id', 'create_time'], collectionRows);
    console.log(`  · 生成 ${collectionRows.length} 条收藏`);

    // 评论：随机 130 条
    const commentRows = [];
    for (let i = 0; i < 130; i += 1) {
      const userId = userIds[Math.floor(Math.random() * userIds.length)];
      const prompt = promptIds[Math.floor(Math.random() * promptIds.length)];
      const template = COMMENT_POOL[Math.floor(Math.random() * COMMENT_POOL.length)];
      // 评论模板里的变量用真实平台名替换，避免展示出 {{平台}}
      const content = template
        .replace(/\{\{字数限制\}\}/g, String(200 + Math.floor(Math.random() * 5) * 100))
        .replace(/\{\{平台\}\}/g, prompt.isPublic ? '扣子' : '通用大模型');
      commentRows.push([userId, prompt.id, content, 1, timeAgo(Math.random() * 20)]);
    }
    await insertMany(
      conn,
      'comment',
      ['user_id', 'prompt_id', 'content', 'is_read', 'create_time'],
      commentRows
    );
    console.log(`  · 生成 ${commentRows.length} 条评论`);

    console.log('[6/6] 生成私信对话 ...');
    const baseTime = Date.now();
    const messageRows = [];

    CHAT_SCRIPTS.forEach((script, scriptIndex) => {
      const [first, second] = script.pair;
      // 越靠后的对话越新：5 天前 → 今天，会话列表的排序才有层次
      const startDays = 5 - scriptIndex * 0.65;
      let offsetMinutes = 0;

      script.turns.forEach((turn, turnIndex) => {
        // 每轮间隔 2~4 分钟，同一段对话时间连续递增（不能用 timeAgo，它每次随机打散）
        offsetMinutes += 2 + (turnIndex % 3);
        const isLast = turnIndex === script.turns.length - 1;
        const fromFirst = turn[0] === 0;

        messageRows.push([
          userIds[fromFirst ? first : second],
          userIds[fromFirst ? second : first],
          turn[1],
          // 最后一条按脚本决定是否留作未读，用来演示顶栏红点
          isLast && script.unread ? 0 : 1,
          formatDateTime(new Date(baseTime - startDays * 86400000 + offsetMinutes * 60000)),
        ]);
      });
    });

    await insertMany(
      conn,
      'message',
      ['sender_id', 'receiver_id', 'content', 'is_read', 'create_time'],
      messageRows
    );
    console.log(`  · 生成 ${messageRows.length} 条私信（${CHAT_SCRIPTS.length} 段对话）`);

    // ---------- 结果统计 ----------
    const statResult = await conn.query(
      `SELECT
         (SELECT COUNT(*) FROM "user")::int AS users,
         (SELECT COUNT(*) FROM "prompt")::int AS prompts,
         (SELECT COUNT(*) FROM "prompt" WHERE is_public = 1)::int AS public_prompts,
         (SELECT COUNT(*) FROM "collection")::int AS collections,
         (SELECT COUNT(*) FROM "comment")::int AS comments,
         (SELECT COUNT(*) FROM "follow")::int AS follows,
         (SELECT COUNT(*) FROM "message")::int AS messages`
    );
    const stat = statResult.rows[0];
    const perCategoryResult = await conn.query(
      `SELECT category, COUNT(*)::int AS total,
              SUM(CASE WHEN is_public = 1 THEN 1 ELSE 0 END)::int AS pub
       FROM "prompt" GROUP BY category ORDER BY total DESC`
    );
    const perCategory = perCategoryResult.rows;

    console.log('\n灌库完成：');
    console.log(`  用户 ${stat.users} · 提示词 ${stat.prompts}（公开 ${stat.public_prompts}）`);
    console.log(`  收藏 ${stat.collections} · 评论 ${stat.comments} · 关注 ${stat.follows} · 私信 ${stat.messages}`);
    console.log('\n各分类数量：');
    perCategory.forEach((row) => {
      console.log(`  - ${row.category.padEnd(10)} 共 ${row.total} 条（公开 ${row.pub}）`);
    });
    console.log('\n登录账号：demo / alice / lin_zeyu / chen_mo / su_wan / huang_qi /');
    console.log('          zhou_yan / xu_kai / tang_yi / wu_hao / he_ling / guo_rui');
    console.log(`密码统一为 ${DEMO_PASSWORD}\n`);
  } finally {
    await conn.end();
  }
}

main().catch((error) => {
  console.error('\n灌库失败：', error.message);
  process.exit(1);
});
