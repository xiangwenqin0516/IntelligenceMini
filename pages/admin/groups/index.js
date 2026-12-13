const api = require('../../../utils/api')
const fmt = require('../../../utils/format')

Page({
  data: {
    groups: [],
    loading: false,
    sheetVisible: false,
    editing: null,
    submitting: false,
    form: { name: '', description: '' },

    memberVisible: false,
    currentGroup: null,
    members: [],
    loadingMembers: false,
  },

  onShow() {
    this.load()
  },

  load() {
    this.setData({ loading: true })
    api.group
      .list()
      .then((list) => {
        const groups = (list || []).map((g) =>
          Object.assign({}, g, {
            memberCount: (g.memberIds || []).length,
            updatedText: fmt.formatDateTime(g.updatedAt),
          })
        )
        this.setData({ groups, loading: false })
      })
      .catch(() => this.setData({ loading: false }))
  },

  noop() {},

  onOpenCreate() {
    this.setData({ sheetVisible: true, editing: null, form: { name: '', description: '' } })
  },

  onEdit(e) {
    const id = Number(e.currentTarget.dataset.id)
    const g = this.data.groups.find((x) => x.id === id)
    if (!g) return
    this.setData({
      sheetVisible: true,
      editing: g,
      form: { name: g.name || '', description: g.description || '' },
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
    if (!name) return wx.showToast({ title: '请输入名称', icon: 'none' })

    const payload = { name, description: (this.data.form.description || '').trim() }
    this.setData({ submitting: true })
    const req = this.data.editing
      ? api.group.update(this.data.editing.id, payload)
      : api.group.create(payload)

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
    const g = this.data.groups.find((x) => x.id === id)
    if (!g) return
    wx.showModal({
      title: '确认删除',
      content: '确定删除用户组「' + g.name + '」吗？',
      confirmText: '删除',
      confirmColor: '#cf1322',
      success: (res) => {
        if (!res.confirm) return
        api.group
          .remove(id)
          .then(() => {
            wx.showToast({ title: '已删除', icon: 'success' })
            this.load()
          })
          .catch(() => {})
      },
    })
  },

  // ---------- 成员管理 ----------
  onManageMembers(e) {
    const id = Number(e.currentTarget.dataset.id)
    const g = this.data.groups.find((x) => x.id === id)
    if (!g) return

    this.setData({ memberVisible: true, currentGroup: g, loadingMembers: true, members: [] })

    api.user
      .list(0, 200)
      .then((res) => {
        const content = (res && res.content) || []
        const memberIds = g.memberIds || []
        const members = content.map((u) =>
          Object.assign({}, u, { inGroup: memberIds.indexOf(u.id) !== -1 })
        )
        this.setData({ members, loadingMembers: false })
      })
      .catch(() => this.setData({ loadingMembers: false }))
  },

  onCloseMembers() {
    this.setData({ memberVisible: false, currentGroup: null, members: [] })
  },

  onToggleMember(e) {
    const id = Number(e.currentTarget.dataset.id)
    const g = this.data.currentGroup
    if (!g) return
    const m = this.data.members.find((x) => x.id === id)
    if (!m) return

    const members = this.data.members.slice()
    const target = members.find((x) => x.id === id)
    target.inGroup = !target.inGroup
    this.setData({ members })

    const req = target.inGroup
      ? api.group.addMember(g.id, id)
      : api.group.removeMember(g.id, id)

    req
      .then((updated) => {
        // 后端返回最新的组信息，同步成员数
        if (updated && updated.memberIds) {
          const groups = this.data.groups.map((x) =>
            x.id === g.id ? Object.assign({}, x, { memberCount: updated.memberIds.length }) : x
          )
          this.setData({
            groups,
            currentGroup: Object.assign({}, g, {
              memberIds: updated.memberIds,
              memberCount: updated.memberIds.length,
            }),
          })
        }
      })
      .catch(() => {
        // 失败则回滚本地状态
        const rollback = this.data.members.slice()
        const t = rollback.find((x) => x.id === id)
        if (t) t.inGroup = !t.inGroup
        this.setData({ members: rollback })
      })
  },
})
