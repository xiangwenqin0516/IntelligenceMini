const api = require('../../../utils/api')
const fmt = require('../../../utils/format')
const ld = require('../../../utils/ledger')

const QUICK = [10, 20, 50, 100, 200, 500]

const PAYMENTS = [
  { value: 'CASH', label: '现金' },
  { value: 'WECHAT', label: '微信' },
  { value: 'ALIPAY', label: '支付宝' },
  { value: 'CARD', label: '银行卡' },
  { value: 'OTHER', label: '其他' },
]

/**
 * 按当前文本估算金额输入框宽度（rpx）。
 * input 宽度必须跟随数字长度，否则「¥ + 数字」整组无法真正居中。
 */
function amountInputWidth(v) {
  const s = String(v === undefined || v === null ? '' : v) || '0.00'
  let w = 0
  for (let i = 0; i < s.length; i++) w += s.charAt(i) === '.' ? 22 : 42
  return Math.min(560, Math.max(80, Math.round(w + 8)))
}

/** 把类别的扩展字段 schema 转成模板可直接渲染的字段列表 */
function fieldsOf(cat) {
  if (!cat) return []
  return ld.parseMetaFields(cat.metaSchema).map((f) => {
    const type = f.type || 'string'
    const options = Array.isArray(f.options) ? f.options : []
    let value = ''
    if (type === 'boolean') value = false
    else if (type === 'number') value = ''
    else if (type === 'date') value = fmt.today()
    else if (type === 'select') value = options.length ? options[0] : ''
    return {
      key: f.key || '',
      label: f.label || f.key || '',
      type: type,
      required: !!f.required,
      unit: f.unit || '',
      options: options,
      optionsIndex: 0,
      value: value,
    }
  })
}

