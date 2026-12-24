const api = require('../../../utils/api')
const fmt = require('../../../utils/format')
const ld = require('../../../utils/ledger')

const PAYMENTS = [
  { value: 'CASH', label: '现金' },
  { value: 'WECHAT', label: '微信' },
  { value: 'ALIPAY', label: '支付宝' },
  { value: 'CARD', label: '银行卡' },
  { value: 'OTHER', label: '其他' },
]

Page({
  data: {
    text: '',
    parsing: false,
    parsed: false,
    llm: false,

    // 支付截图识别
    parsingImage: false,
    ocrText: '',
    showOcr: false,

    // 语音记账（微信同声传译插件，取不到时降级为不可用）
    voiceAvailable: false,
    recording: false,

    // 解析结果（可编辑）
    amount: '',
    cats: [],
    catIndex: -1,
    accounts: [],
    accIndex: -1,
    payments: PAYMENTS,
    paymentMethod: 'WECHAT',
    date: fmt.today(),
    description: '',
    merchant: '',
    submitting: false,
  },

  onLoad() {
    api.ledger
      .listCategories()
      .then((list) => {
        const cats = (list || []).map((c) => ({
          code: c.code,
          kind: c.kind,
          label: (c.icon || '') + ' ' + c.name + (c.kind === 'INCOME' ? '（收入）' : ''),
        }))
        this.setData({ cats: cats })
      })
      .catch(() => {})
    api.ledger
      .listAccounts()
      .then((list) => {
        const accounts = (list || []).filter((a) => !a.isArchived)
        this.setData({ accounts: accounts })
      })
      .catch(() => {})

    this.initVoice()
  },

  onHide() {
    this.stopVoiceQuietly()
  },

  onUnload() {
    this.stopVoiceQuietly()
  },

  // ---------- 语音记账（微信同声传译插件） ----------
  // 插件不可用（未授权 / 开发者工具没装 / 基础库不支持）时只隐藏语音按钮，页面其余功能照常
  initVoice() {
    let plugin = null
    try {
      plugin = requirePlugin('WechatSI')
    } catch (e) {
      plugin = null
    }
    if (!plugin || typeof plugin.getRecordRecognitionManager !== 'function') {
      this.setData({ voiceAvailable: false })
      return
    }

    let manager = null
    try {
      manager = plugin.getRecordRecognitionManager()
    } catch (e) {
      manager = null
    }
    if (!manager) {
      this.setData({ voiceAvailable: false })
      return
    }

    this._voiceManager = manager
    this.setData({ voiceAvailable: true })

    // onStart / onStop / onError 只在 onLoad 里注册一次
    manager.onStart = () => {
      this._discardVoice = false
      this.setData({ recording: true })
    }
    manager.onStop = (res) => {
      // 页面隐藏 / 卸载时主动停掉的录音：结果直接丢弃，不再触发解析
      if (this._discardVoice) {
        this._discardVoice = false
        this.setData({ recording: false })
        return
      }
      this.setData({ recording: false })
      const text = ((res && res.result) || '').trim()
      if (!text) {
        wx.showToast({ title: '没听清，再说一次', icon: 'none' })
        return
      }
      this.setData({ text: text })
      this.startParse(text)
    }
    manager.onError = () => {
      this.setData({ recording: false })
      wx.showToast({ title: '语音识别不可用，请改用文字输入', icon: 'none' })
    }
  },

  stopVoiceQuietly() {
    const manager = this._voiceManager
    if (!manager || !this.data.recording) return
    this._discardVoice = true
    this.setData({ recording: false })
    try {
      manager.stop()
    } catch (e) {}
  },

  onToggleVoice() {
    const manager = this._voiceManager
    if (!this.data.voiceAvailable || !manager) {
      wx.showToast({ title: '语音识别不可用，请改用文字输入', icon: 'none' })
      return
    }
    if (this.data.recording) {
      try {
        manager.stop()
      } catch (e) {
        this.setData({ recording: false })
      }
      return
    }
    if (this.data.parsing || this.data.parsingImage) return
    try {
      manager.start({ duration: 60000, lang: 'zh_CN' })
    } catch (e) {
      this.setData({ recording: false })
      wx.showToast({ title: '语音识别不可用，请改用文字输入', icon: 'none' })
    }
  },

  onText(e) {
    this.setData({ text: e.detail.value })
  },

  onParse() {
    const text = (this.data.text || '').trim()
    if (!text) return wx.showToast({ title: '先粘贴一句话', icon: 'none' })
    this.startParse(text)
  },

  // 文本解析（粘贴 / 语音共用）
  startParse(text) {
    if (this.data.parsing) return
    this.setData({ parsing: true })
    api.ledger
      .quickParse(text)
      .then((r) => {
        this.setData({ parsing: false, parsed: true, llm: !!(r && r.llm) })
        this.applyParsed(r || {})
      })
      .catch((e) => {
        this.setData({ parsing: false })
        wx.showModal({
          title: '没解析出来',
          content: (e && e.message) || '换个写法再试试，或直接手动记一笔',
          showCancel: false,
        })
      })
  },

  // ---------- 识别支付截图 ----------
  onParseImage() {
    if (this.data.parsing || this.data.parsingImage) return
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      sizeType: ['compressed'],
      success: (res) => {
        const files = (res && res.tempFiles) || []
        const filePath = files.length ? files[0].tempFilePath : ''
        if (!filePath) return wx.showToast({ title: '没有选到图片', icon: 'none' })
        this.parseImage(filePath)
      },
      fail: (err) => {
        const msg = (err && err.errMsg) || ''
        // 用户主动取消不算失败
        if (msg.indexOf('cancel') !== -1) return
        wx.showToast({ title: '选择图片失败', icon: 'none' })
      },
    })
  },

  parseImage(filePath) {
    if (this.data.parsingImage) return
    this.setData({ parsingImage: true })
    api.ledger
      .quickParseImage(filePath)
      .then((r) => {
        const ocrText = (r && r.ocrText) || ''
        const p = r && r.parsed
        // parsed 与文本解析返回同构：直接走同一套回填逻辑
        if (p && typeof p === 'object') {
          this.setData({ parsingImage: false, parsed: true, llm: !!p.llm, ocrText: ocrText, showOcr: !!ocrText })
          this.applyParsed(p)
          return
        }
        this.setData({ parsingImage: false, ocrText: ocrText, showOcr: !!ocrText })
        wx.showModal({
          title: '没解析出来',
          content: '没从截图里认出消费信息，换张清晰的支付截图，或直接手动记一笔',
          showCancel: false,
        })
      })
      .catch((e) => {
        this.setData({ parsingImage: false })
        wx.showModal({
          title: '没解析出来',
          content: (e && e.message) || '换个写法再试试，或直接手动记一笔',
          showCancel: false,
        })
      })
  },

  applyParsed(r) {
    const cats = this.data.cats || []
    const accounts = this.data.accounts || []

    let catIndex = -1
    cats.forEach((c, i) => {
      if (c.code === r.categoryCode) catIndex = i
    })
    if (catIndex < 0 && cats.length) catIndex = 0

    let accIndex = -1
    accounts.forEach((a, i) => {
      if (a.id === r.accountId) accIndex = i
    })
    if (accIndex < 0 && accounts.length) accIndex = 0

    let paymentMethod = r.paymentMethod || ''
    if (!paymentMethod && accIndex >= 0) {
      paymentMethod = ld.paymentMethodForAccount(accounts[accIndex]) || 'WECHAT'
    }

    this.setData({
      amount: r.amount === null || r.amount === undefined ? '' : String(r.amount),
      catIndex: catIndex,
      accIndex: accIndex,
      paymentMethod: paymentMethod || 'WECHAT',
      date: r.occurredAt || fmt.today(),
      description: r.description || '',
      merchant: r.merchant || '',
    })
  },

  onAmount(e) {
    this.setData({ amount: (e.detail.value || '').replace(/[^\d.]/g, '') })
  },
  onCategory(e) {
    this.setData({ catIndex: Number(e.detail.value) })
  },
  onAccount(e) {
    const accIndex = Number(e.detail.value)
    const acc = (this.data.accounts || [])[accIndex]
    const patch = { accIndex: accIndex }
    if (acc) patch.paymentMethod = ld.paymentMethodForAccount(acc) || this.data.paymentMethod
    this.setData(patch)
  },
  onPayment(e) {
    this.setData({ paymentMethod: e.currentTarget.dataset.value })
  },
  onDate(e) {
    this.setData({ date: e.detail.value })
  },
  onDescription(e) {
    this.setData({ description: e.detail.value })
  },
  onMerchant(e) {
    this.setData({ merchant: e.detail.value })
  },

  onSubmit() {
    if (this.data.submitting) return
    const amt = parseFloat(this.data.amount)
    if (!amt || amt <= 0) return wx.showToast({ title: '请输入金额', icon: 'none' })
    if (this.data.catIndex < 0) return wx.showToast({ title: '请选择类别', icon: 'none' })
    if (this.data.accIndex < 0) return wx.showToast({ title: '请选择账户', icon: 'none' })

    const payload = {
      accountId: this.data.accounts[this.data.accIndex].id,
      categoryCode: this.data.cats[this.data.catIndex].code,
      occurredAt: this.data.date || fmt.today(),
      amount: amt,
      description: (this.data.description || '').trim(),
      notes: '',
      merchant: (this.data.merchant || '').trim(),
      paymentMethod: this.data.paymentMethod,
      meta: {},
      allowNegative: true,
    }

    this.setData({ submitting: true })
    api.ledger
      .createEntry(payload)
      .then(() => {
        this.setData({ submitting: false })
        wx.showToast({ title: '已记账', icon: 'success' })
        setTimeout(() => {
          wx.navigateBack({
            fail: () => wx.switchTab({ url: '/pages/ledger/index/index' }),
          })
        }, 600)
      })
      .catch((e) => {
        this.setData({ submitting: false })
        wx.showToast({ title: (e && e.message) || '保存失败', icon: 'none' })
      })
  },
})
