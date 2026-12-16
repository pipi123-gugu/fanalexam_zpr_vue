/**
 * 收藏服务（src/services/collectionService.js）
 * ------------------------------------------------------------
 * 只做「切换」语义：已收藏则取消，未收藏则收藏。
 * 前端只调一个接口，不用自己维护“当前是收藏还是取消”的分支。
 */

const collectionRepo = require('../repositories/collectionRepo');
const promptService = require('./promptService');
const { requirePositiveInt } = require('../utils/validators');

/**
 * 切换收藏状态
 * @param {number} userId 当前登录用户
 * @param {string|number} promptIdParam
 * @returns {Promise<{collected:boolean, collectionCount:number, message:string}>}
 */
async function toggleCollection(userId, promptIdParam) {
  const promptId = requirePositiveInt(promptIdParam, '提示词 ID');

  // 先校验可见性：不能收藏别人的私有提示词
  await promptService.assertPromptVisible(promptId, userId);

  const existed = await collectionRepo.findOne(userId, promptId);

  if (existed) {
    await collectionRepo.remove(userId, promptId);
  } else {
    try {
      await collectionRepo.create(userId, promptId);
    } catch (error) {
      // 极端并发下两次点击同时插入，会撞上唯一索引 uk_user_prompt，
      // 此时说明已经收藏成功，直接忽略即可，不需要把错误抛给用户
      if (error.code !== 'ER_DUP_ENTRY') throw error;
    }
  }

  // 返回最新收藏数，前端直接用这个数字刷新按钮旁边的统计
  const collectionCount = await collectionRepo.countByPrompt(promptId);

  return {
    collected: !existed,
    collectionCount,
    message: existed ? '已取消收藏' : '收藏成功',
  };
}

module.exports = { toggleCollection };
