const api = require('../../utils/api')
const fmt = require('../../utils/format')

const ROLES = [
  { value: 'USER', label: '普通用户' },
  { value: 'ADMIN', label: '管理员' },
]

Page({
  data: {
    users: [],
    page: 0,
    size: 20,
    totalElements: 0,
    totalPages: 0,
    hasMore: false,
    loading: false,
    sheetVisible: false,
    editing: null,
    submitting: false,
    roles: ROLES,
    roleIndex: 0,
    form: { username: '', password: '', displayName: '', email: '', role: 'USER', status: 1 },
  },

  onShow() {
    this.reload()
  },

  onReachBottom() {
    if (this.data.hasMore && !this.data.loading) this.load(this.data.page + 1, true)
  },

  reload() {
    this.setData({ users: [], page: 0, totalElements: 0, hasMore: false })
    this.load(0, false)
  },

  load(page, append) {
    this.setData({ loading: true })
    api.user
      .list(page, this.data.size)
      .then((res) => {
        const content = (res && res.content) || []
        const list = content.map((u) => {
          const name = u.displayName || u.username || '?'
          return Object.assign({}, u, {
            initial: name.slice(0, 1).toUpperCase(),
            createdText: fmt.formatDateTime(u.createdAt),
            lastLoginText: fmt.formatDateTime(u.lastLoginAt),
          })
        })
        const users = append ? this.data.users.concat(list) : list
        this.setData({
          users,
          page,
          totalElements: res.totalElements || 0,
          totalPages: res.totalPages || 0,
          hasMore: page + 1 < (res.totalPages || 0),
          loading: false,
        })
      })
      .catch(() => this.setData({ loading: false }))
  },

  noop() {},

  onOpenCreate() {
    this.setData({
      sheetVisible: true,
      editing: null,
      roleIndex: 0,
      form: { username: '', password: '', displayName: '', email: '', role: 'USER', status: 1 },
    })
  },

  onEdit(e) {
    const id = Number(e.currentTarget.dataset.id)
    const u = this.data.users.find((x) => x.id === id)
    if (!u) return
    let roleIndex = 0
    ROLES.forEach((r, i) => {
      if (r.value === u.role) roleIndex = i
    })
    this.setData({
      sheetVisible: true,
      editing: u,
      roleIndex,
      form: {
        username: u.username,
        password: '',
        displayName: u.displayName || '',
        email: u.email || '',
        role: u.role,
        status: u.status,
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

  onRoleChange(e) {
    const roleIndex = Number(e.detail.value)
    this.setData({ roleIndex, 'form.role': ROLES[roleIndex].value })
  },

  onStatusChange(e) {
    this.setData({ 'form.status': e.detail.value ? 1 : 0 })
  },

  onSubmit() {
    if (this.data.submitting) return
    const form = this.data.form
    let payload

    if (this.data.editing) {
      payload = {
        displayName: (form.displayName || '').trim(),
        email: (form.email || '').trim(),
        role: form.role,
        status: form.status,
      }
    } else {
      const username = (form.username || '').trim()
      if (!username) return wx.showToast({ title: '请输入用户名', icon: 'none' })
      if (!form.password || form.password.length < 6) {
        return wx.showToast({ title: '密码至少 6 位', icon: 'none' })
      }
      payload = {
        username,
        password: form.password,
        displayName: (form.displayName || '').trim(),
        email: (form.email || '').trim(),
        role: form.role,
        status: form.status,
      }
    }

    this.setData({ submitting: true })
    const req = this.data.editing
      ? api.user.update(this.data.editing.id, payload)
      : api.user.create(payload)

    req
      .then(() => {
        this.setData({ submitting: false, sheetVisible: false })
        wx.showToast({ title: this.data.editing ? '已更新' : '已创建', icon: 'success' })
        this.reload()
      })
      .catch(() => this.setData({ submitting: false }))
  },

  onLongPress(e) {
    const id = Number(e.currentTarget.dataset.id)
    const u = this.data.users.find((x) => x.id === id)
    if (!u) return
    wx.showActionSheet({
      itemList: ['解除锁定', '删除用户'],
      success: (res) => {
        if (res.tapIndex === 0) this.doUnlock(id)
        else if (res.tapIndex === 1) this.doDelete(id, u)
      },
    })
  },

  doUnlock(id) {
    api.user
      .unlock(id)
      .then(() => {
        wx.showToast({ title: '已解锁', icon: 'success' })
        this.reload()
      })
      .catch(() => {})
  },

  doDelete(id, u) {
    wx.showModal({
      title: '确认删除',
      content: '确定删除用户「' + (u.displayName || u.username) + '」吗？',
      confirmText: '删除',
      confirmColor: '#cf1322',
      success: (res) => {
        if (!res.confirm) return
        api.user
          .remove(id)
          .then(() => {
            wx.showToast({ title: '已删除', icon: 'success' })
            this.reload()
          })
          .catch(() => {})
      },
    })
  },
})
