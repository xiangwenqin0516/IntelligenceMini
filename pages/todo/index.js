const api = require('../../utils/api')
const fmt = require('../../utils/format')

const FILTERS = [
  { value: 'ALL', label: '全部' },
  { value: 'TODO', label: '手动待办' },
  { value: 'BILL', label: '周期账单' },
  { value: 'SUBSCRIPTION', label: '订阅' },
  { value: 'DOCUMENT', label: '证件' },
  { value: 'INSURANCE', label: '车险' },
  { value: 'MAINTENANCE', label: '保养' },
  { value: 'DONE', label: '已完成' },
]

const CATEGORIES = [
  { value: 'DOC', label: '证件' },
  { value: 'VEHICLE', label: '车辆' },
  { value: 'BILL', label: '账单' },
  { value: 'SUBSCRIPTION', label: '订阅' },
  { value: 'OTHER', label: '其他' },
]

const REPEATS = [
  { value: 'NONE', label: '不重复' },
  { value: 'MONTHLY', label: '每月' },
  { value: 'YEARLY', label: '每年' },
]

const REMINDS = [
  { value: 0, label: '当天提醒' },
  { value: 1, label: '提前 1 天' },
  { value: 3, label: '提前 3 天' },
  { value: 7, label: '提前 7 天' },
  { value: 14, label: '提前 14 天' },
  { value: 30, label: '提前 30 天' },
]

const SOURCE = {
  TODO: { label: '手动待办', icon: '📝' },
  BILL: { label: '周期账单', icon: '🔁' },
  SUBSCRIPTION: { label: '订阅与会员', icon: '💳' },
  DOCUMENT: { label: '证件卡包', icon: '🪪' },
  INSURANCE: { label: '车辆保险', icon: '🛡️' },
  MAINTENANCE: { label: '保养计划', icon: '🔧' },
}

function dayText(daysLeft) {
  if (daysLeft === undefined || daysLeft === null) return ''
  if (daysLeft < 0) return '已过 ' + -daysLeft + ' 天'
  if (daysLeft === 0) return '就是今天'
  return '还有 ' + daysLeft + ' 天'
}

function statusLabel(status) {
  if (status === 'OVERDUE') return '已过期'
  if (status === 'SOON') return '即将到期'
  return ''
}

/** 看板条目 -> 模板视图模型 */
function decorateBoardItem(it) {
  const s = SOURCE[it.source] || { label: it.source, icon: '📌' }
  return {
    key: it.source + '-' + it.refId,
    source: it.source,
    refId: it.refId,
    icon: s.icon,
    sourceLabel: s.label,
    title: it.title || '',
    subtitle: it.subtitle || '',
    dueDate: it.dueDate || '',
    dayText: dayText(it.daysLeft),
    status: it.status || 'OK',
    statusLabel: statusLabel(it.status),
    canComplete: it.source === 'TODO',
    canEdit: it.source === 'TODO',
    canDelete: it.source === 'TODO',
    canConfirm: it.source === 'BILL',
    canDoneMaint: it.source === 'MAINTENANCE',
    canOpenVehicle: it.source === 'INSURANCE',
    canGoBills: it.source === 'BILL',
    canGoMaintenance: it.source === 'MAINTENANCE',
    canGoSubscriptions: it.source === 'SUBSCRIPTION',
    canGoDocs: it.source === 'DOCUMENT',
  }
}

/** 已完成（一次性）待办 -> 模板视图模型 */
function decorateDone(t) {
  return {
    key: 'DONE-' + t.id,
    source: 'TODO',
    refId: t.id,
    icon: '✅',
    sourceLabel: '已完成',
    title: t.title || '',
    subtitle: t.note || '',
    dueDate: t.dueDate || '',
    dayText: '',
    status: 'DONE',
    statusLabel: '',
    canComplete: false,
    canEdit: true,
    canDelete: true,
    canConfirm: false,
    canDoneMaint: false,
    canOpenVehicle: false,
    canGoBills: false,
    canGoMaintenance: false,
    canGoSubscriptions: false,
    canGoDocs: false,
  }
}

