const config = require('../config/index')
const storage = require('./storage')
const base64 = require('./base64')

/**
 * 登录失效重定向锁：并发多个请求同时 401 时只跳一次登录页，
 * 重定向期间忽略后续 401；登录成功后调用 resetAuthRedirect() 复位。
 */
var authRedirecting = false

function resetAuthRedirect() {
  authRedirecting = false
}

/**
 * 保管箱自定义密钥的请求头名。
 * 值为密钥 UTF-8 字节的 Base64（HTTP 头只能安全承载 ASCII）。
 */
var VAULT_KEY_HEADER = 'X-Vault-Key'

/**
 * 是否是保管箱接口：只有保管箱接口才允许带上自定义密钥。
 * 避免把密钥发到与保管箱无关的接口上。
 */
function isVaultPath(url) {
  return typeof url === 'string' && url.indexOf('/vault/') !== -1
}

/**
 * 取本次请求要带的保管箱密钥（Base64）。
 * 用户没有启用自定义密钥时返回空字符串（不带头）。
 */
function vaultKeyHeaderValue() {
  var key = storage.getVaultKey()
  if (!key) return ''
  return base64.encode(key)
}

/**
 * 统一处理 401：清除 token + 去重跳登录。
 * 带 skipAuthRedirect 的请求（/auth/* 登录类接口）401 时只 reject，不清 token、不跳转，
 * 避免登录失败把已登录用户的会话静默踢下线。
 */
function handleUnauthorized(options) {
  if (options && options.skipAuthRedirect) return
  storage.clearToken()
  if (authRedirecting) return
  authRedirecting = true
  wx.reLaunch({
    url: '/pages/login/index',
    fail: function () {
      // 跳转失败时复位，避免后续 401 永远不再跳登录
      authRedirecting = false
    },
  })
}

/**
 * wx.request 封装。
 *
 * 与 Web 端 axios 拦截器保持同样的语义：
 *   - 请求自动注入 `Authorization: Bearer <token>`
 *   - 响应体 `{ code, message, data }`，code === 0 才算成功，直接 resolve(data)
 *   - 业务错误 code !== 0：toast 提示 + reject
 *   - HTTP 401：清 token + 跳登录；带 skipAuthRedirect 的登录类请求只 reject，
 *     不清 token、不跳转（避免把已登录用户静默踢下线）
 *   - 其它非 2xx 状态码与非标准响应体（如 HTML/纯文本）一律 reject
 *
 * @param {Object} options
 * @param {string} options.url      相对 API_BASE 的路径，如 '/vault/items'
 * @param {string} [options.method] 默认 GET
 * @param {*}      [options.data]
 * @param {Object} [options.header]
 * @param {boolean}[options.silent]  不弹错误 toast（调用方自己处理）
 * @returns {Promise<*>} resolve 的是响应体里的 data 字段
 */
function request(options) {
  var url = options.url
  if (url.indexOf('http') !== 0) {
    url = config.API_BASE.replace(/\/$/, '') + url
  }

  var header = Object.assign(
    { 'Content-Type': 'application/json', 'X-Client-Source': 'MINI' },
    options.header || {}
  )
  var token = storage.getToken()
  if (token) header.Authorization = 'Bearer ' + token

  // 保管箱自定义密钥：只在保管箱接口上带，且用户已在本机保存密钥时才带。
  // 显式传入的 header 优先（用于「停用密钥」这类需要指定旧密钥的请求）。
  if (isVaultPath(options.url) && !header[VAULT_KEY_HEADER]) {
    var vaultKey = vaultKeyHeaderValue()
    if (vaultKey) header[VAULT_KEY_HEADER] = vaultKey
  }

  return new Promise(function (resolve, reject) {
    wx.request({
      url: url,
      method: options.method || 'GET',
      data: options.data,
      header: header,
      timeout: options.timeout || config.TIMEOUT,
      success: function (res) {
        var body = res.data

        // HTTP 401：token 失效
        if (res.statusCode === 401) {
          handleUnauthorized(options)
          return reject(new Error('登录已失效，请重新登录'))
        }

        if (res.statusCode >= 500) {
          if (!options.silent) {
            wx.showToast({ title: '服务端错误，请稍后再试', icon: 'none' })
          }
          return reject(new Error('服务端错误'))
        }

        // 其它非 2xx（如 404 返回 HTML）不作为数据 resolve 给调用方
        if (res.statusCode < 200 || res.statusCode >= 300) {
          var httpMsg = '请求失败（' + res.statusCode + '）'
          if (!options.silent) {
            wx.showToast({ title: httpMsg, icon: 'none' })
          }
          var httpErr = new Error(httpMsg)
          httpErr.statusCode = res.statusCode
          return reject(httpErr)
        }

        // 统一响应结构 { code, message, data }；非标准响应体（HTML/纯文本等）一律 reject
        if (!body || typeof body !== 'object' || body.code === undefined) {
          return reject(new Error('响应格式错误'))
        }

        if (body.code === 0) {
          return resolve(body.data)
        }
        var msg = body.message || '操作失败'
        if (!options.silent) {
          wx.showToast({ title: msg, icon: 'none', duration: 2200 })
        }
        // 业务码必须带给调用方：例如 wx-login 未绑定要靠 1034 决定跳绑定页，
        // 只靠 message 字符串判断既脆弱又无法国际化。
        var bizErr = new Error(msg)
        bizErr.code = body.code
        bizErr.data = body.data
        return reject(bizErr)
      },
      fail: function (err) {
        var msg = err && err.errMsg ? err.errMsg : '网络错误'
        if (msg.indexOf('timeout') !== -1) msg = '请求超时'
        if (!options.silent) {
          wx.showToast({ title: msg, icon: 'none' })
        }
        reject(new Error(msg))
      },
    })
  })
}

