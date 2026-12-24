const api = require('../../../utils/api')
const fmt = require('../../../utils/format')

const CYCLES = [
  { value: 'MONTHLY', label: '每月' },
  { value: 'QUARTERLY', label: '每季度' },
  { value: 'YEARLY', label: '每年' },
  { value: 'ONCE', label: '一次性' },
]

const CATEGORIES = ['影音视听', '软件工具', '生活服务', '学习提升', '其他']

const REMIND_MIN = 1
const REMIND_MAX = 90
const REMIND_DEFAULT = 7

function cycleLabel(cycle) {
  let label = cycle || ''
  CYCLES.forEach((c) => {
    if (c.value === cycle) label = c.label
  })
  return label
}

function dayText(daysLeft) {
  if (daysLeft === undefined || daysLeft === null) return ''
  if (daysLeft < 0) return '已过期 ' + -daysLeft + ' 天'
  if (daysLeft === 0) return '就是今天'
  return '还剩 ' + daysLeft + ' 天'
}

function statusText(status) {
  if (status === 'OVERDUE') return '已过期'
  if (status === 'SOON') return '即将到期'
  return '正常'
}

function decorate(s) {
  const nextRenewAt = s.nextRenewAt ? String(s.nextRenewAt).slice(0, 10) : ''
  const day = dayText(s.daysLeft)
  return Object.assign({}, s, {
    amountText: fmt.money(s.amount),
    yearlyText: fmt.money(s.yearlyCost),
    cycleText: cycleLabel(s.cycle),
    nextRenewAt: nextRenewAt,
    nextText: nextRenewAt ? nextRenewAt + (day ? ' · ' + day : '') : '无日期',
    statusText: statusText(s.status),
  })
}

function validRemind(v) {
  if (v === undefined || v === null || v === '') return REMIND_DEFAULT
  const n = Number(v)
  if (isNaN(n)) return REMIND_DEFAULT
  return n
}

