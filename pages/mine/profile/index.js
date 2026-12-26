const api = require('../../../utils/api')
const storage = require('../../../utils/storage')
const fmt = require('../../../utils/format')

// 用户名修改冷却天数：一个月内只允许改一次
const USERNAME_COOLDOWN_DAYS = 30

/**
 * 个人资料：修改自己的昵称与用户名。
 *
 * 规则与服务端一致：
 *   - 用户名全局唯一
 *   - 用户名 30 天内只允许改一次（冷却期内输入框置灰并给出下次可改时间）
 *   - 昵称（displayName）不限次数
 */
Page({
  data: {
    loading: true,
    submitting: false,

    username: '',
    displayName: '',
    role: '',
    createdText: '',

    // 服务端当前的值：用来判断「有没有改动」
    // （不能拿 this.data.username 比，因为 onInput 已经把新值写进去了）
    origUsername: '',
    origDisplayName: '',

    // 冷却状态
    usernameLocked: false,
    usernameNextText: '',
    usernameChangedText: '',
  },

  onLoad() {
    this.load()
  },

  onShow() {
    this.load()
  },

  load() {
    this.setData({ loading: true })
    api.auth
      .me()
      .then((u) => {
        const cd = fmt.usernameCooldown(u && u.usernameChangedAt, USERNAME_COOLDOWN_DAYS)
        this.setData({
          loading: false,
          username: (u && u.username) || '',
          displayName: (u && u.displayName) || '',
          origUsername: (u && u.username) || '',
          origDisplayName: (u && u.displayName) || '',
          role: (u && u.role) || '',
          createdText: u && u.createdAt ? fmt.formatDateTime(u.createdAt) : '',
          usernameLocked: cd.locked,
          usernameNextText: cd.nextText,
          usernameChangedText: cd.changedText,
        })
      })
      .catch(() => this.setData({ loading: false }))
  },

  onInput(e) {
    const field = e.currentTarget.dataset.field
    if (field === 'username' && this.data.usernameLocked) return
    this.setData({ [field]: e.detail.value })
  },

  onSave() {
    if (this.data.submitting) return
    const username = (this.data.username || '').trim()
    const displayName = (this.data.displayName || '').trim()
    if (!username) return wx.showToast({ title: '请输入用户名', icon: 'none' })
    if (!/^[a-zA-Z0-9_]{3,50}$/.test(username)) {
      return wx.showToast({ title: '用户名 3-50 位，仅字母数字下划线', icon: 'none' })
    }

    const payload = {}
    // 和「服务端当前的值」比，而不是和输入框里的值比
    if (username !== this.data.origUsername) payload.username = username
    if (displayName !== this.data.origDisplayName) payload.displayName = displayName
    if (!payload.username && !payload.displayName) {
      return wx.showToast({ title: '没有改动', icon: 'none' })
    }

    this.setData({ submitting: true })
    api.auth
      .updateProfile(payload)
      .then((u) => {
        // 本地缓存的用户信息同步更新，返回「我的」页即可看到新昵称
        if (u) storage.setUser(u)
        this.setData({ submitting: false })
        wx.showToast({ title: '已保存', icon: 'success' })
        this.load()
      })
      .catch((e) => {
        this.setData({ submitting: false })
        wx.showToast({ title: (e && e.message) || '保存失败', icon: 'none', duration: 2200 })
      })
  },
})
