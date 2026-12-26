const http = require('./request')
const base64 = require('./base64')

/**
 * 后端接口封装。
 * 路径与 Intelligence（Spring Boot）保持一一对应，
 * 响应体统一为 { code, message, data }，request 层已解包成 data。
 */

// ====================== 认证 ======================
const auth = {
  // 微信一键登录：传 wx.login 拿到的 code
  // 未绑定微信时后端返回 1034（WX_NOT_BOUND），不再自动建号，需跳绑定页
  wxLogin: (code) => http.post('/auth/wx-login', { code }, { skipAuthRedirect: true, silent: true }),
  // 把微信绑定到已有账号（校验用户名密码后绑定 openid）
  wxBind: (code, username, password) =>
    http.post('/auth/wx-bind', { code, username, password }, { skipAuthRedirect: true, silent: true }),
  // 用微信注册新账号并绑定
  wxRegister: (code, username, password, displayName) =>
    http.post(
      '/auth/wx-register',
      { code, username, password, displayName },
      { skipAuthRedirect: true, silent: true }
    ),
  register: (data) => http.post('/auth/register', data, { skipAuthRedirect: true }),
  login: (username, password) =>
    http.post('/auth/login', { username, password }, { skipAuthRedirect: true }),
  me: () => http.get('/auth/me'),
  // 修改自己的昵称与用户名（用户名全局唯一 + 30 天冷却）
  updateProfile: (data) => http.put('/auth/profile', data),
  changePassword: (oldPassword, newPassword) =>
    http.post('/auth/change-password', { oldPassword, newPassword }),
}

// ====================== 账号安全（已登录态）======================
const account = {
  // 微信绑定状态：{ bound, wxBoundAt, canUnbind }，不含 openid
  wxBinding: () => http.get('/account/wx-binding'),
  // 把当前微信绑到当前账号（需当前密码 + 新取的 wx.login code）
  wxBind: (code, password) =>
    http.post('/account/wx-bind', { code, password }, { silent: true }),
  // 解绑当前账号的微信（需当前密码）
  wxUnbind: (password) => http.post('/account/wx-unbind', { password }, { silent: true }),
}

// ====================== 保管箱 ======================
const vault = {
  // apps
  listApps: () => http.get('/vault/apps'),
  createApp: (data) => http.post('/vault/apps', data),
  updateApp: (id, data) => http.put('/vault/apps/' + id, data),
  deleteApp: (id) => http.del('/vault/apps/' + id),

  // items
  listItems: (params) => http.get('/vault/items', params),
  getItem: (id, reveal) => http.get('/vault/items/' + id, { reveal: reveal ? 'true' : 'false' }),
  revealItem: (id) => http.get('/vault/items/' + id + '/reveal'),
  createItem: (data) => http.post('/vault/items', data),
  updateItem: (id, data) => http.put('/vault/items/' + id, data),
  deleteItem: (id) => http.del('/vault/items/' + id),

  // 自定义密钥
  // 状态：{ enabled, keyValid, createdAt, updatedAt }
  // keyValid 为 true/false 表示本机带来的密钥对不对；null 表示没带密钥
  keyStatus: () => http.get('/vault/key'),
  // 启用（首次）或更换密钥（需带 currentKey）
  // encryptUsernames：是否把已有条目的用户名也一并加密，默认 true
  enableKey: (key, currentKey, encryptUsernames) =>
    http.post('/vault/key', {
      key,
      currentKey: currentKey || undefined,
      encryptUsernames: encryptUsernames === undefined ? true : encryptUsernames,
    }),
  // 停用密钥（需带当前密钥）
  // 密钥放在 X-Vault-Key 请求头里：wx.request 对 DELETE 带 body 的支持不够稳，
  // 后端两种方式都接受（请求体 / 请求头）
  disableKey: (currentKey) =>
    http.del('/vault/key', {
      data: { currentKey },
      header: { 'X-Vault-Key': base64.encode(currentKey || '') },
    }),

  // 粘贴导入
  // silent: 失败原因统一由页面用错误框展示（模型报错信息可能很长，toast 放不下）
  parseTextImport: (text, source, useLlm) =>
    http.post('/vault/import/text', { text, source, useLlm }, { silent: true }),
  commitImport: (items) => http.post('/vault/import/commit', { items }),

  // TOTP 两步验证：返回 { code, secondsRemaining, period }（密钥不下发）
  totpCode: (id) => http.get('/vault/items/' + id + '/totp', null, { silent: true }),
}

