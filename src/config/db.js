/**
 * ============================================================
 *  数据库连接模块（src/config/db.js）—— PostgreSQL（Supabase）版本
 * ------------------------------------------------------------
 *  本项目最初按 MySQL 编写，现已迁移到 Supabase 托管的 PostgreSQL。
 *  为了不改动任何业务代码与仓储层 SQL，本文件做了一层「兼容垫片」：
 *
 *  1) 连接池：pg.Pool 复用连接，参数来自 DATABASE_URL（环境变量）
 *  2) 占位符兼容：仓储层继续写 ? 占位符，这里自动转成 Postgres 的 $1/$2 …
 *  3) 标识符兼容：MySQL 的反引号 `表名` 自动换成 Postgres 的双引号 "表名"
 *     （Postgres 里 user 是保留字，必须加引号才能当表名）
 *  4) INSERT 兼容：execute() 自动给 INSERT 补上 RETURNING id，
 *     并把结果整理成 mysql2 风格的 { insertId, affectedRows }
 *  5) COUNT(*)：Postgres 返回 bigint 是字符串，这里统一 ::int 转成数字
 *  6) LIKE：MySQL 默认不区分大小写，Postgres 的 LIKE 区分大小写，
 *     这里统一换成 ILIKE 保持原来的搜索行为
 *  7) 时间：列类型用 timestamp（不带时区），写库时按北京时间生成（见 schema.sql），
 *     读出时保持 "YYYY-MM-DD HH:mm:ss" 字符串，与原来 mysql2 的 dateStrings 一致
 *
 *  安全：所有用户输入仍然走占位符参数，不拼接到 SQL 文本里，防注入逻辑不变。
 * ============================================================
 */

const { Pool, types } = require('pg');
const config = require('./index');
const logger = require('../utils/logger');

// timestamp（OID 1114）原样返回字符串，避免被转成 JS Date 后时区偏移；
// 同时去掉 Postgres 的微秒小数位，保持 MySQL dateStrings 的 "YYYY-MM-DD HH:mm:ss" 格式
types.setTypeParser(1114, (value) => value.replace(/\.\d+$/, ''));

/**
 * 创建全局唯一连接池
 * Supabase 的数据库只接受 SSL 连接；连接串里显式写 sslmode=disable 时才关闭。
 */
const useSsl = !/sslmode=disable/i.test(config.db.url);

const pool = new Pool({
  connectionString: config.db.url,
  max: config.db.connectionLimit,
  idleTimeoutMillis: 60000,
  connectionTimeoutMillis: 15000,
  ssl: useSsl ? { rejectUnauthorized: false } : false,
});

// 连接池里的空闲连接出错（比如 Supabase 休眠后断开）不能让进程崩溃
pool.on('error', (error) => {
  logger.error('数据库连接池异常', { message: error.message });
});

/**
 * SQL 适配：MySQL 写法 → Postgres 写法
 * - 反引号 → 双引号
 * - ? 占位符 → $1, $2 …（跳过单引号字符串字面量里的 ?）
 * - COUNT(*) → COUNT(*)::int（避免 bigint 返回字符串）
 * - LIKE → ILIKE（保持 MySQL 不区分大小写的模糊匹配）
 */
