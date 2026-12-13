const { getToken } = require('./utils/storage')

App({
  globalData: {
    // 当前登录用户（从 storage 恢复，登录后刷新）
    user: null,
    // 后端地址缓存
    apiBase: '',
    // 隐私授权弹窗组件实例（由 components/privacy-dialog 在 attached 时注册）
    privacyDialogs: [],
  },

  onLaunch() {
    const token = getToken()
    if (!token) {
      // 未登录：直接重定向到登录页，避免页面栈里留下空壳
      wx.reLaunch({ url: '/pages/login/index' })
    }
    this.initPrivacy()
  },

  /**
   * 剪贴板属于微信隐私接口。
   *
   * 若小程序后台《用户隐私保护指引》没有声明「剪贴板」，
   * 真机上 wx.setClipboardData 会直接失败：
   *   setClipboardData:fail api scope is not declared in the privacy agreement (errno 112)
   *
   * 这里监听授权事件：
   *   - 页面挂了 privacy-dialog 组件 -> 用自己的弹窗，文案说明为什么要用剪贴板
   *   - 没挂载 -> 不响应，微信会自动弹官方隐私弹窗兜底
   *
   * 后台配置位置：微信公众平台 -> 设置 -> 服务内容声明 -> 用户隐私保护指引
   *   -> 增加信息类型 -> 勾选「剪贴板」-> 填使用目的 -> 生成并提交
   * 声明后约 5 分钟生效。
   */
  initPrivacy() {
    if (!wx.onNeedPrivacyAuthorization) return
    wx.onNeedPrivacyAuthorization((resolve) => {
      const dialogs = this.globalData.privacyDialogs || []
      if (dialogs.length) {
        // 取最后注册的（页面栈最上层），否则弹窗会出现在被压住的页面上
        dialogs[dialogs.length - 1].show(resolve)
      }
      // 没有承载弹窗时不调用 resolve，交给微信官方弹窗兜底
    })
  },

  onError(err) {
    console.error('[app error]', err)
  },
})