// ====================== 车辆 / 油耗 ======================
const vehicle = {
  listVehicles: () => http.get('/vehicles'),
  getVehicle: (id) => http.get('/vehicles/' + id),
  createVehicle: (data) => http.post('/vehicles', data),
  updateVehicle: (id, data) => http.put('/vehicles/' + id, data),
  deleteVehicle: (id) => http.del('/vehicles/' + id),

  listRecords: (vehicleId) => http.get('/vehicles/' + vehicleId + '/fuel-records'),
  createRecord: (vehicleId, data) => http.post('/vehicles/' + vehicleId + '/fuel-records', data),
  updateRecord: (id, data) => http.put('/fuel-records/' + id, data),
  deleteRecord: (id) => http.del('/fuel-records/' + id),
  stats: (vehicleId, from, to) =>
    http.get('/vehicles/' + vehicleId + '/stats', { from, to }),
  importCsv: (vehicleId, filePath, fileName) =>
    http.upload('/vehicles/' + vehicleId + '/fuel-records/import-csv', filePath, 'file', fileName),
}

// ====================== 费用记账 ======================
const expense = {
  listCategories: () => http.get('/expense-categories'),
  createCategory: (data) => http.post('/expense-categories', data),
  updateCategory: (code, data) => http.put('/expense-categories/' + code, data),
  deleteCategory: (code) => http.del('/expense-categories/' + code),

  listExpenses: (vehicleId, categoryCode) =>
    http.get('/vehicles/' + vehicleId + '/expenses', { category: categoryCode }),
  createExpense: (vehicleId, data) => http.post('/vehicles/' + vehicleId + '/expenses', data),
  updateExpense: (id, data) => http.put('/expenses/' + id, data),
  deleteExpense: (id) => http.del('/expenses/' + id),
  stats: (vehicleId, from, to) =>
    http.get('/vehicles/' + vehicleId + '/expense-stats', { from, to }),
}

// ====================== 记账本 ======================
// 与后端 ledger 模块一一对应；数据完全独立于保管箱 / 用车
const ledger = {
  // 账户
  listAccounts: () => http.get('/ledger/accounts'),
  getAccount: (id) => http.get('/ledger/accounts/' + id),
  accountBalance: (id, asOf) => http.get('/ledger/accounts/' + id + '/balance', { asOf }),
  createAccount: (data) => http.post('/ledger/accounts', data),
  updateAccount: (id, data) => http.put('/ledger/accounts/' + id, data),
  deleteAccount: (id) => http.del('/ledger/accounts/' + id),

  // 类别
  listCategories: (kind) => http.get('/ledger/categories', { kind }),
  createCategory: (data) => http.post('/ledger/categories', data),
  updateCategory: (code, data) => http.put('/ledger/categories/' + code, data),
  deleteCategory: (code) => http.del('/ledger/categories/' + code),

  // 流水
  listEntries: (params) => http.get('/ledger/entries', params),
  getEntry: (id) => http.get('/ledger/entries/' + id),
  createEntry: (data) => http.post('/ledger/entries', data),
  updateEntry: (id, data) => http.put('/ledger/entries/' + id, data),
  deleteEntry: (id) => http.del('/ledger/entries/' + id),

  // 统计
  stats: (from, to, accountId) => http.get('/ledger/stats', { from, to, accountId }),

  // 预算
  listBudgets: (month) => http.get('/ledger/budgets', { month }),
  createBudget: (data) => http.post('/ledger/budgets', data),
  updateBudget: (id, data) => http.put('/ledger/budgets/' + id, data),
  deleteBudget: (id) => http.del('/ledger/budgets/' + id),

  // 粘贴一句话解析（LLM 优先，失败退本地关键词规则；错误由页面自己展示）
  quickParse: (text) => http.post('/ledger/quick-parse', { text }, { silent: true }),
  // 识别支付截图：multipart 字段名 image → { ocrText, parsed }（parsed 与 quickParse 同构）
  quickParseImage: (filePath) =>
    http.upload('/ledger/quick-parse-image', filePath, 'image', 'shot.jpg', { silent: true }),
  // AI 问账：{ question } → { question, answer, from, to, totalIncome, totalExpense, balance, count }
  ask: (question) => http.post('/ledger/ask', { question }, { silent: true }),
  // 周报 / 月报：date 为空时后端按今天算（http.get 会跳过空参数）
  report: (period, date) => http.get('/ledger/report', { period, date }, { silent: true }),
}

// ====================== 订阅与会员 ======================
const subscription = {
  // opts 可传 { silent: true }：总览页只要摘要，失败不该弹错
  list: (opts) => http.get('/subscriptions', null, opts || {}),
  create: (data) => http.post('/subscriptions', data),
  update: (id, data) => http.put('/subscriptions/' + id, data),
  // 已续费：后端把下次续费日推到下一期，返回更新后的项
  renew: (id) => http.post('/subscriptions/' + id + '/renew'),
  remove: (id) => http.del('/subscriptions/' + id),
}

