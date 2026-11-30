const http = require('./request')

/**
 * 后端接口封装。
 * 路径与 Intelligence（Spring Boot）保持一一对应，
 * 响应体统一为 { code, message, data }，request 层已解包成 data。
 */

// ====================== 认证 ======================
const auth = {
  // 微信一键登录：传 wx.login 拿到的 code
  wxLogin: (code) => http.post('/auth/wx-login', { code }, { skipAuthRedirect: true }),
  // 把微信绑定到已有账号（校验用户名密码后绑定 openid）
  wxBind: (code, username, password) =>
    http.post('/auth/wx-bind', { code, username, password }, { skipAuthRedirect: true }),
  register: (data) => http.post('/auth/register', data, { skipAuthRedirect: true }),
  login: (username, password) =>
    http.post('/auth/login', { username, password }, { skipAuthRedirect: true }),
  me: () => http.get('/auth/me'),
  changePassword: (oldPassword, newPassword) =>
    http.post('/auth/change-password', { oldPassword, newPassword }),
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

  // 粘贴导入
  parseTextImport: (text, source) => http.post('/vault/import/text', { text, source }),
  commitImport: (items) => http.post('/vault/import/commit', { items }),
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

// ====================== 用户管理（ADMIN）======================
const user = {
  list: (page, size) => http.get('/users', { page, size }),
  get: (id) => http.get('/users/' + id),
  create: (data) => http.post('/users', data),
  update: (id, data) => http.put('/users/' + id, data),
  remove: (id) => http.del('/users/' + id),
  unlock: (id) => http.post('/users/' + id + '/unlock'),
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

module.exports = { auth, vault, vehicle, expense, user, group }
