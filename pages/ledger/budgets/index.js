const api = require('../../../utils/api')
const fmt = require('../../../utils/format')
const ld = require('../../../utils/ledger')

const SCOPES = [
  { value: 'TOTAL', label: '总预算' },
  { value: 'CATEGORY', label: '分类预算' },
]

const PERIODS = [
  { value: 'MONTHLY', label: '每月' },
  { value: 'WEEKLY', label: '每周' },
  { value: 'YEARLY', label: '每年' },
]

Page({
  data: {
    month: ld.monthKey(new Date()),
    monthLabel: '',
    loading: false,
    budgets: [],
    sheetVisible: false,
    editing: null,
    submitting: false,
    scopes: SCOPES,
    scopeIndex: 0,
    periods: PERIODS,
    periodIndex: 0,
    cats: [],
    catIndex: -1,
    accounts: [],
    accIndex: -1,
    form: { amount: '', effectiveFrom: fmt.today(), effectiveTo: '', rollover: false },
  },

  onLoad(options) {
    if (options && options.month) this.setData({ month: options.month })
  },

  onShow() {
    this.load()
  },

  load() {
    const r = ld.monthRange(this.data.month)
    this.setData({ monthLabel: r.label, loading: true })
    Promise.all([api.ledger.listBudgets(this.data.month), api.ledger.listCategories('EXPENSE')])
      .then((res) => {
        const budgets = res[0] || []
        this.setData({
          loading: false,
          cats: res[1] || [],
          budgets: budgets.map((b) =>
            Object.assign({}, b, {
              usedText: fmt.money(b.used),
              amountText: fmt.money(b.amount),
              remainingText: fmt.money(b.remaining),
              dailyText: fmt.money(b.dailyAvailable),
              percent: Math.min(100, Number(b.usagePercent || 0)),
              rawPercent: Number(b.usagePercent || 0),
              label:
                b.scope === 'CATEGORY'
                  ? (b.categoryIcon || '') + (b.categoryName || b.categoryCode)
                  : '总预算',
              scopeText: ld.SCOPE_LABELS[b.scope] || b.scope,
              periodText: ld.PERIOD_LABELS[b.period] || b.period,
              statusText:
                b.status === 'OVER' ? '超支' : b.status === 'WARNING' ? '接近上限' : '正常',
              statusClass:
                b.status === 'OVER'
                  ? 'lg-budget--over'
                  : b.status === 'WARNING'
                    ? 'lg-budget--warn'
                    : '',
            })
          ),
        })
      })
      .catch(() => this.setData({ loading: false }))
  },

  noop() {},

  onPrevMonth() {
    this.setData({ month: ld.shiftMonth(this.data.month, -1) }, () => this.load())
  },
  onNextMonth() {
    this.setData({ month: ld.shiftMonth(this.data.month, 1) }, () => this.load())
  },
  onThisMonth() {
    this.setData({ month: ld.monthKey(new Date()) }, () => this.load())
  },

  // ---------- 新建 / 编辑 ----------
  onOpenCreate() {
    api.ledger.listAccounts().then((accs) => {
      this.setData({
        sheetVisible: true,
        editing: null,
        accounts: accs || [],
        scopeIndex: 0,
        periodIndex: 0,
        catIndex: -1,
        accIndex: -1,
        form: { amount: '', effectiveFrom: fmt.today(), effectiveTo: '', rollover: false },
      })
    })
  },

  onEdit(e) {
    const id = Number(e.currentTarget.dataset.id)
    const b = this.data.budgets.filter((x) => x.id === id)[0]
    if (!b) return
    api.ledger.listAccounts().then((accs) => {
      let scopeIndex = 0
      let periodIndex = 0
      let catIndex = -1
      let accIndex = -1
      SCOPES.forEach((s, i) => {
        if (s.value === b.scope) scopeIndex = i
      })
      PERIODS.forEach((p, i) => {
        if (p.value === b.period) periodIndex = i
      })
      ;(accs || []).forEach((a, i) => {
        if (a.id === b.accountId) accIndex = i
      })
      if (b.scope === 'CATEGORY' && b.categoryCode) {
        ;(this.data.cats || []).forEach((c, i) => {
          if (c.code === b.categoryCode) catIndex = i
        })
      }
      this.setData({
        sheetVisible: true,
        editing: b,
        accounts: accs || [],
        scopeIndex: scopeIndex,
        periodIndex: periodIndex,
        catIndex: catIndex,
        accIndex: accIndex,
        cats: this.data.cats,
        form: {
          amount: String(b.amount),
          effectiveFrom: b.effectiveFrom || fmt.today(),
          effectiveTo: b.effectiveTo || '',
          rollover: !!b.rollover,
        },
      })
    })
  },

  onCloseSheet() {
    this.setData({ sheetVisible: false })
  },

  onFormInput(e) {
    const field = e.currentTarget.dataset.field
    this.setData({ ['form.' + field]: e.detail.value })
  },

  onScope(e) {
    this.setData({ scopeIndex: Number(e.detail.value) })
  },

  onPeriod(e) {
    this.setData({ periodIndex: Number(e.detail.value) })
  },

  onCategory(e) {
    this.setData({ catIndex: Number(e.detail.value) })
  },

  onAccount(e) {
    this.setData({ accIndex: Number(e.detail.value) })
  },

  onRollover(e) {
    this.setData({ 'form.rollover': e.detail.value })
  },

  onSubmit() {
    if (this.data.submitting) return
    const amount = parseFloat(this.data.form.amount)
    if (!amount || amount <= 0) return wx.showToast({ title: '请输入预算金额', icon: 'none' })

    const scope = SCOPES[this.data.scopeIndex].value
    const payload = {
      scope: scope,
      period: PERIODS[this.data.periodIndex].value,
      amount: amount,
      effectiveFrom: this.data.form.effectiveFrom || fmt.today(),
      rollover: !!this.data.form.rollover,
    }
    if (this.data.form.effectiveTo) payload.effectiveTo = this.data.form.effectiveTo
    if (scope === 'CATEGORY') {
      if (this.data.catIndex < 0) return wx.showToast({ title: '请选择类别', icon: 'none' })
      payload.categoryCode = this.data.cats[this.data.catIndex].code
    }
    if (this.data.accIndex >= 0) payload.accountId = this.data.accounts[this.data.accIndex].id

    this.setData({ submitting: true })
    const req = this.data.editing
      ? api.ledger.updateBudget(this.data.editing.id, payload)
      : api.ledger.createBudget(payload)

    req
      .then(() => {
        this.setData({ submitting: false, sheetVisible: false })
        wx.showToast({ title: this.data.editing ? '已更新' : '已创建', icon: 'success' })
        this.load()
      })
      .catch((e) => {
        this.setData({ submitting: false })
        wx.showToast({ title: e.message || '保存失败', icon: 'none' })
      })
  },

  onDelete(e) {
    const id = Number(e.currentTarget.dataset.id)
    const b = this.data.budgets.filter((x) => x.id === id)[0]
    if (!b) return
    wx.showModal({
      title: '删除预算？',
      content: '确定删除「' + b.label + '」吗？',
      confirmText: '删除',
      confirmColor: '#cf1322',
      success: (res) => {
        if (!res.confirm) return
        api.ledger
          .deleteBudget(id)
          .then(() => {
            wx.showToast({ title: '已删除', icon: 'success' })
            this.load()
          })
          .catch((err) => wx.showToast({ title: err.message || '删除失败', icon: 'none' }))
      },
    })
  },
})
