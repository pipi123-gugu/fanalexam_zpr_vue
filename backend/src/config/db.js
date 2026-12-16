/**
 * ============================================================
 *  MySQL 数据库连接模块（src/config/db.js）—— 本项目重点注释文件
 * ------------------------------------------------------------
 *  一、为什么用「连接池」而不是每次请求 new 一个连接？
 *      建立 TCP 连接 + 握手 + 认证对数据库来说开销不小。课程作业前端一次列表页
 *      可能并发发起好几个查询，若每次都新建连接，很快会打满 MySQL 的 max_connections，
 *      报 "Too many connections"。连接池预先维持若干条连接循环复用，
 *      用完归还而不是关闭，既快又稳定。
 *
 *  二、为什么用 mysql2/promise 而不是 mysql？
 *      mysql2 原生支持 Promise 和 async/await，配合连接池的 execute() 还能复用
 *      预编译语句（服务端 prepared statement），比字符串拼接更安全、更快。
 *
 *  三、SQL 注入是怎么防的？（课程答辩常问）
 *      所有带用户输入的 SQL 一律写成占位符形式：
 *          pool.execute('SELECT * FROM `user` WHERE username = ?', [username])
 *      参数由驱动单独发送，不会被当作 SQL 语法解析。
 *      【绝对禁止】用模板字符串把变量拼进 SQL，例如：
 *          `SELECT * FROM user WHERE username = '${username}'`  ← 危险！
 *
 *  四、dateStrings: true 的作用
 *      默认 mysql2 会把 DATETIME 转成 JS Date，再 JSON 序列化时变成
 *      "2026-12-14T12:00:00.000Z"（UTC，前端显示会少 8 小时）。
 *      开启后直接返回 "2026-12-14 20:00:00" 字符串，前端原样展示即可，
 *      适合课程作业这种“时间只用来展示”的场景。
 *
 *  五、timezone: '+08:00'
 *      保证 NOW() / CURRENT_TIMESTAMP 写入的是北京时间。
 *
 *  六、连接失败会怎样？
 *      server.js 启动时会调用 testConnection()，失败直接 process.exit(1)，
 *      并在控制台打印排查清单（服务没开 / 密码错 / 库没建），
 *      避免服务“假启动”，前端一直报 500 却找不到原因。
 * ============================================================
 */

const mysql = require('mysql2/promise');
const config = require('./index');
const logger = require('../utils/logger');

/**
 * 创建全局唯一的连接池。
 * 下面的参数含义：
 *   waitForConnections : 连接被占满时，新请求排队等待而不是直接报错
 *   connectionLimit    : 池内最多同时存在的连接数（来自 DB_CONNECTION_LIMIT）
 *   maxIdle            : 最多保留多少条空闲连接（与上限一致即可）
 *   idleTimeout        : 空闲连接超过 60 秒被回收，释放数据库资源
 *   queueLimit         : 0 表示排队请求不设上限（课程作业量级无需限制）
 *   charset            : utf8mb4，保证中文、emoji 都能正常存取
 *   dateStrings        : 见文件头第四条
 *   multipleStatements : 关闭多语句执行，防止一次注入执行多条 SQL（安全加固）
 */
const pool = mysql.createPool({
  host: config.db.host,
  port: config.db.port,
  user: config.db.user,
  password: config.db.password,
  database: config.db.database,
  waitForConnections: true,
  connectionLimit: config.db.connectionLimit,
  maxIdle: config.db.connectionLimit,
  idleTimeout: 60000,
  queueLimit: 0,
  charset: 'utf8mb4_general_ci',
  dateStrings: true,
  timezone: '+08:00',
  multipleStatements: false,
  // 开发时打开可以看到实际执行的 SQL，方便排错；生产环境关闭避免刷屏
  debug: false,
  // 关闭「把数字当字符串返回」的行为，保证 COUNT(*) 之类返回 number
  decimalNumbers: true,
});

/**
 * 统一查询入口：带耗时日志与错误包装
 * 业务层只关心 SQL 和参数，不需要每处都写 try/catch
 *
 * @param {string} sql    带 ? 占位符的 SQL
 * @param {Array}  params 占位符对应的参数数组
 * @returns {Promise<Array>} 查询结果行
 */
async function query(sql, params = []) {
  const startedAt = Date.now();
  try {
    // execute 走预编译语句，参数与 SQL 分离传输，天然防注入
    const [rows] = await pool.execute(sql, params);
    const cost = Date.now() - startedAt;
    // 慢查询提示：超过 300ms 记录下来，方便优化（例如漏加索引）
    if (cost > 300) {
      logger.warn('慢查询', { cost, sql });
    }
    return rows;
  } catch (error) {
    // 把 SQL 和参数一起打出来，但绝不返回给前端（防信息泄露）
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
 * 执行写操作（INSERT / UPDATE / DELETE）
 * @returns {Promise<{insertId:number, affectedRows:number}>}
 */
async function execute(sql, params = []) {
  const startedAt = Date.now();
  try {
    const [result] = await pool.execute(sql, params);
    if (Date.now() - startedAt > 300) {
      logger.warn('慢写入', { cost: Date.now() - startedAt, sql });
    }
    return result;
  } catch (error) {
    logger.error('数据库写入失败', { sql, params, message: error.message });
    throw error;
  }
}

/**
 * 事务助手。
 * 典型场景：先写 prompt 再写关联表，中途失败必须整体回滚，不能留半条脏数据。
 *
 * 用法：
 *   const data = await withTransaction(async (conn) => {
 *     const [r] = await conn.execute('INSERT ...', [...]);
 *     return r.insertId;
 *   });
 *
 * 注意：事务里的 conn 是【单独取出的一条连接】，
 * 不能用 pool.execute（那可能跑到另一条连接上，事务就失效了）。
 */
async function withTransaction(handler) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await handler(conn);
    await conn.commit();
    return result;
  } catch (error) {
    // 任何一步失败都回滚，保证数据一致性
    await conn.rollback();
    logger.error('事务执行失败，已回滚', { message: error.message });
    throw error;
  } finally {
    // 无论成功失败都必须归还连接，否则连接池会被慢慢耗尽
    conn.release();
  }
}

/**
 * 启动自检：真正建立一次连接并执行 SELECT 1
 * 相比 pool.getConnection 更能验证账号密码、库是否存在
 */
async function testConnection() {
  const conn = await pool.getConnection();
  try {
    await conn.query('SELECT 1');
    const [[row]] = await conn.query('SELECT DATABASE() AS db, VERSION() AS version');
    logger.info('数据库连接成功', {
      host: config.db.host,
      port: config.db.port,
      database: row.db,
      mysqlVersion: row.version,
    });
  } finally {
    conn.release();
  }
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