// ====================== 证件卡包 ======================
const docs = {
  // opts 可传 { silent: true }：总览页只要摘要，失败不该弹错
  list: (opts) => http.get('/doc-cards', null, opts || {}),
  create: (data) => http.post('/doc-cards', data),
  update: (id, data) => http.put('/doc-cards/' + id, data),
  // 查看明文号码 → { number }；错误由页面自己 toast 展示
  reveal: (id) => http.get('/doc-cards/' + id + '/reveal', null, { silent: true }),
  remove: (id) => http.del('/doc-cards/' + id),
}

// ====================== 待办 / 到期清单 ======================
// board 聚合了 手动待办 + 周期账单 + 车辆保险到期 + 保养计划
const todo = {
  // opts 可传 { silent: true }：如「我的」页只要摘要，失败不该弹错
  board: (opts) => http.get('/todos/board', null, opts || {}),
  list: () => http.get('/todos'),
  create: (data) => http.post('/todos', data),
  update: (id, data) => http.put('/todos/' + id, data),
  complete: (id) => http.post('/todos/' + id + '/complete'),
  remove: (id) => http.del('/todos/' + id),
}

// ====================== 周期账单 ======================
const recurringBill = {
  list: () => http.get('/recurring-bills'),
  create: (data) => http.post('/recurring-bills', data),
  update: (id, data) => http.put('/recurring-bills/' + id, data),
  remove: (id) => http.del('/recurring-bills/' + id),
  confirm: (id) => http.post('/recurring-bills/' + id + '/confirm'),
}

// ====================== 车辆保养计划 ======================
const maintenance = {
  list: () => http.get('/maintenance-plans'),
  create: (data) => http.post('/maintenance-plans', data),
  update: (id, data) => http.put('/maintenance-plans/' + id, data),
  remove: (id) => http.del('/maintenance-plans/' + id),
  done: (id) => http.post('/maintenance-plans/' + id + '/done'),
}

// ====================== 习惯打卡 ======================
// 打卡语义：mode 'ADD' 为增量累加（点一下 +1），mode 'SET' 为设为指定值（幂等）
const habit = {
  // 全部习惯（含今日进度、连续天数、完成率）
  list: (opts) => http.get('/habits', null, opts || {}),
  // 今日习惯（首页卡片用）
  today: (opts) => http.get('/habits/today', null, opts || {}),
  create: (data) => http.post('/habits', data),
  update: (id, data) => http.put('/habits/' + id, data),
  remove: (id) => http.del('/habits/' + id),
  // 打卡：{ mode: 'ADD' | 'SET', delta?, count?, date? }
  checkin: (id, body) => http.post('/habits/' + id + '/checkin', body),
  // 取消某天打卡
  cancel: (id, date) => http.del('/habits/' + id + '/checkin?date=' + date),
  // 某月打卡明细：[{ date: 'yyyy-MM-dd', count }]
  calendar: (id, month) => http.get('/habits/' + id + '/calendar', { month }),
  // 今日汇总：{ todayTotal, todayDone, items }
  summary: (opts) => http.get('/habits/summary', null, opts || {}),
}

// ====================== 扫码解析 ======================
const scan = {
  // 解析二维码内容 → { type, title, parsed, suggestedAction }；错误由页面自己提示
  parse: (content) => http.post('/scan/parse', { content }, { silent: true }),
}

// ====================== 提醒候选（订阅消息）======================
const reminder = {
  // 可推送条目：{ count, hasAvailableQuota, candidates }
  pushCandidates: () => http.get('/reminders/push-candidates', null, { silent: true }),
  subscribe: (templateId) => http.post('/reminders/subscribe', { templateId }),
  consume: (templateId) => http.post('/reminders/consume', { templateId }),
  pushLog: (limit) => http.get('/reminders/push-log', { limit }),
}

// ====================== 用户管理（ADMIN）======================
const user = {
  list: (page, size) => http.get('/users', { page, size }),
  get: (id) => http.get('/users/' + id),
  create: (data) => http.post('/users', data),
  update: (id, data) => http.put('/users/' + id, data),
  remove: (id) => http.del('/users/' + id),
  unlock: (id) => http.post('/users/' + id + '/unlock'),
  // 管理员重置密码（不需要旧密码）
  resetPassword: (id, newPassword) =>
    http.post('/users/' + id + '/reset-password', { newPassword }),
}

// ====================== 用户组（ADMIN）======================
const group = {
  list: () => http.get('/groups'),
  get: (id) => http.get('/groups/' + id),
  create: (data) => http.post('/groups', data),
  update: (id, data) => http.put('/groups/' + id, data),
  remove: (id) => http.del('/groups/' + id),
  addMember: (groupId, userId) => http.post('/groups/' + groupId + '/members', { userId }),
  removeMember: (groupId, userId) => http.del('/groups/' + groupId + '/members/' + userId),
}

module.exports = {
  auth,
  account,
  vault,
  vehicle,
  expense,
  ledger,
  todo,
  recurringBill,
  subscription,
  docs,
  maintenance,
  habit,
  scan,
  reminder,
  user,
  group,
}
