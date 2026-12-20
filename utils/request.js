const config = require('../config/index')
const storage = require('./storage')

/**
 * wx.request 封装。
 *
 * 与 Web 端 axios 拦截器保持同样的语义：
 *   - 请求自动注入 `Authorization: Bearer <token>`
 *   - 响应体 `{ code, message, data }`，code === 0 才算成功，直接 resolve(data)
 *   - 业务错误 code !== 0：toast 提示 + reject
 *   - HTTP 401：清 token + 跳登录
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

  var header = Object.assign({ 'Content-Type': 'application/json' }, options.header || {})
  var token = storage.getToken()
  if (token) header.Authorization = 'Bearer ' + token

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
          storage.clearToken()
          if (!options.skipAuthRedirect) {
            wx.reLaunch({ url: '/pages/login/index' })
          }
          return reject(new Error('登录已失效，请重新登录'))
        }

        if (res.statusCode >= 500) {
          if (!options.silent) {
            wx.showToast({ title: '服务端错误，请稍后再试', icon: 'none' })
          }
          return reject(new Error('服务端错误'))
        }

        // 统一响应结构 { code, message, data }
        if (body && typeof body === 'object' && body.code !== undefined) {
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
        }

        resolve(body)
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
  var header = {}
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

module.exports = { request, get, post, put, del, upload }
