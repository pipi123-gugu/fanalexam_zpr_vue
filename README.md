# Prompt工坊（提示词素材库）

面向 AI 学习者的提示词素材共享平台。用户可以发布、检索、收藏和评论提示词，在社区围绕提示词展开讨论，通过私信与消息提醒保持联系，并在教学资源板块浏览或分享网课、帖子等外部学习链接。

- 线上访问：<https://pipi123-gugu.github.io/fanalexam_zpr_vue/>
- 技术栈：Vue 3 + Vite / Node.js + Express / Supabase（PostgreSQL + Edge Functions + Storage）
- 仓库分支：`master` 为前端源码与文档，`gh-pages` 为 GitHub Pages 部署构建产物

---

## 一、功能说明

### 1.1 提示词广场（首页）

- 顶部为品牌标题区：「提示词素材库」标签 + 打字机轮播主标题（「同学！」/「你想要的提示词」/「或许在这里！」循环逐字输入与退格）+ 闪烁光标；未登录时显示登录引导按钮。
- **分类导航**：10 个分类卡片（RAG 知识库、智能体、代码提示词、数据分析、课程学习、论文科研、文档写作、校园活动、求职升学、生活助手），每张卡片显示图标、名称、简介、提示词条数，点击进入对应分类页 `/category/:name`。
- **推荐提示词**：标题、关键词搜索框、排序（最新发布 / 最早发布 / 收藏最多）、提示词卡片网格与分页，包含加载态、空状态与错误态。
- 提示词卡片展示标题、分类、适配平台、正文摘要、作者、发布时间、收藏数 / 评论数与私有标识。

### 1.2 提示词发布与管理

- 发布页 `/create`，编辑页 `/prompts/:id/edit` 复用同一表单。
- 表单字段：
  - 标题：2~100 字
  - 分类：10 个固定分类之一
  - 适配平台：扣子 / 腾讯元器 / 通用大模型
  - 提示词正文：5~10000 字，支持换行
  - 备注：可选，最多 500 字
  - 截图：可选上传一张图片，支持 png / jpg / jpeg / webp / gif，单张不超过 5MB
  - 可见范围：公开或私有
- 编辑与删除仅限作者本人，后端校验归属，非作者返回 403。
- 私有提示词只有作者本人可见；列表、详情、评论、收藏等入口均在服务端按权限过滤。

### 1.3 变量实时预览

- 自动识别正文中的 `{{变量名}}` 占位符，同名变量只生成一个输入框。
- 输入变量值时实时替换预览，全程本地字符串处理，不调用 AI 接口。
- 未填写的变量在预览区以高亮样式提示，填写完成后即可一键复制替换后的完整提示词。
- 发布页、编辑页、详情页复用同一组件 `VariablePreview.vue`。

### 1.4 AI 优化提示词

- 发布 / 编辑页提供「AI 优化」与「AI 设置」：每位用户填写自己的大模型 API Key、接口地址与模型，调用兼容 OpenAI Chat Completions 协议的服务（内置 DeepSeek、通义千问、智谱 GLM、硅基流动、OpenAI 预设，也支持自定义）。
- 模型配置仅保存在用户当前浏览器的 `localStorage`，随单次请求传给后端转发，普通用户费用由自己的模型账号承担。
- 管理员演示账号（默认 `demo`，可用 `AI_DEMO_USER` 修改）额外拥有「演示默认 API」：从服务端 `AI_API_KEY` / `AI_BASE_URL` / `AI_MODEL` 读取，打开「AI 设置」自动回填，也可直接点击「AI 优化」；该配置仅通过鉴权接口返回给演示账号，其它账号无法获取。清空服务端 `AI_API_KEY` 即可关闭此默认。当前为演示阶段保留，演示结束后建议清除。
- 接口地址只接受 `https` 公网地址；API Key、模型名称与请求正文均在前后端校验。
- 系统提示词要求保留全部 `{{变量}}` 占位符；服务端处理代码围栏，并在变量名被改动时自动重试一次，仍不一致则返回提示。
- 优化结果以原文 / 优化后对比弹窗展示，由用户选择是否采用。
- 未填写自己的模型配置时点击「AI 优化」会先打开配置弹窗，不影响其他功能使用。

