const api = require('../../../utils/api')

const FUEL_TYPES = [
  { value: 'GASOLINE_92', label: '92# 汽油' },
  { value: 'GASOLINE_95', label: '95# 汽油' },
  { value: 'GASOLINE_98', label: '98# 汽油' },
  { value: 'DIESEL', label: '柴油' },
  { value: 'ELECTRIC', label: '电' },
  { value: 'HYBRID', label: '混动' },
]

const LABEL_MAP = {}
FUEL_TYPES.forEach((t) => {
  LABEL_MAP[t.value] = t.label
})

Page({
  data: {
    vehicles: [],
    loading: false,
    sheetVisible: false,
    editing: null,
    submitting: false,
    fuelTypes: FUEL_TYPES,
    fuelIndex: 0,
    form: { name: '', plateNumber: '', tankCapacityL: '' },
  },

  onShow() {
    this.load()
  },

  load() {
    this.setData({ loading: true })
    api.vehicle
      .listVehicles()
      .then((list) => {
        const vehicles = (list || []).map((v) => {
          const electric = v.fuelType === 'ELECTRIC'
          const cap = v.tankCapacityL
          return Object.assign({}, v, {
            fuelTypeLabel: LABEL_MAP[v.fuelType] || v.fuelType,
            capacityText: cap || cap === 0
              ? (electric ? '电池 ' : '油箱 ') + cap + (electric ? ' kWh' : ' L')
              : '',
          })
        })
        this.setData({ vehicles, loading: false })
      })
      .catch(() => this.setData({ loading: false }))
  },

  noop() {},

  onOpenDetail(e) {
    wx.navigateTo({ url: '/pages/vehicle/detail/index?id=' + e.currentTarget.dataset.id })
  },

  /** 长按车辆卡片：编辑 / 删除 */
  onLongPress(e) {
    const id = Number(e.currentTarget.dataset.id)
    wx.showActionSheet({
      itemList: ['编辑车辆', '删除车辆'],
      success: (res) => {
        if (res.tapIndex === 0) this.onEdit({ currentTarget: { dataset: { id } } })
        else if (res.tapIndex === 1) this.onDelete({ currentTarget: { dataset: { id } } })
      },
    })
  },

  onGoCategories() {
    wx.navigateTo({ url: '/pages/vehicle/categories/index' })
  },

  onGoMaintenance() {
    wx.navigateTo({ url: '/pages/vehicle/maintenance/index' })
  },

  /**
   * 高频操作：记一笔（油耗 / 车辆费用）。
   * 只有一辆车时直接进表单，多辆时先让用户选车。
   */
  onAddRecord() {
    const list = this.data.vehicles
    if (!list.length) {
      return wx.showToast({ title: '先添加一辆车，再开始记一笔', icon: 'none' })
    }
    if (list.length === 1) {
      return this.goRecord(list[0].id)
    }
    wx.showActionSheet({
      itemList: list.map((v) => (v.plateNumber ? v.name + ' · ' + v.plateNumber : v.name)),
      success: (res) => {
        const v = list[res.tapIndex]
        if (v) this.goRecord(v.id)
      },
    })
  },

  goRecord(vehicleId) {
    wx.navigateTo({ url: '/pages/vehicle/record/index?vehicleId=' + vehicleId })
  },

  onOpenCreate() {
    this.setData({
      sheetVisible: true,
      editing: null,
      fuelIndex: 0,
      form: { name: '', plateNumber: '', tankCapacityL: '' },
    })
  },

  onEdit(e) {
    const id = Number(e.currentTarget.dataset.id)
    const v = this.data.vehicles.find((x) => x.id === id)
    if (!v) return
    let idx = 0
    FUEL_TYPES.forEach((t, i) => {
      if (t.value === v.fuelType) idx = i
    })
    this.setData({
      sheetVisible: true,
      editing: v,
      fuelIndex: idx,
      form: {
        name: v.name || '',
        plateNumber: v.plateNumber || '',
        tankCapacityL: v.tankCapacityL === undefined || v.tankCapacityL === null ? '' : String(v.tankCapacityL),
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

  onFuelChange(e) {
    this.setData({ fuelIndex: Number(e.detail.value) })
  },

  onSubmit() {
    if (this.data.submitting) return
    const name = (this.data.form.name || '').trim()
    if (!name) return wx.showToast({ title: '请输入车辆名称', icon: 'none' })

    const payload = {
      name,
      plateNumber: (this.data.form.plateNumber || '').trim(),
      fuelType: FUEL_TYPES[this.data.fuelIndex].value,
    }
    const cap = this.data.form.tankCapacityL
    if (cap !== '' && cap !== undefined && cap !== null) payload.tankCapacityL = Number(cap)

    this.setData({ submitting: true })
    const req = this.data.editing
      ? api.vehicle.updateVehicle(this.data.editing.id, payload)
      : api.vehicle.createVehicle(payload)

    req
      .then(() => {
        this.setData({ submitting: false, sheetVisible: false })
        wx.showToast({ title: this.data.editing ? '已更新' : '已创建', icon: 'success' })
        this.load()
      })
      .catch(() => this.setData({ submitting: false }))
  },

  onDelete(e) {
    const id = Number(e.currentTarget.dataset.id)
    const v = this.data.vehicles.find((x) => x.id === id)
    if (!v) return
    wx.showModal({
      title: '确认删除',
      content: '确定删除车辆「' + v.name + '」及其全部记录吗？',
      confirmText: '删除',
      confirmColor: '#cf1322',
      success: (res) => {
        if (!res.confirm) return
        api.vehicle
          .deleteVehicle(id)
          .then(() => {
            wx.showToast({ title: '已删除', icon: 'success' })
            this.load()
          })
          .catch(() => {})
      },
    })
  },
})
