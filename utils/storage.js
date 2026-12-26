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
 */
function getVaultKey() {
  return wx.getStorageSync(VAULT_KEY) || ''
}

function setVaultKey(key) {
  if (!key) {
    wx.removeStorageSync(VAULT_KEY)
    return
  }
  wx.setStorageSync(VAULT_KEY, key)
}

function clearVaultKey() {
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
