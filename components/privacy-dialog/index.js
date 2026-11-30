/**
 * 隐私授权弹窗。
 *
 * 背景：剪贴板（wx.setClipboardData）属于微信隐私接口。
 * 若小程序后台《用户隐私保护指引》里没有声明「剪贴板」，
 * 真机上调用会直接失败：
 *   setClipboardData:fail api scope is not declared in the privacy agreement (errno 112)
 *
 * 流程：
 *   1. app.js 监听 wx.onNeedPrivacyAuthorization，拿到 resolve 回调
 *   2. 把 resolve 交给本组件（组件 attached 时把自己注册进 app.globalData.privacyDialogs）
 *   3. 用户点「同意并继续」-> 触发 open-type="agreePrivacyAuthorization"
 *      -> bindagreeprivacyauthorization 回调里 resolve({ event: 'agree' })
 *      -> wx.requirePrivacyAuthorize 的 success 回调触发 -> 重新复制
 *
 * 注意：<button open-type="agreePrivacyAuthorization"> 是微信规定的同意入口，
 * 不能用普通的 tap 回调代替。
 */
Component({
  options: { addGlobalClass: true },

  data: {
    visible: false,
  },

  lifetimes: {
    attached() {
      const app = getApp()
      if (!app.globalData) app.globalData = {}
      if (!app.globalData.privacyDialogs) app.globalData.privacyDialogs = []
      app.globalData.privacyDialogs.push(this)
    },
    detached() {
      const app = getApp()
      if (app.globalData && app.globalData.privacyDialogs) {
        app.globalData.privacyDialogs = app.globalData.privacyDialogs.filter((d) => d !== this)
      }
    },
  },

  methods: {
    /** 由 app.js 的 onNeedPrivacyAuthorization 回调调用 */
    show(resolve) {
      this._privacyResolve = resolve
      this.setData({ visible: true })
    },

    onAgree() {
      if (this._privacyResolve) {
        this._privacyResolve({ buttonId: 'agree-btn', event: 'agree' })
      }
      this._privacyResolve = null
      this.setData({ visible: false })
    },

    onDisagree() {
      if (this._privacyResolve) {
        this._privacyResolve({ event: 'disagree' })
      }
      this._privacyResolve = null
      this.setData({ visible: false })
    },

    onOpenContract() {
      wx.openPrivacyContract({
        fail: function () {
          wx.showToast({ title: '暂时无法打开隐私协议', icon: 'none' })
        },
      })
    },

    noop() {},
  },
})
