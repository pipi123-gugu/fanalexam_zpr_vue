/**
 * 社区讨论服务（src/services/communityService.js）
 * ------------------------------------------------------------
 * 业务规则：
 *   · 话题 / 回复一律公开，游客可浏览；发布需要登录（路由层 requireAuth）
 *   · 话题标题 1~80 字，正文 1~5000 字；回复 1~500 字
 *   · 回复支持 parent_id（回复某条回复），父回复必须属于同一话题
 *   · 删除话题 / 回复仅限作者本人，他人删除返回 403
 */

const communityRepo = require('../repositories/communityRepo');
const { NotFoundError, ValidationError, ForbiddenError } = require('../utils/errors');
const {
  requirePositiveInt,
  requireString,
  normalizePagination,
} = require('../utils/validators');

/** 单张配图校验：只允许本站 /uploads/ 相对路径或 http(s) 绝对地址，且后缀 jpg/jpeg/png */
function normalizeOneImageUrl(value) {
  if (typeof value !== 'string') throw new ValidationError('图片地址格式不正确');
  const url = value.trim();
  if (!/^(\/uploads\/|https?:\/\/)/i.test(url)) {
    throw new ValidationError('图片地址格式不正确');
  }
  if (!/\.(jpe?g|png)([?#].*)?$/i.test(url)) {
    throw new ValidationError('图片仅支持 JPG 和 PNG 格式');
  }
  return url.slice(0, 500);
}

/** 最多 9 张配图；兼容历史单图字符串 image_url 与新数组 image_urls */
function normalizeImageUrls(imageUrls, legacyImageUrl) {
  let arr = imageUrls;
  if (arr === undefined || arr === null || arr === '') {
    // 兼容旧的单图字段
    arr = legacyImageUrl ? [legacyImageUrl] : [];
  }
  // 兼容首参为单个字符串（旧 image_url 直传）
  if (typeof arr === 'string') arr = [arr];
  if (!Array.isArray(arr)) throw new ValidationError('图片列表格式不正确');
  if (arr.length > 9) throw new ValidationError('最多只能上传 9 张图片');
  // 去重（保留顺序）
  const seen = new Set();
  const result = [];
  arr.forEach((item) => {
    const url = normalizeOneImageUrl(item);
    if (!seen.has(url)) {
      seen.add(url);
      result.push(url);
    }
  });
  return result;
}

/** 把数据库里的 image_urls（JSON 字符串）解析成数组，兼容旧单图 image_url */
function parseImageUrls(row) {
  if (!row) return [];
  if (row.image_urls) {
    try {
      const parsed = JSON.parse(row.image_urls);
      if (Array.isArray(parsed)) return parsed;
    } catch (_) {
      /* 解析失败则回退到单图 */
    }
  }
  return row.image_url ? [row.image_url] : [];
}

/** 组装对外返回的图片字段：image_urls 数组 + image_url 首图（兼容旧前端） */
function withImageFields(row) {
  const imageUrls = parseImageUrls(row);
  return {
    ...row,
    image_urls: imageUrls,
    image_url: imageUrls[0] || null,
  };
}

/** 把扁平回复数组组装成「顶层楼层 + replies」两层结构（与评论区同一套算法） */
function buildReplyTree(rows, topicOwnerId) {
  const map = new Map();

  rows.forEach((row) => {
    map.set(row.id, {
      id: row.id,
      user_id: row.user_id,
      parent_id: row.parent_id,
      content: row.content,
      ...withImageFields(row),
      create_time: row.create_time,
      author_name: row.author_name,
      author_avatar_url: row.author_avatar_url || null,
      // 楼主本人的回复打「楼主」标，方便认人
      is_author: row.user_id === topicOwnerId,
      reply_to_name: null,
      replies: [],
    });
  });

  const roots = [];

  rows.forEach((row) => {
    const node = map.get(row.id);

    // 顶层楼层；父楼层已被删除时按顶层展示，避免整条回复凭空消失
    if (!row.parent_id || !map.has(row.parent_id)) {
      roots.push(node);
      return;
    }

    const parent = map.get(row.parent_id);
    node.reply_to_name = parent.author_name;

    // 沿 parent_id 找到最顶层楼层挂载（防御环：最多爬 20 层）
    let root = parent;
    let guard = 0;
    while (root.parent_id && map.has(root.parent_id) && guard < 20) {
      root = map.get(root.parent_id);
      guard += 1;
    }
    root.replies.push(node);
  });

  return roots;
}

/**
 * 发布话题
 * @param {number} userId 发帖人
 * @param {{title:string, content:string}} payload
 */
async function addTopic(userId, payload) {
  const title = requireString(payload?.title, '话题标题', { min: 1, max: 80 });
  const content = requireString(payload?.content, '话题内容', { min: 1, max: 5000 });

  // 可选：发布到某个分区（不传 = 公共社区）
  let sectionId = null;
  if (payload?.section_id !== undefined && payload?.section_id !== null && payload?.section_id !== '') {
    sectionId = requirePositiveInt(payload.section_id, '分区 ID');
    const section = await communityRepo.findSectionById(sectionId);
    if (!section) {
      throw new NotFoundError('分区不存在或已解散');
    }
  }

  const imageUrls = normalizeImageUrls(payload?.image_urls, payload?.image_url);

  const topicId = await communityRepo.createTopic(userId, title, content, sectionId, imageUrls);
  const topic = await communityRepo.findTopicById(topicId);
  return { ...withImageFields(topic), is_mine: true };
}

/**
 * 话题列表（分页 + 关键词搜索）
 * @param {{keyword?:string, page?:string, pageSize?:string}} query
 * @param {number|null} viewerId 当前用户（未登录为 null），用于打 is_mine 标
 */
async function listTopics(query = {}, viewerId = null) {
  const { page, pageSize } = normalizePagination(query);
  const keyword = typeof query.keyword === 'string' ? query.keyword.trim().slice(0, 50) : '';

  // 不传 section_id = 公共社区（首要页面）；传了则只查该分区
  let sectionId = null;
  if (query.section_id !== undefined && query.section_id !== null && query.section_id !== '') {
    sectionId = requirePositiveInt(query.section_id, '分区 ID');
    const section = await communityRepo.findSectionById(sectionId);
    if (!section) {
      throw new NotFoundError('分区不存在或已解散');
    }
  }

  const [list, total] = await Promise.all([
    communityRepo.findTopicList({ keyword, sectionId, pageSize, offset: (page - 1) * pageSize }),
    communityRepo.countTopics(keyword, sectionId),
  ]);

  return {
    list: list.map((item) => ({
      ...withImageFields(item),
      // 正文截断成摘要，列表页不需要整篇
      summary: String(item.content || '').slice(0, 160),
      is_mine: Boolean(viewerId) && Number(item.user_id) === Number(viewerId),
    })),
    total,
    page,
    pageSize,
  };
}

/**
 * 话题详情（含全部回复的两层结构）
 */
async function getTopicDetail(topicIdParam, viewerId = null) {
  const topicId = requirePositiveInt(topicIdParam, '话题 ID');
  const topic = await communityRepo.findTopicById(topicId);

  if (!topic) {
    throw new NotFoundError('话题不存在或已被删除');
  }

  const rows = await communityRepo.listRepliesByTopic(topicId);

  return {
    topic: {
      ...withImageFields(topic),
      is_mine: Boolean(viewerId) && Number(topic.user_id) === Number(viewerId),
    },
    replies: buildReplyTree(rows, topic.user_id),
    reply_total: rows.length,
  };
}

/**
 * 发表回复
 * @param {number} userId 回复人
 * @param {string|number} topicIdParam 话题 id
 * @param {string} content 内容
 * @param {string|number|null} parentIdParam 回复的回复 id，顶层不传
 * @param {string[]|string|null} imageUrlsParam 配图地址数组（可选，最多 9 张，仅 jpg/png）
 */
async function addReply(userId, topicIdParam, content, parentIdParam, imageUrlsParam = null) {
  const topicId = requirePositiveInt(topicIdParam, '话题 ID');
  const topic = await communityRepo.findTopicById(topicId);

  if (!topic) {
    throw new NotFoundError('话题不存在或已被删除，无法回复');
  }

  const text = requireString(content, '回复内容', { min: 1, max: 500 });

  let parentId = null;
  let parent = null;

  if (parentIdParam !== undefined && parentIdParam !== null && parentIdParam !== '') {
    parentId = requirePositiveInt(parentIdParam, '回复的楼层 ID');
    parent = await communityRepo.findReplyById(parentId);

    if (!parent) {
      throw new NotFoundError('要回复的楼层不存在');
    }
    // 防止把 A 话题的回复 id 当作 B 话题的父楼层
    if (Number(parent.topic_id) !== topicId) {
      throw new ValidationError('要回复的楼层不属于这个话题');
    }
  }

  const imageUrls = normalizeImageUrls(imageUrlsParam);

  const replyId = await communityRepo.createReply(topicId, userId, text, parentId, imageUrls);
  const reply = await communityRepo.findReplyById(replyId);

  // 留言提醒：
  //   · 直接回复话题 → 提醒贴主（topic_reply）
  //   · 回复某条评论 → 提醒被回复者（reply_reply）；若被回复者不是贴主，再提醒一次贴主
  //   · 自己回复自己不发提醒
  try {
    const preview = text.slice(0, 120);
    const targets = [];
    if (parent) {
      targets.push({ userId: parent.user_id, type: 'reply_reply' });
      if (Number(parent.user_id) !== Number(topic.user_id)) {
        targets.push({ userId: topic.user_id, type: 'topic_reply' });
      }
    } else {
      targets.push({ userId: topic.user_id, type: 'topic_reply' });
    }

    const notified = new Set();
    for (const target of targets) {
      const receiverId = Number(target.userId);
      if (!receiverId || receiverId === Number(userId) || notified.has(receiverId)) continue;
      notified.add(receiverId);
      await communityRepo.createNotification({
        userId: receiverId,
        actorId: userId,
        type: target.type,
        topicId,
        replyId,
        content: preview,
      });
    }
  } catch (error) {
    // 提醒失败不影响回复本身
    console.error('写入社区提醒失败:', error.message);
  }

  return {
    ...withImageFields(reply),
    is_author: reply.user_id === topic.user_id,
    reply_to_name: parent ? parent.author_name : null,
  };
}

/** 管理员用户名：只有该用户可置顶话题 */
const ADMIN_USERNAME = 'demo';

/**
 * 置顶 / 取消置顶话题（仅管理员 demo）
 * @param {string|number} topicIdParam 话题 id
 * @param {{id:number, username:string}} user 当前用户（来自令牌）
 * @param {boolean} pinned true=置顶 false=取消
 */
async function setTopicPinned(topicIdParam, user, pinned) {
  if (user?.username !== ADMIN_USERNAME) {
    throw new ForbiddenError('只有管理员可以置顶话题');
  }

  const topicId = requirePositiveInt(topicIdParam, '话题 ID');
  const topic = await communityRepo.findTopicById(topicId);

  if (!topic) {
    throw new NotFoundError('话题不存在或已被删除');
  }

  await communityRepo.setPinned(topicId, pinned);
  return { id: topicId, is_pinned: pinned ? 1 : 0 };
}

/**
 * 删除话题（仅作者）
 */
async function removeTopic(topicIdParam, userId) {
  const topicId = requirePositiveInt(topicIdParam, '话题 ID');
  const topic = await communityRepo.findTopicById(topicId);

  if (!topic) {
    throw new NotFoundError('话题不存在或已被删除');
  }
  if (Number(topic.user_id) !== Number(userId)) {
    throw new ForbiddenError('只能删除自己发布的话题');
  }

  await communityRepo.deleteTopic(topicId);
  return { deleted: true };
}

/**
 * 删除回复（仅作者；父楼层被删后其子回复按顶层展示，不会消失）
 */
async function removeReply(replyIdParam, userId) {
  const replyId = requirePositiveInt(replyIdParam, '楼层 ID');
  const reply = await communityRepo.findReplyById(replyId);

  if (!reply) {
    throw new NotFoundError('回复不存在或已被删除');
  }
  if (Number(reply.user_id) !== Number(userId)) {
    throw new ForbiddenError('只能删除自己的回复');
  }

  await communityRepo.deleteReply(replyId);
  return { deleted: true };
}

// ==================== 社区分区（吧） ====================

/**
 * 全部分区列表（公开可见），按当前用户标出 joined / is_owner
 */
async function listSections(viewerId = null) {
  const [sections, joinedIds] = await Promise.all([
    communityRepo.listSections(),
    viewerId ? communityRepo.listJoinedSectionIds(viewerId) : Promise.resolve([]),
  ]);
  const joinedSet = new Set(joinedIds.map(Number));

  return sections.map((item) => ({
    ...item,
    member_count: Number(item.member_count || 0),
    topic_count: Number(item.topic_count || 0),
    is_owner: Boolean(viewerId) && Number(item.owner_id) === Number(viewerId),
    joined: joinedSet.has(Number(item.id)),
  }));
}

/**
 * 创建分区（任何登录用户都可以创建，创建者自动成为吧主 + 成员）
 */
async function addSection(userId, payload) {
  const name = requireString(payload?.name, '分区名称', { min: 2, max: 20 });
  const description =
    typeof payload?.description === 'string' ? payload.description.trim().slice(0, 100) : '';

  const exists = await communityRepo.findSectionByName(name);
  if (exists) {
    throw new ValidationError('这个分区名称已经有人用了，换一个试试');
  }

  const sectionId = await communityRepo.createSection(userId, name, description);
  await communityRepo.addMember(sectionId, userId);

  const section = await communityRepo.findSectionById(sectionId);
  return {
    ...section,
    member_count: Number(section.member_count || 0),
    topic_count: Number(section.topic_count || 0),
    is_owner: true,
    joined: true,
  };
}

/**
 * 加入 / 退出分区（切换式，返回最新成员数）
 */
async function toggleSectionJoin(sectionIdParam, userId) {
  const sectionId = requirePositiveInt(sectionIdParam, '分区 ID');
  const section = await communityRepo.findSectionById(sectionId);
  if (!section) {
    throw new NotFoundError('分区不存在或已解散');
  }

  const existing = await communityRepo.findMembership(sectionId, userId);
  if (existing) {
    await communityRepo.removeMember(sectionId, userId);
  } else {
    await communityRepo.addMember(sectionId, userId);
  }

  const updated = await communityRepo.findSectionById(sectionId);
  return {
    id: sectionId,
    joined: !existing,
    member_count: Number(updated.member_count || 0),
  };
}

/**
 * 删除分区（仅吧主本人或管理员 demo）
 * 删除前先给所有成员写一条 section_deleted 通知，再把分区下话题退回公共社区并删除分区。
 * @param {string|number} sectionIdParam 分区 id
 * @param {{id:number, username:string}} user 当前用户
 */
async function removeSection(sectionIdParam, user) {
  const sectionId = requirePositiveInt(sectionIdParam, '分区 ID');
  const section = await communityRepo.findSectionById(sectionId);
  if (!section) {
    throw new NotFoundError('分区不存在或已解散');
  }

  const isOwner = Number(section.owner_id) === Number(user.id);
  const isAdmin = user?.username === ADMIN_USERNAME;
  if (!isOwner && !isAdmin) {
    throw new ForbiddenError('只有吧主或管理员可以解散分区');
  }

  // 先通知全体成员（含吧主自己），再执行删除；通知写失败不影响删除本身
  try {
    const memberIds = await communityRepo.listSectionMemberIds(sectionId);
    for (const memberId of memberIds) {
      await communityRepo.createNotification({
        userId: memberId,
        actorId: user.id,
        type: 'section_deleted',
        topicId: null,
        replyId: null,
        content: `你加入的分区「${section.name}」已被解散，分区内话题已移回公共社区。`,
        sectionId,
        sectionName: section.name,
      });
    }
  } catch (error) {
    console.error('写入分区解散通知失败:', error.message);
  }

  await communityRepo.deleteSection(sectionId);
  return { deleted: true };
}

/**
 * 某用户加入的全部分区（个人主页「我加入的社区」，公开可见）
 */
async function listJoinedSections(userIdParam) {
  const userId = requirePositiveInt(userIdParam, '用户 ID');
  const rows = await communityRepo.listJoinedSections(userId);
  return rows.map((item) => ({
    ...item,
    member_count: Number(item.member_count || 0),
    topic_count: Number(item.topic_count || 0),
  }));
}

// ==================== 社区消息提醒 ====================

/**
 * 我的提醒列表（打开即视为全部已读）
 */
async function listNotifications(userId) {
  const rows = await communityRepo.listNotifications(userId, 50);
  await communityRepo.markNotificationsRead(userId);
  return {
    list: rows,
    total: rows.length,
  };
}

/** 未读提醒数量（顶栏红点轮询） */
async function getUnreadNotificationCount(userId) {
  const unread = await communityRepo.countUnreadNotifications(userId);
  return { unread };
}

module.exports = {
  addTopic,
  listTopics,
  getTopicDetail,
  addReply,
  removeTopic,
  removeReply,
  setTopicPinned,
  buildReplyTree,
  listSections,
  addSection,
  toggleSectionJoin,
  removeSection,
  listJoinedSections,
  listNotifications,
  getUnreadNotificationCount,
};