### 1.5 分类浏览与搜索

- 分类页 `/category/:name` 支持关键词搜索、平台筛选、排序与分页。
- 输入不存在的分类名时显示「分类不存在」提示并引导返回首页。
- 提示词列表接口支持 `keyword`、`category`、`platform`、`sort`、`page`、`pageSize` 参数。

### 1.6 收藏与评论

- 详情页可收藏 / 取消收藏，收藏状态与数量来自后端统计。
- 评论区支持发表评论与两级回复：顶层评论 + 回复（显示「回复 @某人」），评论与回复长度 1~500 字。
- 所有输入框统一交互约定：**Enter 发送，Shift + Enter 换行，中文输入法选字中的回车不触发发送**。
- 评论支持未读统计：别人评论我的提示词或回复我的评论计为未读，打开对应页面后标记已读。

### 1.7 提示词交流（社区）

- 社区 `/community` 由「公共社区」与 3 个预置交流分区组成：
  - 提示词优化求助
  - AI 作品复现
  - 课程学习互助
- 分区可通过顶部分区切换器切换；`/community/sections` 展示分区的成员数、话题数与简介，登录用户可加入 / 退出分区；分区由站点统一维护。
- 话题发布字段：标题、正文、话题类型（优化求助 / 作品复现 / 经验分享）、可选关联提示词、可选配图（最多 9 张，仅 jpg/png/webp/gif 等图片）。
- 话题详情页展示楼层回复与楼中楼回复，支持图片查看、回复、删除（仅作者）。
- 管理员 `demo` 可置顶 / 取消置顶话题。
- 回复会触发社区消息提醒（topic_reply / reply_reply）。

### 1.8 消息提醒中心

- 页面 `/notifications`（需登录），汇总四类消息：全部 / 提示词留言 / 社区回复 / 管理员通知。
- 打开页面后标记对应消息为已读，并同步刷新顶栏红点。
- 管理员 `demo` 可在「管理员通知」分类中发布、编辑、删除全员通知。

### 1.9 私信

- 页面 `/messages/:peerId?`（需登录），桌面端为左侧会话列表 + 右侧聊天区，窄屏切换为单栏；支持返回按钮。
- 支持搜索用户并发起新会话，也可从他人个人主页点击「私信」进入。
- 消息内容 1~1000 字，不能给自己发送私信。
- 顶部未读数与红点通过轮询更新（顶栏每 20 秒、聊天页每 8 秒），打开会话后标记已读。

### 1.10 个人主页与关注

- 页面 `/users/:id`：展示头像、用户名、注册时间，以及发布 / 关注 / 粉丝 / 被收藏四项统计。
- Tab 包含：TA 发布的提示词、我的收藏（仅本人可见）、关注列表。
- 登录用户可关注 / 取消关注他人；本人可修改显示姓名与头像。
- 「我的收藏」`/me/collections` 与「我的关注」`/me/following` 为独立页面（需登录）。

### 1.11 教学资源

- 页面 `/resources` 汇总外部学习链接：
  - **站点精选**：`src/data/resources.js` 中的静态精选资源（B站、小红书等）。
  - **用户分享**：登录用户通过「分享资源」提交的站外链接。
- 支持按平台筛选（全部 / B站 / 小红书 / 知乎 / 贴吧 / 其他）与关键词搜索。
- 分享表单字段：平台、链接、标题（2~80 字）、简介（1~120 字）；粘贴常见平台链接时自动识别平台。
- 链接仅允许 `http://` 或 `https://`，后端使用 `URL` 解析校验，同一链接不可重复分享。
- 分享者本人或管理员 `demo` 可删除分享；卡片在新标签页打开外站，并带 `noopener noreferrer`。
- 仅分享外链，不上传、不托管视频文件。

### 1.12 界面与交互

