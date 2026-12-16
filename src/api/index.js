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
   * 用大模型优化提示词正文
   * @param {{title?:string, category?:string, platform?:string, content:string}} payload
   */
  optimize(payload) {
    // 大模型生成耗时比普通接口长，单独放宽超时时间
    return client.post('/ai/optimize', payload, { timeout: 60000 });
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
