const api = require('../../utils/api')
const storage = require('../../utils/storage')
const http = require('../../utils/request')

Page({
  data: {
    mode: 'wx',
    submitting: false,
    username: '',
    password: '',
    bindWechat: false,
    error: '',
  },

  onShow() {
    if (storage.getToken()) {
      wx.switchTab({ url: '/pages/vault/list/index' })
    }
  },

  onToggleMode() {
    this.setData({ mode: this.data.mode === 'wx' ? 'pwd' : 'wx' })
  },

  onUsernameInput(e) {
    this.setData({ username: e.detail.value, error: '' })
  },

  onPasswordInput(e) {
    this.setData({ password: e.detail.value, error: '' })
  },

  onBindChange(e) {
    this.setData({ bindWechat: e.detail.value.indexOf('bind') !== -1 })
  },

  /** 微信一键登录：wx.login -> 后端 code2session -> JWT */
  onWxLogin() {
    if (this.data.submitting) return
    this.setData({ submitting: true, error: '' })

    wx.login({
      success: (res) => {
        if (!res.code) {
          this.onFail('未获取到微信登录凭证')
          return
        }
        api.auth
          .wxLogin(res.code)
          .then((r) => this.onSuccess(r))
          .catch((e) => {
            // 1034 = 该微信还没绑定任何账号（旧后端才会返回）：引导去绑定 / 注册；
            // 新后端已支持微信登录自动注册，正常走 then 分支
            if (e && e.code === 1034) {
              this.setData({ submitting: false, error: '' })
              wx.navigateTo({ url: '/pages/login/bind/index' })
              return
            }
            this.onFail(e.message || '微信登录失败')
          })
      },
      fail: () => this.onFail('微信登录失败'),
    })
  },

  /** 账号密码登录 */
  onPasswordLogin() {
    if (this.data.submitting) return
    const username = (this.data.username || '').trim()
    const password = this.data.password || ''

    if (!username) return this.onFail('请输入用户名')
    if (!password) return this.onFail('请输入密码')

    this.setData({ submitting: true, error: '' })

    if (this.data.bindWechat) {
      // 走绑定接口：校验账号密码 + 绑定 openid，一步完成登录
      wx.login({
        success: (res) => {
          if (!res.code) {
            this.onFail('未获取到微信登录凭证')
            return
          }
          api.auth
            .wxBind(res.code, username, password)
            .then((r) => this.onSuccess(r))
            .catch((e) => this.onFail(e.message || '登录失败'))
        },
        fail: () => this.onFail('微信登录失败'),
      })
      return
    }

    api.auth
      .login(username, password)
      .then((r) => this.onSuccess(r))
      .catch((e) => this.onFail(e.message || '登录失败'))
  },

  onGoRegister() {
    wx.navigateTo({ url: '/pages/register/index' })
  },

  onSuccess(result) {
    storage.setToken(result.token)
    storage.setUser(result.user)
    http.resetAuthRedirect()
    this.setData({ submitting: false })
    wx.showToast({ title: '登录成功', icon: 'success', duration: 1200 })
    setTimeout(() => {
      wx.switchTab({ url: '/pages/vault/list/index' })
    }, 600)
  },

  onFail(msg) {
    this.setData({ submitting: false, error: msg })
    wx.showToast({ title: msg, icon: 'none' })
  },
})
