const api = require('../../../utils/api')
const fmt = require('../../../utils/format')
const clipboard = require('../../../utils/clipboard')

const MASK = '******'

Page({
  data: {
    items: [],
    apps: [],
    keyword: '',
    appId: 'all',
    showAll: false,
    loading: false,
    // 保管箱密钥带了但不对（服务端返回 1104）：提示用户重新输入密钥
    keyWrong: false,

    // 隐私授权弹窗（内联实现，不再依赖自定义组件）
    privacyVisible: false,
  },

  onLoad() {
    // 把自己注册成隐私授权弹窗的承载者，供 app.js 的 onNeedPrivacyAuthorization 调用
    const app = getApp()
    if (!app.globalData) app.globalData = {}
    if (!app.globalData.privacyDialogs) app.globalData.privacyDialogs = []
    app.globalData.privacyDialogs.push(this)
  },

  onUnload() {
    const app = getApp()
    if (app.globalData && app.globalData.privacyDialogs) {
      app.globalData.privacyDialogs = app.globalData.privacyDialogs.filter((d) => d !== this)
    }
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

  onShow() {
    this.load()
  },

  load() {
    this.setData({ loading: true })
    const params = { reveal: this.data.showAll }
    if (this.data.appId !== 'all') params.appId = this.data.appId
    if (this.data.keyword) params.keyword = this.data.keyword

    Promise.all([api.vault.listItems(params), api.vault.listApps()])
      .then((res) => {
        const apps = res[1] || []
        const iconMap = {}
        apps.forEach((a) => {
          iconMap[a.id] = a.icon || '📦'
        })

        const items = (res[0] || []).map((it) => {
          const masked = it.password === MASK
          return {
            id: it.id,
            appId: it.appId,
            appName: it.appName,
            icon: iconMap[it.appId] || '📦',
            username: it.username,
            // 用户名被加密且本次请求没带对密钥 → 解不出来
            locked: !!it.locked,
            password: it.password,
            plainPassword: masked ? '' : it.password,
            revealed: !masked,
            url: it.url || '',
            notes: it.notes || '',
            hasTotp: !!it.hasTotp,
            updatedText: fmt.formatDateTime(it.updatedAt),
          }
        })

        this.setData({ items, apps, loading: false, keyWrong: false })
      })
      .catch((err) => {
        // 1104 = 本机保存的保管箱密钥不对：列表拿不到内容，明确提示用户重新输入
        const wrongKey = err && err.code === 1104
        this.setData({ loading: false, keyWrong: wrongKey })
      })
  },

  // ---------- 筛选 / 搜索 ----------
  onFilterApp(e) {
    const raw = e.currentTarget.dataset.appid
    const appId = raw === 'all' ? 'all' : Number(raw)
    this.setData({ appId }, () => this.load())
  },

  onKeywordInput(e) {
    this.setData({ keyword: e.detail.value })
  },

  onSearch() {
    this.load()
  },

  onToggleShowAll(e) {
    const showAll = e.detail.value
    this.setData({ showAll }, () => this.load())
  },

  // ---------- 明文 / 复制 ----------
  onToggleReveal(e) {
    const id = Number(e.currentTarget.dataset.id)
    const item = this.data.items.find((i) => i.id === id)
    if (!item) return

    if (item.revealed) {
      this.patchItem(id, { revealed: false, plainPassword: '' })
      return
    }

    api.vault
      .revealItem(id)
      .then((r) => this.patchItem(id, { revealed: true, plainPassword: r.password }))
      .catch(() => {})
  },

  patchItem(id, patch) {
    const items = this.data.items.map((i) => (i.id === id ? Object.assign({}, i, patch) : i))
    this.setData({ items })
  },

  onCopyUsername(e) {
    const text = e.currentTarget.dataset.text
    if (!text) return
    clipboard.copyWithAutoClear(text, '用户名')
  },

  onCopyText(e) {
    clipboard.copyWithAutoClear(e.currentTarget.dataset.text, '内容')
  },

  onCopyPassword(e) {
    const id = Number(e.currentTarget.dataset.id)
    const item = this.data.items.find((i) => i.id === id)
    if (!item) return

    if (item.revealed && item.plainPassword) {
      // 明文已在本地，直接同步复制（iOS 要求在用户点击的同步上下文里写剪贴板）
      clipboard.copyWithAutoClear(item.plainPassword, '密码')
      return
    }

    // 还没显示明文：先取回来并显示，让用户再点一次「复制」
    // （不能在网络请求回调里直接复制 —— iOS 会静默失败）
    api.vault
      .revealItem(id)
      .then((r) => {
        this.patchItem(id, { revealed: true, plainPassword: r.password })
        wx.showToast({ title: '已显示密码，请再点一次「复制」', icon: 'none', duration: 2000 })
      })
      .catch(() => wx.showToast({ title: '获取明文失败', icon: 'none' }))
  },

  // ---------- 增删改 ----------
  onGoCreate() {
    wx.navigateTo({ url: '/pages/vault/edit/index' })
  },

  onGoImport() {
    wx.navigateTo({ url: '/pages/vault/import/index' })
  },

  onGoKeySettings() {
    wx.navigateTo({ url: '/pages/vault/key/index' })
  },

  onEdit(e) {
    wx.navigateTo({ url: '/pages/vault/detail/index?id=' + e.currentTarget.dataset.id })
  },

  onDelete(e) {
    const id = Number(e.currentTarget.dataset.id)
    const item = this.data.items.find((i) => i.id === id)
    if (!item) return

    wx.showModal({
      title: '确认删除',
      content: '确定删除「' + item.appName + ' / ' + item.username + '」吗？此操作不可撤销。',
      confirmText: '删除',
      confirmColor: '#cf1322',
      success: (res) => {
        if (!res.confirm) return
        api.vault
          .deleteItem(id)
          .then(() => {
            wx.showToast({ title: '已删除', icon: 'success' })
            this.load()
          })
          .catch(() => {})
      },
    })
  },
})