- 配色主题：墨黑 `#242830` 为主色，墨绿 `#064232` 为强调色，冷灰白 `#f4f6f7` 为底色；颜色集中在 `src/styles/main.css` 的 CSS 变量中。
- 全站响应式布局：桌面端多列网格，平板与手机端自适应收缩；顶栏在窄屏收起为汉堡抽屉。
- 全局交互：顶部滚动进度条、路由淡入过渡、统一 Toast 提示、删除操作确认弹窗、图片灯箱。
- 页脚包含品牌介绍、平台导航、快捷入口与联系方式。

---

## 二、技术架构

### 2.1 整体架构

| 层次 | 技术 | 职责 |
| --- | --- | --- |
| 前端 | Vue 3（组合式 API）+ Vue Router 4 + Axios + Vite 5 | 页面渲染、路由守卫、请求封装、交互状态 |
| 后端 | Node.js + Express 4 | REST API、JWT 鉴权、业务校验、文件上传 |
| 数据库 | PostgreSQL（Supabase 托管） | 业务数据持久化，`pg` 连接池 + 参数化查询 |
| 存储 | Supabase Storage | 线上图片持久化（本地开发落盘 `backend/uploads`） |
| 部署 | GitHub Pages + Supabase Edge Functions | 前端静态托管与后端 Serverless 运行 |

请求链路：

```
浏览器（Vue 应用）
  → Axios（baseURL: /api，自动附带 Authorization: Bearer <token>）
  → 本地：Vite 代理 /api 与 /uploads 到 http://127.0.0.1:1968
  → 线上：Supabase Edge Function `api`
  → Express 路由 → 控制器 → 服务层 → 仓储层 → PostgreSQL
```

> 后端 Express 工程源码独立存放在本地 `backend/` 目录，不随前端仓库提交；接口与数据表见下文。

### 2.2 前端目录结构

```
PromptWorkshop/（仓库根目录）
├── index.html
├── package.json
├── vite.config.js              # 开发代理、GitHub Pages base 与 SPA 404 回退
├── .env.example                # 前端环境变量示例（VITE_API_BASE_URL）
├── README.md
└── src/
    ├── main.js                 # 应用入口
    ├── App.vue                 # 布局：顶栏、路由页面、页脚、全局提示
    ├── api/
    │   ├── client.js           # Axios 实例：令牌注入、401 处理、错误提示
    │   └── index.js            # 各模块接口封装
    ├── router/index.js         # 路由表与登录守卫
    ├── stores/
    │   ├── auth.js             # 登录态（token + 用户信息）
    │   ├── message.js          # 未读消息轮询（私信/留言/社区/管理员通知）
    │   └── toast.js            # 全局提示
    ├── styles/main.css         # 设计变量、全局样式与通用组件样式
    ├── data/resources.js       # 教学资源站点精选数据
    ├── utils/format.js         # 时间格式化、摘要截断
    ├── assets/                 # 平台图标等静态资源
    ├── components/
    │   ├── AppHeader.vue       # 顶栏导航、抽屉菜单、未读红点
    │   ├── AuthShell.vue       # 登录/注册页外壳
    │   ├── PromptCard.vue      # 提示词卡片
    │   ├── VariablePreview.vue # {{变量}} 实时填充预览
    │   ├── ImageUploader.vue   # 图片上传与预览
    │   ├── ImageLightbox.vue   # 图片灯箱
    │   ├── ConfirmDialog.vue   # 确认弹窗
    │   ├── PaginationBar.vue   # 分页条
    │   ├── ScrollProgress.vue  # 顶部滚动进度条
    │   ├── ToastHost.vue       # 全局提示容器
    │   └── SiteFooter.vue      # 全站页脚
    └── views/
        ├── HomeView.vue                # 首页：提示词广场 + 分类导航
        ├── CategoryView.vue            # 分类浏览
        ├── PromptCreateView.vue        # 发布 / 编辑提示词
        ├── PromptDetailView.vue        # 提示词详情、评论区
        ├── LoginView.vue / RegisterView.vue
        ├── CommunityView.vue           # 提示词交流列表与发帖
        ├── CommunityDetailView.vue     # 话题详情与楼层回复
        ├── CommunitySectionsView.vue   # 交流分区广场
        ├── NotificationCenterView.vue  # 消息提醒中心
        ├── MessagesView.vue            # 私信
        ├── ProfileView.vue             # 个人主页
        ├── MyCollectionsView.vue       # 我的收藏
        ├── MyFollowingView.vue         # 我的关注
        ├── ResourcesView.vue           # 教学资源（含用户分享）
        └── NotFoundView.vue            # 404
```

