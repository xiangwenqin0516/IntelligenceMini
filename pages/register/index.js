const api = require('../../utils/api')
const storage = require('../../utils/storage')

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
    if (!password) return wx.showToast({ title: '请输入密码', icon: 'none' })
    if (password.length < 6) return wx.showToast({ title: '密码至少 6 位', icon: 'none' })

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
        wx.showToast({ title: '注册成功', icon: 'success', duration: 1200 })
        setTimeout(() => wx.switchTab({ url: '/pages/vault/list/index' }), 600)
      })
      .catch((e) => {
        this.setData({ submitting: false })
        wx.showToast({ title: e.message || '注册失败', icon: 'none' })
      })
  },
})