function toPgSql(sql) {
  let out = '';
  let inString = false;
  let index = 1;

  for (let i = 0; i < sql.length; i += 1) {
    const char = sql[i];
    if (char === "'") {
      // SQL 字符串里的 '' 是转义单引号，不算结束
      if (inString && sql[i + 1] === "'") {
        out += "''";
        i += 1;
        continue;
      }
      inString = !inString;
      out += char;
      continue;
    }
    if (char === '?' && !inString) {
      out += `$${index}`;
      index += 1;
      continue;
    }
    out += char;
  }

  return out
    .replace(/`/g, '"')
    .replace(/COUNT\(\*\)/g, 'COUNT(*)::int')
    .replace(/\bLIKE\b/g, 'ILIKE');
}

/**
 * 统一查询入口：带耗时日志与错误包装
 *
 * @param {string} sql    带 ? 占位符的 SQL（MySQL 风格反引号会被自动适配）
 * @param {Array}  params 占位符对应的参数数组
 * @returns {Promise<Array>} 查询结果行
 */
async function query(sql, params = []) {
  const startedAt = Date.now();
  try {
    const result = await pool.query(toPgSql(sql), params);
    const cost = Date.now() - startedAt;
    if (cost > 300) {
      logger.warn('慢查询', { cost, sql });
    }
    return result.rows;
  } catch (error) {
    logger.error('数据库查询失败', { sql, params, message: error.message });
    throw error;
  }
}

/**
 * 查询单条记录，没有则返回 null
 */
async function queryOne(sql, params = []) {
  const rows = await query(sql, params);
  return rows.length > 0 ? rows[0] : null;
}

/**
 * 给 INSERT 语句补上 RETURNING id（Postgres 没有 lastInsertId）
 */
function ensureReturningId(sql) {
  if (/RETURNING/i.test(sql)) return sql;
  return `${sql.trimEnd().replace(/;$/, '')} RETURNING id`;
}

/**
 * 执行写操作（INSERT / UPDATE / DELETE）
 * @returns {Promise<{insertId:number, affectedRows:number}>}
 */
async function execute(sql, params = []) {
  const startedAt = Date.now();
  const isInsert = /^\s*INSERT/i.test(sql);
  const finalSql = isInsert ? ensureReturningId(sql) : sql;

  try {
    const result = await pool.query(toPgSql(finalSql), params);
    if (Date.now() - startedAt > 300) {
      logger.warn('慢写入', { cost: Date.now() - startedAt, sql });
    }
    return {
      insertId: isInsert && result.rows[0] ? result.rows[0].id : 0,
      affectedRows: result.rowCount || 0,
    };
  } catch (error) {
    logger.error('数据库写入失败', { sql, params, message: error.message });
    throw error;
  }
}

/**
 * 事务助手：handler 收到的 conn 对象同样提供 execute(sql, params)
 * 事务里的操作必须全部走 conn，否则会跑到连接池另一条连接上导致事务失效。
 */
async function withTransaction(handler) {
  const client = await pool.connect();
  const conn = {
    async execute(sql, params = []) {
      const isInsert = /^\s*INSERT/i.test(sql);
      const finalSql = isInsert ? ensureReturningId(sql) : sql;
      const result = await client.query(toPgSql(finalSql), params);
      return {
        insertId: isInsert && result.rows[0] ? result.rows[0].id : 0,
        affectedRows: result.rowCount || 0,
      };
    },
    async query(sql, params = []) {
      const result = await client.query(toPgSql(sql), params);
      return result.rows;
    },
  };

  try {
    await client.query('BEGIN');
    const result = await handler(conn);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    logger.error('事务执行失败，已回滚', { message: error.message });
    throw error;
  } finally {
    client.release();
  }
}

/**
 * 启动自检：真正连一次库，确认连接串可用
 */
async function testConnection() {
  const result = await pool.query(
    "SELECT current_database() AS db, version() AS version, current_setting('TimeZone') AS tz"
  );
  const row = result.rows[0] || {};
  let host = '';
  try {
    host = new URL(config.db.url).hostname;
  } catch {
    host = '(连接串格式异常)';
  }
  logger.info('数据库连接成功（PostgreSQL）', {
    host,
    database: row.db,
    pgVersion: (row.version || '').split(' on ')[0],
    timezone: row.tz,
  });
}

/**
 * 优雅关闭连接池（配合 server.js 的 SIGTERM 处理）
 */
async function closePool() {
  await pool.end();
  logger.info('数据库连接池已关闭');
}

module.exports = {
  pool,
  query,
  queryOne,
  execute,
  withTransaction,
  testConnection,
  closePool,
};
