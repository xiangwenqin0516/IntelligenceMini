const api = require('../../../utils/api')
const fmt = require('../../../utils/format')
const clipboard = require('../../../utils/clipboard')

const MASK = '******'

Page({
  data: {
    id: null,
    item: null,
    loading: false,
    // 保管箱密钥带了但不对（服务端 1104）：提示重新输入
    keyWrong: false,

    // 隐私授权弹窗（内联实现，不再依赖自定义组件）
    privacyVisible: false,

    // TOTP 两步验证码（密钥在服务端，只下发验证码）
    totp: null,
    totpSeconds: 0,
    totpPercent: 0,
  },

  onLoad(options) {
    const id = Number(options.id)
    this.setData({ id })
    // 把自己注册成隐私授权弹窗的承载者，供 app.js 的 onNeedPrivacyAuthorization 调用
    const app = getApp()
    if (!app.globalData) app.globalData = {}
    if (!app.globalData.privacyDialogs) app.globalData.privacyDialogs = []
    app.globalData.privacyDialogs.push(this)
    this.load()
  },

  onUnload() {
    this.stopTotp()
    const app = getApp()
    if (app.globalData && app.globalData.privacyDialogs) {
      app.globalData.privacyDialogs = app.globalData.privacyDialogs.filter((d) => d !== this)
    }
  },

  onHide() {
    this.stopTotp()
  },

  onShow() {
    // 从编辑页返回时可能刚配置/清除了 TOTP：静默重新拉一次（含 hasTotp）
    if (this.data.id && this.data.item) this.load(true)
  },

  noop() {},

  /** 由 app.js 的 onNeedPrivacyAuthorization 回调调用 */
  show(resolve) {
    this._privacyResolve = resolve
    this.setData({ privacyVisible: true })
  },

  onPrivacyAgree() {
    if (this._privacyResolve) {
      this._privacyResolve({ buttonId: 'agree-btn', event: 'agree' })
    }
    this._privacyResolve = null
    this.setData({ privacyVisible: false })
  },

  onPrivacyDisagree() {
    if (this._privacyResolve) {
      this._privacyResolve({ event: 'disagree' })
    }
    this._privacyResolve = null
    this.setData({ privacyVisible: false })
  },

  onOpenContract() {
    wx.openPrivacyContract({
      fail: function () {
        wx.showToast({ title: '暂时无法打开隐私协议', icon: 'none' })
      },
    })
  },

  load(silent) {
    if (!silent) this.setData({ loading: true })
    Promise.all([api.vault.getItem(this.data.id, false), api.vault.listApps()])
      .then((res) => {
        const it = res[0]
        const apps = res[1] || []
        let icon = '📦'
        apps.forEach((a) => {
          if (a.id === it.appId) icon = a.icon || '📦'
        })
        const masked = it.password === MASK
        this.setData({
          loading: false,
          item: {
            id: it.id,
            appId: it.appId,
            appName: it.appName,
            icon,
            username: it.username,
            // 用户名加密着但本次请求没带对密钥 → 解不出来
            locked: !!it.locked,
            usernameEncrypted: !!it.usernameEncrypted,
            plainPassword: masked ? '' : it.password,
            revealed: !masked,
            url: it.url || '',
            notes: it.notes || '',
            hasTotp: !!it.hasTotp,
            createdText: fmt.formatDateTime(it.createdAt),
            updatedText: fmt.formatDateTime(it.updatedAt),
          },
        })
        this.refreshTotp()
      })
      .catch((err) => {
        const wrongKey = !!(err && err.code === 1104)
        this.setData({ loading: false, keyWrong: wrongKey })
      })
  },

  // ---------- TOTP 两步验证码 ----------
  refreshTotp() {
    this.stopTotp()
    const item = this.data.item
    if (!item || !item.hasTotp) {
      this.setData({ totp: null, totpSeconds: 0, totpPercent: 0 })
      return
    }
    this.fetchTotp()
    this._totpTimer = setInterval(() => this.tickTotp(), 1000)
  },

  tickTotp() {
    const left = (this.data.totpSeconds || 0) - 1
    if (left <= 0) {
      this.setData({ totpSeconds: 0, totpPercent: 0 })
      this.fetchTotp()
      return
    }
    const period = (this.data.totp && this.data.totp.period) || 30
    this.setData({
      totpSeconds: left,
      totpPercent: Math.round((left / period) * 100),
    })
  },

  fetchTotp() {
    api.vault
      .totpCode(this.data.id)
      .then((r) => {
        const period = Number((r && r.period) || 30)
        const secs = Number((r && r.secondsRemaining) || 0)
        this.setData({
          totp: { code: (r && r.code) || '', period: period },
          totpSeconds: secs,
          totpPercent: Math.max(0, Math.min(100, Math.round((secs / period) * 100))),
        })
      })
      .catch(() => {
        this.stopTotp()
        this.setData({ totp: null, totpSeconds: 0, totpPercent: 0 })
      })
  },

  onRefreshTotp() {
    this.refreshTotp()
  },

  stopTotp() {
    if (this._totpTimer) {
      clearInterval(this._totpTimer)
      this._totpTimer = null
    }
  },

  onToggleReveal() {
    const item = this.data.item
    if (!item) return
    if (item.revealed) {
      this.setData({ 'item.revealed': false, 'item.plainPassword': '' })
      return
    }
    api.vault
      .revealItem(this.data.id)
      .then((r) => this.setData({ 'item.revealed': true, 'item.plainPassword': r.password }))
      .catch(() => {})
  },

  onCopy(e) {
    clipboard.copyWithAutoClear(e.currentTarget.dataset.text, '内容')
  },

  onCopyPassword() {
    const item = this.data.item
    if (!item) return
    if (item.revealed && item.plainPassword) {
      // 明文已在本地，直接同步复制（iOS 要求在用户点击的同步上下文里写剪贴板）
      clipboard.copyWithAutoClear(item.plainPassword, '密码')
      return
    }
    // 还没显示明文：先取回来并显示，让用户再点一次「复制」
    // （不能在网络请求回调里直接复制 —— iOS 会静默失败）
    api.vault
      .revealItem(this.data.id)
      .then((r) => {
        this.setData({ 'item.revealed': true, 'item.plainPassword': r.password })
        wx.showToast({ title: '已显示密码，请再点一次「复制」', icon: 'none', duration: 2000 })
      })
      .catch(() => wx.showToast({ title: '获取明文失败', icon: 'none' }))
  },

  onEdit() {
    wx.navigateTo({ url: '/pages/vault/edit/index?id=' + this.data.id })
  },

  onGoKeySettings() {
    wx.navigateTo({ url: '/pages/vault/key/index' })
  },

  onDelete() {
    wx.showModal({
      title: '确认删除',
      content: '此操作不可撤销。',
      confirmText: '删除',
      confirmColor: '#cf1322',
      success: (res) => {
        if (!res.confirm) return
        api.vault
          .deleteItem(this.data.id)
          .then(() => {
            wx.showToast({ title: '已删除', icon: 'success' })
            setTimeout(() => wx.navigateBack(), 600)
          })
          .catch(() => {})
      },
    })
  },
})
