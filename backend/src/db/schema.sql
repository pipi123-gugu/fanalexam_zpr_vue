-- ============================================================
--  Prompt工坊（提示词素材库）数据库建表脚本
--  数据库：MySQL 5.7+ / 8.0
--  字符集：utf8mb4（支持中文与 emoji）
--  执行方式（任选其一）：
--    1) mysql -u root -p < src/db/schema.sql
--    2) npm run init-db            （推荐，脚本里做了更友好的提示）
--    3) 用 Navicat / DataGrip 打开本文件直接运行
--  说明：脚本使用 CREATE TABLE IF NOT EXISTS，重复执行不会删数据；
--        如需彻底重置，请手动 DROP 四张表后再运行。
-- ============================================================

-- 建库：若不存在则创建，指定字符集，避免中文乱码
CREATE DATABASE IF NOT EXISTS `prompt_workshop`
  DEFAULT CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `prompt_workshop`;

-- ------------------------------------------------------------
-- 1. 用户表 user
--    password 存放 bcrypt 哈希（60 字符），不存明文
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `user` (
  `id`          INT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '用户主键',
  `username`    VARCHAR(50)  NOT NULL                COMMENT '登录用户名（唯一）',
  `nickname`    VARCHAR(30)      NULL               COMMENT '显示姓名，空时页面回退显示 username',
  `avatar_url`  VARCHAR(500)     NULL               COMMENT '头像地址（相对或绝对 URL）',
  `password`    VARCHAR(255) NOT NULL                COMMENT 'bcrypt 密码哈希，禁止存明文',
  `create_time` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '注册时间',
  PRIMARY KEY (`id`),
  -- 唯一索引：数据库层面兜底，防止并发注册出两个同名用户
  UNIQUE KEY `uk_username` (`username`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci COMMENT = '用户表';

-- ------------------------------------------------------------
-- 2. 提示词表 prompt
--    is_public：1=公开（所有人可见），0=私有（仅发布者本人可见）
--               这个字段由后端查询强制过滤，前端不发请求就看不到别人的私有数据
--    platform ：适配平台（扣子 / 腾讯元器 / 通用大模型），只作标签筛选，不调用平台接口
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `prompt` (
  `id`          INT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '提示词主键',
  `user_id`     INT UNSIGNED NOT NULL                COMMENT '发布者 ID',
  `title`       VARCHAR(200) NOT NULL                COMMENT '标题',
  `category`    VARCHAR(50)  NOT NULL                COMMENT '分类：RAG/智能体/代码提示词等',
  `content`     TEXT         NOT NULL                COMMENT '提示词正文，可含 {{变量名}} 占位符',
  `note`        VARCHAR(1000)     NULL               COMMENT '备注/使用说明',
  `image_url`   VARCHAR(500)      NULL               COMMENT '截图访问地址（相对或绝对 URL）',
  `platform`    VARCHAR(30)  NOT NULL DEFAULT '通用大模型' COMMENT '适配平台标签',
  `is_public`   TINYINT(1)   NOT NULL DEFAULT 1      COMMENT '1=公开 0=私有',
  `create_time` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '发布时间',
  PRIMARY KEY (`id`),
  -- 列表页按「最新发布」排序，加时间索引；同时便于按用户查自己的作品
  KEY `idx_prompt_create_time` (`create_time`),
  KEY `idx_prompt_user` (`user_id`),
  -- 平台筛选会走这个索引
  KEY `idx_prompt_platform` (`platform`),
  -- 外键：用户删除时其提示词一并清理，避免出现孤儿数据
  CONSTRAINT `fk_prompt_user` FOREIGN KEY (`user_id`) REFERENCES `user` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci COMMENT = '提示词表';

-- ------------------------------------------------------------
-- 3. 收藏表 collection
--    联合唯一约束 (user_id, prompt_id)：同一个人对同一条只能有一条收藏记录，
--    从数据库层面杜绝重复收藏（业务层再判断一次，双保险）
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `collection` (
  `id`          INT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '收藏主键',
  `user_id`     INT UNSIGNED NOT NULL                COMMENT '收藏人 ID',
  `prompt_id`   INT UNSIGNED NOT NULL                COMMENT '被收藏的提示词 ID',
  `create_time` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '收藏时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_user_prompt` (`user_id`, `prompt_id`),
  KEY `idx_collection_prompt` (`prompt_id`),
  CONSTRAINT `fk_collection_user` FOREIGN KEY (`user_id`) REFERENCES `user` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_collection_prompt` FOREIGN KEY (`prompt_id`) REFERENCES `prompt` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci COMMENT = '收藏表';

-- ------------------------------------------------------------
-- 4. 评论表 comment（支持回复）
--    parent_id = NULL  表示直接评论提示词（顶层）
--    parent_id = 某条评论 id 表示「回复那条评论」，所有人（包括作者）都能回复
--    回复可以再被回复，展示时统一归到同一条顶层评论下面，并标注「回复 @某人」
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `comment` (
  `id`          INT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '评论主键',
  `user_id`     INT UNSIGNED NOT NULL                COMMENT '评论人 ID',
  `prompt_id`   INT UNSIGNED NOT NULL                COMMENT '所属提示词 ID',
  `parent_id`   INT UNSIGNED     NULL                COMMENT '回复的评论 id；NULL=直接评论',
  `is_read`     TINYINT(1)   NOT NULL DEFAULT 0      COMMENT '0=未读 1=已读（提示词作者查看留言后置为已读）',
  `content`     VARCHAR(1000) NOT NULL               COMMENT '评论内容',
  `create_time` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '评论时间',
  PRIMARY KEY (`id`),
  -- 详情页按时间正序拉评论，走这个联合索引
  KEY `idx_comment_prompt_time` (`prompt_id`, `create_time`),
  -- 查某条评论下的回复
  KEY `idx_comment_parent` (`parent_id`),
  CONSTRAINT `fk_comment_user`   FOREIGN KEY (`user_id`)   REFERENCES `user` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_comment_prompt` FOREIGN KEY (`prompt_id`) REFERENCES `prompt` (`id`) ON DELETE CASCADE,
  -- 自关联：父评论删除时其回复一并删除，不留孤儿数据
  CONSTRAINT `fk_comment_parent` FOREIGN KEY (`parent_id`) REFERENCES `comment` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci COMMENT = '评论表（支持回复）';

-- ------------------------------------------------------------
-- 5. 关注表 follow（个人主页「我关注的人」）
--    follower_id 关注者，following_id 被关注者
--    联合唯一约束：同一个人对同一个人只能有一条关注记录（防重复关注）
--    注意：自己关注自己由业务层拦截（后端 400），这里只做数据结构兜底
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `follow` (
  `id`           INT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '关注记录主键',
  `follower_id`  INT UNSIGNED NOT NULL                COMMENT '关注者（谁点的关注）',
  `following_id` INT UNSIGNED NOT NULL                COMMENT '被关注者（被关注的人）',
  `create_time`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '关注时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_follow` (`follower_id`, `following_id`),
  -- 查「我的粉丝」时走这个索引
  KEY `idx_follow_following` (`following_id`),
  CONSTRAINT `fk_follow_follower`  FOREIGN KEY (`follower_id`)  REFERENCES `user` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_follow_following` FOREIGN KEY (`following_id`) REFERENCES `user` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci COMMENT = '关注表（关注关系）';

-- ------------------------------------------------------------
-- 6. 私信表 message（同学之间一对一聊天）
--    一条记录 = 一条消息，sender_id 发件人，receiver_id 收件人
--    is_read：0=未读 1=已读（收件人打开会话时批量置 1，用于顶栏未读红点）
--
--    为什么不做「会话表 + 消息表」两张表？
--      本作业只需要一对一聊天，会话可以用 (sender_id, receiver_id) 两个方向
--      临时聚合出来（见 messageRepo.listConversations），少一张表更轻量。
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `message` (
  `id`          INT UNSIGNED  NOT NULL AUTO_INCREMENT COMMENT '消息主键',
  `sender_id`   INT UNSIGNED  NOT NULL                COMMENT '发件人 ID',
  `receiver_id` INT UNSIGNED  NOT NULL                COMMENT '收件人 ID',
  `content`     VARCHAR(1000) NOT NULL                COMMENT '消息内容',
  `is_read`     TINYINT(1)    NOT NULL DEFAULT 0      COMMENT '0=未读 1=已读',
  `create_time` DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '发送时间',
  PRIMARY KEY (`id`),
  -- 拉聊天记录时按「双方 + 时间」查，这个联合索引正好覆盖
  KEY `idx_msg_pair` (`sender_id`, `receiver_id`, `create_time`),
  -- 顶栏未读红点：receiver_id + is_read 走这个索引
  KEY `idx_msg_inbox` (`receiver_id`, `is_read`),
  CONSTRAINT `fk_msg_sender`   FOREIGN KEY (`sender_id`)   REFERENCES `user` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_msg_receiver` FOREIGN KEY (`receiver_id`) REFERENCES `user` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci COMMENT = '私信表';
