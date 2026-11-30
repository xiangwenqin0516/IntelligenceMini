const api = require('../../utils/api')
const fmt = require('../../utils/format')
const clipboard = require('../../utils/clipboard')

const MASK = '******'

Page({
  data: {
    id: null,
    item: null,
    loading: false,
  },

  onLoad(options) {
    const id = Number(options.id)
    this.setData({ id })
    this.load()
  },

  load() {
    this.setData({ loading: true })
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
            plainPassword: masked ? '' : it.password,
            revealed: !masked,
            url: it.url || '',
            notes: it.notes || '',
            createdText: fmt.formatDateTime(it.createdAt),
            updatedText: fmt.formatDateTime(it.updatedAt),
          },
        })
      })
      .catch(() => this.setData({ loading: false }))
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
