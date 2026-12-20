/**
 * 教学资源数据（src/data/resources.js）
 * ------------------------------------------------------------
 * 「教学资源」板块的全部内容都在这个数组里，纯前端静态维护。
 * 想新增 / 修改 / 删除资源，只改这个文件即可，无需动数据库和后端。
 *
 * 字段说明：
 *   id       唯一编号（自己递增，别重复即可）
 *   title    资源标题
 *   platform 平台：'bilibili'（B站）| 'xiaohongshu'（小红书）
 *   url      外站链接（视频 / 帖子 / 文章完整地址，必须是 http/https 开头）
 *   summary  一句话简介
 *   author   作者 / UP主名称
 *   tags     标签数组，用于关键词搜索
 *
 * ⚠️ 下面 3 条全是占位示例：请把 url / title / summary / author 换成真实内容。
 */
export const resources = [
  {
    id: 1,
    title: '【AI教程】B站最全最细的提示词工程零基础全套教程，一个小时快速入门提示词工程，学完即可就业！看完这一套提示词教程就够了！',
    platform: 'bilibili',
    url: 'https://www.bilibili.com/video/BV1nsuu6nEpt/?spm_id_from=333.337.search-card.all.click&vd_source=211fe51a9347a44fd84b7b50f79acc82', // ← 替换成真实视频链接
    summary: '提示词工程入门课程',
    author: '大模型基础',
    tags: ['AI入门', '提示词'],
  },
  {
    id: 2,
    title: '👧🏻做个人网站用到的skills和tips！',
    platform: 'xiaohongshu',
    url: 'https://www.xiaohongshu.com/explore/6ac36796000000001500cb9e?xsec_token=AB_c2GyGbtP8GL8Hg6hyCIfoVEMurrZvgWX6EEHrtbxV0=&xsec_source=pc_search&source=web_explore_feed', // ← 替换成真实帖子链接
    summary: '如何使用skills和tips制作一个个人网站',
    author: '虾仁月亮',
    tags: ['AI工具', 'skill','howto'],
  },
  {
    id: 3,
    title: '我终于知道怎么跟AI沟通审美了',
    platform: 'xiaohongshu',
    url: 'https://www.xiaohongshu.com/explore/6b213987000000000401dbf3?xsec_token=ABl3UzCWTlhSSVhJwegVEUVtPZwh_VnOBOk0TlfNR98sg=&xsec_source=pc_user', // ← 替换成真实教程链接
    summary: '想要调整网站前端布局提示词不会写？看这个帖子！',
    author: '我是小小咪',
    tags: ['前端布局提示词','让AI读懂你的想法'],
  },
];
