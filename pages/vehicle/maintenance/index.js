const api = require('../../../utils/api')
const fmt = require('../../../utils/format')

function decorate(p) {
  const kmText =
    p.kmLeft === null || p.kmLeft === undefined
      ? ''
      : p.kmLeft >= 0
        ? '还有 ' + p.kmLeft + ' km'
        : '已超 ' + -p.kmLeft + ' km'
  const daysText =
    p.daysLeft === null || p.daysLeft === undefined
      ? ''
      : p.daysLeft >= 0
        ? '还有 ' + p.daysLeft + ' 天'
        : '已超 ' + -p.daysLeft + ' 天'
  const parts = []
  if (p.intervalKm) parts.push(p.intervalKm + ' km')
  if (p.intervalMonths) parts.push(p.intervalMonths + ' 个月')
  const nextParts = []
  if (p.nextDueDate) nextParts.push(p.nextDueDate)
  if (p.nextDueOdometer) nextParts.push(p.nextDueOdometer + ' km')
  const lastParts = []
  if (p.lastServiceDate) lastParts.push(p.lastServiceDate)
  if (p.lastServiceOdometer !== null && p.lastServiceOdometer !== undefined) {
    lastParts.push(p.lastServiceOdometer + ' km')
  }
  return Object.assign({}, p, {
    statusText: p.status === 'OVERDUE' ? '已超期' : p.status === 'SOON' ? '快到了' : '正常',
    intervalText: parts.length ? '每 ' + parts.join(' / ') : '未设间隔',
    nextText: nextParts.length ? nextParts.join(' · ') : '—',
    kmText: kmText,
    daysText: daysText,
    lastText: lastParts.length ? lastParts.join(' · ') : '未记录',
    currentText:
      p.currentOdometer === null || p.currentOdometer === undefined
        ? ''
        : '当前里程 ' + p.currentOdometer + ' km',
  })
}

Page({
  data: {
    loading: false,
    plans: [],
    vehicles: [],
    sheetVisible: false,
    editingId: null,
    submitting: false,
    vehicleIndex: 0,
    form: {
      name: '',
      intervalKm: '',
      intervalMonths: '',
      lastServiceDate: fmt.today(),
      lastServiceOdometer: '',
      enabled: true,
      note: '',
    },
  },

  onShow() {
    this.load()
  },

  load() {
    this.setData({ loading: true })
    api.maintenance
      .list()
      .then((list) => {
        this.setData({
          loading: false,
          plans: (list || []).map(decorate),
        })
      })
      .catch(() => this.setData({ loading: false }))
  },

  noop() {},

  ensureVehicles() {
    if (this.data.vehicles.length) return Promise.resolve(this.data.vehicles)
    return api.vehicle.listVehicles().then((vs) => {
      this.setData({ vehicles: vs || [] })
      return vs || []
    })
  },

  // ---------- 新建 / 编辑 ----------
  onOpenCreate() {
    this.ensureVehicles()
      .then((vs) => {
        if (!vs.length) return wx.showToast({ title: '请先在用车页添加车辆', icon: 'none' })
        this.setData({
          sheetVisible: true,
          editingId: null,
          vehicleIndex: 0,
          form: {
            name: '',
            intervalKm: '',
            intervalMonths: '',
            lastServiceDate: fmt.today(),
            lastServiceOdometer: '',
            enabled: true,
            note: '',
          },
        })
      })
      .catch(() => {})
  },

  onEdit(e) {
    const id = Number(e.currentTarget.dataset.id)
    const p = this.data.plans.filter((x) => x.id === id)[0]
    if (!p) return
    this.ensureVehicles()
      .then((vs) => {
        let vehicleIndex = 0
        vs.forEach((v, i) => {
          if (v.id === p.vehicleId) vehicleIndex = i
        })
        this.setData({
          sheetVisible: true,
          editingId: p.id,
          vehicleIndex: vehicleIndex,
          form: {
            name: p.name || '',
            intervalKm: p.intervalKm ? String(p.intervalKm) : '',
            intervalMonths: p.intervalMonths ? String(p.intervalMonths) : '',
            lastServiceDate: p.lastServiceDate || fmt.today(),
            lastServiceOdometer:
              p.lastServiceOdometer === null || p.lastServiceOdometer === undefined
                ? ''
                : String(p.lastServiceOdometer),
            enabled: !!p.enabled,
            note: p.note || '',
          },
        })
      })
      .catch(() => {})
  },

  onCloseSheet() {
    this.setData({ sheetVisible: false })
  },

  onFormInput(e) {
    const field = e.currentTarget.dataset.field
    this.setData({ ['form.' + field]: e.detail.value })
  },
  onVehicle(e) {
    this.setData({ vehicleIndex: Number(e.detail.value) })
  },
  onLastDate(e) {
    this.setData({ 'form.lastServiceDate': e.detail.value })
  },
  onEnabled(e) {
    this.setData({ 'form.enabled': e.detail.value })
  },

  onSubmit() {
    if (this.data.submitting) return
    const vehicles = this.data.vehicles
    if (!vehicles.length) return wx.showToast({ title: '请先添加车辆', icon: 'none' })
    const name = (this.data.form.name || '').trim()
    if (!name) return wx.showToast({ title: '请输入保养项目名称', icon: 'none' })
    const intervalKm = parseInt(this.data.form.intervalKm, 10)
    const intervalMonths = parseInt(this.data.form.intervalMonths, 10)
    const hasKm = !isNaN(intervalKm) && intervalKm > 0
    const hasMonth = !isNaN(intervalMonths) && intervalMonths > 0
    if (!hasKm && !hasMonth) return wx.showToast({ title: '里程间隔与时间间隔至少填一个', icon: 'none' })

    const payload = {
      vehicleId: vehicles[this.data.vehicleIndex].id,
      name: name,
      enabled: !!this.data.form.enabled,
      note: (this.data.form.note || '').trim(),
    }
    if (hasKm) payload.intervalKm = intervalKm
    if (hasMonth) payload.intervalMonths = intervalMonths
    if (this.data.form.lastServiceDate) payload.lastServiceDate = this.data.form.lastServiceDate
    const lastOdo = parseInt(this.data.form.lastServiceOdometer, 10)
    if (!isNaN(lastOdo) && lastOdo >= 0) payload.lastServiceOdometer = lastOdo

    this.setData({ submitting: true })
    const req = this.data.editingId
      ? api.maintenance.update(this.data.editingId, payload)
      : api.maintenance.create(payload)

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

  // ---------- 标记本次保养完成 ----------
  onDone(e) {
    const id = Number(e.currentTarget.dataset.id)
    const p = this.data.plans.filter((x) => x.id === id)[0]
    if (!p) return
    wx.showModal({
      title: '标记本次保养已完成？',
      content: '会用今天的日期' + (p.currentOdometer ? '和当前里程 ' + p.currentOdometer + ' km' : '') + '重算下次保养',
      confirmText: '已完成',
      success: (res) => {
        if (!res.confirm) return
        api.maintenance
          .done(id)
          .then(() => {
            wx.showToast({ title: '已更新', icon: 'success' })
            this.load()
          })
          .catch(() => {})
      },
    })
  },

  onDelete(e) {
    const id = Number(e.currentTarget.dataset.id)
    const p = this.data.plans.filter((x) => x.id === id)[0]
    if (!p) return
    wx.showModal({
      title: '删除保养计划？',
      content: '删除「' + p.name + '」后不再提醒',
      confirmText: '删除',
      confirmColor: '#cf1322',
      success: (res) => {
        if (!res.confirm) return
        api.maintenance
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
