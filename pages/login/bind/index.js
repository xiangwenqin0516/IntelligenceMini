const api = require('../../../utils/api')
const storage = require('../../../utils/storage')
const http = require('../../../utils/request')

/**
 * 微信绑定页。
 *
 * 入口：登录页「微信一键登录」拿到 1034（WX_NOT_BOUND）后跳到这里。
 * 两个 tab：
 *   - bind     已有账号：用户名 + 密码 -> 绑定当前微信号并登录
 *   - register 没有账号：注册一个新账号并绑定当前微信号
 *
 * code 只在提交那一刻重新 wx.login() 获取：code 只能用一次、5 分钟有效，
 * 提前取好再等用户填表会失效。
 */
Page({
  data: {
    tab: 'bind', // bind | register
    submitting: false,
    username: '',
    password: '',
    confirmPassword: '',
    displayName: '',
    error: '',
  },

  onLoad(options) {
    if (options && options.tab === 'register') {
      this.setData({ tab: 'register' })
    }
  },

  onSwitchTab(e) {
    const tab = e.currentTarget.dataset.tab
    if (tab === this.data.tab) return
    this.setData({ tab, error: '' })
  },

  onInput(e) {
    const field = e.currentTarget.dataset.field
    this.setData({ [field]: e.detail.value, error: '' })
  },

  onGoLogin() {
    wx.navigateBack({
      fail: () => wx.reLaunch({ url: '/pages/login/index' }),
    })
  },

  onSubmit() {
    if (this.data.submitting) return

    const tab = this.data.tab
    const username = (this.data.username || '').trim()
    const password = this.data.password || ''

    if (!username) return this.fail('请输入用户名')
    if (!password) return this.fail('请输入密码')

    if (tab === 'register') {
      if (!/^[a-zA-Z0-9_]{3,50}$/.test(username)) {
        return this.fail('用户名需 3-50 位，仅字母数字下划线')
      }
      if (password.length < 8 || password.length > 64) {
        return this.fail('密码需 8-64 位')
      }
      if (password !== (this.data.confirmPassword || '')) {
        return this.fail('两次输入的密码不一致')
      }
    }

    this.setData({ submitting: true, error: '' })

    wx.login({
      success: (res) => {
        if (!res.code) {
          this.fail('未获取到微信登录凭证')
          return
        }
        const req =
          tab === 'register'
            ? api.auth.wxRegister(
                res.code,
                username,
                password,
                (this.data.displayName || '').trim() || undefined
              )
            : api.auth.wxBind(res.code, username, password)

        req
          .then((r) => this.onSuccess(r))
          .catch((e) => this.fail(this.messageOf(e)))
      },
      fail: () => this.fail('微信登录失败'),
    })
  },

  messageOf(e) {
    switch (e && e.code) {
      case 1002:
        return '用户名已被占用，换一个试试'
      case 1003:
        return '用户名或密码错误'
      case 1005:
        return '该账号已被禁用'
      case 1032:
        return '该微信已绑定账号，请直接登录'
      case 1033:
        return '该账号已绑定另一个微信号，请先在小程序「我的 → 账号安全」里解绑'
      case 1034:
        return '该微信尚未绑定账号'
      case 1035:
        return '操作过于频繁，请稍后再试'
      default:
        return (e && e.message) || '操作失败'
    }
  },

  onSuccess(result) {
    storage.setToken(result.token)
    storage.setUser(result.user)
    http.resetAuthRedirect()
    this.setData({ submitting: false })
    wx.showToast({ title: '绑定成功', icon: 'success', duration: 1200 })
    setTimeout(() => {
      wx.switchTab({ url: '/pages/vault/list/index' })
    }, 600)
  },

  fail(msg) {
    this.setData({ submitting: false, error: msg })
    wx.showToast({ title: msg, icon: 'none', duration: 2200 })
  },
})
