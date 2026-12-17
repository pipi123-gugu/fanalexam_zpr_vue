/**
 * 社区讨论演示数据种子脚本（backend/scripts/seed-community.js）
 * ------------------------------------------------------------
 * 作用：为社区讨论区灌入一批贴近真实使用场景的话题与回复，
 *      方便答辩 / 演示时页面不空、有来有回。
 *
 * 特点：
 *   · 话题由不同用户发布（demo / alice / lin_zeyu …）， replies 换人接话；
 *   · 时间戳按分钟错开，时间轴自然；
 *   · 幂等：按标题查重，已存在的话题不重复插入，可重复执行；
 *   · 回复挂在对应话题下，回复数 / 最后回复时间由查询实时聚合，无需维护冗余字段。
 *
 * 用法：npm run seed:community
 */

const { Client } = require('pg');
const config = require('../src/config');

/**
 * 演示话题：title / content / replies（回复按 [用户序号, 内容]）。
 * 用户序号对应 USER_POOL 下标；0 = demo，1 = alice，其余为同学账号。
 */
const TOPICS = [
  {
    title: '求助：扣子里智能体调用插件老是失败，有人遇到过吗',
    author: 2,
    content: `照着广场上「智能体任务规划器」那条提示词搭了个旅行规划 bot，单独问它没问题，一让它调插件（天气/地图）就报错或者直接编结果。

我的配置：扣子，ReAct 模式，插件都授权了。报错信息贴在图里了（略）。

有没有踩过同款坑的同学？`, 
    replies: [
      [0, '大概率是提示词里「行动」那段没说清楚参数格式。我在工具列表后面加了一行「调用参数必须是合法 JSON，字段名用插件文档里的原名」，成功率明显上来了。'],
      [2, '试了，确实好了很多！但是偶尔还是会自己编 JSON 字段名。'],
      [5, '再补一个：把最大步数调小点，扣子在步数用完时会硬编一个答案交差，看起来就像「幻觉」。'],
      [1, '标记一下，我也卡在这，晚上回去试。'],
    ],
  },
  {
    title: '分享：我用 RAG 给课程知识库做了个问答助手，踩坑记录',
    author: 3,
    content: `期末项目做的课程知识库问答，把课件 PDF 切块入库后召回。分享几个血泪教训：

1. 切块不能按字数硬切，按「标题+小节」切，不然答案引用会截断；
2. 提示词里一定要写「资料未提及必须回答未找到」，不然模型特别爱自由发挥；
3. 让它标注引用出处（第几页/第几条），方便人工核对。

用的就是广场上 RAG 分类里的模板改的，感谢社区。有问题评论区问。`,
    replies: [
      [4, '请问切块用的是什么工具？我按字数切出来的效果确实很差。'],
      [3, '按标题切的，用正则匹配「第 X 章 / X.1」这种模式，比固定 500 字强多了。'],
      [0, '补充一个：召回结果按相关度排序后，把 top3 和 top10 分开喂，答案质量差很多。'],
      [7, '所以「未找到就说未找到」这条真的救命，我们组没加这条，答辩当场被老师问出幻觉，社死。'],
    ],
  },
  {
    title: '讨论：期末大作业用 AI 生成，老师到底允不允许？',
    author: 6,
    content: `如题。这学期好几门课的大作业都写了「禁止使用 AI」，但又有课程明确鼓励用 AI 辅助。

想听听大家的做法：
1. 你们怎么界定「辅助」和「代写」？
2. 有课程要求声明 AI 使用情况吗？

我先说我的原则：思路和代码框架可以问，但提交的东西必须自己能逐行讲清楚。`,
    replies: [
      [8, '我们课程要求在报告末尾附「AI 使用声明」，用了什么工具、用了哪些环节，写清楚就不算违规。感觉这是个趋势。'],
      [2, '同意楼上的原则。而且答辩会问细节，是不是自己做的一试便知，糊弄不过去。'],
      [6, '对，能讲清楚才是底线。'],
      [10, '我们老师的态度是「工具随便用，但创新点必须是你自己的」。挺认同的。'],
    ],
  },
  {
    title: '求助：提示词里的 {{变量}} 到底怎么用？',
    author: 8,
    content: `看到广场上好多提示词正文里有 {{检索内容}}、{{字数限制}} 这种占位符。

点进详情页有个「变量填充」的功能我试了，是能预览，但我想问：实际用的时候是每次手动替换吗？有没有更顺滑的用法？`,
    replies: [
      [1, '两种用法：1) 在支持的平台上直接配成输入参数；2) 本地用就复制到对话框，把 {{xxx}} 连括号一起替换成你的内容。重点是「每次替换后检查一遍上下文通不通」。'],
      [0, '详情页那个变量填充预览就是干这个的：填完一键复制，生成的就是可直接用的成品提示词，不用自己去抠占位符。'],
      [8, '懂了，那还挺方便的，我去试试详情页那个功能。'],
    ],
  },
  {
    title: '分享：整理了一套面试复盘提示词，附全文',
    author: 1,
    content: `秋招刚开始连着挂了两场，痛定思痛写了套复盘提示词，用下来挺有效，分享给大家：

核心思路是让 AI 扮演复盘教练，把每次面试的问题、我的回答、我的感受喂给它，它会按题分类「答得好/卡壳」，给标准答题框架，最后沉淀可复用的素材。

全文在广场「求职升学」分类里（面试复盘模板），配合「行为面试题作答教练」那条一起用效果更好。`,
    replies: [
      [9, '用了一次，确实比我自己瞎复盘有条理。尤其是「卡壳题给框架」这条。'],
      [4, '求职升学分类里好东西不少，简历 STAR 那条也强烈推荐。'],
      [6, '收藏了，祝你下一场顺利！'],
    ],
  },
  {
    title: '讨论：大家平时都用什么平台跑提示词？',
    author: 5,
    content: `我目前主要在扣子上搭 bot，偶尔直接网页对话。想做个小调研：

1. 扣子 / 腾讯元器 / 直接调 API，你们各自用在什么场景？
2. 同一条提示词在不同平台效果差异大吗？

我先说：结构化输出类的我在元器跑，感觉中文场景更稳；写代码相关就直接网页对话了。`,
    replies: [
      [7, '同感，元器中文语料感觉更顺。写代码我还是开网页版，能贴长代码。'],
      [3, '做课程项目要接进自己系统的话只能调 API，扣子的工作流导出也行，但调试挺折磨。'],
      [11, '差异确实有，同一句话元器回答更「规矩」，网页版更「放飞」。提示词里把输出格式锁死能抹平不少差异。'],
      [5, '「把输出格式锁死」+1，亲测有效。'],
    ],
  },
  {
    title: '求助：论文降重的提示词求推荐',
    author: 10,
    content: `毕业论文初稿查重率偏高，主要红在文献综述那段（毕竟全是前人工作的表述）。

有没有好用的降重提示词？要求：改完不能把意思改歪，术语不能乱换。`,
    replies: [
      [2, '论文科研分类里有一条「论文降重改写建议」，它会让长句拆短、主动被动互换、语序重排，并且术语不动——正是你要的。用完记得逐句对照检查。'],
      [0, '再提醒一句：综述段落最好的降重其实是重写逻辑——按技术路线重新组织引用顺序，而不是同义替换。'],
      [10, '有道理，我先重组结构再降重，双管齐下。'],
    ],
  },
  {
    title: '哈哈分享：我把食堂选菜做成了提示词',
    author: 11,
    content: `受「宿舍电煮锅食谱规划」启发，我写了一条「今天吃什么」提示词：输入今天吃过的、忌口、预算，它给我三套搭配并说理由。

今天它让我「午餐选番茄牛腩饭补蛋白质，因为昨晚熬夜」。AI 管得比我妈还宽。`,
    replies: [
      [1, '笑死， 快发布到广场「生活助手」分类，让大家都被管一管。'],
      [6, '求个「让 AI 劝我别点奶茶」版本。'],
      [11, '已经安排上了，明天发。'],
      [0, '生活助手分类就是需要这种快乐提示词，已蹲。'],
    ],
  },
  {
    title: '建议：广场列表希望能按收藏数排序',
    author: 4,
    content: `现在广场列表只能按时间倒序，好东西容易被新帖淹没。

能不能加个「按收藏数排序」或者「热门」Tab？看卡片上的收藏数，好几条老提示词明显是精品。`,
    replies: [
      [0, '好建议！加个排序选项不难，记下了，下个版本安排。'],
      [9, '顺便求个「按分类内收藏排序」，分类页里也想要。'],
      [4, '楼上的需求更精确，+1。'],
    ],
  },
  {
    title: '求助：变量填充后模型说「请提供 {{字数限制}}」，哪里出问题了',
    author: 9,
    content: `复制了广场上一条提示词，手动把 {{目标}} 替换了，但模型回复里出现「请提供 {{字数限制}} 的值」。

是平台不支持这种写法，还是我替换漏了？`,
    replies: [
      [1, '漏了。每个 {{xxx}} 都要替换，一个不剩。你搜一下发送的文本里还有没有「{{」就知道了。'],
      [9, '搜到了，还剩两个……尴尬，谢谢！'],
      [12, '同款经历。后来我养成习惯：发送前 Ctrl+F 搜「{{」，一次都没再翻车。'],
    ],
  },
];

