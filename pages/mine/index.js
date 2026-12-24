const api = require('../../utils/api')
const storage = require('../../utils/storage')

Page({
  data: {
    user: null,
    displayName: '未登录',
    username: '',
    isAdmin: false,
    avatarText: '👤',

    pwdVisible: false,
    pwdSubmitting: false,
    oldPassword: '',
    newPassword: '',
    confirmPassword: '',

    // 微信绑定（账号安全）
    wxLoaded: false,
    wxBound: false,
    wxBoundAt: '',
    wxCanUnbind: false,
    wxSheetVisible: false,
    wxMode: 'bind', // bind | unbind
    wxPassword: '',
    wxSubmitting: false,

    // 待办 / 到期清单摘要
    todoSummary: { overdue: 0, soon: 0, total: 0 },
    todoSub: '查看待办与到期事项',
  },

  onShow() {
    this.refreshUser()
    this.refreshWxBinding()
    this.refreshTodoSummary()
  },

  refreshTodoSummary() {
    api.todo
      .board({ silent: true })
      .then((d) => {
        const s = (d && d.summary) || {}
        const overdue = s.overdue || 0
        const soon = s.soon || 0
        const total = s.total || 0
        let sub = '查看待办与到期事项'
        if (total === 0) sub = '暂无到期事项'
        else if (overdue > 0) sub = '有 ' + overdue + ' 项已逾期'
        else if (soon > 0) sub = soon + ' 项即将到期'
        else sub = '共 ' + total + ' 项待办'
        this.setData({
          todoSummary: { overdue: overdue, soon: soon, total: total },
          todoSub: sub,
        })
      })
      .catch(() => {})
  },

  onGoTodo() {
    wx.navigateTo({ url: '/pages/todo/index' })
  },

  onGoDocs() {
    wx.navigateTo({ url: '/pages/docs/index/index' })
  },

  refreshWxBinding() {
    api.account
      .wxBinding()
      .then((d) => {
        this.setData({
          wxLoaded: true,
          wxBound: !!(d && d.bound),
          wxBoundAt: d && d.wxBoundAt ? String(d.wxBoundAt).replace('T', ' ').slice(0, 16) : '',
          wxCanUnbind: !!(d && d.canUnbind),
        })
      })
      .catch(() => {
        this.setData({ wxLoaded: true })
      })
  },

  refreshUser() {
    const cached = storage.getUser()
    if (cached) this.applyUser(cached)

    api.auth
      .me()
      .then((u) => {
        storage.setUser(u)
        this.applyUser(u)
      })
      .catch(() => {})
  },

  applyUser(u) {
    if (!u) return
    const name = u.displayName || u.username || '用户'
    this.setData({
      user: u,
      username: u.username || '',
      displayName: name,
      isAdmin: u.role === 'ADMIN',
      avatarText: name.slice(0, 1).toUpperCase(),
    })
  },

  noop() {},

  // ---------- 导航 ----------
  onRefreshProfile() {
    this.refreshUser()
    wx.showToast({ title: '已刷新', icon: 'none' })
  },

  onGoUsers() {
    wx.navigateTo({ url: '/pages/admin/users/index' })
  },
  onGoGroups() {
    wx.navigateTo({ url: '/pages/admin/groups/index' })
  },
  onGoRegister() {
    wx.navigateTo({ url: '/pages/register/index' })
  },

  // ---------- 修改密码 ----------
  onChangePassword() {
    this.setData({
      pwdVisible: true,
      oldPassword: '',
      newPassword: '',
      confirmPassword: '',
    })
  },
  onClosePwd() {
    this.setData({ pwdVisible: false })
  },
  onPwdInput(e) {
    const field = e.currentTarget.dataset.field
    this.setData({ [field]: e.detail.value })
  },
  onSubmitPwd() {
    if (this.data.pwdSubmitting) return
    const oldPassword = this.data.oldPassword || ''
    const newPassword = this.data.newPassword || ''
    const confirmPassword = this.data.confirmPassword || ''

    if (!oldPassword) return wx.showToast({ title: '请输入当前密码', icon: 'none' })
    if (newPassword.length < 8 || newPassword.length > 64) {
      return wx.showToast({ title: '新密码需 8-64 位', icon: 'none' })
    }
    if (newPassword !== confirmPassword) return wx.showToast({ title: '两次输入不一致', icon: 'none' })

    this.setData({ pwdSubmitting: true })
    api.auth
      .changePassword(oldPassword, newPassword)
      .then(() => {
        this.setData({ pwdSubmitting: false, pwdVisible: false })
        wx.showToast({ title: '已保存', icon: 'success' })
      })
      .catch((e) => {
        this.setData({ pwdSubmitting: false })
        wx.showToast({ title: e.message || '修改失败', icon: 'none' })
      })
  },

  // ---------- 微信绑定 / 解绑 ----------
  onOpenWxBind() {
    this.setData({ wxSheetVisible: true, wxMode: 'bind', wxPassword: '' })
  },

  onOpenWxUnbind() {
    if (!this.data.wxBound) return
    this.setData({ wxSheetVisible: true, wxMode: 'unbind', wxPassword: '' })
  },

  onCloseWx() {
    this.setData({ wxSheetVisible: false, wxPassword: '' })
  },

  onWxPwdInput(e) {
    this.setData({ wxPassword: e.detail.value })
  },

  onSubmitWx() {
    if (this.data.wxSubmitting) return
    const password = this.data.wxPassword || ''
    if (!password) {
      return wx.showToast({ title: '请输入当前密码', icon: 'none' })
    }

    if (this.data.wxMode === 'unbind') {
      this.setData({ wxSubmitting: true })
      api.account
        .wxUnbind(password)
        .then(() => {
          this.setData({ wxSubmitting: false, wxSheetVisible: false, wxPassword: '' })
          wx.showToast({ title: '已解绑', icon: 'success' })
          this.refreshWxBinding()
        })
        .catch((e) => {
          this.setData({ wxSubmitting: false })
          wx.showToast({ title: this.wxMessageOf(e), icon: 'none', duration: 2200 })
        })
      return
    }

    // 绑定：code 只能用一次且 5 分钟过期，提交时现取
    this.setData({ wxSubmitting: true })
    wx.login({
      success: (res) => {
        if (!res.code) {
          this.setData({ wxSubmitting: false })
          wx.showToast({ title: '未获取到微信登录凭证', icon: 'none' })
          return
        }
        api.account
          .wxBind(res.code, password)
          .then(() => {
            this.setData({ wxSubmitting: false, wxSheetVisible: false, wxPassword: '' })
            wx.showToast({ title: '绑定成功', icon: 'success' })
            this.refreshWxBinding()
          })
          .catch((e) => {
            this.setData({ wxSubmitting: false })
            wx.showToast({ title: this.wxMessageOf(e), icon: 'none', duration: 2200 })
          })
      },
      fail: () => {
        this.setData({ wxSubmitting: false })
        wx.showToast({ title: '微信登录失败', icon: 'none' })
      },
    })
  },

  wxMessageOf(e) {
    switch (e && e.code) {
      case 1007:
        return '当前密码不正确'
      case 1032:
        return '该微信已绑定到另一个账号'
      case 1033:
        return '当前账号已绑定另一个微信号，请先解绑'
      case 1034:
        return '当前账号未绑定微信'
      case 1035:
        return '操作过于频繁，请稍后再试'
      case 1036:
        return '账号没有可用密码，解绑后将无法登录'
      default:
        return (e && e.message) || '操作失败'
    }
  },

  onLogout() {
    wx.showModal({
      title: '退出登录',
      content: '确定要退出当前账号吗？',
      confirmText: '退出',
      cancelText: '取消',
      success: (res) => {
        if (!res.confirm) return
        storage.clearToken()
        wx.reLaunch({ url: '/pages/login/index' })
      },
    })
  },
})
