# Prompt工坊（提示词素材库）

> 面向人工智能应用专业学生的提示词素材共享管理平台
> 技术栈：**Vue3 + Node.js(Express) + MySQL**
> 课程作业 · 轻量化实现 · 核心功能纯本地实现；AI 优化为可选功能（需自行配置 API Key）

---

## 一、项目介绍

课程实践里调试好的提示词（RAG 检索增强、智能体、代码提示词等）往往散落在记事本、聊天记录里，换台电脑就找不到了。Prompt工坊把它们统一沉淀下来：

- **能存**：标题、分类、正文、备注、截图、适配平台、公开/私有，一次录入完整留档
- **能找**：关键词模糊搜索 + 平台标签筛选 + 分页浏览
- **能用**：正文里的 `{{变量}}` 自动识别，弹窗填值实时预览，一键复制替换后的完整提示词
- **能管**：私有提示词只有发布者本人可见，后端 SQL 强制过滤，不靠前端藏
- **能改**：本人发布的提示词（公开 / 私有草稿）都能重新编辑、删除；个人资料可改显示姓名与头像
- **能优化（可选）**：编辑时可一键调用大模型优化正文，需用户自己配置 API Key，不填也能正常使用其它功能

项目刻意保持轻量：没有版本管理、批量导出、统计面板、分享链接等额外模块。核心功能全部是本地字符串处理 + 常规 CRUD；大模型调用仅用于「AI 优化提示词」这一可选功能，密钥由使用者自备，代码不内置任何 Key。

---

## 二、技术栈

| 层 | 技术 | 说明 |
| --- | --- | --- |
| 前端 | Vue 3（`<script setup>` 组合式 API） | 页面与交互 |
| 前端 | Vue Router 4 | 路由与登录守卫 |
| 前端 | Axios | 统一请求封装、令牌注入、错误翻译 |
| 前端 | Vite 5 | 开发服务器、代理、打包 |
| 前端 | 原生 CSS3 | 无 UI 组件库，样式全部手写 |
| 后端 | Node.js 18+ | 运行环境 |
| 后端 | Express 4 | HTTP 服务与中间件 |
| 后端 | mysql2/promise | 连接池 + 预编译语句（防注入） |
| 后端 | bcryptjs | 密码单向哈希存储 |
| 后端 | jsonwebtoken | JWT 登录令牌 |
| 后端 | multer | 截图文件上传 |
| 数据库 | MySQL 5.7 / 8.0 | 六张表，utf8mb4 |
| 大模型 | OpenAI Chat Completions 兼容接口 | 仅用于可选的「AI 优化」功能，DeepSeek / 通义 / 智谱等均可 |

---

## 三、功能清单

### 3.1 基础功能

| # | 模块 | 功能 | 说明 |
| --- | --- | --- | --- |
| 1 | 用户 | 注册 | 用户名 3~20 位字母/数字/下划线，密码 6~32 位，bcrypt 加密存储 |
| 2 | 用户 | 登录 | 返回 JWT 令牌，有效期 2 小时 |
| 3 | 用户 | 登录状态校验 | 刷新页面调 `/api/auth/me` 确认令牌有效性 |
| 4 | 用户 | 未登录拦截 | 未登录不能发布、收藏、评论（前端引导 + 后端 401 双保险） |
| 5 | 提示词 | 发布 | 标题、分类、正文、备注、截图上传、适配平台、公开/私有 |
| 6 | 提示词 | 编辑 / 删除 | 作者本人可重新编辑或删除自己发布的提示词，公开与私有草稿均可；他人 403 |
| 7 | 提示词 | 列表 | 分页展示，关键词模糊搜索标题与正文 |
| 8 | 提示词 | 详情 | 完整正文、截图、备注、收藏按钮、评论区 |
| 9 | 用户 | 编辑个人资料 | 修改显示姓名（昵称）与头像，存数据库；不改变登录用户名 |
| 10 | 收藏 | 收藏 / 取消收藏 | 联合唯一约束防重复 |
| 11 | 评论 | 发表评论 / 回复 / 评论列表 | 顶层评论 + 回复两层结构；Enter 发送、Shift + Enter 换行；所有人（含作者）都能回复 |

### 3.2 差异化特色功能

**① 变量占位实时填充预览（纯前端）**

- 用正则 `/\{\{\s*([^{}]+?)\s*\}\}/g` 从正文提取 `{{变量名}}`
- 同名变量只生成一个输入框，多处自动联动
- 用户输入时预览区实时替换（Vue `computed` 自动重算，无防抖延迟）
- 未填写的变量在预览区高亮成黄色虚线块，填好的显示为绿色底
- 支持「一键复制替换完成后的提示词」，未填完时提示还剩几个
- **全程本地字符串处理，不调用任何 AI 接口**

组件位置：`src/components/VariablePreview.vue`（独立组件，发布页和详情页复用）

**② 适配平台标记筛选（纯标签）**

- 发布时下拉选择：`扣子` / `腾讯元器` / `通用大模型`
- 列表页顶部「适配平台」下拉：`全部平台` / 上述三项
- 后端用 `WHERE platform = ?` 精确匹配，只做标签过滤
- **不调用扣子、腾讯元器或任何平台接口，不需要 AppKey**

**③ 权限控制（is_public）**

- `is_public = 1`：公开，所有人可见
- `is_public = 0`：私有，只有发布者本人可以查看
- 关键点：**权限条件写在 SQL 的 WHERE 里**，不是查出来再在 JS 里过滤：

```sql
WHERE p.id = ? AND (p.is_public = 1 OR p.user_id = ?)
```

- 列表、详情、评论列表、收藏、评论五个入口全部走 `assertPromptVisible()` / 带权限的查询
- 私有内容被他人访问时返回 403「这是一条私有提示词，仅发布者本人可以查看」，而不是谎报不存在

**④ 个人主页（含关注关系）**

- 路由 `/users/:id`，顶栏头像、详情页作者名、卡片作者名都可点击进入
- 主页展示：头像、用户名、加入时间，以及「发布 / 关注 / 粉丝 / 被收藏」四项统计
- 三个 Tab：
  - **TA 发布的**：他人只看公开提示词，本人能看到自己的私有
  - **我的收藏**：仅本人可见（他人请求后端直接 403，不会泄露）
  - **TA 关注的**：关注列表，展示每个人的提示词数与粉丝数
- 关注按钮是切换语义，服务端用 `follow` 表的联合唯一约束防重复关注
- 本人主页额外显示「私有草稿」数量，便于管理

**⑤ 个人功能页（我的关注 / 我的收藏 / 我的留言）**

- 这三个页面直接放在顶栏导航里，一步可达（之前藏在个人主页的 Tab 里，入口太深）
- **我的收藏** `/me/collections`：卡片网格 + 分页，仅本人可见，他人请求后端 403
- **我的关注** `/me/following`：两列用户卡，每张卡片可直接「主页」或「私信」
- **我的留言** `/me/comments`：三类留言的信息流，按时间倒序：
  ① 我提示词下的评论与回复（收到的留言 + 我自己在下面的回复，带「我」标）、
  ② 我发在别人提示词下的评论（发出的留言，带「发出」标）、
  ③ 别人对我评论的回复（收到的回复，显示「回复 @我」）；
  右侧显示关联提示词标题，点击可回到详情页；**每条都能就地回复**（Enter 发送）
- **未读红点**：顶栏「我的留言」与「私信」都有红点/数字提醒；留言未读只统计「收到的」——
  别人在我提示词下的新评论/回复 + 别人对我评论的回复（自己发的不算）。
  打开「我的留言」页、或作者打开该提示词详情看到评论区、或打开有同学回复你的提示词详情页时
  自动标记已读、红点消失（与私信打开会话即已读一致）

**⑥ AI 优化提示词（可选，需自备 API Key）**

