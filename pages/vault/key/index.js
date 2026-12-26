const api = require('../../../utils/api')
const storage = require('../../../utils/storage')
const clipboard = require('../../../utils/clipboard')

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

    // 导出备份
    showExport: false,
    exportKey: '',

    // 导入恢复
    showImport: false,
    importKey: '',

    // 使用指南（默认展开：第一次用的人最需要它；看过之后按 flag 收起）
    showGuide: true,

    submitting: false,
    showLocal: false,
  },

  onLoad() {
    // 第一次进来展开指南（普通用户最需要它），并记住"看过"；
    // 之后默认收起，别把下面的启用/备份/停用按钮挤到屏幕外。
    const seen = storage.getFlag('vault_guide_seen', false)
    const show = !seen
    this.setData({ showGuide: show })
    if (show) storage.setFlag('vault_guide_seen', true)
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

  // ---------- 使用指南 ----------
  onToggleGuide() {
    const next = !this.data.showGuide
    this.setData({ showGuide: next })
    // 展开过一次就记住：以后默认收起
    if (next) storage.setFlag('vault_guide_seen', true)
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

  // ---------- 导出备份 ----------
  /**
   * 密钥只存在本机（服务端不存），所以必须让用户自己留一份备份：
   * 换设备、清缓存、删掉小程序都会丢，丢了就再也解不开。
   */
  onToggleExport() {
    const show = !this.data.showExport
    this.setData({ showExport: show, exportKey: show ? storage.getVaultKey() || '' : '' })
  },

  onCopyKey() {
    const key = this.data.exportKey || storage.getVaultKey()
    if (!key) return wx.showToast({ title: '本机没有保存密钥', icon: 'none' })
    // 这里用「纯复制」而不是带自动覆盖的复制：备份要留给用户自己粘贴保存，
    // 30 秒后被覆盖就来不及了。
    clipboard
      .copy(key)
      .then((res) => {
        if (res && res.needRetry) {
          wx.showToast({ title: '已授权，请再点一次「复制」', icon: 'none', duration: 2000 })
          return
        }
        wx.showToast({ title: '已复制，请立刻粘贴到安全的地方保存', icon: 'none', duration: 2600 })
      })
      .catch(() => wx.showToast({ title: '复制失败', icon: 'none' }))
  },

  /** 把密钥渲染成图片存到相册 —— 这是小程序里最实在的「导出到手机」 */
  onSaveKeyImage() {
    const key = this.data.exportKey || storage.getVaultKey()
    if (!key) return wx.showToast({ title: '本机没有保存密钥', icon: 'none' })

    const query = wx.createSelectorQuery().in(this)
    query
      .select('#keyCanvas')
      .fields({ node: true, size: true })
      .exec((res) => {
        const item = res && res[0]
        if (!item || !item.node) {
          wx.showToast({ title: '生成备份图片失败', icon: 'none' })
          return
        }
        const canvas = item.node
        const ctx = canvas.getContext('2d')
        const dpr = (wx.getSystemInfoSync() || {}).pixelRatio || 2
        const w = 620
        const h = 320
        canvas.width = w * dpr
        canvas.height = h * dpr
        ctx.scale(dpr, dpr)
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, w, h)
        ctx.fillStyle = '#111111'
        ctx.font = 'bold 26px sans-serif'
        ctx.fillText('百宝箱 · 保管箱密钥', 28, 56)
        ctx.font = '22px monospace'
        ctx.fillText(key, 28, 120)
        ctx.fillStyle = '#8a8f99'
        ctx.font = '18px sans-serif'
        ctx.fillText('拿到这串字符的任何人都能解开你的保管箱，请妥善保管。', 28, 190)
        ctx.fillText('恢复时把它填进「保管箱密钥 → 导入密钥」即可。', 28, 220)

        wx.canvasToTempFilePath({
          canvas: canvas,
          success: (r) => {
            wx.saveImageToPhotosAlbum({
              filePath: r.tempFilePath,
              success: () => wx.showToast({ title: '已保存到相册', icon: 'success' }),
              fail: (err) => {
                const msg = (err && err.errMsg) || ''
                if (msg.indexOf('auth') !== -1 || msg.indexOf('deny') !== -1) {
                  wx.showModal({
                    title: '需要相册权限',
                    content: '保存备份图片需要相册权限，可以在「设置 → 打开设置」里开启。',
                    confirmText: '打开设置',
                    success: (m) => {
                      if (m.confirm) wx.openSetting()
                    },
                  })
                } else {
                  wx.showToast({ title: '保存失败，请改用「复制」', icon: 'none', duration: 2400 })
                }
              },
            })
          },
          fail: () => wx.showToast({ title: '生成备份图片失败', icon: 'none' }),
        })
      })
  },

  // ---------- 导入恢复 ----------
  onToggleImport() {
    this.setData({ showImport: !this.data.showImport, importKey: '' })
  },

  onImportInput(e) {
    this.setData({ importKey: e.detail.value })
  },

  onImportKey() {
    if (this.data.submitting) return
    const key = (this.data.importKey || '').trim()
    if (!key) return wx.showToast({ title: '请粘贴备份的密钥', icon: 'none' })

    this.setData({ submitting: true })
    // 先存再校验：校验用的就是刚存进去的这份
    storage.setVaultKey(key)
    api.vault
      .keyStatus()
      .then((s) => {
        this.setData({ submitting: false })
        if (s && s.keyValid === true) {
          this.setData({ showImport: false, importKey: '' })
          wx.showToast({ title: '密钥正确，已恢复', icon: 'success' })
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
})