function get(url, params, options) {
  var opts = Object.assign({}, options || {})
  opts.url = url
  opts.method = 'GET'
  if (params) {
    var q = []
    for (var k in params) {
      if (!Object.prototype.hasOwnProperty.call(params, k)) continue
      var v = params[k]
      if (v === undefined || v === null || v === '') continue
      q.push(encodeURIComponent(k) + '=' + encodeURIComponent(v))
    }
    if (q.length) opts.url = url + (url.indexOf('?') === -1 ? '?' : '&') + q.join('&')
  }
  return request(opts)
}

function post(url, data, options) {
  var opts = Object.assign({}, options || {})
  opts.url = url
  opts.method = 'POST'
  opts.data = data === undefined ? {} : data
  return request(opts)
}

function put(url, data, options) {
  var opts = Object.assign({}, options || {})
  opts.url = url
  opts.method = 'PUT'
  opts.data = data === undefined ? {} : data
  return request(opts)
}

/**
 * DELETE 请求。
 * @param {string} url
 * @param {Object} [options] 支持 options.data（请求体）、options.header、options.silent
 */
function del(url, options) {
  var opts = Object.assign({}, options || {})
  opts.url = url
  opts.method = 'DELETE'
  return request(opts)
}

/**
 * 文件上传（multipart/form-data）
 * @param {string} url
 * @param {string} filePath 本地临时文件路径
 * @param {string} name     form 字段名
 * @param {string} fileName 提交时的文件名
 */
function upload(url, filePath, name, fileName, options) {
  var opts = Object.assign({}, options || {})
  var header = { 'X-Client-Source': 'MINI' }
  var token = storage.getToken()
  if (token) header.Authorization = 'Bearer ' + token

  return new Promise(function (resolve, reject) {
    wx.uploadFile({
      url: config.API_BASE.replace(/\/$/, '') + url,
      filePath: filePath,
      name: name || 'file',
      formData: opts.formData || {},
      header: header,
      success: function (res) {
        // HTTP 401：token 失效（401 响应体通常不是 JSON，必须先判断状态码）
        if (res.statusCode === 401) {
          handleUnauthorized(opts)
          return reject(new Error('登录已失效，请重新登录'))
        }
        if (res.statusCode >= 500) {
          if (!opts.silent) {
            wx.showToast({ title: '服务端错误，请稍后再试', icon: 'none' })
          }
          return reject(new Error('服务端错误'))
        }
        var body = res.data
        try {
          body = typeof body === 'string' ? JSON.parse(body) : body
        } catch (e) {
          return reject(new Error('响应解析失败'))
        }
        if (body && body.code === 0) return resolve(body.data)
        var msg = (body && body.message) || '上传失败'
        if (!opts.silent) wx.showToast({ title: msg, icon: 'none' })
        reject(new Error(msg))
      },
      fail: function (err) {
        var msg = err && err.errMsg ? err.errMsg : '上传失败'
        if (!opts.silent) wx.showToast({ title: msg, icon: 'none' })
        reject(new Error(msg))
      },
    })
  })
}

module.exports = { request, get, post, put, del, upload, resetAuthRedirect }
