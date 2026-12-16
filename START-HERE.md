# 换电脑继续开发 · 操作说明（教室电脑已有 MySQL）

> 这份说明只随打包文件提供，方便在教室电脑上一次跑起来。

## 一、包里有什么

```
PromptWorkshop/
├── README.md                  项目完整文档（技术栈、建表、接口、部署、测试）
├── db-backup.sql              数据库备份（12 用户 / 105 条提示词 / 评论 / 私信 全都在里面）
├── START-HERE.md              本文件（换电脑操作说明）
├── backend/                   后端（Node.js + Express + MySQL），已含 node_modules
│   ├── .env                   本地开发配置（默认 DB_USER=root、密码为空，按需改）
│   └── uploads/               截图目录（目前是空的）
└── frontend/                  前端（Vue3 + Vite），已含 node_modules
```

`node_modules` 已经一起打包，**教室电脑不联网也能直接跑**（Node 版本 ≥ 18 即可）。
如果教室里 Node 版本差异较大导致启动报错，删掉两处 `node_modules`，分别 `npm install` 即可。

## 二、教室电脑第一次运行（约 3 分钟）

### 1. 确认环境

```bash
node -v          # 需要 ≥ 18，推荐 20 / 22
mysql --version  # 教室已有，确认能连上
```

### 2. 把备份导入教室的 MySQL

解压后在 `PromptWorkshop` 目录打开终端：

```bash
# root 有密码时按提示输入
mysql -u root -p < db-backup.sql

# root 无密码
mysql -u root < db-backup.sql
```

> `mysql` 命令不在 PATH 里也没关系，用 Navicat / SQLyog / phpStudy 自带的
> 「运行 SQL 文件」导入 `db-backup.sql` 效果一样（脚本里已包含 `CREATE DATABASE`，
> 不需要先手动建库）。

导入完可以核对一下：

```bash
mysql -u root -p -e "SELECT (SELECT COUNT(*) FROM prompt_workshop.user) u, (SELECT COUNT(*) FROM prompt_workshop.prompt) p;"
# 期望：u=12, p=105
```

### 3. 改数据库连接（唯一必须改的地方）

打开 `backend/.env`，确认这三项和教室电脑一致：

```
DB_HOST=127.0.0.1
DB_USER=root
DB_PASSWORD=        ← 填教室 MySQL 的密码，没密码就留空
```

端口默认 `DB_PORT=3306`，如果教室改过端口也一并改。

### 4. 启动（两个终端窗口）

```bash
# 终端 1：后端 → http://localhost:1968
cd backend
npm run dev

# 终端 2：前端 → http://localhost:1967
cd frontend
npm run dev
```

浏览器打开 **http://localhost:1967**。

自检：`curl http://localhost:1968/ready` 返回 `{"status":"ready"}` 说明后端和数据库都通了。

### 5. 登录演示

| 账号 | 密码 |
| --- | --- |
| demo | 123456 |
| alice | 123456 |
| lin_zeyu / chen_mo / su_wan / huang_qi / he_ling … | 123456 |

12 个账号密码都是 `123456`。

## 三、继续开发时常用命令

```bash
cd backend && npm run dev          # 后端（改代码自动重启）
cd frontend && npm run dev         # 前端（热更新，改完存盘浏览器就变）
cd frontend && npm run build       # 出生产包到 dist/
cd backend && npm run init-db      # 表结构变更后补字段/索引（可重复执行）
cd backend && npm run seed:rich    # 重灌演示数据（会清空提示词/评论/收藏/关注/私信）
curl http://localhost:1968/ready   # 检查后端 + 数据库
```

> 注意：`seed:rich` 会覆盖数据库内容。答辩前如果想保留现有数据，先别跑它。

## 四、常见问题

| 现象 | 原因 | 解决 |
| --- | --- | --- |
| 后端报 `ECONNREFUSED 3306` | MySQL 没启动 | 启动教室的 MySQL 服务 |
| 后端报 `ER_ACCESS_DENIED_ERROR` | 密码不对 | 改 `backend/.env` 的 `DB_PASSWORD` |
| 后端报 `ER_BAD_DB_ERROR` | 备份没导入 | 重新执行第 2 步导入 `db-backup.sql` |
| `mysql` 命令找不到 | 没配 PATH | 用 Navicat 导入，或写全路径 `C:\...\mysql\bin\mysql.exe` |
| 前端 1967 打不开 | 端口被占用（strictPort 会直接报错） | 改 `frontend/vite.config.js` 的 `server.port`，并把 `backend/.env` 的 `CORS_ORIGIN` 改成新地址 |
| 登录提示用户名或密码错误 | 数据库里没演示账号 | 确认备份导入成功（第 2 步核对数量） |
| 列表空白 | 库是空的 | 同上，或 `npm run seed:rich` |

更多排查见 `README.md` 第十二节。