- 发布 / 编辑页正文 label 旁有「AI 优化」按钮，点击调用大模型润色正文
- 兼容 OpenAI Chat Completions 协议：DeepSeek / 通义千问 / 智谱 / OpenAI 均可，地址与模型可配
- 系统提示词要求：**原样保留所有 `{{变量}}` 占位符**、只输出优化后的正文；服务端会剥掉模型偶尔带上的 ``` 代码围栏
- 若模型改动了变量名，服务端自动带纠正提示重试一次；仍不一致则在响应里返回 `warning`，前端 toast 提醒用户手工核对
- 结果以「原文 / 优化后」对比弹窗呈现，**点「采用优化结果」才覆盖正文**，不采用则不改动，最后仍由用户点发布
- 不配置 `AI_API_KEY` 时功能降级：按钮点击只提示「尚未配置」，其它功能完全不受影响

### 3.3 私信（同学之间一对一聊天）

- 页面 `/messages`，布局参照微信电脑版：**左侧会话列表 + 右侧聊天区**
- 会话列表：搜索框、对方头像、最后一条消息预览（自己的显示「我：」）、时间（今天显示时:分、
  昨天/周几、更早显示月-日）、未读红色角标
- 聊天区：我的消息在右（绿色气泡），对方的在左（白色气泡）；相邻消息间隔超过 5 分钟
  才插入一条时间分隔，避免每条气泡都挂时间
- Enter 发送、Shift + Enter 换行；中文输入法选字时的回车不会误发（判断 `isComposing`）
- 左侧「＋」打开选人弹窗，按用户名搜索即可发起新会话；他人个人主页也有「私信」按钮
- 打开会话即把对方发来的消息标记为已读，顶栏「私信」红点随之更新
- 实时性用**轮询**实现（顶栏 20 秒、聊天页 8 秒），不引入 WebSocket，保持技术栈固定

**⑥ 导航结构去重**

「发布提示词」导航、「＋ 新建」按钮、首页大按钮原本指向同一个页面，属于重复入口。
现在全站只保留顶栏右上角一个「＋ 发布」，腾出的位置给上面的个人功能页。

### 3.4 明确不做的功能（避免范围膨胀）

版本管理、批量导出、统计面板、临时分享链接、AI 对话 / 图片生成、第三方登录、消息通知。（AI 仅做提示词正文的润色优化，不做对话与生成）

---

## 四、目录结构

```
PromptWorkshop/
├── README.md                    ← 本文档
├── .gitignore                   ← 仓库根目录统一忽略规则（.env / node_modules / 上传文件 / 日志等）
├── db-backup.sql                ← 本机数据库备份（运行时数据，已被 .gitignore 忽略，仅本机参考）
├── backend/                     ← 后端（Node.js + Express + MySQL）
│   ├── package.json
│   ├── .env.example             ← 环境变量模板（复制为 .env）
│   ├── .gitignore
│   ├── ecosystem.config.js      ← pm2 启动配置
│   ├── scripts/
│   │   ├── init-db.js           ← 一键建库建表（可选写入基础演示数据）
│   │   ├── seed-rich.js         ← 灌入 105 条提示词 + 12 用户 + 社交数据
│   │   └── seed-data/           ← 提示词素材（5 个分类文件 + 用户表）
│   ├── uploads/                 ← 用户上传的截图（运行时生成，不入库）
│   └── src/
│       ├── server.js            ← 启动入口：配置校验 → 数据库自检 → 监听 → 优雅停机
│       ├── app.js               ← Express 装配：安全头/CORS/静态资源/路由/错误处理
│       ├── config/
│       │   ├── index.js         ← 环境变量集中读取与校验
│       │   └── db.js            ← MySQL 连接池（重点注释文件）
│       ├── db/
│       │   └── schema.sql       ← 建表 SQL
│       ├── routes/
│       │   └── index.js         ← 路由总表
│       ├── controllers/         ← 控制器：取参数 → 调服务 → 返回响应
│       │   ├── authController.js
│       │   ├── promptController.js
│       │   ├── collectionController.js
│       │   ├── commentController.js
│       │   ├── userController.js       ← 个人主页 / 关注 / 用户搜索 / 编辑资料
│       │   ├── messageController.js    ← 私信
│       │   ├── aiController.js         ← AI 优化提示词（可选）
│       │   └── uploadController.js
│       ├── services/            ← 服务层：业务规则、权限判定、字段校验
│       │   ├── authService.js
│       │   ├── promptService.js
│       │   ├── collectionService.js
│       │   ├── userService.js          ← 主页统计聚合、收藏可见性、关注切换、用户搜索、资料编辑
│       │   ├── messageService.js       ← 会话列表、聊天记录、发送、未读数
│       │   ├── commentService.js
│       │   └── aiService.js            ← 调大模型优化正文、变量占位符保真、代码围栏处理
│       ├── repositories/        ← 仓储层：只写 SQL，不碰 req/res
│       │   ├── userRepo.js
│       │   ├── promptRepo.js    ← 权限过滤 SQL 在这里
│       │   ├── collectionRepo.js
│       │   ├── followRepo.js           ← 关注关系
│       │   ├── messageRepo.js          ← 会话聚合（IF(sender=我, receiver, sender)）
│       │   └── commentRepo.js
│       ├── middleware/
│       │   ├── auth.js          ← requireAuth / optionalAuth
│       │   ├── upload.js        ← multer 图片上传（类型/大小/文件名安全）
│       │   └── errorHandler.js  ← 全局错误处理 + 404
│       └── utils/
│           ├── errors.js        ← 类型化错误体系
│           ├── response.js      ← 统一响应格式
│           ├── validators.js    ← 输入校验
│           ├── jwt.js
│           ├── logger.js        ← 结构化 JSON 日志
│           └── asyncHandler.js
├── package.json                 ← 前端（Vue3 + Vite），代码直接在仓库一级目录
├── vite.config.js               ← 开发代理 /api、/uploads → 1968；PAGES_BASE 可配 GitHub Pages 资源基路径
├── index.html
├── .env.example
└── src/
    ├── main.js
    ├── App.vue
    ├── router/index.js      ← 路由 + 登录守卫
    ├── api/
    │   ├── client.js        ← axios 实例：令牌注入、401 处理、错误翻译
    │   └── index.js         ← 所有接口的语义化封装
    ├── stores/
    │   ├── auth.js          ← 登录态（reactive + sessionStorage）
    │   ├── message.js       ← 未读私信 / 留言红点（轮询）
    │   └── toast.js         ← 全局提示条
    ├── styles/main.css      ← 设计系统：变量、按钮、表单、卡片、动画
    ├── utils/format.js
    ├── components/
    │   ├── AppHeader.vue    ← 顶栏导航（个人功能页入口 + 私信 / 留言红点 + 用户头像）
    │   ├── AuthShell.vue
    │   ├── PromptCard.vue
    │   ├── PaginationBar.vue
    │   ├── ToastHost.vue
    │   ├── ConfirmDialog.vue     ← 通用确认弹窗（删除提示词用）
    │   └── VariablePreview.vue   ← 差异化功能 1（重点）
    └── views/
        ├── HomeView.vue          ← 列表 + 搜索 + 平台筛选 + 分页
        ├── LoginView.vue
        ├── RegisterView.vue
        ├── PromptCreateView.vue  ← 发布 / 编辑表单 + 截图上传 + AI 优化（按路由 id 区分）
        ├── PromptDetailView.vue  ← 详情 + 收藏 + 评论 + 作者编辑/删除入口
        ├── ProfileView.vue       ← 个人主页：发布 / 收藏 / 关注
        ├── MyCollectionsView.vue ← 我的收藏（顶栏入口）
        ├── MyFollowingView.vue   ← 我的关注（可直接私信）
        ├── MyCommentsView.vue    ← 我的留言（收到 + 发出 + 收到的回复）
        ├── MessagesView.vue      ← 私信（微信风格两栏聊天）
        └── NotFoundView.vue
```

---

## 五、数据库设计

数据库名：`prompt_workshop`，字符集 `utf8mb4`。

### 5.1 表结构

| 表 | 字段 | 类型 | 说明 |
| --- | --- | --- | --- |
| `user` | id | INT UNSIGNED PK AI | 用户主键 |
| | username | VARCHAR(50) UNIQUE | 登录用户名 |
| | nickname | VARCHAR(30) NULL | 显示姓名；空时页面回退显示 `username` |
| | avatar_url | VARCHAR(500) NULL | 头像地址（本站 `/uploads/` 或 http(s) 链接） |
| | password | VARCHAR(255) | bcrypt 哈希，不存明文 |
| | create_time | DATETIME | 注册时间 |
| `prompt` | id | INT UNSIGNED PK AI | 提示词主键 |
| | user_id | INT UNSIGNED | 发布者 |
| | title | VARCHAR(200) | 标题 |
| | category | VARCHAR(50) | 分类 |
| | content | TEXT | 正文（可含 `{{变量}}`） |
| | note | VARCHAR(1000) | 备注 |
| | image_url | VARCHAR(500) | 截图地址 |
| | platform | VARCHAR(30) | 适配平台 |
| | is_public | TINYINT(1) | 1 公开 / 0 私有 |
| | create_time | DATETIME | 发布时间 |
| `collection` | id | INT UNSIGNED PK AI | 收藏主键 |
| | user_id | INT UNSIGNED | 收藏人 |
| | prompt_id | INT UNSIGNED | 提示词 |
| | create_time | DATETIME | 收藏时间 |
| | — | UNIQUE(user_id, prompt_id) | **联合唯一，防重复收藏** |
| `comment` | id | INT UNSIGNED PK AI | 评论主键 |
| | user_id | INT UNSIGNED | 评论人 |
| | prompt_id | INT UNSIGNED | 提示词 |
| | parent_id | INT UNSIGNED NULL | 回复的评论 id；NULL = 直接评论 |
| | is_read | TINYINT(1) | 0 未读 / 1 已读（接收方查看后置 1，用于「我的留言」红点） |
| | content | VARCHAR(1000) | 评论内容 |
| | create_time | DATETIME | 评论时间 |
| | — | FK(parent_id) → comment(id) | 自关联，父评论删除时回复级联删除 |
| `follow` | id | INT UNSIGNED PK AI | 关注记录主键 |
| | follower_id | INT UNSIGNED | 关注者 |
| | following_id | INT UNSIGNED | 被关注者 |
| | create_time | DATETIME | 关注时间 |
| | — | UNIQUE(follower_id, following_id) | **联合唯一，防重复关注** |
| `message` | id | INT UNSIGNED PK AI | 私信主键 |
| | sender_id | INT UNSIGNED | 发件人 |
| | receiver_id | INT UNSIGNED | 收件人 |
| | content | VARCHAR(1000) | 消息内容 |
| | is_read | TINYINT(1) | 0 未读 / 1 已读 |
| | create_time | DATETIME | 发送时间 |
| | — | KEY(sender_id, receiver_id, create_time) | 拉两人聊天记录走这个索引 |
| | — | KEY(receiver_id, is_read) | 顶栏未读红点走这个索引 |

### 5.2 建表 SQL（完整版）

完整文件见 `backend/src/db/schema.sql`，核心内容：

```sql
CREATE DATABASE IF NOT EXISTS `prompt_workshop`
  DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE `prompt_workshop`;