Page({
  data: {
    loading: false,
    list: [],
    summary: { count: 0, yearly: '0.00', soon: 0 },

    sheetVisible: false,
    editingId: null,
    submitting: false,

    cycles: CYCLES,
    catOptions: CATEGORIES,
    cycleIndex: 0,
    catIndex: -1,
    today: fmt.today(),
    form: {
      name: '',
      amount: '',
      nextRenewAt: '',
      autoRenew: true,
      remindDays: String(REMIND_DEFAULT),
      enabled: true,
      note: '',
    },
  },

  onShow() {
    this.load()
  },

  load() {
    this.setData({ loading: true })
    api.subscription
      .list()
      .then((list) => {
        const items = (list || []).map(decorate)
        let yearly = 0
        let soon = 0
        items.forEach((it) => {
          yearly += Number(it.yearlyCost || 0)
          if (it.status === 'SOON') soon += 1
        })
        this.setData({
          loading: false,
          list: items,
          summary: { count: items.length, yearly: fmt.money(yearly), soon: soon },
        })
      })
      .catch(() => this.setData({ loading: false }))
  },

  noop() {},

  // ---------- 新建 / 编辑 ----------
  onOpenCreate() {
    this.setData({
      sheetVisible: true,
      editingId: null,
      cycleIndex: 0,
      catOptions: CATEGORIES,
      catIndex: -1,
      form: {
        name: '',
        amount: '',
        nextRenewAt: '',
        autoRenew: true,
        remindDays: String(REMIND_DEFAULT),
        enabled: true,
        note: '',
      },
    })
  },

  onEdit(e) {
    const id = Number(e.currentTarget.dataset.id)
    const s = this.data.list.filter((x) => x.id === id)[0]
    if (!s) return

    let cycleIndex = 0
    CYCLES.forEach((c, i) => {
      if (c.value === s.cycle) cycleIndex = i
    })

    // 后端可能存了不在预置列表里的类别：追加到选项末尾，避免编辑时被悄悄改掉
    const catOptions = CATEGORIES.slice()
    let catIndex = -1
    if (s.category) {
      catIndex = catOptions.indexOf(s.category)
      if (catIndex < 0) {
        catOptions.push(s.category)
        catIndex = catOptions.length - 1
      }
    }

    this.setData({
      sheetVisible: true,
      editingId: s.id,
      cycleIndex: cycleIndex,
      catOptions: catOptions,
      catIndex: catIndex,
      form: {
        name: s.name || '',
        amount: s.amount === undefined || s.amount === null ? '' : String(s.amount),
        nextRenewAt: s.nextRenewAt || '',
        autoRenew: !!s.autoRenew,
        remindDays: String(validRemind(s.remindDays)),
        enabled: !!s.enabled,
        note: s.note || '',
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
  onCycle(e) {
    this.setData({ cycleIndex: Number(e.detail.value) })
  },
  onCategory(e) {
    this.setData({ catIndex: Number(e.detail.value) })
  },
  onNextRenewAt(e) {
    this.setData({ 'form.nextRenewAt': e.detail.value })
  },
  onClearNextRenewAt() {
    this.setData({ 'form.nextRenewAt': '' })
  },
  onAutoRenew(e) {
    this.setData({ 'form.autoRenew': e.detail.value })
  },
  onEnabled(e) {
    this.setData({ 'form.enabled': e.detail.value })
  },

  onSubmit() {
    if (this.data.submitting) return
    const f = this.data.form
    const name = (f.name || '').trim()
    if (!name) return wx.showToast({ title: '请输入订阅名称', icon: 'none' })
    const amount = parseFloat(f.amount)
    if (!amount || amount <= 0) return wx.showToast({ title: '请输入金额', icon: 'none' })

    const remindRaw = f.remindDays === undefined || f.remindDays === null ? '' : String(f.remindDays).trim()
    let remindDays = REMIND_DEFAULT
    if (remindRaw !== '') {
      if (!/^\d+$/.test(remindRaw)) {
        return wx.showToast({ title: '提醒天数需为 1-90 的整数', icon: 'none' })
      }
      remindDays = parseInt(remindRaw, 10)
      if (remindDays < REMIND_MIN || remindDays > REMIND_MAX) {
        return wx.showToast({ title: '提醒天数需在 1-90 之间', icon: 'none' })
      }
    }

    const payload = {
      name: name,
      amount: amount,
      cycle: CYCLES[this.data.cycleIndex].value,
      autoRenew: !!f.autoRenew,
      remindDays: remindDays,
      enabled: !!f.enabled,
      note: (f.note || '').trim(),
    }
    // 日期留空不传（契约：空值不要传或传 undefined）
    if (f.nextRenewAt) payload.nextRenewAt = f.nextRenewAt
    if (this.data.catIndex >= 0 && this.data.catOptions[this.data.catIndex]) {
      payload.category = this.data.catOptions[this.data.catIndex]
    }

    this.setData({ submitting: true })
    const isEdit = !!this.data.editingId
    const req = isEdit ? api.subscription.update(this.data.editingId, payload) : api.subscription.create(payload)

    req
      .then(() => {
        this.setData({ submitting: false, sheetVisible: false })
        wx.showToast({ title: isEdit ? '已更新' : '已创建', icon: 'success' })
        this.load()
      })
      .catch((err) => {
        this.setData({ submitting: false })
        wx.showToast({ title: (err && err.message) || '保存失败', icon: 'none' })
      })
  },

  // ---------- 已续费 ----------
  onRenew(e) {
    const id = Number(e.currentTarget.dataset.id)
    const s = this.data.list.filter((x) => x.id === id)[0]
    if (!s) return
    api.subscription
      .renew(id)
      .then(() => {
        wx.showToast({ title: '已续费', icon: 'success' })
        this.load()
      })
      .catch(() => {})
  },

  // ---------- 删除 ----------
  onDelete(e) {
    const id = Number(e.currentTarget.dataset.id)
    const s = this.data.list.filter((x) => x.id === id)[0]
    if (!s) return
    wx.showModal({
      title: '删除订阅？',
      content: '删除「' + s.name + '」后不再统计和提醒续费',
      confirmText: '删除',
      confirmColor: '#cf1322',
      success: (res) => {
        if (!res.confirm) return
        api.subscription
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
