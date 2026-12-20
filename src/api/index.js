/**
 * 接口封装（src/api/index.js）
 * ------------------------------------------------------------
 * 把每个后端接口包成一个语义化函数，页面里写：
 *     const { list } = await promptApi.list({ page: 1 })
 * 而不是到处拼 URL 和 method，接口路径变了只改这一处。
 */

import client from './client';

/** 认证相关 */
export const authApi = {
  /**
   * 注册
   * @param {{username:string, password:string}} payload
   */
  register(payload) {
    return client.post('/auth/register', payload);
  },

  /** 登录 */
  login(payload) {
    return client.post('/auth/login', payload);
  },

  /** 校验登录态并获取当前用户信息 */
  me() {
    return client.get('/auth/me');
  },
};

/** 提示词相关 */
export const promptApi = {
  /**
   * 列表：支持关键词搜索、平台筛选、分类筛选、分页
   * @param {{keyword?:string, platform?:string, category?:string, page?:number, pageSize?:number}} params
   */
  list(params) {
    return client.get('/prompts', { params });
  },

  /** 详情 */
  detail(id) {
    return client.get(`/prompts/${id}`);
  },

  /** 发布 */
  create(payload) {
    return client.post('/prompts', payload);
  },

  /** 修改（仅作者本人，公开/私有可互转） */
  update(id, payload) {
    return client.put(`/prompts/${id}`, payload);
  },

  /** 删除（仅作者本人） */
  remove(id) {
    return client.delete(`/prompts/${id}`);
  },

  /** 分类 / 平台下拉选项（后端白名单，保证前后端一致） */
  options() {
    return client.get('/prompts/options');
  },

  /** 分类统计（首页分类入口卡片：每个分类的提示词数量） */
  categories() {
    return client.get('/prompts/categories');
  },
};

/** 收藏相关 */
export const collectionApi = {
  /** 切换收藏状态（收藏 / 取消收藏） */
  toggle(promptId) {
    return client.post(`/prompts/${promptId}/collect`);
  },
};

/** 评论相关 */
export const commentApi = {
  /** 评论列表 */
  list(promptId) {
    return client.get(`/prompts/${promptId}/comments`);
  },

  /**
   * 发表评论 / 回复
   * @param {number} promptId
   * @param {string} content
   * @param {number|null} [parentId] 回复的评论 id；不传表示直接评论
   */
  create(promptId, content, parentId = null) {
    const payload = { content };
    if (parentId) payload.parent_id = parentId;
    return client.post(`/prompts/${promptId}/comments`, payload);
  },

  /**
   * 我收到的留言（别人评论我发布的提示词）
   * @param {{page?:number, pageSize?:number}} params
   */
  received(params) {
    return client.get('/me/comments', { params });
  },

  /** 未读留言总数（顶栏「我的留言」红点） */
  unreadCount() {
    return client.get('/me/comments/unread');
  },
};

/** 私信相关 */
export const messageApi = {
  /** 会话列表（含每个会话的最后一条消息与未读数） */
  conversations() {
    return client.get('/messages/conversations');
  },

  /** 未读总数，顶栏红点用 */
  unreadCount() {
    return client.get('/messages/unread');
  },

  /**
   * 与某人的聊天记录
   * @param {number} peerId 对方用户 id
   * @param {{before?:number, limit?:number}} [params] before 用于往前翻历史
   */
  history(peerId, params) {
    return client.get(`/messages/${peerId}`, { params });
  },

  /**
   * 发送私信
   * @param {{receiver_id:number, content:string}} payload
   */
  send(payload) {
    return client.post('/messages', payload);
  },
};

/** 个人主页相关 */
export const userApi = {
  /** 主页头部：用户信息 + 统计 + 是否已关注 */
  getProfile(userId) {
    return client.get(`/users/${userId}`);
  },

  /** TA 发布的提示词（本人可见私有） */
  listPrompts(userId, params) {
    return client.get(`/users/${userId}/prompts`, { params });
  },

  /** 我的收藏（仅本人，他人 403） */
  listCollections(userId, params) {
    return client.get(`/users/${userId}/collections`, { params });
  },

  /** TA 关注的人 */
  listFollowing(userId) {
    return client.get(`/users/${userId}/following`);
  },

  /** TA 加入的社区（公开） */
  listJoinedSections(userId) {
    return client.get(`/users/${userId}/sections`);
  },

  /** 关注 / 取消关注 */
  toggleFollow(userId) {
    return client.post(`/users/${userId}/follow`);
  },

  /**
   * 搜索用户（发起私信选人）
   * @param {string} keyword 关键词，空串返回粉丝较多的活跃用户
   */
  search(keyword = '') {
    return client.get('/users', { params: { keyword } });
  },

  /**
   * 编辑自己的显示姓名与头像
   * @param {{nickname?:string, avatar_url?:string|null}} payload
   */
  updateProfile(payload) {
    return client.put('/users/me', payload);
  },
};

