/**
 * 社区分区（吧）演示数据种子脚本（backend/scripts/seed-sections.js）
 * ------------------------------------------------------------
 * 幂等：按脚本内定义的分区名清理旧数据后重新写入。
 * 内容：6 个分区（吧）+ 分区成员 + 每个分区 2 个话题 + 回复 + 对应的社区提醒。
 * 用法：npm run seed:sections
 */
const { Client } = require('pg');
const config = require('../src/config');

const SECTIONS = [
  {
    name: '专升本交流吧',
    desc: '专升本政策、院校信息、备考资料互换，一起上岸',
    owner: 'lin_zeyu',
    members: ['alice', 'chen_mo', 'huang_qi', 'tang_yi', 'he_ling'],
    topics: [
      {
        title: '2027 专升本报名时间和流程有人整理了吗？',
        content:
          '看到省教育考试院发了新的通知，但文件有点长没看明白。有没有同学整理过报名时间线、需要准备的材料清单？想提前把资料准备齐，避免到时候手忙脚乱。',
        author: 'chen_mo',
        replies: [
          { author: 'lin_zeyu', content: '我整理了一份时间线：11 月网上报名，12 月现场确认，次年 3 月考试。材料主要是身份证、学生证和学校开的证明，具体以学校通知为准。' },
          { author: 'alice', content: '感谢楼上！顺便提醒一下，现场确认那几天人很多，尽量早点去。' },
          { author: 'tang_yi', content: '收藏了，我再去问问辅导员有没有统一的报名安排。' },
        ],
      },
      {
        title: '高数一轮复习用什么资料比较好？',
        content:
          '基础比较薄弱，高数从极限开始就有点跟不上了。想问问大家一轮复习是看网课还是刷题？有没有适合基础差的资料推荐？',
        author: 'su_wan',
        replies: [
          { author: 'lin_zeyu', content: '基础差建议先跟一遍基础网课，把课后题做会再上强化。别一上来就刷真题，容易劝退。' },
          { author: 'huang_qi', content: '同意，错题一定要单独整理，每周回头重做一遍比盲刷十套卷子有用。', unread: true },
        ],
      },
      {
        title: '英语单词总是背了就忘，有没有靠谱的方法？',
        content:
          '每天背 50 个，第二天能记住的不到一半。是不是方法有问题？想听听已经考上的学长学姐怎么背单词的。',
        author: 'tang_yi',
        replies: [
          { author: 'he_ling', content: '别贪多，一天 25 个新词 + 复习前一天的，用 App 按遗忘曲线滚动复习，坚持一个月会明显不一样。' },
        ],
      },
    ],
  },
  {
    name: 'AI 学习打卡吧',
    desc: '每天一点 AI 学习记录：论文精读、模型实践、提示词心得',
    owner: 'demo',
    members: ['alice', 'lin_zeyu', 'xu_kai', 'wu_hao'],
    topics: [
      {
        title: 'Week 3 打卡：手写一遍 Transformer 注意力机制',
        content:
          '今天终于把 Scaled Dot-Product Attention 的公式从头推导了一遍，又用 NumPy 手写了一个最小实现。最容易漏的是除以 sqrt(d_k) 和 mask 的位置，记录下来给自己提个醒。',
        author: 'demo',
        replies: [
          { author: 'alice', content: '太强了，我卡在 multi-head 的维度变换那一步，能分享一下你的代码吗？' },
          { author: 'xu_kai', content: '建议再顺手把 causal mask 加上，理解 decoder 的自回归会清楚很多。' },
          { author: 'wu_hao', content: '跟一个，周末也手写一遍。', unread: true },
        ],
      },
      {
        title: '有没有适合新手复现的 RAG 小项目？',
        content:
          '学完向量检索想动手做个完整项目练手，最好数据量小、能在本地跑起来，有清楚的评测指标。大家有推荐的教程或开源项目吗？',
        author: 'alice',
        replies: [
          { author: 'lin_zeyu', content: '可以用自己的课程 PPT 做个课件问答，切片 + 检索 + 引用溯源，数据都是现成的。' },
          { author: 'demo', content: '做的时候记得留一份评测问题集，不然只看回答感觉很难判断检索改得有没有用。', unread: true },
        ],
      },
    ],
  },
  {
    name: '算法刷题吧',
    desc: '每日一题、蓝桥杯组队打卡，刷题不再一个人硬扛',
    owner: 'xu_kai',
    members: ['wu_hao', 'guo_rui', 'su_wan'],
    topics: [
      {
        title: '每日一题打卡帖：两数之和的三种写法',
        content:
          '今天把两数之和从暴力枚举、排序双指针到哈希表都写了一遍，终于理解为什么哈希表能把时间复杂度降到 O(n)。打卡记录，明天继续链表。',
        author: 'xu_kai',
        replies: [
          { author: 'wu_hao', content: '打卡 +1，哈希表这题的关键是边遍历边存，避免处理同一个元素。' },
          { author: 'guo_rui', content: '我还在写暴力，明天跟上你的进度。' },
        ],
      },
      {
        title: '蓝桥杯报名开始了吗？有没有一起组队的？',
        content:
          '第一次参加蓝桥杯，报的 Python 组。想找两三个同学一起刷往年题、互相讲思路，有人组队吗？',
        author: 'wu_hao',
        replies: [
          { author: 'xu_kai', content: '算我一个，我整理了一份近五年的真题，可以周末一起做。' },
          { author: 'guo_rui', content: '我也想参加！基础一般但会坚持打卡。', unread: true },
        ],
      },
    ],
  },
  {
    name: '校园二手市场',
    desc: '教材、显示器、键盘闲置流转，校内面交更放心',
    owner: 'zhou_yan',
    members: ['guo_rui', 'su_wan', 'chen_mo'],
    topics: [
      {
        title: '出 9 成新机械键盘，校内自提',
        content: '去年双十一入的 87 键机械键盘，茶轴，一直用着很稳。换了静音键盘所以出掉，带原装线和盒子，图书馆门口面交。价格私聊。',
        author: 'zhou_yan',
        replies: [
          { author: 'su_wan', content: '还在吗？我想看看实物图。' },
          { author: 'zhou_yan', content: '在的，晚上回宿舍拍给你。' },
        ],
      },
      {
        title: '求购二手平板，用来上网课记笔记',
        content: '预算 1500 左右，只要屏幕没有明显划痕、电池健康度正常就行。最好带笔，有闲置的同学可以留言。',
        author: 'guo_rui',
        replies: [
          { author: 'chen_mo', content: '建议同城当面验机，重点看屏幕和充电口，别直接线上转钱。' },
        ],
      },
    ],
  },
  {
    name: '就业实习交流吧',
    desc: '大专实习、校招内推、简历互改、面试经验分享',
    owner: 'he_ling',
    members: ['alice', 'lin_zeyu', 'su_wan', 'huang_qi'],
    topics: [
      {
        title: '第一次投简历，项目经历应该怎么写？',
        content:
          '在学校做过两个课程项目：一个基于 LangChain 的知识库问答，一个用 Vue 写的校园二手平台。感觉写出来很平淡，不像招聘要求里的“熟悉工程化”。想问问大家怎么改更能打动人？',
        author: 'he_ling',
        replies: [
          { author: 'alice', content: '每个项目写清三件事：解决了什么问题、你具体负责哪部分、结果怎么验证。能量化就量化，比如检索准确率提升了多少。' },
          { author: 'lin_zeyu', content: '把“做过”改成“负责”，面试官更关心你独立完成了什么。' },
        ],
      },
      {
        title: '学校校招会企业名单出来了，大家准备投哪家？',
        content: '下周三体育馆校招会，扫了一眼有十几家企业，IT 相关的大概五六家。想问问有没有学长学姐了解这些公司，或者建议优先投哪几家？',
        author: 'su_wan',
        replies: [
          { author: 'he_ling', content: '优先投有实习转正机会的岗位，哪怕公司名气一般，先攒真实项目经验更重要。' },
          { author: 'huang_qi', content: '建议提前把纸质简历打印十份，现场排队时间比想象中久。', unread: true },
        ],
      },
    ],
  },
  {
    name: '食堂避雷指南',
    desc: '今天吃什么？食堂窗口测评和踩雷实录，拒绝盲选',
    owner: 'chen_mo',
    members: ['demo', 'zhou_yan', 'su_wan', 'guo_rui'],
    topics: [
      {
        title: '二食堂新开的砂锅窗口实测',
        content: '中午去试了新窗口，排骨砂锅 15 块，分量很足，汤底偏咸。出餐要等差不多 8 分钟，赶课的话不建议。',
        author: 'chen_mo',
        replies: [
          { author: 'zhou_yan', content: '感谢避雷，我本来想下课冲过去的。' },
          { author: 'demo', content: '汤底偏咸的话可以让阿姨少放点酱，我去的时候说了一下好很多。' },
        ],
      },
      {
        title: '求推荐夜自习后还开着的窗口',
        content: '最近晚上自习到九点半，一食堂基本都关了，饿着肚子回宿舍有点难受。有没有还营业的窗口或者校门口的小店推荐？',
        author: 'zhou_yan',
        replies: [
          { author: 'su_wan', content: '二食堂一楼靠侧门的窗口开到十点，只有面食和粥，但热乎。' },
          { author: 'guo_rui', content: '校门口左转那家馄饨也不错，老板会开到挺晚。', unread: true },
        ],
      },
    ],
  },
];