Page({
  data: {
    loading: false,
    filter: 'ALL',
    filters: FILTERS,
    items: [],
    summary: { overdue: 0, soon: 0, total: 0 },

    // 新建/编辑弹层
    categories: CATEGORIES,
    repeats: REPEATS,
    reminds: REMINDS,
    sheetVisible: false,
    editingId: null,
    submitting: false,
    catIndex: 4,
    repeatIndex: 0,
    remindIndex: 3,
    form: { title: '', note: '', dueDate: fmt.today() },
  },

  onShow() {
    this.load()
  },

  load() {
    this.setData({ loading: true })
    Promise.all([api.todo.board(), api.todo.list()])
      .then((res) => {
        this._board = res[0] || { items: [], summary: {} }
        this._todos = res[1] || []
        this.setData({
          loading: false,
          summary: this._board.summary || { overdue: 0, soon: 0, total: 0 },
        })
        this.render()
      })
      .catch(() => this.setData({ loading: false }))
  },

  render() {
    const filter = this.data.filter
    let items = []
    if (filter === 'DONE') {
      items = (this._todos || []).filter((t) => t.done).map(decorateDone)
    } else {
      const raw = (this._board && this._board.items) || []
      items = raw.filter((i) => filter === 'ALL' || i.source === filter).map(decorateBoardItem)
    }
    this.setData({ items: items })
  },

  noop() {},

  onFilter(e) {
    this.setData({ filter: e.currentTarget.dataset.value }, () => this.render())
  },

  // ---------- 手动待办：完成 / 删除 ----------
  onCompleteTodo(e) {
    const id = Number(e.currentTarget.dataset.id)
    api.todo
      .complete(id)
      .then((r) => {
        wx.showToast({ title: r && r.done ? '已完成' : '已推到下一期', icon: 'success' })
        this.load()
      })
      .catch(() => {})
  },

  onDeleteTodo(e) {
    const id = Number(e.currentTarget.dataset.id)
    wx.showModal({
      title: '删除待办？',
      content: '删除后不可恢复',
      confirmText: '删除',
      confirmColor: '#cf1322',
      success: (res) => {
        if (!res.confirm) return
        api.todo
          .remove(id)
          .then(() => {
            wx.showToast({ title: '已删除', icon: 'success' })
            this.load()
          })
          .catch(() => {})
      },
    })
  },

  // ---------- 周期账单：确认一期 ----------
  onConfirmBill(e) {
    const id = Number(e.currentTarget.dataset.id)
    const item = this.data.items.filter((x) => x.refId === id && x.source === 'BILL')[0] || {}
    wx.showModal({
      title: '记一笔？',
      content: '把「' + (item.title || '该账单') + '」记成一笔支出，并把到期日推到下一期',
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

  // ---------- 保养计划：标记已保养 ----------
  onDoneMaint(e) {
    const id = Number(e.currentTarget.dataset.id)
    wx.showModal({
      title: '标记已保养？',
      content: '会按计划间隔重新计算下次保养的时间和里程',
      confirmText: '已完成',
      success: (res) => {
        if (!res.confirm) return
        api.maintenance
          .done(id)
          .then(() => {
            wx.showToast({ title: '已更新保养计划', icon: 'success' })
            this.load()
          })
          .catch(() => {})
      },
    })
  },

  // ---------- 跳转 ----------
  onOpenVehicle(e) {
    const id = Number(e.currentTarget.dataset.id)
    wx.navigateTo({ url: '/pages/vehicle/detail/index?id=' + id })
  },
  onGoBills() {
    wx.navigateTo({ url: '/pages/ledger/bills/index' })
  },
  onGoMaintenance() {
    wx.navigateTo({ url: '/pages/vehicle/maintenance/index' })
  },
  onGoSubscriptions() {
    wx.navigateTo({ url: '/pages/ledger/subscriptions/index' })
  },
  onGoDocs() {
    wx.navigateTo({ url: '/pages/docs/index/index' })
  },

  // ---------- 新建 / 编辑手动待办 ----------
  onOpenCreate() {
    this.setData({
      sheetVisible: true,
      editingId: null,
      catIndex: 4,
      repeatIndex: 0,
      remindIndex: 3,
      form: { title: '', note: '', dueDate: fmt.today() },
    })
  },

  onEditTodo(e) {
    const id = Number(e.currentTarget.dataset.id)
    const t = (this._todos || []).filter((x) => x.id === id)[0]
    if (!t) return
    let catIndex = 4
    let repeatIndex = 0
    let remindIndex = 3
    CATEGORIES.forEach((c, i) => {
      if (c.value === t.category) catIndex = i
    })
    REPEATS.forEach((r, i) => {
      if (r.value === t.repeatType) repeatIndex = i
    })
    REMINDS.forEach((r, i) => {
      if (r.value === Number(t.remindDays)) remindIndex = i
    })
    this.setData({
      sheetVisible: true,
      editingId: t.id,
      catIndex: catIndex,
      repeatIndex: repeatIndex,
      remindIndex: remindIndex,
      form: { title: t.title || '', note: t.note || '', dueDate: t.dueDate || fmt.today() },
    })
  },

  onCloseSheet() {
    this.setData({ sheetVisible: false })
  },

  onFormInput(e) {
    const field = e.currentTarget.dataset.field
    this.setData({ ['form.' + field]: e.detail.value })
  },

  onDueDate(e) {
    this.setData({ 'form.dueDate': e.detail.value })
  },

  onCategory(e) {
    this.setData({ catIndex: Number(e.detail.value) })
  },
  onRepeat(e) {
    this.setData({ repeatIndex: Number(e.detail.value) })
  },
  onRemind(e) {
    this.setData({ remindIndex: Number(e.detail.value) })
  },

  onSubmit() {
    if (this.data.submitting) return
    const title = (this.data.form.title || '').trim()
    if (!title) return wx.showToast({ title: '请输入标题', icon: 'none' })
    if (!this.data.form.dueDate) return wx.showToast({ title: '请选择到期日', icon: 'none' })

    const payload = {
      title: title,
      note: (this.data.form.note || '').trim(),
      dueDate: this.data.form.dueDate,
      category: CATEGORIES[this.data.catIndex].value,
      repeatType: REPEATS[this.data.repeatIndex].value,
      remindDays: REMINDS[this.data.remindIndex].value,
    }

    this.setData({ submitting: true })
    const req = this.data.editingId
      ? api.todo.update(this.data.editingId, payload)
      : api.todo.create(payload)

    req
      .then(() => {
        this.setData({ submitting: false, sheetVisible: false })
        wx.showToast({ title: this.data.editingId ? '已更新' : '已添加', icon: 'success' })
        this.load()
      })
      .catch((e) => {
        this.setData({ submitting: false })
        wx.showToast({ title: (e && e.message) || '保存失败', icon: 'none' })
      })
  },
})
