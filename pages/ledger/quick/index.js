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
  },

  onText(e) {
    this.setData({ text: e.detail.value })
  },

  onParse() {
    const text = (this.data.text || '').trim()
    if (!text) return wx.showToast({ title: '先粘贴一句话', icon: 'none' })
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