async function main() {
  const { url } = config.db;
  const useSsl = !/sslmode=disable/i.test(url);
  const client = new Client({
    connectionString: url,
    ssl: useSsl ? { rejectUnauthorized: false } : false,
  });
  await client.connect();

  try {
    const { rows: userRows } = await client.query(
      'SELECT id, username FROM "user"'
    );
    const userMap = new Map(userRows.map((u) => [u.username, u.id]));

    console.log('[1/4] 清理旧的分区演示数据');
    const names = SECTIONS.map((s) => s.name);
    // 连同「测试分区」及旧种子话题一起清掉（回复、提醒随外键级联）
    await client.query(
      'DELETE FROM "community_topic" WHERE section_id IN (SELECT id FROM "community_section" WHERE name = ANY($1) OR name = $2)',
      [names, '测试分区']
    );
    await client.query('DELETE FROM "community_section" WHERE name = ANY($1) OR name = $2', [names, '测试分区']);

    console.log('[2/4] 写入分区与成员');
    let minuteOffset = 60 * 24 * 5; // 5 天前开始，用分钟偏移错开所有时间
    const tick = (step = 37) => {
      minuteOffset -= step;
      return String(Math.max(1, minuteOffset));
    };

    let topicCount = 0;
    let replyCount = 0;
    let notifCount = 0;

    for (const section of SECTIONS) {
      const ownerId = userMap.get(section.owner);
      if (!ownerId) {
        console.log(`  跳过 ${section.name}：缺少用户 ${section.owner}`);
        continue;
      }
      const secRes = await client.query(
        `INSERT INTO "community_section" (owner_id, name, description, create_time)
         VALUES ($1, $2, $3, NOW() - ($4 || ' minutes')::interval)
         RETURNING id`,
        [ownerId, section.name, section.desc, tick(120)]
      );
      const sectionId = secRes.rows[0].id;

      const memberNames = new Set([section.owner, ...section.members]);
      for (const name of memberNames) {
        const uid = userMap.get(name);
        if (!uid) continue;
        await client.query(
          `INSERT INTO "community_section_member" (section_id, user_id, create_time)
           VALUES ($1, $2, NOW() - ($3 || ' minutes')::interval)
           ON CONFLICT (section_id, user_id) DO NOTHING`,
          [sectionId, uid, tick(15)]
        );
      }

      for (const topic of section.topics) {
        const authorId = userMap.get(topic.author);
        if (!authorId) continue;

        const topicRes = await client.query(
          `INSERT INTO "community_topic" (user_id, title, content, section_id, create_time)
           VALUES ($1, $2, $3, $4, NOW() - ($5 || ' minutes')::interval)
           RETURNING id`,
          [authorId, topic.title, topic.content, sectionId, tick(90)]
        );
        const topicId = topicRes.rows[0].id;
        topicCount += 1;

        const replyIds = [];
        for (let i = 0; i < (topic.replies || []).length; i += 1) {
          const reply = topic.replies[i];
          const replyAuthorId = userMap.get(reply.author);
          if (!replyAuthorId) continue;

          const replyRes = await client.query(
            `INSERT INTO "community_reply" (topic_id, user_id, parent_id, content, create_time)
             VALUES ($1, $2, $3, $4, NOW() - ($5 || ' minutes')::interval)
             RETURNING id`,
            [topicId, replyAuthorId, null, reply.content, tick(43)]
          );
          const replyId = replyRes.rows[0].id;
          replyIds.push({ id: replyId, userId: replyAuthorId });
          replyCount += 1;

          // 生成对应的社区提醒（默认已读，标记 unread 的保留未读，方便演示红点）
          const receivers = new Set();
          receivers.add(authorId);
          for (const receiverId of receivers) {
            if (Number(receiverId) === Number(replyAuthorId)) continue;
            await client.query(
              `INSERT INTO "community_notification"
                 (user_id, actor_id, type, topic_id, reply_id, content, is_read, create_time)
               VALUES ($1, $2, 'topic_reply', $3, $4, $5, $6, NOW() - ($7 || ' minutes')::interval)`,
              [
                receiverId,
                replyAuthorId,
                topicId,
                replyId,
                reply.content.slice(0, 120),
                reply.unread ? 0 : 1,
                tick(2),
              ]
            );
            notifCount += 1;
          }
        }
      }
    }

    console.log(`[3/4] 已写入 ${SECTIONS.length} 个分区、${topicCount} 个话题、${replyCount} 条回复、${notifCount} 条提醒`);
    console.log('[4/4] 完成，可在 /community/sections 查看分区广场');
    console.log('  提示：demo 在「AI 学习打卡吧」有 1 条未读提醒；alice 也有 1 条未读提醒供演示。');
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error('分区种子脚本执行失败：', error.message);
  process.exit(1);
});
