const api = require('../../../utils/api')
const fmt = require('../../../utils/format')
const ld = require('../../../utils/ledger')

const FREQS = [
  { value: 'MONTHLY', label: '每月' },
  { value: 'YEARLY', label: '每年' },
]

const DAYS = []
for (let i = 1; i <= 31; i++) DAYS.push(i + ' 日')

const MONTHS = []
for (let i = 1; i <= 12; i++) MONTHS.push(i + ' 月')

function dayText(daysLeft) {
  if (daysLeft === undefined || daysLeft === null) return ''
  if (daysLeft < 0) return '已过 ' + -daysLeft + ' 天'
  if (daysLeft === 0) return '就是今天'
  return '还有 ' + daysLeft + ' 天'
}

function decorate(b) {
  return Object.assign({}, b, {
    amountText: fmt.money(b.amount),
    frequencyText:
      b.frequency === 'YEARLY'
        ? '每年 ' + b.monthOfYear + ' 月 ' + b.dayOfMonth + ' 日'
        : '每月 ' + b.dayOfMonth + ' 日',
    dueText: (b.nextDueDate || '') + (b.daysLeft === null || b.daysLeft === undefined ? '' : ' · ' + dayText(b.daysLeft)),
    statusText: b.status === 'OVERDUE' ? '已过期' : b.status === 'SOON' ? '快到期' : '正常',
    payLabel: ld.paymentLabel(b.paymentMethod),
  })
}