### 2.3 后端模块结构

| 目录 | 说明 |
| --- | --- |
| `src/app.js` / `src/server.js` | Express 装配、安全头、CORS、健康检查、启动与优雅停机 |
| `src/routes/index.js` | REST 路由总表 |
| `src/controllers/` | 参数接收与响应输出 |
| `src/services/` | 业务规则、输入校验、权限判定、通知生成 |
| `src/repositories/` | SQL 数据访问与联表查询 |
| `src/middleware/` | `requireAuth` / `optionalAuth`、multipart 上传解析、统一错误处理 |
| `src/config/` | 环境变量读取与数据库连接池 |
| `src/db/schema.sql` | 完整建表脚本（PostgreSQL，可重复执行） |
| `src/utils/` | 错误类型、响应格式、JWT、校验工具、日志 |

---

## 三、数据库设计

数据库共 14 张表，定义见 `backend/src/db/schema.sql`。

| 表名 | 说明 | 关键字段 / 约束 |
| --- | --- | --- |
| `user` | 用户账号 | `username` 唯一；`password` 存 bcrypt 哈希；`nickname`、`avatar_url` 可空 |
| `prompt` | 提示词 | `user_id`、`title`、`category`、`platform`、`content`、`note`、`image_url`、`is_public` |
| `collection` | 收藏关系 | `(user_id, prompt_id)` 联合唯一，防重复收藏 |
| `comment` | 提示词评论 / 回复 | `prompt_id`、`parent_id`、`is_read`、`content` |
| `follow` | 关注关系 | `(follower_id, following_id)` 联合唯一 |
| `message` | 私信 | `sender_id`、`receiver_id`、`content`、`is_read` |
| `community_topic` | 社区话题 | `title`、`content`、`section_id`、`is_pinned`、`topic_type`、`prompt_id`、`image_url` / `image_urls` |
| `community_reply` | 社区回复 | `topic_id`、`parent_id`（楼中楼）、`content`、`image_urls` |
| `community_section` | 交流分区 | `name`、`description`、`owner_id` |
| `community_section_member` | 分区成员 | `(section_id, user_id)` 联合唯一 |
| `community_notification` | 社区消息提醒 | `user_id`、`actor_id`、`type`、`topic_id`、`reply_id`、`is_read` |
| `admin_notification` | 管理员全员通知 | `sender_id`、`title`、`content` |
| `admin_notification_read` | 管理员通知已读时间点 | `user_id` 主键、`last_read_at` |
| `resource` | 用户分享的教学资源 | `user_id`、`platform`、`title`、`url`（唯一）、`summary` |

设计要点：

- 外键关联数据统一配置 `ON DELETE CASCADE`（部分通知字段为 `ON DELETE SET NULL`），删除用户或提示词时自动清理关联记录。
- 常用查询字段建立索引：提示词分类 / 平台 / 用户、收藏、评论、私信双方与时间、社区话题分区与时间、资源时间与平台。
- 时间列使用 `timestamp`，默认值按 `Asia/Shanghai` 时区生成。
- 私有提示词可见性通过 SQL 条件过滤：`is_public = 1 OR user_id = 当前用户`。

---

## 四、后端接口

- 基础路径：`/api`
- 鉴权：需要登录的接口从请求头读取 `Authorization: Bearer <token>`；JWT 默认有效期 2 小时。
- 统一响应格式：
  - 成功：`{ "success": true, "message": "...", "data": { ... } }`
  - 失败：`{ "success": false, "code": 40001, "message": "错误说明" }`