-- 用户表
CREATE TABLE IF NOT EXISTS `user` (
  `id`          INT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '用户主键',
  `username`    VARCHAR(50)  NOT NULL                COMMENT '登录用户名（唯一）',
  `nickname`    VARCHAR(30)      NULL               COMMENT '显示姓名，空时页面回退显示 username',
  `avatar_url`  VARCHAR(500)     NULL               COMMENT '头像地址（相对或绝对 URL）',
  `password`    VARCHAR(255) NOT NULL                COMMENT 'bcrypt 密码哈希',
  `create_time` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '注册时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_username` (`username`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- 提示词表
CREATE TABLE IF NOT EXISTS `prompt` (
  `id`          INT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '提示词主键',
  `user_id`     INT UNSIGNED NOT NULL                COMMENT '发布者 ID',
  `title`       VARCHAR(200) NOT NULL                COMMENT '标题',
  `category`    VARCHAR(50)  NOT NULL                COMMENT '分类',
  `content`     TEXT         NOT NULL                COMMENT '正文，可含 {{变量名}}',
  `note`        VARCHAR(1000)     NULL               COMMENT '备注',
  `image_url`   VARCHAR(500)      NULL               COMMENT '截图地址',
  `platform`    VARCHAR(30)  NOT NULL DEFAULT '通用大模型' COMMENT '适配平台',
  `is_public`   TINYINT(1)   NOT NULL DEFAULT 1      COMMENT '1=公开 0=私有',
  `create_time` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '发布时间',
  PRIMARY KEY (`id`),
  KEY `idx_prompt_create_time` (`create_time`),
  KEY `idx_prompt_user` (`user_id`),
  KEY `idx_prompt_platform` (`platform`),
  CONSTRAINT `fk_prompt_user` FOREIGN KEY (`user_id`) REFERENCES `user` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- 收藏表
CREATE TABLE IF NOT EXISTS `collection` (
  `id`          INT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '收藏主键',
  `user_id`     INT UNSIGNED NOT NULL                COMMENT '收藏人 ID',
  `prompt_id`   INT UNSIGNED NOT NULL                COMMENT '提示词 ID',
  `create_time` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '收藏时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_user_prompt` (`user_id`, `prompt_id`),
  KEY `idx_collection_prompt` (`prompt_id`),
  CONSTRAINT `fk_collection_user`   FOREIGN KEY (`user_id`)   REFERENCES `user` (`id`)   ON DELETE CASCADE,
  CONSTRAINT `fk_collection_prompt` FOREIGN KEY (`prompt_id`) REFERENCES `prompt` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- 评论表（支持回复）
CREATE TABLE IF NOT EXISTS `comment` (
  `id`          INT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '评论主键',
  `user_id`     INT UNSIGNED NOT NULL                COMMENT '评论人 ID',
  `prompt_id`   INT UNSIGNED NOT NULL                COMMENT '所属提示词 ID',
  `parent_id`   INT UNSIGNED     NULL                COMMENT '回复的评论 id；NULL=直接评论',
  `is_read`     TINYINT(1)   NOT NULL DEFAULT 0      COMMENT '0=未读 1=已读（作者查看留言后置为已读）',
  `content`     VARCHAR(1000) NOT NULL               COMMENT '评论内容',
  `create_time` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '评论时间',
  PRIMARY KEY (`id`),
  KEY `idx_comment_prompt_time` (`prompt_id`, `create_time`),
  KEY `idx_comment_parent` (`parent_id`),
  CONSTRAINT `fk_comment_user`   FOREIGN KEY (`user_id`)   REFERENCES `user` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_comment_prompt` FOREIGN KEY (`prompt_id`) REFERENCES `prompt` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_comment_parent` FOREIGN KEY (`parent_id`) REFERENCES `comment` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- 关注表（个人主页「我关注的人」）
CREATE TABLE IF NOT EXISTS `follow` (
  `id`           INT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '关注记录主键',
  `follower_id`  INT UNSIGNED NOT NULL                COMMENT '关注者（谁点的关注）',
  `following_id` INT UNSIGNED NOT NULL                COMMENT '被关注者（被关注的人）',
  `create_time`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '关注时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_follow` (`follower_id`, `following_id`),
  KEY `idx_follow_following` (`following_id`),
  CONSTRAINT `fk_follow_follower`  FOREIGN KEY (`follower_id`)  REFERENCES `user` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_follow_following` FOREIGN KEY (`following_id`) REFERENCES `user` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci COMMENT = '关注表（关注关系）';

-- 私信表（一对一聊天）
CREATE TABLE IF NOT EXISTS `message` (
  `id`          INT UNSIGNED  NOT NULL AUTO_INCREMENT COMMENT '消息主键',
  `sender_id`   INT UNSIGNED  NOT NULL                COMMENT '发件人 ID',
  `receiver_id` INT UNSIGNED  NOT NULL                COMMENT '收件人 ID',
  `content`     VARCHAR(1000) NOT NULL                COMMENT '消息内容',
  `is_read`     TINYINT(1)    NOT NULL DEFAULT 0      COMMENT '0=未读 1=已读',
  `create_time` DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '发送时间',
  PRIMARY KEY (`id`),
  KEY `idx_msg_pair` (`sender_id`, `receiver_id`, `create_time`),
  KEY `idx_msg_inbox` (`receiver_id`, `is_read`),
  CONSTRAINT `fk_msg_sender`   FOREIGN KEY (`sender_id`)   REFERENCES `user` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_msg_receiver` FOREIGN KEY (`receiver_id`) REFERENCES `user` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci COMMENT = '私信表';
```

### 5.3 表间关系

```
user 1 ──< prompt      （一个人发多条提示词）
user 1 ──< collection >── 1 prompt   （多对多，靠联合唯一约束去重）
user 1 ──< comment  >── 1 prompt
comment 1 ──< comment  （自关联：parent_id 指向被回复的评论，支持多层）
user 1 ──< follow   >── 1 user       （自关联：follower 关注 following）
user 1 ──< message  >── 1 user       （自关联：sender 发给 receiver）
```

---

## 六、后端接口文档

统一前缀 `/api`，统一响应结构：

```json
// 成功
{ "success": true, "message": "ok", "data": { } }
// 失败
{ "success": false, "code": 40001, "message": "用户名已被注册" }
```

需要登录的接口请带请求头：`Authorization: Bearer <token>`

| # | 方法 | 路径 | 登录 | 说明 |
| --- | --- | --- | --- | --- |
| 1 | POST | `/api/auth/register` | 否 | 注册，body `{username, password}`，成功后直接返回 token |
| 2 | POST | `/api/auth/login` | 否 | 登录，body `{username, password}` |
| 3 | GET | `/api/auth/me` | 是 | 校验登录态，返回当前用户 |
| 4 | GET | `/api/prompts/options` | 否 | 返回分类与平台下拉选项 |
| 5 | GET | `/api/prompts` | 可选 | 列表。query：`keyword`、`platform`、`category`、`page`、`pageSize` |
| 6 | POST | `/api/prompts` | 是 | 发布，body `{title, category, content, note, imageUrl, platform, isPublic}` |
| 7 | GET | `/api/prompts/:id` | 可选 | 详情 + 收藏状态 + 评论数 |
| 8 | PUT | `/api/prompts/:id` | 是 | 修改提示词（仅作者本人），body 同发布；公开/私有可互转 |
| 9 | DELETE | `/api/prompts/:id` | 是 | 删除提示词（仅作者本人），关联评论与收藏级联删除 |
| 10 | POST | `/api/prompts/:id/collect` | 是 | 切换收藏，返回 `{collected, collectionCount}` |
| 11 | GET | `/api/prompts/:id/comments` | 可选 | 评论列表。返回两层结构：顶层评论带 `replies` 数组，回复带 `reply_to_name` |
| 12 | POST | `/api/prompts/:id/comments` | 是 | 发表评论或回复，body `{content, parent_id?}`；不传 `parent_id` 是直接评论，传则是回复 |
| 13 | POST | `/api/upload/image` | 是 | 上传截图，form-data 字段名 `image`，返回 `{url}` |
| 14 | GET | `/api/users/:id` | 可选 | 个人主页：用户信息 + 统计（发布/关注/粉丝/被收藏）+ 是否已关注 |
| 15 | GET | `/api/users/:id/prompts` | 可选 | TA 发布的提示词（本人含私有，他人只看公开） |
| 16 | GET | `/api/users/:id/collections` | 是 | 我的收藏（仅本人，他人 403） |
| 17 | GET | `/api/users/:id/following` | 否 | TA 关注的人 |
| 18 | POST | `/api/users/:id/follow` | 是 | 关注 / 取消关注，返回 `{following, followerCount}` |
| 19 | GET | `/api/users?keyword=` | 是 | 搜索用户（发起私信时选人），排除自己，最多 20 条 |
| 20 | PUT | `/api/users/me` | 是 | 编辑自己的显示姓名与头像，body `{nickname?, avatar_url?}`；`avatar_url` 传 `null` 可移除头像 |
| 21 | POST | `/api/ai/optimize` | 是 | AI 优化正文，body `{title?, category?, platform?, content}`；需配置 `AI_API_KEY`，未配置返回 503 |
| 22 | GET | `/api/me/comments/unread` | 是 | 未读「收到的留言」总数（别人在我提示词下的评论/回复 + 别人对我评论的回复），顶栏「我的留言」红点用 |
| 23 | GET | `/api/me/comments` | 是 | 「我的留言」信息流：我提示词下的评论与回复 + 我发在别人提示词下的评论（行内 `is_sent=true`）+ 别人对我评论的回复（`is_mine` 标我自己的回复）。query：`page`、`pageSize`；**打开即把收到的未读留言标记为已读** |
| 24 | GET | `/api/messages/conversations` | 是 | 会话列表：每个聊过的人一条，含最后一条消息与未读数 |
| 25 | GET | `/api/messages/unread` | 是 | 未读私信总数，顶栏「私信」红点用 |
| 26 | GET | `/api/messages/:peerId` | 是 | 与某人的聊天记录（正序）。query：`before`（翻历史）、`limit`（10~100）。**打开会话会把对方发来的消息标记为已读** |
| 27 | POST | `/api/messages` | 是 | 发送私信，body `{receiver_id, content}`，返回新消息 |
| 28 | GET | `/health` | 否 | 健康检查（进程存活） |
| 29 | GET | `/ready` | 否 | 就绪检查（含数据库连通性，失败返回 503） |

> 路由顺序提醒：`/messages/conversations`、`/messages/unread` 必须注册在 `/messages/:peerId` 之前，
> 否则会被当成 `peerId` 命中聊天记录接口；同理 `/prompts/options` 在 `/prompts/:id` 之前。

错误码约定：

| code | HTTP | 含义 |
| --- | --- | --- |
| 40001 | 400 | 参数校验失败 |
| 40101 | 401 | 未登录 / 令牌失效 |
| 40301 | 403 | 无权限（如访问他人私有提示词） |
| 40401 | 404 | 资源不存在 |
| 40901 | 409 | 数据冲突（用户名重复） |
| 50201/50202/50203 | 502 | AI 优化：无法连接大模型 / 上游返回错误 / 无有效结果 |
| 50301 | 503 | AI 优化：服务端未配置 `AI_API_KEY` |
| 50401 | 504 | AI 优化：大模型响应超时 |
| 50000 | 500 | 服务器内部错误 |

---

## 七、本地启动流程

### 7.1 前置准备

| 软件 | 版本要求 | 检查命令 |
| --- | --- | --- |
| Node.js | ≥ 18（推荐 20/22） | `node -v` |
| npm | ≥ 9 | `npm -v` |
| MySQL | 5.7 / 8.0 | `mysql --version` |

> Windows 用户可用 phpStudy、XAMPP 或 MySQL 官方安装包；只要本机 3306 端口能连上即可。

### 7.2 第一步：启动 MySQL 并确认能连上

> 只要本机 3306 端口能连上 MySQL 即可，装 MySQL 服务、phpStudy、XAMPP 或免安装版都行。
> 换电脑或全新环境按下面的通用步骤自行安装、启动即可，账号密码以自己机器实际设置为准，`backend/.env` 里对应改好。

```bash
# 确认 3306 端口已在监听（Windows Git Bash 下）
netstat -ano | grep 3306
```

### 7.3 第二步：配置并启动后端

```bash
cd backend

# 1) 复制环境变量模板
cp .env.example .env

# 2) 编辑 .env，至少确认这几项：
#    DB_USER=root
#    DB_PASSWORD=你的MySQL密码
#    JWT_SECRET 建议改成随机字符串
#    如需「AI 优化」功能，再填 AI_API_KEY（见下方说明）；不填不影响其它功能

# 3) 安装依赖
npm install

# 4) 建库建表 + 灌入演示数据（推荐用 seed:rich，数据更像真实在用的社区）
npm run seed:rich        # 12 个用户、105 条提示词、关注/收藏/评论、8 段私信
# 或者只要最小数据集（2 个账号 + 4 条提示词）
# npm run init-db:seed

# 已经建过库、只是更新了代码：跑一次这条即可升级表结构
# npm run init-db      # 会检测并自动补 comment.parent_id（评论回复）、comment.is_read（留言未读红点）、user.nickname / avatar_url（资料编辑）

# 5) 启动服务（开发模式，改代码自动重启）
npm run dev

# 或者普通启动
npm start
```

启动成功的标志（控制台输出 JSON 日志）：

```json
{"level":"info","message":"数据库连接成功","database":"prompt_workshop"}
{"level":"info","message":"服务已启动","api":"http://localhost:1968/api"}
```

如果数据库连不上，进程会**直接退出**并打印排查清单，不会“假启动”。

### 7.3.1 可选：开启 AI 优化提示词

「AI 优化」功能默认关闭，不配置也能正常使用其它所有功能。要开启，在 `backend/.env` 追加：

```ini
AI_API_KEY=你的密钥              # 必填，留空则按钮提示「尚未配置」
AI_BASE_URL=https://api.deepseek.com/v1   # 兼容 OpenAI 协议的服务地址
AI_MODEL=deepseek-chat           # 模型名，按服务商实际支持填写
AI_TIMEOUT_MS=45000              # 单次请求超时（毫秒）
```

- 兼容 OpenAI Chat Completions 协议即可：DeepSeek / 通义千问 / 智谱 / OpenAI 等，`AI_BASE_URL` 填对应地址
- 填好后**重启后端**生效；点击发布页的「AI 优化」按钮即可测试
- 密钥只存在本机 `.env`（已被 `.gitignore` 忽略），不会下发到前端、不写进代码

### 7.4 第三步：启动前端

```bash
npm install
npm run dev
```

终端会提示 `Local: http://localhost:1967/`。

### 7.5 一次性命令汇总

```bash
# 终端 1
cd backend && npm install && npm run init-db:seed && npm run dev

# 终端 2（仓库根目录，前端代码就在一级目录）
npm install && npm run dev
```

---

## 八、访问方式

| 地址 | 说明 |
| --- | --- |
| http://localhost:1967 | 前端页面（开发环境） |
| http://localhost:1968/api | 后端接口 |
| http://localhost:1968/health | 健康检查 |
| http://localhost:1968/uploads/xxx.png | 上传的截图 |

常用页面路由：

| 路由 | 页面 | 是否需要登录 |
| --- | --- | --- |
| `/` | 提示词广场（搜索 + 平台筛选 + 分页） | 否 |
| `/prompts/:id` | 提示词详情（变量填充、收藏、评论） | 否 |
| `/create` | 发布提示词（含「AI 优化」按钮） | 是 |
| `/prompts/:id/edit` | 编辑自己的提示词（复用发布表单，按 id 回填） | 是 |
| `/users/:id` | 个人主页（发布 / 收藏 / 关注；本人可编辑资料） | 否 |
| `/me/collections` | 我的收藏 | 是 |
| `/me/following` | 我的关注 | 是 |
| `/me/comments` | 我的留言（收到的留言 + 我发出的评论 + 收到的回复） | 是 |
| `/messages` `/messages/:peerId` | 私信（微信风格聊天） | 是 |

演示账号（执行 `npm run seed:rich` 后可用，密码统一为 `123456`）：

| 账号 | 角色设定 | 主页数据 |
| --- | --- | --- |
| `demo` | 人工智能应用专业（主力演示账号） | 11 条提示词，含 2 条私有草稿 |
| `alice` | 同班同学，有私有素材 | 11 条提示词，含 3 条私有 |
| `lin_zeyu` | AI 专业，RAG / Agent 方向 | 8 条公开 |
| `chen_mo` | 计算机科学与技术 | 9 条公开 |
| `su_wan` | 数字媒体，游戏文案 | 8 条公开 |
| `huang_qi` | 会计学，财务分析 | 9 条公开 |
| `zhou_yan` | 研究生，NLP | 8 条公开 |
| `xu_kai` | 前端实习 | 8 条公开 |
| `tang_yi` | 产品运营 | 8 条公开 |
| `wu_hao` | 后端 / 数据库 | 8 条公开 |
| `he_ling` | 游戏策划 | 9 条公开 |
| `guo_rui` | 数据科学 | 8 条公开 |

> 数据规模：100 条公开提示词（每分类 20 条）+ 5 条私有，49 条关注关系、150 条收藏、130 条评论、
> 8 段私信对话（38 条消息，其中 2 条保持未读，用来演示顶栏红点）。
> 换账号登录可以看到同一个页面完全不同的内容与「关注」状态，适合答辩演示权限、个人主页与私信。

> 演示数据里 alice 有 3 条私有提示词，用 demo 登录既看不到也打不开——正好用来演示权限。
> 用 `demo` 登录后打开 `/users/3`（lin_zeyu），可以演示「他人主页没有我的收藏 Tab」。

---

## 九、功能说明（含实现要点）

### 9.1 登录与登录态

- 密码用 bcrypt（10 轮加盐）哈希后入库，数据库泄露也无法还原明文
- 登录成功签发 JWT，前端存 `sessionStorage`，请求时放 `Authorization: Bearer`，**不放 URL、不放 localStorage**
- 刷新页面时 `main.js` 先调 `/api/auth/me` 确认令牌，再挂载应用，避免顶栏"闪一下未登录"
- 任意接口返回 401，axios 拦截器统一清理登录态、弹提示、跳登录页并记住 `redirect`

### 9.2 发布提示词

- 表单：标题、分类下拉、正文、备注、截图、适配平台下拉、公开/私有单选
- 截图是「先上传拿 URL，再随表单提交」：选完立刻能预览，提交失败重试不用重新选
- 后端字段校验：标题 2~100 字、正文 5~10000 字、备注 ≤500 字、分类与平台必须在白名单内
- 发布者 `user_id` 一律取令牌里的，**不读 body 里的 userId**，防止伪造成他人作品

### 9.2.1 编辑 / 删除提示词

- 路由 `/prompts/:id/edit` 复用发布表单：进入时按 id 拉详情回填（含正文、截图、公开状态），提交走 `PUT /api/prompts/:id`
- 入口有两处：详情页作者操作条的「编辑 / 删除」，以及个人主页 / 卡片上本人提示词的快捷按钮
- 删除走 `DELETE /api/prompts/:id`，弹确认框后执行，相关评论与收藏由外键级联删除
- 权限：`updatePrompt` / `deletePrompt` 在服务层校验作者 id，非作者一律 403；私有草稿同样可改可删
- 公开 / 私有可互转：把私有草稿改成公开即可对外可见

### 9.2.2 编辑个人资料

- 个人主页「编辑资料」弹窗：可改显示姓名（`nickname`）与头像（`avatar_url`），提交走 `PUT /api/users/me`
- 存数据库 `user` 表新增的两列；只改显示名，**登录用户名 `username` 不变**，已有提示词 / 评论 / 私信关系不受影响
- 展示时优先显示 `nickname`，未设置则回退显示 `username`；顶栏、个人主页、关注列表、私信、评论作者、卡片 / 详情作者处统一生效
- 头像支持上传（复用 `/api/upload/image`）或填 http(s) 链接，传 `null` 可移除

### 9.2.3 AI 优化提示词（可选）

- 流程：编辑页点「AI 优化」→ 后端 `POST /api/ai/optimize` 调大模型 → 弹窗对比原文与优化后 → 用户点「采用优化结果」才覆盖正文
- 兼容 OpenAI Chat Completions 协议，密钥 / 地址 / 模型 / 超时全在 `backend/.env` 配（见 7.3.1），代码不内置 Key
- **变量占位符保真**：服务端提取原文所有 `{{变量}}`，若优化结果缺变量则自动带纠正提示重试一次；仍不一致则返回 `warning`，前端 toast 提示核对
- 结果若被模型包在 ``` 代码块里会自动剥掉；未配置 Key / 超时 / 上游错误分别返回 503 / 504 / 502，前端都有对应提示

### 9.3 列表与筛选

- 分页：默认每页 9 条，`pageSize` 上限 50（防止一次拉太多拖垮数据库）
- 搜索：`(title LIKE ? OR content LIKE ?)`，同时转义 `%` `_` 防止通配符注入
- 平台筛选：下拉变更立即查询，并把条件写进地址栏（`?platform=扣子`），刷新/分享可还原
- 权限：游客只看公开；登录用户看「公开 + 自己的私有」

### 9.4 变量填充预览

详见 3.2 ①。使用路径：

1. 发布页正文写 `你是一名{{角色}}，请阅读{{检索内容}}回答{{用户问题}}`
2. 点正文右上角「变量填充预览」，或发布后在详情页点「⚡ 变量填充」
3. 左侧三个输入框，右侧实时预览；填好的显示绿底，没填的显示黄底虚线
4. 点「一键复制结果」，得到替换完成的完整提示词

### 9.5 收藏与评论（含回复）

- 收藏：`POST /api/prompts/:id/collect` 是**切换语义**，前端不用自己判断当前状态
- 数据库 `UNIQUE(user_id, prompt_id)` 兜底，并发双击也不会产生两条收藏记录
- 评论：详情页底部输入框，**Enter 发送、Shift + Enter 换行**
  （判断 `event.isComposing`，中文输入法选字时的回车不会误发）
- **回复**：每条评论（包括回复本身）右侧都有「回复」，点开就地展开输入框，
  顶部提示「回复 @某人」，同样是 Enter 发送
- 所有人都能回复，**提示词作者也能回复**：作者在自己提示词下的回复会带「作者」标签
- 回复数据用 `comment.parent_id` 自关联；展示时统一归到顶层评论下面（缩进 + 左侧竖线），
  不会无限向右缩进；回复再被回复时显示「回复 @中间那个人」
- 后端校验 `parent_id` 必须属于当前提示词，避免把别的提示词下的评论 id 传进来拼错树
- 「我的留言」页也能直接回复，不用先跳回详情页
- **未读红点**：`comment.is_read` 默认 0；未读只统计「收到的」——别人在我发布的提示词下评论/回复、
  或别人回复我的评论（在别人的提示词下）时，顶栏「我的留言」显示红点数字（`GET /api/me/comments/unread`），
  自己发的评论不算未读。以下任一动作会把对应的未读置为已读、红点即时刷新：打开「我的留言」页、
  作者在详情页查看自己提示词的评论区、打开有同学回复你的提示词详情页；顶栏与私信共用 20 秒轮询，接口失败静默处理不影响页面

### 9.6 私有提示词权限

| 场景 | 结果 |
| --- | --- |
| 作者本人访问 | 正常显示，带「私有 · 仅自己可见」标签 |
| 他人访问详情 | 403，页面显示「无权查看这条提示词」 |
| 他人列表 | 完全不出现（不是显示后禁用） |
| 他人调评论接口 | 403 |
| 他人调收藏接口 | 403 |
| 游客访问 | 视同他人，403 |

### 9.7 私信（一对一聊天）

**数据模型**：只加一张 `message` 表，不建"会话表"。会话由 SQL 现算：

```sql
SELECT IF(sender_id = ?, receiver_id, sender_id) AS peer_id, MAX(id) AS max_id
FROM `message`
WHERE sender_id = ? OR receiver_id = ?
GROUP BY peer_id
```

子查询拿到「每个对方 + 最后一条消息 id」，再 JOIN 回 `message` 取内容、JOIN `user` 取昵称，
未读数用相关子查询统计，一次查询就得到完整会话列表。

**已读逻辑**：`GET /api/messages/:peerId` 打开会话时执行
`UPDATE message SET is_read = 1 WHERE sender_id = 对方 AND receiver_id = 我 AND is_read = 0`，
所以顶栏红点会随「是否打开过会话」变化，与微信一致。

**为什么用轮询而不是 WebSocket**：技术栈固定为 Vue3 + Node.js + MySQL，不额外引入
`socket.io` 之类的依赖；顶栏 20 秒、聊天页 8 秒拉一次，课程演示足够，代码量与排错成本都低。
两级轮询互斥：进入私信页时暂停顶栏那份，离开时恢复，避免同一时刻打两个未读接口。

**并发细节**（容易被问到）：
- 快速切换会话时用请求序号 `loadSeq` 丢弃过期响应，避免旧会话的消息被写进新会话
- 轮询前记住当前 `peer`，返回后再次比对，防止切换期间把消息追加错位置
- 消息进入用 `mine` 字段（后端算好），前端不比对用户 id
- 中文输入法选字时按回车不发送：`if (event.isComposing) return`

---

## 十、阿里云服务器部署（Nginx + pm2）

以阿里云 ECS（Ubuntu 22.04 / CentOS 7+）为例，假设已备案域名 `your-domain.com`。

### 10.1 安全组

登录阿里云控制台 → ECS → 安全组，入方向放行：

| 端口 | 用途 |
| --- | --- |
| 22 | SSH |
| 80 | HTTP |
| 443 | HTTPS |

> **不要**对公网开放 1968 和 3306，后端只监听本机供 Nginx 反代。

### 10.2 安装运行环境

```bash
# Ubuntu
sudo apt update
sudo apt install -y nginx mysql-server git
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
sudo npm install -g pm2

# CentOS
sudo yum install -y nginx mysql-server git
curl -fsSL https://rpm.nodesource.com/setup_20.x | sudo bash -
sudo yum install -y nodejs
sudo npm install -g pm2
```

### 10.3 初始化 MySQL

```bash
sudo systemctl enable --now mysql
sudo mysql_secure_installation      # 设置 root 密码，按提示操作

# 建议单独建业务账号，不要用 root 跑线上
sudo mysql -u root -p
```

```sql
CREATE DATABASE IF NOT EXISTS prompt_workshop
  DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'prompt_user'@'localhost' IDENTIFIED BY '换成你的强密码';
GRANT ALL PRIVILEGES ON prompt_workshop.* TO 'prompt_user'@'localhost';
FLUSH PRIVILEGES;
EXIT;
```

### 10.4 上传代码

```bash
sudo mkdir -p /var/www/prompt-workshop
sudo chown -R $USER:$USER /var/www/prompt-workshop

# 方式一：git clone（推荐，便于后续 git pull 更新）
git clone <你的仓库地址> /var/www/prompt-workshop

# 方式二：本地 scp 上传
# scp -r ./前端期末 root@服务器IP:/var/www/prompt-workshop
```

### 10.5 部署后端

```bash
cd /var/www/prompt-workshop/backend
cp .env.example .env
vim .env
```

`.env` 生产配置要点：

```ini
PORT=1968
NODE_ENV=production

DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=prompt_user
DB_PASSWORD=换成你的强密码
DB_NAME=prompt_workshop
DB_CONNECTION_LIMIT=10

# 必须替换！生成命令：openssl rand -hex 32
JWT_SECRET=把这里换成随机长字符串
JWT_EXPIRES_IN=2h

# 前端域名（生产禁止用 *）
CORS_ORIGIN=https://your-domain.com

UPLOAD_DIR=uploads
MAX_UPLOAD_SIZE_MB=5
# 让数据库里存绝对地址，Nginx 也可直接读目录
PUBLIC_BASE_URL=https://your-domain.com

# 可选：AI 优化提示词（不填则功能关闭，其它功能照常）
AI_API_KEY=你的密钥
AI_BASE_URL=https://api.deepseek.com/v1
AI_MODEL=deepseek-chat
AI_TIMEOUT_MS=45000
```

```bash
npm install --omit=dev          # 只装生产依赖
npm run init-db                 # 建库建表（不需要演示数据就别加 :seed）

# 用 pm2 启动
pm2 start ecosystem.config.js
pm2 save
pm2 startup                     # 按提示执行输出的那行命令，实现开机自启

pm2 status                      # 应显示 online
pm2 logs prompt-workshop-api    # 查看日志
curl http://127.0.0.1:1968/ready # 返回 {"success":true,...} 说明就绪
```

> 注意：`NODE_ENV=production` 时如果 `JWT_SECRET` 还是示例值，服务会**拒绝启动**，这是故意的安全兜底。

### 10.6 部署前端

```bash
cd /var/www/prompt-workshop
cp .env.example .env     # 保持 VITE_API_BASE_URL=/api 即可，由 Nginx 反代
npm install
npm run build            # 产出 dist/
```

### 10.7 配置 Nginx

```bash
sudo vim /etc/nginx/conf.d/prompt-workshop.conf
```

```nginx
server {
    listen 80;
    server_name your-domain.com;

    # 前端构建产物
    root /var/www/prompt-workshop/dist;
    index index.html;

    client_max_body_size 10m;

    # 前端 history 路由：刷新 /prompts/12 不能 404
    location / {
        try_files $uri $uri/ /index.html;
    }

    # 后端接口反代（proxy_pass 不带路径，保留原始 /api 前缀）
    location /api/ {
        proxy_pass http://127.0.0.1:1968;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 30s;
    }

    # 上传的截图
    location /uploads/ {
        proxy_pass http://127.0.0.1:1968;
        expires 7d;
        add_header Cache-Control "public, max-age=604800";
    }

    # 静态资源长缓存（文件名带 hash，内容变化会自动换名）
    location ~* \.(js|css|woff2?|png|jpe?g|gif|webp|svg)$ {
        expires 7d;
        add_header Cache-Control "public, max-age=604800";
        try_files $uri =404;
    }
}
```

```bash
sudo nginx -t            # 语法检查
sudo systemctl reload nginx
```

### 10.8 配置 HTTPS（可选但推荐）

```bash
sudo apt install -y certbot python3-certbot-nginx   # Ubuntu
sudo certbot --nginx -d your-domain.com
```

证书自动续期由 certbot 的 systemd timer 负责，可用 `sudo certbot renew --dry-run` 验证。

> 注意：启用 HTTPS 后，记得把后端 `.env` 里的 `CORS_ORIGIN` 和 `PUBLIC_BASE_URL` 改成 `https://` 开头，然后 `pm2 restart prompt-workshop-api`。

### 10.9 日常运维命令

```bash
pm2 reload prompt-workshop-api    # 改后端代码后平滑重载
pm2 logs prompt-workshop-api --lines 100
pm2 monit                         # 实时看 CPU / 内存

# 更新代码
cd /var/www/prompt-workshop && git pull
cd backend && npm install --omit=dev && pm2 reload prompt-workshop-api
cd .. && npm install && npm run build
```

### 10.10 上线检查清单

- [ ] `pm2 status` 显示 online，且 `pm2 logs` 无报错
- [ ] `curl http://127.0.0.1:1968/ready` 返回 ready
- [ ] 域名能打开首页，刷新详情页不 404
- [ ] 注册 → 发布 → 列表 → 详情 → 收藏 → 评论全通
- [ ] 换账号登录，看不到别人的私有提示词
- [ ] 上传一张截图，图片能正常显示
- [ ] 编辑自己的提示词（含私有草稿）并删除，他人账号无法改删
- [ ] 编辑个人资料（姓名 + 头像）后刷新仍在，且登录用户名未变
- [ ] 如开启 AI 优化：点一次「AI 优化」能返回对比结果；未配置 Key 时只提示不报错
- [ ] `.env` 未提交到仓库（`git status` 看不到 .env）
- [ ] `JWT_SECRET` 已替换为随机值

### 10.11 前端单独部署到 GitHub Pages（可选）

前端源码直接在仓库一级目录（无 `frontend/` 子目录），可以单独把前端发到
GitHub Pages，后端仍部署在 ECS：

```bash
# 1. 构建 Pages 版本（base 必须带仓库子路径，否则 JS/CSS 404）
PAGES_BASE=/fanalexam_zpr_vue/ npm run build

# 2. 把构建产物推送到 gh-pages 分支（一次性操作）
git checkout --orphan gh-pages
git rm -rf .
cp -r dist/. .
git add -A
git commit -m "GitHub Pages 静态产物"
git push -u origin gh-pages
git checkout master
```

然后在 GitHub 仓库 **Settings → Pages → Build and deployment** 选择
**Deploy from a branch**，分支选 `gh-pages`、目录选 `/ (root)`，
稍等一两分钟即可访问 `https://<账号>.github.io/fanalexam_zpr_vue/`。

注意两点：

1. **接口地址**：Pages 是纯静态托管，没有 `/api` 反代。构建时通过
   `VITE_API_BASE_URL` 指向 ECS 后端，例如：
   `PAGES_BASE=/fanalexam_zpr_vue/ VITE_API_BASE_URL=http://<ECS公网IP>:1968/api npm run build`
   同时后端 `.env` 的 `CORS_ORIGIN` 要加上 Pages 域名，否则跨域被拒。
   不配置时页面能打开，但登录等接口功能不可用。
2. **每次改了前端代码**，都要重新执行上面 1–2 步（build + 推 `gh-pages`）
   才会更新线上页面；`master` 分支上的源码改动不会自动发布。

---

## 十一、测试方法

### 11.1 已验证内容（交付前已跑通）

| 验证项 | 方式 | 结果 |
| --- | --- | --- |
| 后端全部 JS 语法 | `node --check` 逐文件 | 全部通过 |
| 前端生产构建 | `npm run build` | 成功，无警告 |
| 服务启动与配置校验 | `node src/server.js` | 无 MySQL 时按设计退出并打印中文排查清单 |
| HTTP 链路（18 项） | 内存替身替换连接池后跑接口 | 18/18 通过：健康检查、列表分页结构、404、401（发布/收藏/评论/上传）、伪造 token、登录失败文案、注册校验、路由顺序、非法 JSON、CORS 白名单与拒绝、安全头、就绪检查 |
| 真实 MySQL 端到端（22 项） | 本机 MySQL 8.0 + 真实 HTTP 请求 | 22/22 通过：双账号登录、登录态校验、发布、私有详情作者可见/他人 403/游客 403、私有不出现在他人列表、标题与正文搜索、平台筛选、收藏切换幂等、评论发表与读取、截图上传与静态访问、非图片被拒、三处未登录 401 |
| 私信与留言接口（13 项） | 真实 MySQL + 真实 HTTP 请求 | 13/13 通过：未读统计、会话列表按最后消息排序、聊天记录正序、打开会话后未读清零、发送成功、发给自己 400、空内容 400、非法 peerId 400、未登录 401、我的留言分页、用户搜索、我的收藏分页 |
| 评论回复接口（9 项） | 真实 MySQL + 真实 HTTP 请求 | 9/9 通过：顶层评论、作者回复（is_author=true）、回复的回复（reply_to_name 正确）、重新拉取后 replies 挂在顶层下、跨提示词 parent_id 400、父评论不存在 404、未登录评论 401、空内容 400、我的留言含自己的回复 |
| 编辑 / 删除接口（13 项） | 真实 MySQL + 真实 HTTP 请求 | 13/13 通过：发布私有草稿→作者编辑→他人改/删 403→未登录 401→私有转公开游客可见→字段校验→删除成功→详情 404→重复删除 404 |
| 个人资料编辑接口 | 真实 MySQL + 真实 HTTP 请求 | 姓名 / 头像写入数据库、主页与作者字段回显、空姓名 400、他人资料不可改 |
| AI 优化接口 | 真实 DeepSeek 接口请求 | 配置 Key 后成功返回优化正文、变量占位符保真、未配置 503 / 超时 504 / 上游错误 502 有对应提示 |
| 留言未读红点（15 项） | 真实 MySQL + 真实 HTTP 请求 | 15/15 通过：未登录 401、别人评论后作者未读 +1、自己评论不计未读、打开「我的留言」后清零、作者查看详情评论后清零、游客看评论不清作者未读、清理后归零 |
| 留言三类信息流 + 红点（19 项） | 真实 MySQL + 真实 HTTP 请求 | 19/19 通过：发出的评论不计自己未读、别人评论我未读 +1、别人回复我的评论未读 +1、列表含发出（is_sent=true）与收到的回复、打开「我的留言」清零、打开详情页评论区清「收到的回复」未读、作者自评论不计未读、游客看评论不清未读、作者开自己详情清零、清理后归位 |
| 老库升级 | `npm run init-db` 检测 information_schema | 自动补 `comment.parent_id` + 索引 + 自关联外键、`comment.is_read`（历史留言置已读）、`user.nickname` / `avatar_url`，历史数据保留 |
| 页面渲染 | 无头 Chrome 实拍 | 首页、详情、发布、变量弹窗、个人主页、私信聊天、我的收藏/关注/留言布局正常，真实数据渲染正确 |

> 真实数据库联调已于本机完成（MySQL 8.0，库表与演示数据均已创建）。你也可以按 11.2、11.3 重跑一遍复验。

### 11.2 环境自检

```bash
# 后端就绪（含数据库连通性）
curl -i http://localhost:1968/ready
# 期望：HTTP 200，{"success":true,"data":{"status":"ready"}}
```

如果返回 503，说明数据库没连上，看后端控制台的错误日志。

### 11.3 接口测试（curl）

> 以下命令在 Git Bash / macOS / Linux 下执行。Windows PowerShell 里 `curl` 是别名，建议用 Postman 或 `curl.exe`。

```bash
# ---------- 1. 注册 ----------
curl -X POST http://localhost:1968/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"username":"test01","password":"123456"}'
# 期望：201，data.token 存在

# ---------- 2. 登录并保存 token ----------
TOKEN=$(curl -s -X POST http://localhost:1968/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username":"test01","password":"123456"}' | sed -n 's/.*"token":"\([^"]*\)".*/\1/p')
echo "token 长度: ${#TOKEN}"

# ---------- 3. 登录态校验 ----------
curl http://localhost:1968/api/auth/me -H "Authorization: Bearer $TOKEN"
# 期望：200，data.user.username = test01

# ---------- 4. 发布带变量的公开提示词 ----------
curl -X POST http://localhost:1968/api/prompts \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{
    "title":"测试用 RAG 提示词",
    "category":"RAG 知识库",
    "content":"你是一名{{角色}}，请根据{{检索内容}}回答{{用户问题}}。",
    "note":"curl 测试",
    "platform":"扣子",
    "isPublic":1
  }'
# 期望：201，data.id = 5（演示数据占 1-4）

# ---------- 5. 列表 + 搜索 + 平台筛选 ----------
curl "http://localhost:1968/api/prompts?page=1&pageSize=9"
curl "http://localhost:1968/api/prompts?keyword=RAG"
curl "http://localhost:1968/api/prompts?platform=扣子"
# 期望：200，data.list 为数组，data.total 正确

# ---------- 6. 详情 ----------
curl http://localhost:1968/api/prompts/5 -H "Authorization: Bearer $TOKEN"
# 期望：200，内含 is_public / is_collected / collection_count / comment_count

# ---------- 7. 收藏切换两次 ----------
curl -X POST http://localhost:1968/api/prompts/5/collect -H "Authorization: Bearer $TOKEN"
# 第一次：collected=true，collectionCount=1
curl -X POST http://localhost:1968/api/prompts/5/collect -H "Authorization: Bearer $TOKEN"
# 第二次：collected=false，collectionCount=0

# ---------- 8. 评论 ----------
curl -X POST http://localhost:1968/api/prompts/5/comments \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"content":"实测变量填充很好用"}'
curl http://localhost:1968/api/prompts/5/comments
# 期望：200，list 内含刚才的评论

# 回复上一条评论（parent_id 换成上一步返回的 comment.id）
curl -X POST http://localhost:1968/api/prompts/5/comments \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"content":"作者回复：谢谢反馈","parent_id":1}'
# 期望：201，data.comment.parent_id = 1，reply_to_name = 父评论作者

curl http://localhost:1968/api/prompts/5/comments
# 期望：200，该顶层评论的 replies 数组里出现这条回复

# 故意把别的提示词的评论 id 当 parent_id → 400
curl -i -X POST http://localhost:1968/api/prompts/6/comments \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"content":"x","parent_id":1}'
# 期望：HTTP 400，message = "要回复的评论不属于这条提示词"

# ---------- 9. 上传截图 ----------
curl -X POST http://localhost:1968/api/upload/image \
  -H "Authorization: Bearer $TOKEN" \
  -F "image=@/path/to/screenshot.png"
# 期望：200，data.url = /uploads/xxxx.png

# ---------- 10. 权限：用另一个账号访问私有提示词 ----------
TOKEN2=$(curl -s -X POST http://localhost:1968/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username":"demo","password":"123456"}' | sed -n 's/.*"token":"\([^"]*\)".*/\1/p')

# alice 的私有提示词 id 是 4（演示数据）
curl -i http://localhost:1968/api/prompts/4 -H "Authorization: Bearer $TOKEN2"
# 期望：HTTP 403，message = "这是一条私有提示词，仅发布者本人可以查看"

# ---------- 11. 未登录拦截 ----------
curl -i -X POST http://localhost:1968/api/prompts \
  -H "Content-Type: application/json" -d '{"title":"x"}'
# 期望：HTTP 401

# ---------- 12. 参数校验 ----------
curl -i -X POST http://localhost:1968/api/auth/register \
  -H "Content-Type: application/json" -d '{"username":"ab","password":"123"}'
# 期望：HTTP 400，code 40001

# ---------- 13. 私信：会话列表 / 未读数 ----------
curl http://localhost:1968/api/messages/conversations -H "Authorization: Bearer $TOKEN2"
# 期望：200，list 内每个对象含 peer_id / peer_name / last_content / last_time / unread

curl http://localhost:1968/api/messages/unread -H "Authorization: Bearer $TOKEN2"
# 期望：200，data.unread 为未读总数

# ---------- 14. 私信：聊天记录 + 发送 ----------
# 3 = lin_zeyu（演示数据里的用户 id 依次为 1.demo 2.alice 3.lin_zeyu …）
curl http://localhost:1968/api/messages/3 -H "Authorization: Bearer $TOKEN2"
# 期望：200，messages 按时间正序，mine 字段区分自己发的
# 注意：这个请求会把对方发来的消息标记为已读（等价于"打开会话"）

curl -X POST http://localhost:1968/api/messages \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN2" \
  -d '{"receiver_id":3,"content":"接口测试：这条是脚本发的"}'
# 期望：201，data.message.content 回显；再调一次会话列表，该会话排到最前面

# 发给自己 → 400；空内容 → 400
curl -i -X POST http://localhost:1968/api/messages -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN2" -d '{"receiver_id":1,"content":"self"}'
# 期望：HTTP 400，message = "不能给自己发私信"

# ---------- 15. 我的留言 / 用户搜索 ----------
curl "http://localhost:1968/api/me/comments?page=1&pageSize=5" -H "Authorization: Bearer $TOKEN2"
# 期望：200，list 内每条含 author_name / prompt_title / content / create_time

curl "http://localhost:1968/api/users?keyword=lin" -H "Authorization: Bearer $TOKEN2"
# 期望：200，返回用户名含 lin 的用户，不含自己
```

### 11.4 页面功能测试用例

| 编号 | 操作路径 | 预期结果 |
| --- | --- | --- |
| T01 | 打开 http://localhost:1967 | 列表展示演示提示词，卡片含分类/平台标签、作者、收藏数 |
| T02 | 点「注册」→ 输入 `ab` / `123` | 提示"用户名需为 3~20 位…"，不提交 |
| T03 | 注册 `test02` / `123456` | 提示注册成功，顶栏出现头像与用户名 |
| T04 | 退出登录后点顶栏「＋ 发布」 | 跳转登录页，并提示"请先登录后再访问「发布提示词」" |
| T05 | 登录后发布一条含 `{{角色}}{{问题}}` 的提示词 | 跳转到详情页，正文里变量显示为浅紫高亮块 |
| T06 | 在详情页点「⚡ 变量填充」 | 弹窗出现 2 个输入框，右侧预览保留黄色 `{{角色}}` |
| T07 | 在弹窗里输入「资深面试官」 | 右侧预览立即把 `{{角色}}` 替换成绿色底「资深面试官」 |
| T08 | 点「一键复制结果」 | 提示已复制；粘贴到记事本，内容已替换 |
| T09 | 列表页平台下拉选「扣子」 | 列表只剩扣子的提示词，地址栏出现 `?platform=扣子` |
| T10 | 搜索框输入 `RAG` 回车 | 只显示标题或正文含 RAG 的提示词 |
| T11 | 每页 9 条时翻到第 2 页 | 列表刷新，滚动回列表顶部，页码高亮正确 |
| T12 | 点收藏按钮 | 按钮变「★ 已收藏」，收藏数 +1；再点恢复 |
| T13 | 连续快速点两次收藏 | 最终状态一致，数据库只有一条记录（联合唯一约束） |
| T14 | 发表评论 | 评论立即出现在列表底部，评论数 +1 |
| T15 | 用 demo 登录，打开 alice 的私有提示词 | 显示"无权查看这条提示词" |
| T16 | 用 demo 登录，列表页 | 看不到 alice 的私有提示词 |
| T17 | 发布时选「私有」 | 卡片左侧出现琥珀色竖线 + 「私有」标签 |
| T18 | 发布页上传一张 2MB 图片 | 立即显示预览，可重新上传或移除 |
| T19 | 上传一个 .txt 文件 | 前端提示只支持图片格式 |
| T20 | 后端关掉后刷新页面 | 页面提示"无法连接服务器，请确认后端已启动" |
| T21 | 手动把 sessionStorage 里的 token 改坏后刷新 | 自动清理登录态，按游客展示，不白屏 |
| T22 | 访问 http://localhost:1967/abc | 显示 404 页面，可返回首页 |
| T23 | 点顶栏头像进入个人主页 | 显示自己的发布/收藏/关注三个 Tab，统计含「私有草稿」 |
| T24 | 自己的主页点「我的收藏」 | 显示收藏过的提示词（跨作者），Tab 数字与头部统计一致 |
| T25 | 用 demo 登录后打开 `/users/3`（lin_zeyu 的主页） | 只显示 TA 的公开提示词，**没有**「我的收藏」Tab，按钮为「＋ 关注」 |
| T26 | 点「＋ 关注」 | 按钮变「已关注」，粉丝数 +1；再点恢复 |
| T27 | 点击提示词卡片上的作者名 | 进入该作者个人主页，不会同时跳进详情页 |
| T28 | 未登录直接访问 `/users/1/collections` 接口 | 返回 401（收藏仅本人可见） |
| T29 | 登录后看顶栏 | 依次是「提示词广场 / 我的关注 / 我的收藏 / 我的留言 / 私信」，右侧只有一个「＋ 发布」 |
| T30 | 点顶栏「我的关注」 | 两列用户卡，显示提示词数、粉丝数，每条都有「主页」「私信」按钮 |
| T31 | 点某张关注卡的「私信」 | 直接打开 `/messages/:id`，右侧显示与该同学的聊天记录 |
| T32 | 点顶栏「私信」 | 左侧 5 个会话，各自显示最后一条消息、时间与未读红点；右侧提示"选择一个会话" |
| T33 | 点左侧某个会话 | 右侧显示气泡：对方白色在左、自己绿色在右，超过 5 分钟才出现时间分隔；左侧该行高亮；未读红点消失，顶栏数字同步减少 |
| T34 | 在输入框打字后按 Enter | 消息立即出现在右侧（绿色气泡），输入框清空；按 Shift+Enter 则是换行、不发送 |
| T35 | 点左侧「＋」，搜索 `lin` 选中 lin_zeyu | 新会话出现在列表最前面，可直接发第一条消息 |
| T36 | 点他人主页的「私信」按钮 | 跳转到与该用户的聊天页，可继续对话 |
| T37 | 点顶栏「我的留言」 | 列出别人在我提示词下的评论，右侧显示 `评论于 “标题”`，点标题回到详情页 |
| T38 | 顶栏「我的收藏」 | 独立页面显示收藏的提示词与分页，只有本人可见 |
| T39 | 未登录直接访问 `/messages` | 跳转登录页并提示"请先登录后再访问「私信」" |
| T40 | 用 demo 登录后访问 `/messages/1`（自己） | 后端返回 400「不能和自己私信」，页面提示错误不白屏 |
| T41 | 在详情页评论框输入内容后按 **Enter** | 直接发表评论，输入框清空，评论出现在列表最下方 |
| T42 | 在评论框输入两行，按 **Shift + Enter** | 光标换行、不发送；再按 Enter 才发送，换行在评论区保留 |
| T43 | 用中文输入法打「nihao」选字时按 Enter | 只上屏选字，不误发评论 |
| T44 | 点某条评论的「回复」 | 该评论下方展开输入框，占位显示「回复 @某人」；再点一次收起 |
| T45 | 在回复框输入内容按 Enter | 回复出现在该评论下方（缩进 + 左侧竖线），显示「A 回复 @B」 |
| T46 | 用 demo（作者）回复别人在 demo 提示词下的评论 | 回复带「作者」标签；对方打开详情页也能看到这条回复 |
| T47 | 对某条回复再点「回复」 | 输入框展开，发出去后显示「回复 @中间那个人」，仍归在顶层评论下 |
| T48 | 顶栏「我的留言」页点某条留言的「回复」 | 就地展开输入框，Enter 发送后刷新列表，自己发的带「我」标签 |
| T49 | 构造 `parent_id` 指向别的提示词的评论（curl） | 后端 400「要回复的评论不属于这条提示词」，不会串树 |
| T50 | 老库执行 `npm run init-db` | 提示「已为 comment 表补充 parent_id 字段」，历史评论照常显示为顶层评论 |

### 11.5 数据库侧验证

```sql
USE prompt_workshop;

-- 密码确实是哈希，不是明文
SELECT id, username, LEFT(password, 12) AS pwd_prefix FROM `user`;
-- 期望：pwd_prefix 形如 $2a$10$xxxx

-- 收藏没有重复
SELECT user_id, prompt_id, COUNT(*) c FROM `collection`
GROUP BY user_id, prompt_id HAVING c > 1;
-- 期望：空结果集

-- 私有提示词只有作者能查到（模拟 demo 视角，demo 的 id 是 1）
SELECT id, title, is_public, user_id FROM `prompt`
WHERE is_public = 1 OR user_id = 1;
-- 期望：不包含 alice（user_id=2）的 is_public=0 那条

-- 私信：未读数与 demo 会话数（demo 的 id 是 1）
SELECT COUNT(*) AS unread FROM `message` WHERE receiver_id = 1 AND is_read = 0;
-- 期望：2（演示数据里保留了 2 条未读）

-- 评论回复：parent_id 只有「NULL（顶层）」或「存在的评论 id」两种
SELECT c.id, c.parent_id, p.id AS parent_prompt
FROM `comment` c LEFT JOIN `comment` p ON p.id = c.parent_id
WHERE c.parent_id IS NOT NULL AND p.id IS NULL;
-- 期望：空结果集（没有孤儿回复）

SELECT IF(sender_id = 1, receiver_id, sender_id) AS peer_id, COUNT(*) AS total
FROM `message` WHERE sender_id = 1 OR receiver_id = 1
GROUP BY peer_id;
-- 期望：5 行，对应 5 个聊过的同学
```

---

## 十二、常见问题排查

| 现象 | 原因 | 解决 |
| --- | --- | --- |
| 启动报 `ECONNREFUSED 127.0.0.1:3306` | MySQL 没启动 / 端口不对 | 启动 MySQL 服务；核对 `.env` 的 `DB_PORT` |
| 启动报 `ER_ACCESS_DENIED_ERROR` | 账号或密码错 | 核对 `DB_USER` / `DB_PASSWORD`；确认该账号有库权限 |
| 启动报 `ER_BAD_DB_ERROR` | 库没建 | 执行 `npm run init-db` |
| 前端页面空白，控制台报 502 | 后端没起 | `cd backend && npm run dev` |
| 浏览器控制台报 CORS 错误 | 前端端口不是 1967 | 把实际地址加进后端 `.env` 的 `CORS_ORIGIN`，重启后端 |
| 登录后刷新又变未登录 | 令牌过期（默认 2 小时） | 重新登录；或调大 `JWT_EXPIRES_IN` |
| 上传图片 400 | 文件超过 5MB 或不是图片 | 压缩图片；确认为 png/jpg/webp/gif |
| 图片显示裂图 | `PUBLIC_BASE_URL` 配错 | 本地留空；线上填 `https://域名`，改完重启后端 |
| 中文变问号 | 数据库/表字符集不是 utf8mb4 | 用 `schema.sql` 重建，或 `ALTER TABLE ... CONVERT TO CHARACTER SET utf8mb4` |
| 点「AI 优化」提示尚未配置 | `AI_API_KEY` 留空 | 在 `backend/.env` 填密钥并重启后端（见 7.3.1） |
| AI 优化报 502 / 504 | 模型地址或模型名不对 / 网络超时 | 核对 `AI_BASE_URL`、`AI_MODEL`，或调大 `AI_TIMEOUT_MS` |
| 部署后刷新详情页 404 | Nginx 少 `try_files` | 补 `try_files $uri $uri/ /index.html;` |
| `pm2 status` 一直 restarting | 看 `pm2 logs` | 多数是 `.env` 没配或 `JWT_SECRET` 仍是示例值 |

---

## 十三、设计说明（答辩用）

### 13.1 为什么分三层（控制器 / 服务 / 仓储）

| 层 | 只做什么 | 好处 |
| --- | --- | --- |
| 控制器 | 取参数、调服务、返回响应 | 换 HTTP 框架时不用改业务 |
| 服务层 | 业务规则、权限判定、字段校验 | 可以脱离 HTTP 单测 |
| 仓储层 | 写 SQL、返回数据行 | SQL 集中，便于加索引和排查慢查询 |

### 13.2 数据库连接为什么用连接池

每次请求新建连接要做 TCP 握手和认证，并发一高就会打满 MySQL 的 `max_connections`。连接池预先维护若干连接循环复用，用完归还，兼顾速度和稳定。详见 `backend/src/config/db.js` 头部注释。

### 13.3 SQL 注入怎么防

所有带用户输入的 SQL 都用占位符：

```js
pool.execute('SELECT * FROM `user` WHERE username = ?', [username]);
```

参数由驱动单独传输，不会被当作 SQL 语法解析。**绝不**用模板字符串把变量拼进 SQL。`LIKE` 查询额外转义 `%` `_`，避免用户输入通配符改变匹配范围。

### 13.4 密码怎么存

`bcrypt.hash(password, 10)` 生成带随机盐的哈希（60 字符），入库只存哈希。登录时用 `bcrypt.compare()` 比对。同一密码每次哈希结果都不同，数据库泄露也无法直接还原。

### 13.5 JWT 令牌怎么放

- 放请求头 `Authorization: Bearer xxx`
- 前端存 `sessionStorage`（关闭标签页失效，不跨标签共享）
- **不放** URL（会进浏览器历史和服务器访问日志）
- **不放** localStorage（XSS 可直接读取）

### 13.6 错误处理怎么统一

业务层只抛 `AppError` 子类（带 `status` 和 `code`），全局 `errorHandler` 统一翻译成 JSON。4xx 只记 `warn`，5xx 记完整堆栈但**只写日志、不返回给前端**，防止泄露内部信息。

### 13.7 日志怎么设计

每行一条 JSON，带 `requestId`、`level`、`message` 和上下文。前端报错时把响应头 `X-Request-Id` 截图给后端，就能在 `pm2 logs` 里精确定位到那一次请求。

---

## 十四、交付清单

| 内容 | 位置 |
| --- | --- |
| 后端完整源码 | `backend/` |
| 前端完整源码 | 仓库一级目录（`src/` 等，本仓库主体） |
| 建表 SQL | `backend/src/db/schema.sql` |
| 一键建库脚本（含演示数据） | `backend/scripts/init-db.js` |
| 丰富演示数据脚本（100 条提示词 + 社交 + 私信） | `backend/scripts/seed-rich.js`、`backend/scripts/seed-data/` |
| 环境变量模板 | `backend/.env.example`、`.env.example`（仓库根目录，前端） |
| pm2 配置 | `backend/ecosystem.config.js` |
| 项目文档（本文） | `README.md` |

### 启动命令速查

```bash
# 后端
cd backend
cp .env.example .env      # 首次，改好数据库账号密码
npm install
npm run init-db:seed
npm run dev               # → http://localhost:1968

# 前端（仓库根目录）
npm install
npm run dev               # → http://localhost:1967
```

演示账号：`demo` / `123456`、`alice` / `123456`（其余 10 个账号密码相同）
