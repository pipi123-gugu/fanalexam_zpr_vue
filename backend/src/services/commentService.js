/**
 * 评论服务（src/services/commentService.js）
 * ------------------------------------------------------------
 * 业务规则：
 *   · 只有能看到这条提示词的人才能评论（私有提示词外人 403）
 *   · 内容 1~500 字，去首尾空格后不能为空
 *   · 支持回复：parent_id 必须是「同一条提示词下」的评论，防止跨提示词拼错树
 *   · 回复层级不做限制，但返回时统一归到顶层评论下，并标注「回复 @某人」，
 *     避免前端递归渲染出很深的缩进
 */

const commentRepo = require('../repositories/commentRepo');
const promptService = require('./promptService');
const { NotFoundError, ValidationError } = require('../utils/errors');
const {
  requirePositiveInt,
  requireString,
  normalizePagination,
} = require('../utils/validators');

/**
 * 把扁平的评论数组组装成「顶层评论 + replies」两层结构
 * @param {object[]} rows 按时间正序的评论行（含 parent_id / author_name）
 * @param {number} promptOwnerId 提示词作者 id，用于给作者的评论打「作者」标
 */
function buildCommentTree(rows, promptOwnerId) {
  const map = new Map();

  rows.forEach((row) => {
    map.set(row.id, {
      id: row.id,
      user_id: row.user_id,
      parent_id: row.parent_id,
      content: row.content,
      create_time: row.create_time,
      author_name: row.author_name,
      author_avatar_url: row.author_avatar_url || null,
      // 发布者本人的评论 / 回复：前端显示「作者」，方便一眼看到作者是否回复了
      is_author: row.user_id === promptOwnerId,
      // 回复的是谁（直接父评论的作者），顶层评论为 null
      reply_to_name: null,
      replies: [],
    });
  });

  const roots = [];

  rows.forEach((row) => {
    const node = map.get(row.id);

    // 顶层评论；父评论已不存在（被删）时也按顶层展示，避免整条消失
    if (!row.parent_id || !map.has(row.parent_id)) {
      roots.push(node);
      return;
    }

    const parent = map.get(row.parent_id);
    node.reply_to_name = parent.author_name;

    // 沿 parent_id 往上找到最顶层评论，回复统一挂在它下面（最多爬 20 层防御环）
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
 * 发表评论 / 回复
 * @param {number} userId 评论人（来自登录令牌）
 * @param {string|number} promptIdParam 提示词 id
 * @param {string} content 内容
 * @param {string|number|null} parentIdParam 回复的评论 id，顶层评论不传
 * @returns {Promise<object>} 新评论（含用户名，前端可直接追加渲染）
 */
async function addComment(userId, promptIdParam, content, parentIdParam) {
  const promptId = requirePositiveInt(promptIdParam, '提示词 ID');

  // 私有提示词不允许外人评论 / 回复
  const prompt = await promptService.assertPromptVisible(promptId, userId);

  const text = requireString(content, '评论内容', { min: 1, max: 500 });

  let parentId = null;
  let parent = null;

  // parent_id 允许不传 / 传 null / 传空串，都按「顶层评论」处理
  if (parentIdParam !== undefined && parentIdParam !== null && parentIdParam !== '') {
    parentId = requirePositiveInt(parentIdParam, '回复的评论 ID');
    parent = await commentRepo.findById(parentId);

    if (!parent) {
      throw new NotFoundError('要回复的评论不存在');
    }
    // 防止把 A 提示词的评论 id 当作 B 提示词的父评论，导致评论串到别的页面
    if (Number(parent.prompt_id) !== promptId) {
      throw new ValidationError('要回复的评论不属于这条提示词');
    }
  }

  const commentId = await commentRepo.create(userId, promptId, text, parentId);
  const comment = await commentRepo.findById(commentId);

  return {
    ...comment,
    is_author: comment.user_id === prompt.user_id,
    reply_to_name: parent ? parent.author_name : null,
  };
}

/**
 * 查询某条提示词下的评论（顶层 + 回复两层结构）
 * 同样要走权限校验，否则别人能通过评论接口读到私有提示词下的讨论内容
 */
async function listComments(promptIdParam, viewerId) {
  const promptId = requirePositiveInt(promptIdParam, '提示词 ID');
  const prompt = await promptService.assertPromptVisible(promptId, viewerId);

  const rows = await commentRepo.listByPrompt(promptId);

  if (viewerId) {
    // 提示词作者打开详情看到评论区 → 该提示词下的未读留言全部变为已读
    if (Number(viewerId) === Number(prompt.user_id)) {
      await commentRepo.markPromptCommentsRead(promptId, viewerId);
    }
    // 任何人打开评论区时，把「别人回复我的评论」置为已读（我正好看到了）
    await commentRepo.markRepliesToUserRead(promptId, viewerId);
  }

  return {
    list: buildCommentTree(rows, prompt.user_id),
    // 顶层评论 + 回复的总条数
    total: rows.length,
  };
}

/**
 * 「我的留言」信息流（分页）：
 *   A. 我提示词下的评论与回复（收到的留言 + 我自己在下面的回复）
 *   B. 我发给别人提示词的评论（发出的留言）
 *   C. 别人对我评论的回复（收到的回复）
 *
 * @param {number} userId 当前登录用户
 * @param {{page?:string, pageSize?:string}} query
 */
async function listMyMessages(userId, query = {}) {
  const { page, pageSize } = normalizePagination(query);

  const [list, total] = await Promise.all([
    commentRepo.listMyMessages(userId, {
      pageSize,
      offset: (page - 1) * pageSize,
    }),
    commentRepo.countMyMessages(userId),
  ]);

  // 打开「我的留言」页即视为查看，收到的未读留言/回复全部标记已读（红点随之消失）
  await commentRepo.markReceivedRead(userId);

  return {
    list: list.map((item) => ({
      ...item,
      is_public: item.is_public === 1,
      // 我自己在留言下写的回复，前端加「我」标签
      is_mine: item.user_id === userId,
      // 我发在「别人提示词」下的评论，前端加「发出」标签
      is_sent: item.user_id === userId && Number(item.is_from_other) === 1,
    })),
    total,
    page,
    pageSize,
  };
}

/**
 * 未读留言总数（顶栏「我的留言」红点）
 * @param {number} userId
 */
async function getUnreadCommentCount(userId) {
  const unread = await commentRepo.countUnreadReceivedByUser(userId);
  return { unread };
}

module.exports = {
  addComment,
  listComments,
  listMyMessages,
  getUnreadCommentCount,
  buildCommentTree,
};