- 常见错误码：`40001` 参数校验失败，`40101` 未登录 / 令牌失效，`40301` 无权限，`40401` 资源不存在，`40901` 数据冲突，`50000` 服务器错误。

### 4.1 账号

| 方法 | 路径 | 鉴权 | 说明 |
| --- | --- | --- | --- |
| POST | `/auth/register` | 否 | 注册：用户名 3~20 位字母/数字/下划线，密码 6~32 位 |
| POST | `/auth/login` | 否 | 登录，返回 JWT 与用户信息 |
| GET | `/auth/me` | 是 | 校验登录态并返回当前用户 |

### 4.2 提示词

| 方法 | 路径 | 鉴权 | 说明 |
| --- | --- | --- | --- |
| GET | `/prompts/options` | 否 | 分类、平台下拉选项 |
| GET | `/prompts/categories` | 否 | 各分类提示词数量统计 |
| GET | `/prompts` | 可选 | 列表：关键词、分类、平台、排序、分页、权限过滤 |
| POST | `/prompts` | 是 | 发布提示词 |
| GET | `/prompts/:id` | 可选 | 提示词详情 |
| PUT | `/prompts/:id` | 是 | 修改提示词（仅作者） |
| DELETE | `/prompts/:id` | 是 | 删除提示词（仅作者） |

### 4.3 收藏与评论

| 方法 | 路径 | 鉴权 | 说明 |
| --- | --- | --- | --- |
| POST | `/prompts/:id/collect` | 是 | 收藏 / 取消收藏（切换） |
| GET | `/prompts/:id/comments` | 可选 | 评论列表（含两级回复结构） |
| POST | `/prompts/:id/comments` | 是 | 发表评论或回复（`parent_id` 可选） |
| GET | `/me/comments` | 是 | 我收到的留言（打开标记已读） |
| GET | `/me/comments/unread` | 是 | 未读留言数量 |

### 4.4 用户与个人主页

| 方法 | 路径 | 鉴权 | 说明 |
| --- | --- | --- | --- |
| PUT | `/users/me` | 是 | 修改显示姓名与头像 |
| GET | `/users` | 是 | 搜索用户（发起私信） |
| GET | `/users/:id` | 可选 | 个人主页信息与统计 |
| GET | `/users/:id/prompts` | 可选 | TA 发布的提示词 |
| GET | `/users/:id/collections` | 是 | 我的收藏（仅本人） |
| GET | `/users/:id/following` | 否 | TA 关注的人 |
| GET | `/users/:id/sections` | 否 | TA 加入的社区分区 |
| POST | `/users/:id/follow` | 是 | 关注 / 取消关注（切换） |

### 4.5 私信

| 方法 | 路径 | 鉴权 | 说明 |
| --- | --- | --- | --- |
| GET | `/messages/conversations` | 是 | 会话列表（最后消息、未读数） |
| GET | `/messages/unread` | 是 | 未读私信总数 |
| GET | `/messages/:peerId` | 是 | 与某用户的聊天记录 |
| POST | `/messages` | 是 | 发送私信 |

### 4.6 文件上传

| 方法 | 路径 | 鉴权 | 说明 |
| --- | --- | --- | --- |
| POST | `/upload/image` | 是 | 上传图片（multipart 字段名 `image`）；本地存 `uploads/`，线上存 Supabase Storage |

### 4.7 社区

| 方法 | 路径 | 鉴权 | 说明 |
| --- | --- | --- | --- |
| GET | `/community/topics` | 可选 | 话题列表：公共社区或指定 `section_id`，支持关键词与分页 |
| POST | `/community/topics` | 是 | 发布话题 |
| GET | `/community/topics/:id` | 可选 | 话题详情与回复树 |
| DELETE | `/community/topics/:id` | 是 | 删除话题（仅作者） |
| POST | `/community/topics/:id/pin` | 是 | 置顶 / 取消置顶（仅管理员 `demo`） |
| POST | `/community/topics/:id/replies` | 是 | 发表回复 / 楼中楼回复 |
| DELETE | `/community/replies/:id` | 是 | 删除回复（仅作者） |
| GET | `/community/sections` | 可选 | 分区列表（成员数、话题数、是否已加入） |
| POST | `/community/sections` | 是 | 创建分区（受预置分区策略限制） |
| POST | `/community/sections/:id/join` | 是 | 加入 / 退出分区（切换） |
| DELETE | `/community/sections/:id` | 是 | 解散分区（吧主或管理员） |
| GET | `/community/notifications` | 是 | 社区回复提醒列表（打开标记已读） |
| GET | `/community/notifications/unread` | 是 | 未读社区提醒数量 |

