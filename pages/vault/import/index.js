const api = require('../../../utils/api')
const config = require('../../../config/index')

Page({
  data: {
    step: 0,
    maxText: config.MAX_IMPORT_TEXT,

    pasteText: '',
    source: '',
    useLlm: false,
    parsing: false,
    tooLong: false,
    errorMsg: '',

    candidates: [],
    selectedCount: 0,
    apps: [],
    stats: null,
    parseMethod: '',

    committing: false,
    result: null,
  },

  onTextInput(e) {
    const text = e.detail.value || ''
    this.setData({ pasteText: text, tooLong: text.length > config.MAX_IMPORT_TEXT })
  },

  onSourceInput(e) {
    this.setData({ source: e.detail.value })
  },

  onToggleLlm(e) {
    this.setData({ useLlm: !!e.detail.value })
  },

  onTogglePwd(e) {
    const index = Number(e.currentTarget.dataset.index)
    const candidates = this.data.candidates.map((c, i) =>
      i === index ? Object.assign({}, c, { showPwd: !c.showPwd }) : c
    )
    this.setData({ candidates })
  },

  onParse() {
    if (this.data.parsing) return
    const text = (this.data.pasteText || '').trim()
    if (!text) return wx.showToast({ title: '请先粘贴内容', icon: 'none' })
    if (text.length > config.MAX_IMPORT_TEXT) {
      return wx.showToast({ title: '内容过长', icon: 'none' })
    }

    this.setData({ parsing: true, errorMsg: '' })
    api.vault
      .parseTextImport(text, (this.data.source || '').trim() || undefined, this.data.useLlm)
      .then((res) => {
        const list = res.candidates || []
        if (!list.length) {
          this.setData({ parsing: false })
          return wx.showToast({ title: '未识别到账号密码', icon: 'none' })
        }
        const candidates = list.map((c) =>
          Object.assign({}, c, {
            url: c.url || '',
            notes: c.notes || '',
            showPwd: false,
            selected: true,
            confidenceText: Math.round((c.confidence || 0) * 100) + '%',
          })
        )
        this.setData({
          step: 1,
          parsing: false,
          candidates,
          selectedCount: candidates.length,
          stats: res.stats,
          parseMethod: res.parseMethod,
        })
        this.loadApps()
      })
      .catch((e) => {
        // 后端在模型报错时会把模型原始错误信息带回来（业务码 1201），
        // 这里直接展示，别再用 toast（toast 放不下长错误信息）
        this.setData({ parsing: false, errorMsg: (e && e.message) || '识别失败，请稍后重试' })
      })
  },

  loadApps() {
    api.vault
      .listApps()
      .then((apps) => this.setData({ apps: apps || [] }))
      .catch(() => this.setData({ apps: [] }))
  },

  onToggleSelect(e) {
    const index = Number(e.currentTarget.dataset.index)
    const candidates = this.data.candidates.slice()
    const target = candidates[index]
    if (!target) return
    target.selected = !target.selected

    let count = 0
    candidates.forEach((c) => {
      if (c.selected) count++
    })
    this.setData({ candidates, selectedCount: count })
  },

  onCandidateInput(e) {
    const index = Number(e.currentTarget.dataset.index)
    const field = e.currentTarget.dataset.field
    const candidates = this.data.candidates.map((c, i) =>
      i === index ? Object.assign({}, c, { [field]: e.detail.value }) : c
    )
    this.setData({ candidates })
  },

  onPickApp(e) {
    const index = Number(e.currentTarget.dataset.index)
    const app = this.data.apps[Number(e.detail.value)]
    if (!app) return
    const candidates = this.data.candidates.map((c, i) =>
      i === index ? Object.assign({}, c, { appName: app.name }) : c
    )
    this.setData({ candidates })
  },

  onCommit() {
    if (this.data.committing) return
    if (!this.data.selectedCount) return wx.showToast({ title: '请至少选择一项', icon: 'none' })

    const items = []
    this.data.candidates.forEach((c) => {
      if (!c.selected) return
      items.push({
        tempId: c.tempId,
        appName: c.appName,
        username: c.username,
        password: c.password,
        url: c.url || undefined,
        notes: c.notes || undefined,
      })
    })

    this.setData({ committing: true })
    api.vault
      .commitImport(items)
      .then((res) => {
        this.setData({ committing: false, step: 2, result: res })
      })
      .catch(() => this.setData({ committing: false }))
  },

  onReset() {
    this.setData({
      step: 0,
      pasteText: '',
      source: '',
      useLlm: false,
      tooLong: false,
      candidates: [],
      selectedCount: 0,
      stats: null,
      parseMethod: '',
      result: null,
    })
  },

  onBackToVault() {
    wx.switchTab({ url: '/pages/vault/list/index' })
  },
})
