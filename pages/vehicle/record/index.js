const api = require('../../../utils/api')
const fmt = require('../../../utils/format')

/** 电车：把「加油」类别及其扩展字段换成充电口径（kWh / 元每 kWh） */
const EV_FUEL_FIELDS = {
  volumeL: { label: '充电量', unit: 'kWh' },
  pricePerL: { label: '单价', unit: '元/kWh' },
  isFull: { label: '是否充满' },
  station: { label: '充电站' },
}

function isEvFuel(code, isElectric) {
  return isElectric && code === 'FUEL'
}

function evField(field) {
  const patch = EV_FUEL_FIELDS[field.key]
  return patch ? Object.assign({}, field, patch) : field
}

Page({
  data: {
    id: null,
    isEdit: false,
    vehicleId: null,
    /** 车辆能源类型（ELECTRIC 时切换为充电口径） */
    fuelType: '',
    categories: [],
    categoryIndex: 0,
    currentCategoryName: '',
    /** 扁平化的类别特有字段：[{key,label,type,required,unit,options,value,pickIndex}] */
    metaRows: [],
    submitting: false,
    form: {
      occurredAt: '',
      amount: '',
      odometerKm: '',
      description: '',
      notes: '',
      meta: {},
    },
  },

  onLoad(options) {
    const vehicleId = Number(options.vehicleId)
    const id = options.id ? Number(options.id) : null
    const defaultCode = options.categoryCode || ''

    this.setData({ vehicleId, id, isEdit: !!id })

    // 先拿车辆能源类型（电车要把「加油」字段换成充电口径），再加载类别
    const ready = this.loadVehicle()
    // 编辑态必须先等类别加载完成再回填记录，否则 categories 为空时类别会被错置为第 1 个
    if (id) {
      ready.then(() => this.loadCategories(defaultCode, id)).then(() => this.loadRecord(id))
    } else {
      ready.then(() => this.loadCategories(defaultCode, id))
      this.setData({ 'form.occurredAt': fmt.today() })
    }
  },

  /** 读取车辆能源类型（失败不阻塞表单） */
  loadVehicle() {
    return api.vehicle
      .getVehicle(this.data.vehicleId)
      .then((v) => {
        this.setData({ fuelType: (v && v.fuelType) || '' })
      })
      .catch(() => {})
  },

  loadCategories(defaultCode, editingId) {
    return api.expense
      .listCategories()
      .then((cats) => {
        const isElectric = this.data.fuelType === 'ELECTRIC'
        const categories = (cats || []).map((c) => {
          const ev = isEvFuel(c.code, isElectric)
          return Object.assign({}, c, {
            label: (ev ? '⚡' : c.icon || '') + ' ' + (ev ? '充电' : c.name),
          })
        })
        this.setData({ categories })

        if (editingId) return
        let idx = 0
        if (defaultCode) {
          categories.forEach((c, i) => {
            if (c.code === defaultCode) idx = i
          })
        }
        this.applyCategory(idx)
      })
      .catch(() => {})
  },

  loadRecord(id) {
    api.expense
      .listExpenses(this.data.vehicleId)
      .then((list) => {
        const rec = (list || []).find((r) => r.id === id)
        if (!rec) return
        let idx = 0
        this.data.categories.forEach((c, i) => {
          if (c.code === rec.categoryCode) idx = i
        })
        this.setData({
          'form.occurredAt': rec.occurredAt,
          'form.amount': String(rec.amount),
          'form.odometerKm':
            rec.odometerKm === undefined || rec.odometerKm === null ? '' : String(rec.odometerKm),
          'form.description': rec.description || '',
          'form.notes': rec.notes || '',
          'form.meta': Object.assign({}, rec.meta || {}),
        })
        this.applyCategory(idx)
      })
      .catch(() => {})
  },

  /** 切换类别时重建 meta 字段（保留已填写的同名字段值） */
  applyCategory(index) {
    const cat = this.data.categories[index]
    if (!cat) {
      this.setData({ categoryIndex: index, metaRows: [], currentCategoryName: '' })
      return
    }

    let fields = []
    try {
      const parsed = JSON.parse(cat.metaSchema || '{}')
      if (parsed && Array.isArray(parsed.fields)) fields = parsed.fields
    } catch (e) {
      fields = []
    }

    const ev = isEvFuel(cat.code, this.data.fuelType === 'ELECTRIC')
    if (ev) fields = fields.map(evField)

    const prev = this.data.form.meta || {}
    const metaRows = fields.map((f) => {
      const raw = prev[f.key]
      const value = raw === undefined || raw === null ? (f.type === 'boolean' ? false : '') : raw
      let pickIndex = 0
      if (f.type === 'select' && Array.isArray(f.options)) {
        const i = f.options.indexOf(value)
        pickIndex = i >= 0 ? i : 0
      }
      return {
        key: f.key,
        label: f.label,
        type: f.type,
        required: !!f.required,
        unit: f.unit || '',
        options: f.options || [],
        value,
        pickIndex,
      }
    })

    this.setData({
      categoryIndex: index,
      currentCategoryName: ev ? '充电' : cat.name,
      metaRows,
    })
  },

  onCategoryChange(e) {
    this.applyCategory(Number(e.detail.value))
  },

  onFormInput(e) {
    const field = e.currentTarget.dataset.field
    this.setData({ ['form.' + field]: e.detail.value })
  },

  onDateChange(e) {
    this.setData({ 'form.occurredAt': e.detail.value })
  },

  /** 把 metaRows 的当前值回收到 form.meta */
  collectMeta() {
    const meta = {}
    this.data.metaRows.forEach((row) => {
      const v = row.value
      if (v === undefined || v === null || v === '') return
      meta[row.key] = row.type === 'number' ? Number(v) : v
    })
    return meta
  },

  onMetaInput(e) {
    const index = Number(e.currentTarget.dataset.index)
    const rows = this.data.metaRows.slice()
    rows[index] = Object.assign({}, rows[index], { value: e.detail.value })
    this.setData({ metaRows: rows })
  },

  onMetaSwitch(e) {
    const index = Number(e.currentTarget.dataset.index)
    const rows = this.data.metaRows.slice()
    rows[index] = Object.assign({}, rows[index], { value: e.detail.value })
    this.setData({ metaRows: rows })
  },

  onMetaDate(e) {
    const index = Number(e.currentTarget.dataset.index)
    const rows = this.data.metaRows.slice()
    rows[index] = Object.assign({}, rows[index], { value: e.detail.value })
    this.setData({ metaRows: rows })
  },

  onMetaPick(e) {
    const index = Number(e.currentTarget.dataset.index)
    const pickIndex = Number(e.detail.value)
    const rows = this.data.metaRows.slice()
    const row = rows[index]
    const value = row.options[pickIndex]
    rows[index] = Object.assign({}, row, { value, pickIndex })
    this.setData({ metaRows: rows })
  },

  onSubmit() {
    if (this.data.submitting) return
    const cat = this.data.categories[this.data.categoryIndex]
    if (!cat) return wx.showToast({ title: '请选择类别', icon: 'none' })

    const amount = Number(this.data.form.amount)
    if (!amount || amount <= 0) return wx.showToast({ title: '请输入金额', icon: 'none' })

    // 必填校验
    for (var i = 0; i < this.data.metaRows.length; i++) {
      const row = this.data.metaRows[i]
      if (!row.required) continue
      const v = row.value
      if (v === undefined || v === null || v === '') {
        return wx.showToast({ title: '请填写' + row.label, icon: 'none' })
      }
    }

    const meta = this.collectMeta()

    const payload = {
      categoryCode: cat.code,
      occurredAt: this.data.form.occurredAt,
      amount,
      odometerKm:
        this.data.form.odometerKm === '' || this.data.form.odometerKm === undefined
          ? undefined
          : Number(this.data.form.odometerKm),
      description: (this.data.form.description || '').trim(),
      notes: (this.data.form.notes || '').trim(),
      meta: Object.keys(meta).length ? meta : undefined,
    }

    this.setData({ submitting: true })
    const req = this.data.isEdit
      ? api.expense.updateExpense(this.data.id, payload)
      : api.expense.createExpense(this.data.vehicleId, payload)

    req
      .then(() => {
        this.setData({ submitting: false })
        wx.showToast({ title: this.data.isEdit ? '已更新' : '已添加', icon: 'success' })
        setTimeout(() => {
          // 页面栈仅此一页（分享/扫码直达）时 navigateBack 会失败，回退到用车列表
          wx.navigateBack({
            fail: () => wx.switchTab({ url: '/pages/vehicle/list/index' }),
          })
        }, 600)
      })
      .catch(() => this.setData({ submitting: false }))
  },
})
