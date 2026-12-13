const api = require('../../../utils/api')
const fmt = require('../../../utils/format')

const EMOJI_LIST = ['📦', '🐙', '💬', '📧', '🎵', '🎬', '🛒', '💰', '🎮', '🔐', '☁️', '🛠️', '🌐', '📱', '🏦', '☂️']

Page({
  data: {
    apps: [],
    loading: false,
    sheetVisible: false,
    editing: null,
    submitting: false,
    form: { name: '', description: '', icon: '📦' },
    emojiList: EMOJI_LIST,
  },

  onShow() {
    this.load()
  },

  load() {
    this.setData({ loading: true })
    api.vault
      .listApps()
      .then((apps) => {
        const list = (apps || []).map((a) =>
          Object.assign({}, a, { updatedText: fmt.formatDateTime(a.updatedAt) })
        )
        this.setData({ apps: list, loading: false })
      })
      .catch(() => this.setData({ loading: false }))
  },

  noop() {},

  onOpenCreate() {
    this.setData({
      sheetVisible: true,
      editing: null,
      form: { name: '', description: '', icon: '📦' },
    })
  },

  onEdit(e) {
    const id = Number(e.currentTarget.dataset.id)
    const app = this.data.apps.find((a) => a.id === id)
    if (!app) return
    this.setData({
      sheetVisible: true,
      editing: app,
      form: {
        name: app.name || '',
        description: app.description || '',
        icon: app.icon || '📦',
      },
    })
  },

  onCloseSheet() {
    this.setData({ sheetVisible: false })
  },

  onFormInput(e) {
    const field = e.currentTarget.dataset.field
    this.setData({ ['form.' + field]: e.detail.value })
  },

  onPickEmoji(e) {
    this.setData({ 'form.icon': e.currentTarget.dataset.e })
  },

  onSubmit() {
    if (this.data.submitting) return
    const name = (this.data.form.name || '').trim()
    if (!name) return wx.showToast({ title: '请输入名称', icon: 'none' })

    const payload = {
      name,
      description: (this.data.form.description || '').trim(),
      icon: this.data.form.icon || '📦',
    }

    this.setData({ submitting: true })
    const req = this.data.editing
      ? api.vault.updateApp(this.data.editing.id, payload)
      : api.vault.createApp(payload)

    req
      .then(() => {
        this.setData({ submitting: false, sheetVisible: false })
        wx.showToast({ title: this.data.editing ? '已更新' : '已创建', icon: 'success' })
        this.load()
      })
      .catch(() => this.setData({ submitting: false }))
  },

  onDelete(e) {
    const id = Number(e.currentTarget.dataset.id)
    const app = this.data.apps.find((a) => a.id === id)
    if (!app) return

    wx.showModal({
      title: '确认删除',
      content: '删除「' + app.name + '」会同时删除其下所有条目，是否继续？',
      confirmText: '删除',
      confirmColor: '#cf1322',
      success: (res) => {
        if (!res.confirm) return
        api.vault
          .deleteApp(id)
          .then(() => {
            wx.showToast({ title: '已删除', icon: 'success' })
            this.load()
          })
          .catch(() => {})
      },
    })
  },
})
