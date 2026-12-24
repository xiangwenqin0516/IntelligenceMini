const api = require('../../../utils/api')
const fmt = require('../../../utils/format')

const DOC_TYPES = [
  { value: 'ID_CARD', label: '身份证' },
  { value: 'PASSPORT', label: '护照' },
  { value: 'DRIVER_LICENSE', label: '驾驶证' },
  { value: 'BANK_CARD', label: '银行卡' },
  { value: 'SOCIAL_SECURITY', label: '社保卡' },
  { value: 'VEHICLE_LICENSE', label: '行驶证' },
  { value: 'OTHER', label: '其他' },
]

const REMIND_MIN = 1
const REMIND_MAX = 365
const REMIND_DEFAULT = 60

function typeLabel(docType, docTypeLabel) {
  if (docTypeLabel) return docTypeLabel
  let label = docType || '其他'
  DOC_TYPES.forEach((t) => {
    if (t.value === docType) label = t.label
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

function decorate(d) {
  const expiresAt = d.expiresAt ? String(d.expiresAt).slice(0, 10) : ''
  const issuedAt = d.issuedAt ? String(d.issuedAt).slice(0, 10) : ''
  const day = dayText(d.daysLeft)
  return Object.assign({}, d, {
    typeText: typeLabel(d.docType, d.docTypeLabel),
    issuedAt: issuedAt,
    expiresAt: expiresAt,
    numberText: d.hasNumber ? d.numberMasked || '已填写' : '未填',
    expiresText: expiresAt ? expiresAt + (day ? ' · ' + day : '') : '未设置',
    statusText: statusText(d.status),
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
    revealing: false,

    sheetVisible: false,
    editingId: null,
    submitting: false,

    docTypes: DOC_TYPES,
    typeIndex: -1,
    today: fmt.today(),
    form: {
      name: '',
      holderName: '',
      number: '',
      issuedAt: '',
      expiresAt: '',
      remindDays: String(REMIND_DEFAULT),
      enabled: true,
      notes: '',
    },
  },

  onShow() {
    this.load()
  },

  load() {
    this.setData({ loading: true })
    api.docs
      .list()
      .then((list) => {
        this.setData({ loading: false, list: (list || []).map(decorate) })
      })
      .catch(() => this.setData({ loading: false }))
  },

  noop() {},

  // ---------- 新建 / 编辑 ----------
  onOpenCreate() {
    this.setData({
      sheetVisible: true,
      editingId: null,
      typeIndex: -1,
      form: {
        name: '',
        holderName: '',
        number: '',
        issuedAt: '',
        expiresAt: '',
        remindDays: String(REMIND_DEFAULT),
        enabled: true,
        notes: '',
      },
    })
  },

  onEdit(e) {
    const id = Number(e.currentTarget.dataset.id)
    const d = this.data.list.filter((x) => x.id === id)[0]
    if (!d) return

    let typeIndex = -1
    DOC_TYPES.forEach((t, i) => {
      if (t.value === d.docType) typeIndex = i
    })

    this.setData({
      sheetVisible: true,
      editingId: d.id,
      typeIndex: typeIndex,
      form: {
        name: d.name || '',
        holderName: d.holderName || '',
        // 编辑时号码框留空 = 不修改号码（后端契约：不传 number 表示不改）
        number: '',
        issuedAt: d.issuedAt || '',
        expiresAt: d.expiresAt || '',
        remindDays: String(validRemind(d.remindDays)),
        enabled: !!d.enabled,
        notes: d.notes || '',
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
    this.setData({ typeIndex: Number(e.detail.value) })
  },
  onIssuedAt(e) {
    this.setData({ 'form.issuedAt': e.detail.value })
  },
  onClearIssuedAt() {
    this.setData({ 'form.issuedAt': '' })
  },
  onExpiresAt(e) {
    this.setData({ 'form.expiresAt': e.detail.value })
  },
  onClearExpiresAt() {
    this.setData({ 'form.expiresAt': '' })
  },
  onEnabled(e) {
    this.setData({ 'form.enabled': e.detail.value })
  },

  onSubmit() {
    if (this.data.submitting) return
    const f = this.data.form

    if (this.data.typeIndex < 0) return wx.showToast({ title: '请选择证件类型', icon: 'none' })
    const name = (f.name || '').trim()
    if (!name) return wx.showToast({ title: '请输入证件名称', icon: 'none' })
    const holderName = (f.holderName || '').trim()
    if (!holderName) return wx.showToast({ title: '请输入持有人', icon: 'none' })

    const remindRaw = f.remindDays === undefined || f.remindDays === null ? '' : String(f.remindDays).trim()
    let remindDays = REMIND_DEFAULT
    if (remindRaw !== '') {
      if (!/^\d+$/.test(remindRaw)) {
        return wx.showToast({ title: '提醒天数需为 1-365 的整数', icon: 'none' })
      }
      remindDays = parseInt(remindRaw, 10)
      if (remindDays < REMIND_MIN || remindDays > REMIND_MAX) {
        return wx.showToast({ title: '提醒天数需在 1-365 之间', icon: 'none' })
      }
    }

    const payload = {
      name: name,
      docType: DOC_TYPES[this.data.typeIndex].value,
      holderName: holderName,
      remindDays: remindDays,
      enabled: !!f.enabled,
      notes: (f.notes || '').trim(),
    }
    // 号码：有值才传；编辑时留空不传 = 不修改号码
    const number = (f.number || '').trim()
    if (number) payload.number = number
    if (f.issuedAt) payload.issuedAt = f.issuedAt
    if (f.expiresAt) payload.expiresAt = f.expiresAt

    this.setData({ submitting: true })
    const isEdit = !!this.data.editingId
    const req = isEdit ? api.docs.update(this.data.editingId, payload) : api.docs.create(payload)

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

  // ---------- 查看号码（明文） ----------
  onReveal(e) {
    const id = Number(e.currentTarget.dataset.id)
    const d = this.data.list.filter((x) => x.id === id)[0]
    if (!d || !d.hasNumber) return
    if (this.data.revealing) return

    this.setData({ revealing: true })
    api.docs
      .reveal(id)
      .then((r) => {
        this.setData({ revealing: false })
        const number = (r && r.number) || ''
        if (!number) return wx.showToast({ title: '没有取到证件号码', icon: 'none' })
        wx.showModal({
          title: d.name || '证件号码',
          content: number,
          confirmText: '复制',
          cancelText: '关闭',
          success: (res) => {
            if (!res.confirm) return
            wx.setClipboardData({
              data: number,
              fail: () => wx.showToast({ title: '复制失败，请手动长按选择', icon: 'none' }),
            })
          },
        })
      })
      .catch((err) => {
        this.setData({ revealing: false })
        wx.showToast({ title: (err && err.message) || '获取号码失败', icon: 'none' })
      })
  },

  // ---------- 删除 ----------
  onDelete(e) {
    const id = Number(e.currentTarget.dataset.id)
    const d = this.data.list.filter((x) => x.id === id)[0]
    if (!d) return
    wx.showModal({
      title: '删除证件？',
      content: '删除「' + (d.name || d.typeText) + '」后号码和到期提醒都会一并删除',
      confirmText: '删除',
      confirmColor: '#cf1322',
      success: (res) => {
        if (!res.confirm) return
        api.docs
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
