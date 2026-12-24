const api = require('../../../utils/api')
const passwordUtil = require('../../../utils/password')

Page({
  data: {
    id: null,
    isEdit: false,
    apps: [],
    appIndex: 0,
    username: '',
    password: '',
    passwordVisible: false,
    pwdLengths: [12, 16, 20, 24],
    pwdLen: 16,
    url: '',
    notes: '',
    // TOTP 两步验证
    totpSecret: '',
    hasTotp: false,
    submitting: false,
  },

  onLoad(options) {
    const id = options.id ? Number(options.id) : null
    this.setData({ id, isEdit: !!id })
    if (id) {
      this.loadItem(id)
    } else {
      this.loadApps()
    }
  },

  onShow() {
    // 从「应用管理」返回时刷新应用列表（可能新增了应用）。
    // 编辑态首次进入由 loadItem -> loadApps(it.appId) 负责；这里只在已有列表时刷新，
    // 避免不带 keepAppId 的并发请求乱序把 appIndex 重置为 0。
    if (this.data.apps.length) {
      this.loadApps()
    }
  },

  /** 拉取应用列表；keepAppId 用于保持当前选中的应用 */
  loadApps(keepAppId) {
    return api.vault
      .listApps()
      .then((apps) => {
        const list = (apps || []).map((a) => ({
          id: a.id,
          label: (a.icon || '📦') + '  ' + a.name,
        }))
        const target = keepAppId || (this.data.apps[this.data.appIndex] || {}).id
        let idx = 0
        list.forEach((a, i) => {
          if (a.id === target) idx = i
        })
        this.setData({ apps: list, appIndex: idx })
      })
      .catch(() => {})
  },

  loadItem(id) {
    api.vault
      .getItem(id, false)
      .then((it) => {
        this.setData({
          username: it.username,
          url: it.url || '',
          notes: it.notes || '',
          hasTotp: !!it.hasTotp,
        })
        this.loadApps(it.appId)
      })
      .catch(() => {})
  },

  onInput(e) {
    const field = e.currentTarget.dataset.field
    this.setData({ [field]: e.detail.value })
  },

  onTogglePwdVisible() {
    this.setData({ passwordVisible: !this.data.passwordVisible })
  },

  // ---------- 生成强密码 ----------
  onPickPwdLen(e) {
    this.setData({ pwdLen: Number(e.currentTarget.dataset.len) })
  },

  onGeneratePassword() {
    const pwd = passwordUtil.generate(this.data.pwdLen)
    this.setData({ password: pwd, passwordVisible: true })
    wx.showToast({ title: '已生成 ' + pwd.length + ' 位强密码', icon: 'none' })
  },

  // ---------- 清除两步验证 ----------
  onClearTotp() {
    if (!this.data.isEdit || !this.data.hasTotp) return
    wx.showModal({
      title: '清除两步验证？',
      content: '清除后该条目不再显示验证码，稍后可用编辑保存重新配置',
      confirmText: '清除',
      confirmColor: '#cf1322',
      success: (res) => {
        if (!res.confirm) return
        const apps = this.data.apps
        if (!apps.length) return
        const payload = {
          appId: apps[this.data.appIndex].id,
          username: (this.data.username || '').trim(),
          url: (this.data.url || '').trim(),
          notes: (this.data.notes || '').trim(),
          totpSecret: '',
        }
        api.vault
          .updateItem(this.data.id, payload)
          .then(() => {
            this.setData({ hasTotp: false, totpSecret: '' })
            wx.showToast({ title: '已清除', icon: 'success' })
          })
          .catch(() => {})
      },
    })
  },

  onAppChange(e) {
    this.setData({ appIndex: Number(e.detail.value) })
  },

  onGoApps() {
    wx.navigateTo({ url: '/pages/vault/apps/index' })
  },

  onSubmit() {
    if (this.data.submitting) return
    const apps = this.data.apps
    if (!apps.length) return wx.showToast({ title: '请先创建应用', icon: 'none' })

    const appId = apps[this.data.appIndex].id
    const username = (this.data.username || '').trim()
    if (!username) return wx.showToast({ title: '请输入用户名', icon: 'none' })

    const payload = {
      appId,
      username,
      url: (this.data.url || '').trim(),
      notes: (this.data.notes || '').trim(),
    }

    const password = this.data.password || ''
    if (!this.data.isEdit) {
      if (!password) return wx.showToast({ title: '请输入密码', icon: 'none' })
      payload.password = password
    } else if (password) {
      // 只有填了新密码才更新密码（后端 password 允许为空表示不改）
      payload.password = password
    }

    // TOTP 密钥：只有填了内容才提交（留空 = 不改，后端 null 表示不动）
    const totp = (this.data.totpSecret || '').trim()
    if (totp) payload.totpSecret = totp

    this.setData({ submitting: true })
    const req = this.data.isEdit
      ? api.vault.updateItem(this.data.id, payload)
      : api.vault.createItem(payload)

    req
      .then(() => {
        this.setData({ submitting: false })
        wx.showToast({ title: this.data.isEdit ? '已保存' : '已创建', icon: 'success' })
        setTimeout(() => {
          // 页面栈仅此一页（分享/扫码直达）时 navigateBack 会失败，回退到保管箱列表
          wx.navigateBack({
            fail: () => wx.switchTab({ url: '/pages/vault/list/index' }),
          })
        }, 600)
      })
      .catch(() => this.setData({ submitting: false }))
  },
})
