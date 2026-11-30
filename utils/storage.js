/**
 * 本地存储封装（替代 Web 端的 localStorage）
 */

const TOKEN_KEY = 'intelligence_token'
const USER_KEY = 'intelligence_user'
const FLAG_PREFIX = 'intelligence_flag_'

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

module.exports = {
  TOKEN_KEY,
  USER_KEY,
  getToken,
  setToken,
  clearToken,
  getUser,
  setUser,
  getFlag,
  setFlag,
}