### 4.8 管理员全员通知

| 方法 | 路径 | 鉴权 | 说明 |
| --- | --- | --- | --- |
| GET | `/admin/notifications` | 是 | 全员通知列表（含已读状态） |
| GET | `/admin/notifications/unread` | 是 | 未读通知数量 |
| POST | `/admin/notifications` | 是 | 发布全员通知（仅管理员 `demo`） |
| PUT | `/admin/notifications/:id` | 是 | 编辑全员通知（仅管理员 `demo`） |
| DELETE | `/admin/notifications/:id` | 是 | 删除全员通知（仅管理员 `demo`） |

### 4.9 教学资源（用户分享）

| 方法 | 路径 | 鉴权 | 说明 |
| --- | --- | --- | --- |
| GET | `/resources` | 可选 | 用户分享列表（含分享者、`is_mine`） |
| POST | `/resources` | 是 | 分享资源：`platform`、`title`、`url`、`summary` |
| DELETE | `/resources/:id` | 是 | 删除分享（分享者本人或管理员 `demo`） |

平台取值：`bilibili` / `xiaohongshu` / `zhihu` / `tieba` / `other`。

### 4.10 AI 优化

| 方法 | 路径 | 鉴权 | 说明 |
| --- | --- | --- | --- |
| GET | `/ai/default-config` | 是 | 管理员演示默认 API 配置（仅演示账号有值，其他账号返回 `config: null`） |
| POST | `/ai/optimize` | 是 | 使用请求内的用户模型配置优化提示词正文，返回优化结果与变量校验信息 |

请求体：

```json
{
  "title": "标题",
  "category": "分类",
  "platform": "适配平台",
  "content": "提示词正文",
  "aiConfig": {
    "apiKey": "用户自己的 API Key",
    "baseUrl": "https://api.deepseek.com/v1",
    "model": "deepseek-chat"
  }
}
```

- `aiConfig` 三项必填：`apiKey` 长度 8~300 且不含空白，`baseUrl` 必须是 `https` 公网地址且不能包含账号密码，`model` 长度 1~100。
- 服务端不在日志中输出密钥。演示默认配置仅由 `GET /ai/default-config` 对演示账号（`AI_DEMO_USER`，默认 `demo`）返回，前端回填后随 `/ai/optimize` 请求传入。

---

## 五、本地运行

环境要求：Node.js 18+，可用的 PostgreSQL / Supabase 数据库。

### 5.1 启动后端

```bash
cd backend
npm install
cp .env.example .env    # 填写 DATABASE_URL、JWT_SECRET 等必需项
npm run init-db         # 创建数据表（幂等，可重复执行）
npm run dev             # 默认监听 http://localhost:1968
```

- `.env` 中 `DATABASE_URL` 为 Supabase Postgres 连接串，`JWT_SECRET` 在生产环境必须替换为随机密钥。
- 可选初始化演示数据：查看 `backend/package.json` 中的 `seed:*` 脚本。
- 本地开发时图片默认保存到 `backend/uploads/`；配置 `STORAGE_BUCKET`、`STORAGE_SUPABASE_URL`、`STORAGE_SERVICE_KEY` 后改为上传到 Supabase Storage。
- 大模型环境变量：普通用户由前端自行填写，无需服务端配置；演示阶段可选配置 `AI_API_KEY`、`AI_BASE_URL`、`AI_MODEL` 作为演示账号默认 API（`AI_DEMO_USER` 默认 `demo`，清空 `AI_API_KEY` 即关闭），并可用 `AI_TIMEOUT_MS` 设置单次请求超时（默认 45000）。

