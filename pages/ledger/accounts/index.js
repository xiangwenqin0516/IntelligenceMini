const api = require('../../../utils/api')
const fmt = require('../../../utils/format')
const ld = require('../../../utils/ledger')

const ACCOUNT_TYPES = [
  { value: 'CASH', label: '现金', icon: '💵' },
  { value: 'WECHAT', label: '微信', icon: '💬' },
  { value: 'ALIPAY', label: '支付宝', icon: '🅰️' },
  { value: 'BANK_CARD', label: '银行卡', icon: '💳' },
  { value: 'CREDIT_CARD', label: '信用卡', icon: '🏦' },
  { value: 'OTHER', label: '其他', icon: '📦' },
]

Page({
  data: {
    loading: false,
    accounts: [],
    types: ACCOUNT_TYPES,
    sheetVisible: false,
    editing: null,
    submitting: false,
    form: {
      name: '',
      type: 'BANK_CARD',
      typeIndex: 3,
      icon: '',
      initialBalance: '',
      creditLimit: '',
      isArchived: false,
    },
  },

  onShow() {
    this.load()
  },

  load() {
    this.setData({ loading: true })
    api.ledger
      .listAccounts()
      .then((accs) => {
        this.setData({
          loading: false,
          accounts: (accs || []).map((a) =>
            Object.assign({}, a, {
              balanceText: fmt.money(a.balance),
              initialText: fmt.money(a.initialBalance),
              negative: Number(a.balance || 0) < 0,
              typeLabel: ld.accountTypeLabel(a.type),
            })
          ),
        })
      })
      .catch(() => this.setData({ loading: false }))
  },

  noop() {},

  onOpenCreate() {
    this.setData({
      sheetVisible: true,
      editing: null,
      form: {
        name: '',
        type: 'BANK_CARD',
        typeIndex: 3,
        icon: '',
        initialBalance: '',
        creditLimit: '',
        isArchived: false,
      },
    })
  },

  onEdit(e) {
    const id = Number(e.currentTarget.dataset.id)
    const a = this.data.accounts.filter((x) => x.id === id)[0]
    if (!a) return
    let typeIndex = 3
    ACCOUNT_TYPES.forEach((t, i) => {
      if (t.value === a.type) typeIndex = i
    })
    this.setData({
      sheetVisible: true,
      editing: a,
      form: {
        name: a.name || '',
        type: a.type,
        typeIndex: typeIndex,
        icon: a.icon || '',
        initialBalance: String(a.initialBalance === undefined ? '' : a.initialBalance),
        creditLimit: a.creditLimit === undefined || a.creditLimit === null ? '' : String(a.creditLimit),
        isArchived: !!a.isArchived,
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

  onType(e) {
    const idx = Number(e.detail.value)
    this.setData({
      'form.typeIndex': idx,
      'form.type': ACCOUNT_TYPES[idx].value,
      'form.icon': ACCOUNT_TYPES[idx].icon,
    })
  },

  onArchived(e) {
    this.setData({ 'form.isArchived': e.detail.value })
  },

  onSubmit() {
    if (this.data.submitting) return
    const name = (this.data.form.name || '').trim()
    if (!name) return wx.showToast({ title: '请输入账户名称', icon: 'none' })

    const payload = {
      name: name,
      type: this.data.form.type,
      icon: (this.data.form.icon || '').trim(),
      isArchived: !!this.data.form.isArchived,
    }
    const init = parseFloat(this.data.form.initialBalance)
    if (!isNaN(init)) payload.initialBalance = init
    const limit = parseFloat(this.data.form.creditLimit)
    if (!isNaN(limit)) payload.creditLimit = limit

    this.setData({ submitting: true })
    const req = this.data.editing
      ? api.ledger.updateAccount(this.data.editing.id, payload)
      : api.ledger.createAccount(payload)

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

  onArchive(e) {
    const id = Number(e.currentTarget.dataset.id)
    const a = this.data.accounts.filter((x) => x.id === id)[0]
    if (!a) return
    api.ledger
      .updateAccount(id, { isArchived: !a.isArchived })
      .then(() => {
        wx.showToast({ title: a.isArchived ? '已恢复' : '已归档', icon: 'success' })
        this.load()
      })
      .catch((err) => wx.showToast({ title: err.message || '操作失败', icon: 'none' }))
  },

  onDelete(e) {
    const id = Number(e.currentTarget.dataset.id)
    const a = this.data.accounts.filter((x) => x.id === id)[0]
    if (!a) return

    wx.showModal({
      title: '删除账户？',
      content:
        a.entryCount > 0
          ? '「' + a.name + '」下已有 ' + a.entryCount + ' 笔流水，不能删除，建议改为归档'
          : '确定删除「' + a.name + '」吗？',
      confirmText: '删除',
      confirmColor: '#cf1322',
      success: (res) => {
        if (!res.confirm) return
        api.ledger
          .deleteAccount(id)
          .then(() => {
            wx.showToast({ title: '已删除', icon: 'success' })
            this.load()
          })
          .catch((err) => wx.showToast({ title: err.message || '删除失败', icon: 'none' }))
      },
    })
  },
})
