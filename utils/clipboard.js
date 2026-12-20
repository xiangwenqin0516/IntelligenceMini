const config = require('../config/index')

/**
 * 剪贴板工具
 *
 * 【平台限制 1】微信小程序没有官方「清空剪贴板」接口，也没有后台静默读取能力。
 *   这里用「延时写入一个无害值」的方式覆盖剪贴板，失败也不影响主流程。
 *
 * 【平台限制 2】wx.setClipboardData 是**隐私接口**。若小程序后台
 *   《用户隐私保护指引》没有声明「剪贴板」，真机会直接失败：
 *     setClipboardData:fail api scope is not declared in the privacy agreement (errno 112)
 *   所以这里要识别这个错误，触发 wx.requirePrivacyAuthorize 引导用户授权后重试。
 *   授权弹窗由 app.js 的 wx.onNeedPrivacyAuthorization + components/privacy-dialog 承载。
 *
 * 【平台限制 3】iOS 要求剪贴板写入必须在**用户点击的同步上下文**里完成。
 *   「先发网络请求拿到明文、再自动复制」在 iOS 上会静默失败。
 *   所以调用方要保证：明文已在本地缓存好，复制动作本身不依赖网络。
 */

/** 待执行的剪贴板自动覆盖定时器句柄；新的复制会先取消旧的定时器 */
var autoClearTimer = null

/** 取消尚未执行的自动覆盖，避免旧定时器清掉新复制的内容 */
function cancelAutoClear() {
  if (autoClearTimer) {
    clearTimeout(autoClearTimer)
    autoClearTimer = null
  }
}

/** 判断是不是隐私授权相关的错误 */
function isPrivacyError(err) {
  if (!err) return false
  var msg = err.errMsg || err.message || ''
  return msg.indexOf('privacy') !== -1 || err.errno === 112
}

function setClipboard(text) {
  return new Promise(function (resolve, reject) {
    wx.setClipboardData({
      data: text,
      success: resolve,
      fail: reject,
    })
  })
}

/**
 * 纯复制。
 *
 * 返回 { ok: true } 表示复制成功；
 * 返回 { ok: false, needRetry: true } 表示「隐私授权已通过，请用户再点一次复制」。
 *
 * 为什么要「再点一次」：iOS 要求写剪贴板必须发生在用户点击的同步上下文里。
 * 隐私授权弹窗会打断手势链，即使授权回调里立刻重试，iOS 也可能静默失败。
 * 所以这里不自动重试，而是提示用户再点一次 —— 那时明文已在本地缓存，
 * 复制动作不依赖网络，手势链也是干净的。
 */
function copy(text) {
  var value = text === undefined || text === null ? '' : String(text)
  return setClipboard(value).then(
    function () {
      // 这是最新一次复制：取消此前待执行的自动覆盖
      cancelAutoClear()
      return { ok: true }
    },
    function (err) {
      if (!isPrivacyError(err)) throw err
      return requestPrivacy().then(function () {
        return { ok: false, needRetry: true }
      })
    }
  )
}

/** 触发隐私授权流程（app.js 里的自定义弹窗，或微信官方弹窗兜底） */
function requestPrivacy() {
  return new Promise(function (resolve, reject) {
    if (!wx.requirePrivacyAuthorize) {
      reject(new Error('当前基础库不支持隐私授权，无法复制'))
      return
    }
    wx.requirePrivacyAuthorize({
      success: resolve,
      fail: function () {
        reject(new Error('需要同意隐私协议后才能复制'))
      },
    })
  })
}

/**
 * 复制并尝试在 TTL 之后覆盖剪贴板。
 * @param {string} text
 * @param {string} label 用于 toast 文案，如 '密码'
 */
function copyWithAutoClear(text, label) {
  return copy(text)
    .then(function (res) {
      if (res && res.needRetry) {
        wx.showToast({ title: '已授权，请再点一次「复制」', icon: 'none', duration: 2000 })
        return false
      }

      var ttl = config.CLIPBOARD_TTL
      // 记录句柄：下一次复制会先清掉旧定时器，避免它提前清掉新复制的内容
      cancelAutoClear()
      autoClearTimer = setTimeout(function () {
        autoClearTimer = null
        // 尽力而为：写入空串；某些平台不接受空串，再退一步写入一个空格
        wx.setClipboardData({
          data: '',
          fail: function () {
            wx.setClipboardData({ data: ' ', fail: function () {} })
          },
        })
      }, ttl)

      wx.showToast({
        title: (label || '内容') + '已复制，' + Math.round(ttl / 1000) + ' 秒后剪贴板会被覆盖',
        icon: 'none',
        duration: 2200,
      })
      return true
    })
    .catch(function (err) {
      wx.showToast({ title: err.message || '复制失败', icon: 'none' })
      return false
    })
}

module.exports = { copy, copyWithAutoClear, isPrivacyError }
