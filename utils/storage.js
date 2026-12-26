/**
 * 本地存储封装（替代 Web 端的 localStorage）
 */

const TOKEN_KEY = 'intelligence_token'
const USER_KEY = 'intelligence_user'
const FLAG_PREFIX = 'intelligence_flag_'
// 保管箱自定义密钥：只存在用户自己的设备上，服务端不保存
const VAULT_KEY = 'intelligence_vault_key'

function getToken() {
  return wx.getStorageSync(TOKEN_KEY) || ''
}

function setToken(token) {
  wx.setStorageSync(TOKEN_KEY, token)
}

function clearToken() {
  wx.removeStorageSync(TOKEN_KEY)
  wx.removeStorageSync(USER_KEY)
}

function getUser() {
  return wx.getStorageSync(USER_KEY) || null
}

function setUser(user) {
  wx.setStorageSync(USER_KEY, user)
  try {
    const app = getApp()
    if (app && app.globalData) app.globalData.user = user
  } catch (e) {
    // getApp 在某些时机不可用，忽略
  }
}

/** 读取一个布尔/普通开关；未设置时返回默认值 */
function getFlag(key, fallback) {
  const v = wx.getStorageSync(FLAG_PREFIX + key)
  if (v === '' || v === undefined || v === null) return fallback
  return v
}

function setFlag(key, value) {
  wx.setStorageSync(FLAG_PREFIX + key, value)
}

/**
 * 保管箱自定义密钥（明文，只存在本机）。
 *
 * 服务端只保存盐与校验密文，密钥本身永远不落库、不上云。
 * 每次保管箱请求把它放进 X-Vault-Key 请求头（Base64 编码的 UTF-8 字节）。
 *
 * 按账号分槽存放（键名带 user id）：同一台设备登录不同账号时，
 * A 的密钥不会被带到 B 的请求上去（否则会被服务端判成"密钥不正确"）。
 * 用 user id 而不是用户名做槽位，是因为用户可以改自己的用户名。
 */
function currentUserId() {
  const u = getUser()
  return (u && u.id) || ''
}

/** 某个账号的保管箱密钥在本机的存储键 */
function vaultKeySlot(userId) {
  return VAULT_KEY + '_' + userId
}

function getVaultKey() {
  const uid = currentUserId()
  if (!uid) return ''
  // 兼容旧版本：以前是全局一把密钥，迁移到当前账号的槽位
  const legacy = wx.getStorageSync(VAULT_KEY)
  if (legacy && typeof legacy === 'string') {
    wx.setStorageSync(vaultKeySlot(uid), legacy)
    wx.removeStorageSync(VAULT_KEY)
    return legacy
  }
  return wx.getStorageSync(vaultKeySlot(uid)) || ''
}

function setVaultKey(key) {
  const uid = currentUserId()
  if (!key || !uid) {
    if (uid) wx.removeStorageSync(vaultKeySlot(uid))
    return
  }
  wx.setStorageSync(vaultKeySlot(uid), key)
}

function clearVaultKey() {
  const uid = currentUserId()
  if (uid) wx.removeStorageSync(vaultKeySlot(uid))
  // 顺手清掉旧版本的全局键
  wx.removeStorageSync(VAULT_KEY)
}

module.exports = {
  TOKEN_KEY,
  USER_KEY,
  VAULT_KEY,
  getToken,
  setToken,
  clearToken,
  getUser,
  setUser,
  getFlag,
  setFlag,
  getVaultKey,
  setVaultKey,
  clearVaultKey,
}