/** AI 优化相关 */
export const aiApi = {
  /**
   * 管理员演示默认 API 配置（仅 demo 账号有值，普通账号返回 null）
   */
  defaultConfig() {
    return client.get('/ai/default-config');
  },
  /**
   * 用用户自己的大模型配置优化提示词正文
   * @param {{title?:string, category?:string, platform?:string, content:string, aiConfig:{apiKey:string, baseUrl:string, model:string}}} payload
   */
  optimize(payload) {
    // 大模型生成耗时比普通接口长，单独放宽超时时间
    return client.post('/ai/optimize', payload, { timeout: 60000 });
  },
};

/** 提示词交流相关 */
export const communityApi = {
  /**
   * 话题列表（分页 + 关键词搜索，游客可看）
   * @param {{keyword?:string, page?:number, pageSize?:number}} params
   */
  list(params) {
    return client.get('/community/topics', { params });
  },

  /**
   * 发布话题（需登录）
   * @param {{title:string, content:string}} payload
   */
  createTopic(payload) {
    return client.post('/community/topics', payload);
  },

  /**
   * 话题详情 + 回复列表（游客可看）
   * @param {number} id 话题 id
   */
  detail(id) {
    return client.get(`/community/topics/${id}`);
  },

  /**
   * 删除话题（仅作者）
   * @param {number} id 话题 id
   */
  removeTopic(id) {
    return client.delete(`/community/topics/${id}`);
  },

  /**
   * 置顶 / 取消置顶话题（仅管理员 demo）
   * @param {number} id 话题 id
   * @param {boolean} pinned true=置顶 false=取消
   */
  setPin(id, pinned) {
    return client.post(`/community/topics/${id}/pin`, { pinned });
  },

  /**
   * 发表回复（需登录）
   * @param {number} topicId 话题 id
   * @param {string} content 内容
   * @param {number|null} [parentId] 回复的楼层 id；不传表示直接回复话题
   * @param {string[]} [imageUrls] 配图地址数组（最多 9 张，仅 jpg/png）
   */
  createReply(topicId, content, parentId = null, imageUrls = []) {
    const payload = { content };
    if (parentId) payload.parent_id = parentId;
    if (imageUrls && imageUrls.length) payload.image_urls = imageUrls;
    return client.post(`/community/topics/${topicId}/replies`, payload);
  },

  /**
   * 删除回复（仅作者）
   * @param {number} replyId 楼层 id
   */
  removeReply(replyId) {
    return client.delete(`/community/replies/${replyId}`);
  },

  /**
   * 话题列表参数补充：sectionId 可选，不传为公共社区
   * @param {{keyword?:string, page?:number, pageSize?:number, section_id?:number}} params
   */

  // ---------- 社区分区（吧） ----------

  /** 全部分区列表（含成员数、话题数、joined） */
  listSections() {
    return client.get('/community/sections');
  },

  /**
   * 创建分区（需登录）
   * @param {{name:string, description?:string}} payload
   */
  createSection(payload) {
    return client.post('/community/sections', payload);
  },

  /** 加入 / 退出分区（切换式） */
  toggleSectionJoin(sectionId) {
    return client.post(`/community/sections/${sectionId}/join`);
  },

  /** 解散分区（仅吧主或管理员 demo） */
  removeSection(sectionId) {
    return client.delete(`/community/sections/${sectionId}`);
  },

  // ---------- 社区消息提醒 ----------

  /** 未读提醒数量（顶栏红点轮询用，不标记已读） */
  unreadNotifications() {
    return client.get('/community/notifications/unread');
  },

  /** 我的提醒列表（打开即全部标记已读） */
  notifications() {
    return client.get('/community/notifications');
  },
};

/** 管理员全员通知 */
export const adminApi = {
  /** 我的通知列表（打开即标记已读） */
  list() {
    return client.get('/admin/notifications');
  },

  /** 未读条数（顶栏红点用） */
  unreadCount() {
    return client.get('/admin/notifications/unread');
  },

  /**
   * 发布全员通知（仅管理员 demo）
   * @param {{title:string, content:string}} payload
   */
  publish(payload) {
    return client.post('/admin/notifications', payload);
  },

  /**
   * 编辑全员通知（仅管理员 demo）
   * @param {number} id 通知 id
   * @param {{title:string, content:string}} payload
   */
  update(id, payload) {
    return client.put(`/admin/notifications/${id}`, payload);
  },

  /** 删除全员通知（仅管理员 demo） */
  remove(id) {
    return client.delete(`/admin/notifications/${id}`);
  },
};

/** 用户分享的教学资源（站外链接） */
export const resourceApi = {
  /** 全部用户分享的资源（游客可看，最新在前） */
  list() {
    return client.get('/resources');
  },

  /**
   * 分享一条资源（需登录）
   * @param {{platform:string, title:string, url:string, summary:string}} payload
   */
  create(payload) {
    return client.post('/resources', payload);
  },

  /** 删除自己分享的资源（本人或管理员 demo） */
  remove(id) {
    return client.delete(`/resources/${id}`);
  },
};

/** 文件上传 */
export const uploadApi = {
  /**
   * 上传截图
   * @param {File} file
   * @returns {Promise<{url:string, filename:string, size:number}>}
   */
  uploadImage(file) {
    const formData = new FormData();
    formData.append('image', file);
    // 不手动设置 Content-Type：浏览器会自动补上带 boundary 的 multipart 头
    return client.post('/upload/image', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 30000, // 图片上传给更长的超时
    });
  },
};
