const api = require('../../utils/api')
const storage = require('../../utils/storage')
const http = require('../../utils/request')

Page({
  data: {
    submitting: false,
    username: '',
    password: '',
    email: '',
    displayName: '',
  },

  onInput(e) {
    const field = e.currentTarget.dataset.field
    this.setData({ [field]: e.detail.value })
  },

  onSubmit() {
    if (this.data.submitting) return
    const username = (this.data.username || '').trim()
    const password = this.data.password || ''

    if (!username) return wx.showToast({ title: '请输入用户名', icon: 'none' })
    if (!/^[a-zA-Z0-9_]{3,50}$/.test(username)) {
      return wx.showToast({ title: '用户名需 3-50 位，仅字母数字下划线', icon: 'none' })
    }
    if (!password) return wx.showToast({ title: '请输入密码', icon: 'none' })
    if (password.length < 8 || password.length > 64) {
      return wx.showToast({ title: '密码需 8-64 位', icon: 'none' })
    }

    const payload = {
      username,
      password,
      email: (this.data.email || '').trim() || undefined,
      displayName: (this.data.displayName || '').trim() || undefined,
    }

    this.setData({ submitting: true })
    api.auth
      .register(payload)
      .then((r) => {
        storage.setToken(r.token)
        storage.setUser(r.user)
        http.resetAuthRedirect()
        wx.showToast({ title: '注册成功', icon: 'success', duration: 1200 })
        setTimeout(() => wx.switchTab({ url: '/pages/vault/list/index' }), 600)
      })
      .catch((e) => {
        this.setData({ submitting: false })
        wx.showToast({ title: e.message || '注册失败', icon: 'none' })
      })
  },
})
