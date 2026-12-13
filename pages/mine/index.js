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
  },

  onShow() {
    this.refreshUser()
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
  onGoLedger() {
    wx.navigateTo({ url: '/pages/ledger/index/index' })
  },
  onGoLedgerStats() {
    wx.navigateTo({ url: '/pages/ledger/stats/index' })
  },
  onGoLedgerBudgets() {
    wx.navigateTo({ url: '/pages/ledger/budgets/index' })
  },
  onGoLedgerAccounts() {
    wx.navigateTo({ url: '/pages/ledger/accounts/index' })
  },
  onGoLedgerCategories() {
    wx.navigateTo({ url: '/pages/ledger/categories/index' })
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
    if (newPassword.length < 6) return wx.showToast({ title: '新密码至少 6 位', icon: 'none' })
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
