/**
 * 认证服务（src/services/authService.js）
 * ------------------------------------------------------------
 * 业务规则都放在这一层：用户名查重、密码加密、令牌签发。
 * 控制器只负责取参数、调这里、返回响应，不写业务判断。
 */

const bcrypt = require('bcryptjs');
const userRepo = require('../repositories/userRepo');
const { signToken } = require('../utils/jwt');
const {
  ConflictError,
  UnauthorizedError,
  NotFoundError,
  ValidationError,
} = require('../utils/errors');
const { requireString } = require('../utils/validators');

// bcrypt 计算强度：10 轮在课程作业机器上约 50~80ms，兼顾安全与响应速度
const SALT_ROUNDS = 10;

/** 返回给前端的公开用户信息：不带密码哈希，昵称/头像为空时用 null */
function toPublicUser(user) {
  return {
    id: user.id,
    username: user.username,
    nickname: user.nickname || null,
    avatar_url: user.avatar_url || null,
  };
}

/**
 * 注册
 * @param {{username:string, password:string}} payload
 * @returns {Promise<{token:string, user:{id:number, username:string}}>}
 */
async function register({ username, password }) {
  // 用户名：3~20 位，只允许字母、数字、下划线，避免出现空格导致登录困难
  const name = requireString(username, '用户名', { min: 3, max: 20 });
  if (!/^[a-zA-Z0-9_]+$/.test(name)) {
    throw new ValidationError('用户名只能包含字母、数字和下划线');
  }

  // 密码：6~32 位。注意这里不要 trim，空格也是密码的一部分
  if (typeof password !== 'string' || password.length < 6 || password.length > 32) {
    throw new ValidationError('密码长度需要在 6~32 位之间');
  }

  // 查重：虽然数据库有唯一索引兜底，但提前查能给出更友好的提示
  const exists = await userRepo.findByUsername(name);
  if (exists) {
    throw new ConflictError('该用户名已被注册，请换一个');
  }

  // 只存哈希：bcrypt 自带随机盐，同一个密码每次加密结果都不同，
  // 即使数据库泄露也无法直接反推出明文
  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
  const userId = await userRepo.create({ username: name, password: passwordHash });

  return {
    token: signToken({ id: userId, username: name }),
    user: { id: userId, username: name, nickname: null, avatar_url: null },
  };
}

/**
 * 登录
 * @param {{username:string, password:string}} payload
 */
async function login({ username, password }) {
  const name = requireString(username, '用户名', { min: 1, max: 20 });
  if (typeof password !== 'string' || password.length === 0) {
    throw new UnauthorizedError('请输入密码');
  }

  const user = await userRepo.findByUsername(name);
  // 安全提示：用户名不存在和密码错误返回同一句文案，
  // 避免攻击者通过错误信息枚举出哪些用户名已经注册
  if (!user) {
    throw new UnauthorizedError('用户名或密码错误');
  }

  const matched = await bcrypt.compare(password, user.password);
  if (!matched) {
    throw new UnauthorizedError('用户名或密码错误');
  }

  return {
    token: signToken({ id: user.id, username: user.username }),
    user: toPublicUser(user),
  };
}

/**
 * 获取当前登录用户信息（前端刷新页面时校验登录态）
 */
async function getProfile(userId) {
  const user = await userRepo.findById(userId);
  if (!user) {
    // 用户被删除但令牌还没过期的情况
    throw new NotFoundError('用户不存在，请重新注册或登录');
  }
  return user;
}

module.exports = { register, login, getProfile };