const USER_POOL_SQL = 'SELECT id FROM "user" ORDER BY id LIMIT 12';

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
    const { rows: users } = await client.query(USER_POOL_SQL);
    if (users.length === 0) {
      console.error('库里没有任何用户，请先执行 npm run init-db:seed');
      process.exit(1);
    }

    console.log('[2/3] 逐话题检查并插入（标题查重，幂等）');
    let topicCount = 0;
    let replyCount = 0;
    // 分钟偏移：从 3 小时前开始，每个动作间隔几分钟，时间轴自然
    let minuteOffset = 180;

    for (const topic of TOPICS) {
      const { rowCount: exists } = await client.query(
        'SELECT 1 FROM "community_topic" WHERE title = $1 LIMIT 1',
        [topic.title]
      );
      if (exists) {
        console.log(`  · 已存在，跳过：${topic.title.slice(0, 20)}…`);
        continue;
      }

      const authorId = users[topic.author % users.length].id;
      const { rows: inserted } = await client.query(
        `INSERT INTO "community_topic" (user_id, title, content, create_time)
         VALUES ($1, $2, $3, NOW() - ($4 || ' minutes')::interval)
         RETURNING id`,
        [authorId, topic.title, topic.content, String(minuteOffset)]
      );
      topicCount += 1;
      minuteOffset -= 25; // 每个话题间隔约 25 分钟

      // 回复从话题发布 8 分钟后开始，间隔 3~7 分钟
      let replyOffset = 8;
      for (const [userIndex, content] of topic.replies) {
        const replierId = users[userIndex % users.length].id;
        await client.query(
          `INSERT INTO "community_reply" (topic_id, user_id, content, create_time)
           VALUES ($1, $2, $3, NOW() - ($4 || ' minutes')::interval)`,
          [inserted[0].id, replierId, content, String(Math.max(minuteOffset - replyOffset, 1))]
        );
        replyCount += 1;
        replyOffset -= 3;
      }

      console.log(`  · 新话题：${topic.title.slice(0, 24)}…（含 ${topic.replies.length} 条回复）`);
    }

    console.log(`[3/3] 完成：新增话题 ${topicCount} 个，回复 ${replyCount} 条。`);

    const { rows: stats } = await client.query(
      `SELECT t.id, t.title, COUNT(r.id)::int AS replies
       FROM "community_topic" t
       LEFT JOIN "community_reply" r ON r.topic_id = t.id
       GROUP BY t.id, t.title ORDER BY t.id`
    );
    console.log('\n当前社区数据：');
    stats.forEach((row) => console.log(`  #${row.id} ${row.title.slice(0, 26)}… ${row.replies} 回复`));
    console.log('\n刷新页面即可看到新内容。\n');
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error('\n社区数据脚本执行失败：', error.message);
  process.exit(1);
});
