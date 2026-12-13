const api = require('../../../utils/api')

const FIELD_TYPES = [
  { value: 'string', label: '文本' },
  { value: 'number', label: '数字' },
  { value: 'boolean', label: '布尔' },
  { value: 'date', label: '日期' },
  { value: 'select', label: '下拉' },
  { value: 'text', label: '长文本' },
]

function parseFields(json) {
  try {
    const o = JSON.parse(json || '{}')
    return Array.isArray(o.fields) ? o.fields : []
  } catch (e) {
    return []
  }
}

function typeIndex(t) {
  let idx = 0
  FIELD_TYPES.forEach((x, i) => {
    if (x.value === t) idx = i
  })
  return idx
}

Page({
  data: {
    categories: [],
    loading: false,
    sheetVisible: false,
    editing: null,
    submitting: false,
    form: { code: '', name: '', icon: '' },
    fields: [],
    fieldTypes: FIELD_TYPES,
  },

  onShow() {
    this.load()
  },

  load() {
    this.setData({ loading: true })
    api.expense
      .listCategories()
      .then((cats) => {
        const list = (cats || []).map((c) =>
          Object.assign({}, c, { fieldCount: parseFields(c.metaSchema).length })
        )
        this.setData({ categories: list, loading: false })
      })
      .catch(() => this.setData({ loading: false }))
  },

  noop() {},

  onOpenCreate() {
    this.setData({
      sheetVisible: true,
      editing: null,
      form: { code: '', name: '', icon: '' },
      fields: [],
    })
  },

  onEdit(e) {
    const code = e.currentTarget.dataset.code
    const cat = this.data.categories.find((c) => c.code === code)
    if (!cat) return

    const fields = parseFields(cat.metaSchema).map((f) => ({
      key: f.key || '',
      label: f.label || '',
      type: f.type || 'string',
      typeIndex: typeIndex(f.type || 'string'),
      required: !!f.required,
      unit: f.unit || '',
      options: Array.isArray(f.options) ? f.options : [],
      optionsText: Array.isArray(f.options) ? f.options.join(',') : '',
    }))

    this.setData({
      sheetVisible: true,
      editing: cat,
      form: { code: cat.code, name: cat.name || '', icon: cat.icon || '' },
      fields,
    })
  },

  onCloseSheet() {
    this.setData({ sheetVisible: false })
  },

  onFormInput(e) {
    const field = e.currentTarget.dataset.field
    this.setData({ ['form.' + field]: e.detail.value })
  },

  // ---------- 扩展字段编辑 ----------
  onAddField() {
    const fields = this.data.fields.concat([
      { key: '', label: '', type: 'string', typeIndex: 0, required: false, unit: '', options: [], optionsText: '' },
    ])
    this.setData({ fields })
  },

  onRemoveField(e) {
    const index = Number(e.currentTarget.dataset.index)
    const fields = this.data.fields.filter((_, i) => i !== index)
    this.setData({ fields })
  },

  onFieldInput(e) {
    const index = Number(e.currentTarget.dataset.index)
    const field = e.currentTarget.dataset.field
    const fields = this.data.fields.slice()
    fields[index] = Object.assign({}, fields[index], { [field]: e.detail.value })
    this.setData({ fields })
  },

  onFieldType(e) {
    const index = Number(e.currentTarget.dataset.index)
    const typeIndexValue = Number(e.detail.value)
    const fields = this.data.fields.slice()
    fields[index] = Object.assign({}, fields[index], {
      typeIndex: typeIndexValue,
      type: FIELD_TYPES[typeIndexValue].value,
    })
    this.setData({ fields })
  },

  onFieldRequired(e) {
    const index = Number(e.currentTarget.dataset.index)
    const fields = this.data.fields.slice()
    fields[index] = Object.assign({}, fields[index], { required: e.detail.value })
    this.setData({ fields })
  },

  // ---------- 提交 ----------
  onSubmit() {
    if (this.data.submitting) return
    const name = (this.data.form.name || '').trim()
    if (!name) return wx.showToast({ title: '请输入显示名称', icon: 'none' })

    const code = this.data.editing ? this.data.editing.code : (this.data.form.code || '').trim().toUpperCase()
    if (!code) return wx.showToast({ title: '请输入类别代码', icon: 'none' })
    if (!/^[A-Za-z_]+$/.test(code)) return wx.showToast({ title: '代码只能英文或下划线', icon: 'none' })

    const fields = this.data.fields.map((f) => {
      const out = {
        key: (f.key || '').trim(),
        label: (f.label || '').trim(),
        type: f.type,
        required: !!f.required,
      }
      if (f.unit) out.unit = f.unit
      if (f.type === 'select') {
        out.options = (f.optionsText || '')
          .split(',')
          .map((s) => s.trim())
          .filter((s) => s !== '')
      }
      return out
    })

    const bad = fields.filter((f) => !f.key || !f.label)
    if (bad.length) return wx.showToast({ title: '扩展字段需要 key 和显示名', icon: 'none' })

    const metaSchema = JSON.stringify({ fields })
    const payload = {
      name,
      icon: (this.data.form.icon || '').trim(),
      metaSchema,
    }

    this.setData({ submitting: true })
    const req = this.data.editing
      ? api.expense.updateCategory(code, payload)
      : api.expense.createCategory({
          code: code,
          name: name,
          icon: payload.icon,
          metaSchema,
        })

    req
      .then(() => {
        this.setData({ submitting: false, sheetVisible: false })
        wx.showToast({ title: this.data.editing ? '已更新' : '已创建', icon: 'success' })
        this.load()
      })
      .catch(() => this.setData({ submitting: false }))
  },

  onDelete(e) {
    const code = e.currentTarget.dataset.code
    const cat = this.data.categories.find((c) => c.code === code)
    if (!cat) return

    wx.showModal({
      title: '删除自定义类别？',
      content: '「' + cat.name + '」下的所有费用记录也会被删除',
      confirmText: '删除',
      confirmColor: '#cf1322',
      success: (res) => {
        if (!res.confirm) return
        api.expense
          .deleteCategory(code)
          .then(() => {
            wx.showToast({ title: '已删除', icon: 'success' })
            this.load()
          })
          .catch(() => {})
      },
    })
  },
})
