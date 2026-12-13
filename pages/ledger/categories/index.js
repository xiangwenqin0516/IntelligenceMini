const api = require('../../../utils/api')
const fmt = require('../../../utils/format')

Page({
  data: {
    loading: false,
    modes: [
      { value: 'EXPENSE', label: '支出' },
      { value: 'INCOME', label: '收入' },
    ],
    mode: 'EXPENSE',
    cats: [],
    sheetVisible: false,
    editing: null,
    submitting: false,
    form: { code: '', name: '', icon: '' },
  },

  onShow() {
    this.load()
  },

  load() {
    this.setData({ loading: true })
    api.ledger
      .listCategories(this.data.mode)
      .then((cats) => {
        this.setData({
          loading: false,
          cats: (cats || []).map((c) =>
            Object.assign({}, c, { amountText: fmt.money(c.amountSpent) })
          ),
        })
      })
      .catch(() => this.setData({ loading: false }))
  },

  noop() {},

  onMode(e) {
    this.setData({ mode: e.currentTarget.dataset.value }, () => this.load())
  },

  onOpenCreate() {
    this.setData({
      sheetVisible: true,
      editing: null,
      form: { code: '', name: '', icon: '' },
    })
  },

  onEdit(e) {
    const code = e.currentTarget.dataset.code
    const cat = this.data.cats.filter((c) => c.code === code)[0]
    if (!cat) return
    this.setData({
      sheetVisible: true,
      editing: cat,
      form: { code: cat.code, name: cat.name || '', icon: cat.icon || '' },
    })
  },

  onCloseSheet() {
    this.setData({ sheetVisible: false })
  },

  onFormInput(e) {
    const field = e.currentTarget.dataset.field
    this.setData({ ['form.' + field]: e.detail.value })
  },

  onSubmit() {
    if (this.data.submitting) return
    const name = (this.data.form.name || '').trim()
    if (!name) return wx.showToast({ title: '请输入类别名称', icon: 'none' })

    const isEdit = !!this.data.editing
    const code = isEdit ? this.data.editing.code : (this.data.form.code || '').trim().toUpperCase()
    if (!isEdit) {
      if (!code) return wx.showToast({ title: '请输入类别代码', icon: 'none' })
      if (!/^[A-Za-z_]+$/.test(code)) {
        return wx.showToast({ title: '代码只能英文或下划线', icon: 'none' })
      }
    }

    const payload = { name: name, icon: (this.data.form.icon || '').trim() }
    if (!isEdit) {
      payload.code = code
      payload.kind = this.data.mode
    }

    this.setData({ submitting: true })
    const req = isEdit
      ? api.ledger.updateCategory(code, payload)
      : api.ledger.createCategory(payload)

    req
      .then(() => {
        this.setData({ submitting: false, sheetVisible: false })
        wx.showToast({ title: isEdit ? '已更新' : '已创建', icon: 'success' })
        this.load()
      })
      .catch((e) => {
        this.setData({ submitting: false })
        wx.showToast({ title: e.message || '保存失败', icon: 'none' })
      })
  },

  onDelete(e) {
    const code = e.currentTarget.dataset.code
    const cat = this.data.cats.filter((c) => c.code === code)[0]
    if (!cat) return

    wx.showModal({
      title: '删除类别？',
      content:
        cat.entryCount > 0
          ? '「' + cat.name + '」下已有 ' + cat.entryCount + ' 笔流水，不能删除'
          : '确定删除「' + cat.name + '」吗？',
      confirmText: '删除',
      confirmColor: '#cf1322',
      success: (res) => {
        if (!res.confirm) return
        api.ledger
          .deleteCategory(code)
          .then(() => {
            wx.showToast({ title: '已删除', icon: 'success' })
            this.load()
          })
          .catch((err) => {
            wx.showToast({ title: err.message || '删除失败', icon: 'none' })
          })
      },
    })
  },
})
