const api = require('../../../utils/api')
const storage = require('../../../utils/storage')

/**
 * 保管箱自定义密钥设置。
 *
 * 密钥只存在用户自己的设备上（服务端只保存盐 + 校验密文），
 * 所以这里同时管两件事：
 *   1. 服务端是否启用了自定义密钥（启用 / 更换 / 停用）；
 *   2. 本机是否保存了密钥（换设备、清缓存后要重新输入）。
 */
Page({
  data: {
    loading: true,
    enabled: false,
    keyValid: null, // true=本机密钥正确；false=不正确；null=本机没保存密钥
    createdAt: '',
    updatedAt: '',

    // 启用
    newKey: '',
    confirmKey: '',
    encryptUsernames: true,

    // 更换 / 停用
    currentKey: '',

    // 本机解锁
    localKey: '',

    submitting: false,
    showLocal: false,
  },

  onLoad() {
    this.load()
  },

  onShow() {
    this.load()
  },

  load() {
    this.setData({ loading: true })
    api.vault
      .keyStatus()
      .then((s) => {
        this.setData({
          loading: false,
          enabled: !!(s && s.enabled),
          keyValid: s && s.keyValid === undefined ? null : s.keyValid,
          createdAt: this.formatTime(s && s.createdAt),
          updatedAt: this.formatTime(s && s.updatedAt),
        })
      })
      .catch(() => this.setData({ loading: false }))
  },

  formatTime(t) {
    if (!t) return ''
    return String(t).replace('T', ' ').slice(0, 16)
  },

  onInput(e) {
    const field = e.currentTarget.dataset.field
    this.setData({ [field]: e.detail.value })
  },

  onToggleEncryptUsernames(e) {
    this.setData({ encryptUsernames: !!e.detail.value })
  },

  onToggleLocal() {
    this.setData({ showLocal: !this.data.showLocal, localKey: '' })
  },

  // ---------- 启用 ----------
  onEnable() {
    if (this.data.submitting) return
    const key = (this.data.newKey || '').trim()
    const confirm = (this.data.confirmKey || '').trim()
    if (!key) return wx.showToast({ title: '请输入保管箱密钥', icon: 'none' })
    if (key.length < 8) return wx.showToast({ title: '密钥至少 8 个字符', icon: 'none' })
    if (key !== confirm) return wx.showToast({ title: '两次输入不一致', icon: 'none' })

    this.setData({ submitting: true })
    api.vault
      .enableKey(key, null, this.data.encryptUsernames)
      .then(() => {
        // 密钥只在本机保存，服务端不存
        storage.setVaultKey(key)
        this.setData({ submitting: false, newKey: '', confirmKey: '' })
        wx.showToast({ title: '已启用', icon: 'success' })
        this.load()
      })
      .catch((e) => {
        this.setData({ submitting: false })
        wx.showToast({ title: (e && e.message) || '启用失败', icon: 'none', duration: 2200 })
      })
  },

  // ---------- 更换密钥 ----------
  onChangeKey() {
    if (this.data.submitting) return
    const currentKey = (this.data.currentKey || '').trim()
    const key = (this.data.newKey || '').trim()
    const confirm = (this.data.confirmKey || '').trim()
    if (!currentKey) return wx.showToast({ title: '请输入当前密钥', icon: 'none' })
    if (!key) return wx.showToast({ title: '请输入新密钥', icon: 'none' })
    if (key.length < 8) return wx.showToast({ title: '密钥至少 8 个字符', icon: 'none' })
    if (key !== confirm) return wx.showToast({ title: '两次输入不一致', icon: 'none' })

    this.setData({ submitting: true })
    api.vault
      .enableKey(key, currentKey, this.data.encryptUsernames)
      .then(() => {
        storage.setVaultKey(key)
        this.setData({ submitting: false, currentKey: '', newKey: '', confirmKey: '' })
        wx.showToast({ title: '已更换', icon: 'success' })
        this.load()
      })
      .catch((e) => {
        this.setData({ submitting: false })
        wx.showToast({ title: (e && e.message) || '更换失败', icon: 'none', duration: 2200 })
      })
  },

  // ---------- 停用密钥 ----------
  onDisable() {
    if (this.data.submitting) return
    const currentKey = (this.data.currentKey || '').trim()
    if (!currentKey) return wx.showToast({ title: '请输入当前密钥', icon: 'none' })

    wx.showModal({
      title: '停用自定义密钥？',
      content: '所有条目会改回由服务器主密钥加密（服务端能解开）。停用后保管箱不再是「只有你的密钥能解开」。',
      confirmText: '停用',
      confirmColor: '#cf1322',
      success: (res) => {
        if (!res.confirm) return
        this.setData({ submitting: true })
        api.vault
          .disableKey(currentKey)
          .then(() => {
            storage.clearVaultKey()
            this.setData({ submitting: false, currentKey: '' })
            wx.showToast({ title: '已停用', icon: 'success' })
            this.load()
          })
          .catch((e) => {
            this.setData({ submitting: false })
            wx.showToast({ title: (e && e.message) || '停用失败', icon: 'none', duration: 2200 })
          })
      },
    })
  },

  // ---------- 本机解锁 ----------
  onSaveLocal() {
    const key = (this.data.localKey || '').trim()
    if (!key) return wx.showToast({ title: '请输入保管箱密钥', icon: 'none' })

    this.setData({ submitting: true })
    // 先保存再校验：校验用的就是刚保存的这份密钥
    storage.setVaultKey(key)
    api.vault
      .keyStatus()
      .then((s) => {
        this.setData({ submitting: false })
        if (s && s.keyValid === true) {
          this.setData({ showLocal: false, localKey: '' })
          wx.showToast({ title: '密钥正确，已解锁', icon: 'success' })
          this.load()
        } else {
          storage.clearVaultKey()
          wx.showToast({ title: '密钥不正确', icon: 'none', duration: 2200 })
        }
      })
      .catch(() => {
        this.setData({ submitting: false })
        storage.clearVaultKey()
      })
  },

  onForgetLocal() {
    storage.clearVaultKey()
    this.setData({ showLocal: false, localKey: '' })
    wx.showToast({ title: '已清除本机密钥', icon: 'none' })
    this.load()
  },
})