Page({
  data: {
    loading: false,
    bills: [],
    // 表单数据源
    cats: [],
    accounts: [],
    sheetVisible: false,
    editingId: null,
    submitting: false,
    freqs: FREQS,
    days: DAYS,
    months: MONTHS,
    freqIndex: 0,
    dayIndex: 0,
    monthIndex: 0,
    catIndex: -1,
    accIndex: -1,
    form: { name: '', amount: '', note: '', autoCreate: true, enabled: true },
  },

  onShow() {
    this.load()
  },

  load() {
    this.setData({ loading: true })
    api.recurringBill
      .list()
      .then((list) => {
        this.setData({
          loading: false,
          bills: (list || []).map(decorate),
        })
      })
      .catch(() => this.setData({ loading: false }))
  },

  noop() {},

  loadBase() {
    return Promise.all([api.ledger.listCategories('EXPENSE'), api.ledger.listAccounts()]).then((res) => {
      const cats = res[0] || []
      const accounts = (res[1] || []).filter((a) => !a.isArchived)
      this.setData({ cats: cats, accounts: accounts })
      return { cats: cats, accounts: accounts }
    })
  },

  // ---------- 新建 / 编辑 ----------
  onOpenCreate() {
    if (!this.data.cats.length || !this.data.accounts.length) {
      this.loadBase()
        .then((r) => {
          if (!r.cats.length) return wx.showToast({ title: '请先在记账本里创建支出类别', icon: 'none' })
          if (!r.accounts.length) return wx.showToast({ title: '请先在记账本里创建账户', icon: 'none' })
          this.setData({
            sheetVisible: true,
            editingId: null,
            freqIndex: 0,
            dayIndex: new Date().getDate() - 1,
            monthIndex: new Date().getMonth(),
            catIndex: 0,
            accIndex: 0,
            form: { name: '', amount: '', note: '', autoCreate: true, enabled: true },
          })
          this._orig = null
        })
        .catch(() => {})
      return
    }
    this.setData({
      sheetVisible: true,
      editingId: null,
      freqIndex: 0,
      dayIndex: new Date().getDate() - 1,
      monthIndex: new Date().getMonth(),
      catIndex: 0,
      accIndex: 0,
      form: { name: '', amount: '', note: '', autoCreate: true, enabled: true },
    })
    this._orig = null
  },

  onEdit(e) {
    const id = Number(e.currentTarget.dataset.id)
    const b = this.data.bills.filter((x) => x.id === id)[0]
    if (!b) return
    const open = (r) => {
      let freqIndex = 0
      let catIndex = 0
      let accIndex = 0
      FREQS.forEach((f, i) => {
        if (f.value === b.frequency) freqIndex = i
      })
      r.cats.forEach((c, i) => {
        if (c.code === b.categoryCode) catIndex = i
      })
      // 账户可能已归档（不在可选列表里），兜底选第一个
      r.accounts.forEach((a, i) => {
        if (a.id === b.accountId) accIndex = i
      })
      this._orig = { frequency: b.frequency, dayOfMonth: b.dayOfMonth, monthOfYear: b.monthOfYear }
      this.setData({
        sheetVisible: true,
        editingId: b.id,
        freqIndex: freqIndex,
        dayIndex: Math.max(0, Math.min(30, Number(b.dayOfMonth || 1) - 1)),
        monthIndex: Math.max(0, Math.min(11, Number(b.monthOfYear || 1) - 1)),
        catIndex: catIndex,
        accIndex: accIndex,
        form: {
          name: b.name || '',
          amount: String(b.amount),
          note: b.note || '',
          autoCreate: !!b.autoCreate,
          enabled: !!b.enabled,
        },
      })
    }
    if (!this.data.cats.length || !this.data.accounts.length) {
      this.loadBase().then(open).catch(() => {})
    } else {
      open({ cats: this.data.cats, accounts: this.data.accounts })
    }
  },

  onCloseSheet() {
    this.setData({ sheetVisible: false })
  },

  onFormInput(e) {
    const field = e.currentTarget.dataset.field
    this.setData({ ['form.' + field]: e.detail.value })
  },
  onAutoCreate(e) {
    this.setData({ 'form.autoCreate': e.detail.value })
  },
  onEnabled(e) {
    this.setData({ 'form.enabled': e.detail.value })
  },
  onFreq(e) {
    this.setData({ freqIndex: Number(e.detail.value) })
  },
  onDay(e) {
    this.setData({ dayIndex: Number(e.detail.value) })
  },
  onMonth(e) {
    this.setData({ monthIndex: Number(e.detail.value) })
  },
  onCategory(e) {
    this.setData({ catIndex: Number(e.detail.value) })
  },
  onAccount(e) {
    this.setData({ accIndex: Number(e.detail.value) })
  },

  onSubmit() {
    if (this.data.submitting) return
    const name = (this.data.form.name || '').trim()
    if (!name) return wx.showToast({ title: '请输入账单名称', icon: 'none' })
    const amount = parseFloat(this.data.form.amount)
    if (!amount || amount <= 0) return wx.showToast({ title: '请输入金额', icon: 'none' })
    if (this.data.catIndex < 0) return wx.showToast({ title: '请选择类别', icon: 'none' })
    if (this.data.accIndex < 0) return wx.showToast({ title: '请选择账户', icon: 'none' })

    const frequency = FREQS[this.data.freqIndex].value
    const dayOfMonth = this.data.dayIndex + 1
    const monthOfYear = this.data.monthIndex + 1

    const payload = {
      name: name,
      amount: amount,
      categoryCode: this.data.cats[this.data.catIndex].code,
      accountId: this.data.accounts[this.data.accIndex].id,
      frequency: frequency,
      dayOfMonth: dayOfMonth,
      monthOfYear: monthOfYear,
      autoCreate: !!this.data.form.autoCreate,
      enabled: !!this.data.form.enabled,
      note: (this.data.form.note || '').trim(),
    }

    // 编辑时：只改了名称/金额等，保住原有到期日；改了周期或日期则让后端按今天重算
    if (this.data.editingId) {
      const b = this.data.bills.filter((x) => x.id === this.data.editingId)[0]
      const o = this._orig
      const scheduleChanged =
        !o || o.frequency !== frequency || o.dayOfMonth !== dayOfMonth || o.monthOfYear !== monthOfYear
      if (b && !scheduleChanged) payload.nextDueDate = b.nextDueDate
    }

    this.setData({ submitting: true })
    const req = this.data.editingId
      ? api.recurringBill.update(this.data.editingId, payload)
      : api.recurringBill.create(payload)

    req
      .then(() => {
        this.setData({ submitting: false, sheetVisible: false })
        wx.showToast({ title: this.data.editingId ? '已更新' : '已创建', icon: 'success' })
        this.load()
      })
      .catch((err) => {
        this.setData({ submitting: false })
        wx.showToast({ title: (err && err.message) || '保存失败', icon: 'none' })
      })
  },

  // ---------- 确认一期 ----------
  onConfirm(e) {
    const id = Number(e.currentTarget.dataset.id)
    const b = this.data.bills.filter((x) => x.id === id)[0]
    if (!b) return
    wx.showModal({
      title: '记一笔？',
      content: '把「' + b.name + '」记一笔 ¥' + b.amountText + '，并把到期日推到下一期',
      confirmText: '记一笔',
      success: (res) => {
        if (!res.confirm) return
        api.recurringBill
          .confirm(id)
          .then(() => {
            wx.showToast({ title: '已入账', icon: 'success' })
            this.load()
          })
          .catch(() => {})
      },
    })
  },

  onDelete(e) {
    const id = Number(e.currentTarget.dataset.id)
    const b = this.data.bills.filter((x) => x.id === id)[0]
    if (!b) return
    wx.showModal({
      title: '删除周期账单？',
      content: '删除「' + b.name + '」后不再自动入账，历史流水不受影响',
      confirmText: '删除',
      confirmColor: '#cf1322',
      success: (res) => {
        if (!res.confirm) return
        api.recurringBill
          .remove(id)
          .then(() => {
            wx.showToast({ title: '已删除', icon: 'success' })
            this.load()
          })
          .catch(() => {})
      },
    })
  },
})