### 5.2 启动前端

```bash
npm install
cp .env.example .env    # 默认 VITE_API_BASE_URL=/api
npm run dev             # 默认 http://localhost:1967
```

- 开发环境 `vite.config.js` 将 `/api` 与 `/uploads` 代理到 `http://127.0.0.1:1968`，无需额外跨域配置。
- 构建产物输出到 `dist/`：`npm run build`。

---

## 六、部署

### 6.1 前端（GitHub Pages）

线上地址：<https://pipi123-gugu.github.io/fanalexam_zpr_vue/>

```bash
MSYS_NO_PATHCONV=1 PAGES_BASE=/fanalexam_zpr_vue/ \
VITE_API_BASE_URL=https://nsobvdcbksqxfmgolzjq.supabase.co/functions/v1/api \
npm run build
```

- `PAGES_BASE` 指定仓库子路径，`VITE_API_BASE_URL` 指定线上后端地址。
- 构建时 `vite.config.js` 自动生成 `404.html` 与路径恢复脚本，支持子路径下的深链接刷新回退。
- 将 `dist/` 内容推送到 `gh-pages` 分支，GitHub Pages 从该分支根目录发布。

### 6.2 后端（Supabase Edge Functions + Storage）

线上接口基址：`https://nsobvdcbksqxfmgolzjq.supabase.co/functions/v1/api`

1. 在 Supabase 项目 SQL Editor 中执行 `backend/src/db/schema.sql`（或本地执行 `npm run init-db`）。
2. 在 Supabase 项目 Secrets 中配置：`DATABASE_URL`、`JWT_SECRET`、`JWT_EXPIRES_IN`、`CORS_ORIGIN`、`NODE_ENV`；图片上传需要 `STORAGE_BUCKET`、`STORAGE_SUPABASE_URL`、`STORAGE_SERVICE_KEY`。普通用户自带 AI API Key；演示阶段可额外配置 `AI_API_KEY`、`AI_BASE_URL`、`AI_MODEL`（可选 `AI_DEMO_USER`）作为管理员演示默认 API，演示结束后删除这些 Secret 即可关闭。
3. Supabase Storage 创建公共桶 `prompt-images`，用于保存上传的图片。
4. 打包并部署 Edge Function：

```bash
cd backend
npm run build:edge    # esbuild 打包为 supabase/functions/api/index.ts
SUPABASE_ACCESS_TOKEN=<sbp_xxx> npx supabase functions deploy api --yes --project-ref nsobvdcbksqxfmgolzjq
```

- Edge Runtime 无持久磁盘，配置 Storage 后上传接口自动写入对象存储并返回公网地址。
- Edge Runtime 无 Node 部分全局对象，打包脚本内置 `Buffer` / `process` / `require` 兼容层；上传解析使用自实现 multipart 处理，避免额外原生依赖。
- `supabase/config.toml` 中 `verify_jwt = false`，登录态由后端自身的 JWT 中间件校验。

---

## 七、实现约定与安全

- **认证**：密码使用 bcrypt 加盐哈希存储；登录颁发 JWT；前端 Axios 拦截器统一处理 401（清理登录态并跳转登录页，携带 `redirect` 回跳）。
- **权限**：前端路由守卫负责体验与引导，真正的权限控制在后端：发布 / 评论 / 收藏 / 私信 / 上传均需登录；修改删除提示词仅作者；私有提示词仅作者可见；资源分享仅本人或管理员 `demo` 可删除；管理员通知与话题置顶仅 `demo` 可操作。
- **SQL 安全**：所有查询使用占位符参数化，仓储层不拼接用户输入；搜索使用 `LIKE / ILIKE` 查询并转义通配符。
- **输入校验**：服务端统一校验字符串长度、枚举值、正整数 ID、外链协议（仅 `http/https`）、上传文件 MIME 与大小。
- **输出与外观**：界面文案均由 Vue 模板转义渲染；外链统一 `rel="noopener noreferrer"` 在新标签页打开；全站配色通过 CSS 变量集中管理。