Page({
  data: {
    step: 1,
    editingId: null,
    mode: 'EXPENSE',
    modes: [
      { value: 'EXPENSE', label: '支出' },
      { value: 'INCOME', label: '收入' },
    ],
    cats: [],
    allCats: [],
    selectedCat: null,
    amount: '',
    amountText: '0.00',
    amountWidth: 156,
    quick: QUICK,
    accounts: [],
    accountId: null,
    transferAccountId: null,
    payments: PAYMENTS,
    paymentMethod: 'WECHAT',
    date: fmt.today(),
    description: '',
    notes: '',
    merchant: '',
    metaFields: [],
    submitting: false,
  },

  onLoad(options) {
    if (options && options.id) {
      this.setData({ editingId: options.id })
      this.loadEntry(options.id)
      return
    }
    this.loadBase()
  },

  // ---------- 加载 ----------
  loadBase() {
    Promise.all([api.ledger.listCategories(), api.ledger.listAccounts()])
      .then((res) => {
        const cats = res[0] || []
        const accounts = (res[1] || []).map((a) =>
          Object.assign({}, a, { balanceText: fmt.money(a.balance) })
        )
        const first = accounts.filter((a) => !a.isArchived)[0]
        this.setData({
          cats: cats.filter((c) => c.kind === 'EXPENSE'),
          allCats: cats,
          accounts: accounts,
          accountId: first ? first.id : null,
          paymentMethod: first ? ld.paymentMethodForAccount(first) || 'WECHAT' : 'WECHAT',
        })
      })
      .catch(() => {})
  },

  loadEntry(id) {
    Promise.all([api.ledger.getEntry(id), api.ledger.listCategories(), api.ledger.listAccounts()])
      .then((res) => {
        const e = res[0]
        const cats = res[1] || []
        const accounts = (res[2] || []).map((a) =>
          Object.assign({}, a, { balanceText: fmt.money(a.balance) })
        )
        const isTransfer = e.type === 'TRANSFER'
        const cat = cats.filter((c) => c.code === e.categoryCode)[0] || null
        const fields = fieldsOf(cat)
        const saved = e.meta || {}
        fields.forEach((f) => {
          if (saved[f.key] !== undefined && saved[f.key] !== null) {
            f.value = saved[f.key]
            if (f.type === 'select') {
              const idx = f.options.indexOf(saved[f.key])
              f.optionsIndex = idx >= 0 ? idx : 0
            }
          }
        })

        this.setData({
          allCats: cats,
          cats: cats.filter((c) => c.kind === (isTransfer ? 'EXPENSE' : e.type)),
          accounts: accounts,
          step: 3,
          editingId: e.id,
          mode: isTransfer ? 'TRANSFER' : e.type,
          selectedCat: isTransfer ? null : cat,
          amount: String(e.amount),
          amountText: fmt.money(e.amount),
          amountWidth: amountInputWidth(e.amount),
          accountId: e.accountId,
          transferAccountId: e.transferAccountId || null,
          paymentMethod: e.paymentMethod || 'WECHAT',
          date: e.occurredAt,
          description: e.description || '',
          notes: e.notes || '',
          merchant: e.merchant || '',
          metaFields: fields,
        })
      })
      .catch(() => {})
  },

  noop() {},

  // ---------- Step 1：选类别 ----------
  onMode(e) {
    const mode = e.currentTarget.dataset.value
    const cats = (this.data.allCats || []).filter((c) => c.kind === mode)
    this.setData({ mode: mode, cats: cats, selectedCat: null })
  },

  onPickCategory(e) {
    const code = e.currentTarget.dataset.code
    const cat = (this.data.cats || []).filter((c) => c.code === code)[0]
    if (!cat) return
    this.setData({
      selectedCat: cat,
      step: 2,
      metaFields: fieldsOf(cat),
    })
  },

  onPickTransfer() {
    this.setData({ mode: 'TRANSFER', selectedCat: null, step: 2, metaFields: [] })
  },

  onBack() {
    if (this.data.step === 3) this.setData({ step: 2 })
    else if (this.data.step === 2) this.setData({ step: 1 })
    else wx.navigateBack()
  },

  // ---------- Step 2：金额 ----------
  onKey(e) {
    const k = e.currentTarget.dataset.key
    let v = this.data.amount
    if (k === 'del') v = v.slice(0, -1)
    else if (k === '.') {
      if (v.indexOf('.') >= 0) return
      v = v === '' ? '0.' : v + '.'
    } else {
      if (v.indexOf('.') >= 0) {
        const dec = v.split('.')[1]
        if (dec && dec.length >= 2) return
      }
      if (v === '0') v = k
      else v = v + k
    }
    this.setData({
      amount: v,
      amountText: fmt.money(v === '' ? 0 : parseFloat(v)),
      amountWidth: amountInputWidth(v),
    })
  },

  onQuickAmount(e) {
    const v = e.currentTarget.dataset.value
    this.setData({
      amount: String(v),
      amountText: fmt.money(v),
      amountWidth: amountInputWidth(v),
    })
  },

  onAmountInput(e) {
    let v = (e.detail.value || '').replace(/[^\d.]/g, '')
    if (v.indexOf('.') >= 0) {
      const p = v.split('.')
      v = p[0] + (p[1] ? '.' + p[1].slice(0, 2) : '.')
    }
    this.setData({
      amount: v,
      amountText: fmt.money(v === '' ? 0 : parseFloat(v)),
      amountWidth: amountInputWidth(v),
    })
  },

  onNextStep() {
    const amt = parseFloat(this.data.amount)
    if (!amt || amt <= 0) return wx.showToast({ title: '请输入金额', icon: 'none' })
    if (this.data.mode === 'TRANSFER' && !this.data.accountId) {
      return wx.showToast({ title: '请选择转出账户', icon: 'none' })
    }
    this.setData({ step: 3 })
  },

  // ---------- Step 3：细节 ----------
  onAccount(e) {
    const id = Number(e.currentTarget.dataset.id)
    const patch = { accountId: id }
    // 付款账户 → 支付方式联动：按账户类型自动选中对应的支付方式
    // （转账没有「支付方式」，不动它；用户之后仍可手动改支付方式）
    if (this.data.mode !== 'TRANSFER') {
      const acc = (this.data.accounts || []).filter((a) => a.id === id)[0]
      if (acc) patch.paymentMethod = ld.paymentMethodForAccount(acc) || this.data.paymentMethod
    }
    this.setData(patch)
  },

  onTransferAccount(e) {
    const id = Number(e.currentTarget.dataset.id)
    if (id === this.data.accountId) {
      return wx.showToast({ title: '转入和转出不能是同一个账户', icon: 'none' })
    }
    this.setData({ transferAccountId: id })
  },

  onPayment(e) {
    this.setData({ paymentMethod: e.currentTarget.dataset.value })
  },

  onDate(e) {
    this.setData({ date: e.detail.value })
  },

  onFieldInput(e) {
    const field = e.currentTarget.dataset.field
    this.setData({ [field]: e.detail.value })
  },

  onMetaInput(e) {
    const key = e.currentTarget.dataset.key
    const value = e.detail.value
    const fields = this.data.metaFields.map((f) =>
      f.key === key ? Object.assign({}, f, { value: value }) : f
    )
    this.setData({ metaFields: fields })
  },

  onMetaSwitch(e) {
    const key = e.currentTarget.dataset.key
    const fields = this.data.metaFields.map((f) =>
      f.key === key ? Object.assign({}, f, { value: e.detail.value }) : f
    )
    this.setData({ metaFields: fields })
  },

  onMetaDate(e) {
    const key = e.currentTarget.dataset.key
    const fields = this.data.metaFields.map((f) =>
      f.key === key ? Object.assign({}, f, { value: e.detail.value }) : f
    )
    this.setData({ metaFields: fields })
  },

  onMetaSelect(e) {
    const key = e.currentTarget.dataset.key
    const idx = Number(e.detail.value)
    const fields = this.data.metaFields.map((f) => {
      if (f.key !== key) return f
      return Object.assign({}, f, {
        optionsIndex: idx,
        value: f.options[idx] !== undefined ? f.options[idx] : f.value,
      })
    })
    this.setData({ metaFields: fields })
  },

  // ---------- 提交 ----------
  onSubmit() {
    if (this.data.submitting) return
    const amt = parseFloat(this.data.amount)
    if (!amt || amt <= 0) return wx.showToast({ title: '请输入金额', icon: 'none' })
    if (!this.data.accountId) return wx.showToast({ title: '请选择账户', icon: 'none' })

    let categoryCode = this.data.selectedCat ? this.data.selectedCat.code : ''
    if (this.data.mode === 'TRANSFER') {
      categoryCode = 'TRANSFER'
      if (!this.data.transferAccountId) {
        return wx.showToast({ title: '请选择转入账户', icon: 'none' })
      }
      if (this.data.transferAccountId === this.data.accountId) {
        return wx.showToast({ title: '转入和转出不能是同一个账户', icon: 'none' })
      }
    } else if (!categoryCode) {
      return wx.showToast({ title: '请选择类别', icon: 'none' })
    }

    // 必填校验（与 pages/vehicle/record 保持一致）
    for (var i = 0; i < this.data.metaFields.length; i++) {
      const f = this.data.metaFields[i]
      if (!f.required) continue
      const v = f.value
      if (v === undefined || v === null || v === '') {
        return wx.showToast({ title: '请填写' + f.label, icon: 'none' })
      }
    }

    const meta = {}
    this.data.metaFields.forEach((f) => {
      if (f.value === '' || f.value === null || f.value === undefined) return
      meta[f.key] = f.type === 'number' ? Number(f.value) : f.value
    })

    const payload = {
      accountId: this.data.accountId,
      categoryCode: categoryCode,
      occurredAt: this.data.date,
      amount: amt,
      description: (this.data.description || '').trim(),
      notes: (this.data.notes || '').trim(),
      merchant: (this.data.merchant || '').trim(),
      paymentMethod: this.data.paymentMethod,
      meta: meta,
      allowNegative: true,
    }
    if (this.data.mode === 'TRANSFER') payload.transferAccountId = this.data.transferAccountId

    this.setData({ submitting: true })
    const req = this.data.editingId
      ? api.ledger.updateEntry(this.data.editingId, payload)
      : api.ledger.createEntry(payload)

    req
      .then(() => {
        this.setData({ submitting: false })
        wx.showToast({ title: this.data.editingId ? '已更新' : '已记账', icon: 'success' })
        setTimeout(() => wx.navigateBack(), 600)
      })
      .catch((e) => {
        this.setData({ submitting: false })
        wx.showToast({ title: e.message || '保存失败', icon: 'none' })
      })
  },

  onDelete() {
    if (!this.data.editingId) return
    wx.showModal({
      title: '删除这笔流水？',
      content: '删除后余额会同步回滚',
      confirmText: '删除',
      confirmColor: '#cf1322',
      success: (res) => {
        if (!res.confirm) return
        api.ledger
          .deleteEntry(this.data.editingId)
          .then(() => {
            wx.showToast({ title: '已删除', icon: 'success' })
            setTimeout(() => wx.navigateBack(), 600)
          })
          .catch(() => {})
      },
    })
  },
})
