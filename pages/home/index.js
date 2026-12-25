const api = require('../../utils/api')
const fmt = require('../../utils/format')
const ld = require('../../utils/ledger')
const clipboard = require('../../utils/clipboard')

// 六个平级业务模块（顺序与 Web 侧栏一致：待办 → 保管箱 → 证件 → 用车 → 记账 → 订阅）
const MOD_DEFS = [
  { key: 'todo', name: '待办', icon: '📌' },
  { key: 'vault', name: '密码保管箱', icon: '🔐' },
  { key: 'docs', name: '证件卡包', icon: '🪪' },
  { key: 'vehicle', name: '用车管理', icon: '⚡' },
  { key: 'ledger', name: '记账本', icon: '🧾' },
  { key: 'subscriptions', name: '订阅与会员', icon: '💳' },
]

const SOURCE_META = {
  TODO: { icon: '📝', label: '手动待办' },
  BILL: { icon: '🔁', label: '周期账单' },
  INSURANCE: { icon: '🛡️', label: '车辆保险' },
  MAINTENANCE: { icon: '🔧', label: '保养计划' },
  SUBSCRIPTION: { icon: '💳', label: '订阅与会员' },
  DOCUMENT: { icon: '🪪', label: '证件卡包' },
}

function dayText(daysLeft) {
  if (daysLeft === undefined || daysLeft === null) return ''
  if (daysLeft < 0) return '已过 ' + -daysLeft + ' 天'
  if (daysLeft === 0) return '就是今天'
  return '还有 ' + daysLeft + ' 天'
}

function decorateDue(it) {
  const s = SOURCE_META[it.source] || { icon: '📌', label: it.source }
  return {
    key: it.source + '-' + it.refId,
    icon: s.icon,
    sourceLabel: s.label,
    title: it.title || '',
    subtitle: it.subtitle || '',
    dueDate: it.dueDate || '',
    dayText: dayText(it.daysLeft),
    status: it.status || 'OK',
  }
}

Page({
  data: {
    loading: false,
    monthLabel: '',
    monthExpense: '0.00',
    monthIncome: '0.00',

    subCount: 0,
    subYearly: '0.00',
    subSoon: 0,
    docSoon: 0,

    todoSummary: { overdue: 0, soon: 0, total: 0 },
    dueCount: 0,
    dueSub: '暂无到期',
    dueList: [],

    modules: MOD_DEFS.map((m) => Object.assign({}, m, { badge: '' })),

    // 习惯打卡（首页卡片，独立请求，失败不影响其它模块）
    habitIcons: [],

    // 今日提醒（订阅消息候选，独立请求）
    reminderCount: 0,
    reminderQuota: false,
  },

  onShow() {
    this.load()
    this.loadHabits()
    this.loadReminders()
  },

  load() {
    const range = ld.monthRange(ld.monthKey(new Date()))
    this.setData({ loading: true })
    Promise.all([
      api.ledger.stats(range.from, range.to).catch(() => null),
      api.subscription.list({ silent: true }).catch(() => []),
      api.docs.list({ silent: true }).catch(() => []),
      api.todo.board({ silent: true }).catch(() => ({ items: [], summary: {} })),
    ])
      .then((res) => {
        const stats = res[0] || {}
        const subs = res[1] || []
        const docs = res[2] || []
        const board = res[3] || { items: [], summary: {} }

        let subCount = 0
        let subYearly = 0
        let subSoon = 0
        subs.forEach((s) => {
          if (s.enabled === false) return
          subCount += 1
          subYearly += Number(s.yearlyCost || 0)
          if (s.status === 'SOON') subSoon += 1
        })

        let docSoon = 0
        docs.forEach((d) => {
          if (d.enabled === false) return
          if (d.status === 'SOON') docSoon += 1
        })

        const summary = board.summary || {}
        const overdue = summary.overdue || 0
        const soon = summary.soon || 0
        const items = (board.items || [])
          .slice()
          .sort((a, b) => String(a.dueDate || '9999').localeCompare(String(b.dueDate || '9999')))
        const dueList = items.slice(0, 3).map(decorateDue)

        const badges = {
          todo: overdue > 0 ? '逾期 ' + overdue : soon > 0 ? String(soon) : '',
          docs: docSoon > 0 ? String(docSoon) : '',
          subscriptions: subSoon > 0 ? String(subSoon) : '',
        }
        const modules = MOD_DEFS.map((m) =>
          Object.assign({}, m, { badge: badges[m.key] || '' })
        )

        this.setData({
          loading: false,
          monthLabel: range.label || '',
          monthExpense: fmt.money(stats.totalExpense),
          monthIncome: fmt.money(stats.totalIncome),
          subCount: subCount,
          subYearly: fmt.money(subYearly),
          subSoon: subSoon,
          docSoon: docSoon,
          todoSummary: { overdue: overdue, soon: soon, total: summary.total || 0 },
          dueCount: overdue + soon,
          dueSub: overdue > 0 ? '逾期 ' + overdue : soon > 0 ? '即将 ' + soon : '暂无到期',
          dueList: dueList,
          modules: modules,
        })
      })
      .catch(() => this.setData({ loading: false }))
  },

  // ---------- 习惯打卡（首页卡片）----------
  // 独立请求 + 独立 catch：失败只显示空态，不影响首页原有的四个接口
  loadHabits() {
    api.habit
      .today({ silent: true })
      .then((list) => {
        const items = (list || []).map((h) => {
          const target = Math.max(1, Number(h.targetCount || 1))
          const count = Number(h.todayCount || 0)
          return {
            id: h.id,
            icon: h.icon || '💧',
            name: h.name || '',
            todayCount: count,
            targetCount: target,
            done: count >= target,
          }
        })
        this.setData({ habitIcons: items })
      })
      .catch(() => this.setData({ habitIcons: [] }))
  },

  onHabitTap(e) {
    // 长按会先触发 longpress，这里兜底避免长按后又被当成点击打卡
    if (this._habitLongpressAt && Date.now() - this._habitLongpressAt < 800) return

    const id = Number(e.currentTarget.dataset.id)
    const habit = this.data.habitIcons.filter((h) => h.id === id)[0]
    if (!habit) return

    // 乐观更新：图标变亮、计数 +1
    const next = habit.todayCount + 1
    this.patchHabit(id, { todayCount: next, done: next >= habit.targetCount })

    api.habit
      .checkin(id, { mode: 'ADD' })
      .then((r) => {
        const count = r && typeof r.todayCount === 'number' ? r.todayCount : next
        this.patchHabit(id, { todayCount: count, done: count >= habit.targetCount })
      })
      .catch(() => {
        // 失败回滚
        this.patchHabit(id, { todayCount: habit.todayCount, done: habit.done })
        wx.showToast({ title: '打卡失败，已回滚', icon: 'none' })
      })
  },

  patchHabit(id, patch) {
    const list = this.data.habitIcons.map((h) => (h.id === id ? Object.assign({}, h, patch) : h))
    this.setData({ habitIcons: list })
  },

  // ---------- 今日提醒（订阅消息候选）----------
  loadReminders() {
    api.reminder
      .pushCandidates()
      .then((r) => {
        const candidates = (r && r.candidates) || []
        const count = Number((r && r.count) || candidates.length)
        this.setData({ reminderCount: count, reminderQuota: !!(r && r.hasAvailableQuota) })
      })
      .catch(() => {})
  },

  onSubscribeReminder() {
    // 订阅消息模板尚未在公众平台申请，这里不调用 wx.requestSubscribeMessage
    wx.showModal({
      title: '提醒模板待配置',
      content:
        '订阅消息模板还没在公众平台申请，暂时无法开启推送。模板配置完成后，这里会变成「订阅今日提醒」，点击即可授权接收到期提醒。',
      showCancel: false,
      confirmText: '知道了',
    })
  },

  // ---------- 扫一扫 ----------
  onScan() {
    wx.scanCode({
      onlyFromCamera: false,
      success: (res) => {
        this.handleScanResult(res.result)
      },
      fail: (err) => {
        const msg = (err && err.errMsg) || ''
        if (msg.indexOf('cancel') !== -1) {
          wx.showToast({ title: '已取消扫码', icon: 'none' })
          return
        }
        if (msg.indexOf('auth') !== -1 || msg.indexOf('deny') !== -1) {
          wx.showToast({ title: '需要相机权限才能扫码', icon: 'none' })
          return
        }
        wx.showToast({ title: '扫码失败，请重试', icon: 'none' })
      },
    })
  },

  handleScanResult(content) {
    if (!content) return wx.showToast({ title: '无法识别这个二维码', icon: 'none' })
    api.scan
      .parse(content)
      .then((r) => this.routeScan(r, content))
      .catch(() => wx.showToast({ title: '无法识别这个二维码', icon: 'none' }))
  },

  /** 按 suggestedAction 分流处理扫码结果 */
  routeScan(r, content) {
    const action = (r && r.suggestedAction) || 'COPY'
    const parsed = (r && r.parsed) || {}
    const type = (r && r.type) || 'TEXT'

    if (action === 'VAULT_ITEM') {
      // 保管箱编辑页不支持 URL 预填，这里复制链接后提示用户去保管箱粘贴
      const url = parsed.url || content
      this.copyAndToast(url, '已复制链接，去保管箱粘贴')
      return
    }

    if (action === 'DOC_CARD') {
      // 证件卡包当前只有列表页，没有编辑页，复制号码后手动录入
      const num = parsed.numberMasked || parsed.number || content
      this.copyAndToast(num, '已复制号码，去证件卡包录入')
      return
    }

    if (type === 'WIFI') {
      const text = parsed.password || content
      this.copyAndToast(text, (parsed.ssid ? parsed.ssid + ' 密码' : 'WiFi 密码') + '已复制')
      return
    }

    if (type === 'EXPRESS') {
      this.copyAndToast(parsed.number || content, '快递单号已复制')
      return
    }

    this.copyAndToast(parsed.text || content, '内容已复制')
  },

  copyAndToast(text, tip) {
    clipboard
      .copy(text)
      .then((res) => {
        if (res && res.needRetry) {
          wx.showToast({ title: '已授权，请再点一次「扫一扫」', icon: 'none', duration: 2000 })
          return
        }
        wx.showToast({ title: tip, icon: 'none', duration: 2200 })
      })
      .catch((e) => {
        wx.showToast({ title: (e && e.message) || '复制失败', icon: 'none' })
      })
  },

  // ---------- 跳转 ----------
  onGoLedger() {
    wx.switchTab({ url: '/pages/ledger/index/index' })
  },
  onGoVault() {
    wx.switchTab({ url: '/pages/vault/list/index' })
  },
  onGoVehicle() {
    wx.switchTab({ url: '/pages/vehicle/list/index' })
  },
  onGoTodo() {
    wx.navigateTo({ url: '/pages/todo/index' })
  },
  onGoDocs() {
    wx.navigateTo({ url: '/pages/docs/index/index' })
  },
  onGoSubscriptions() {
    wx.navigateTo({ url: '/pages/ledger/subscriptions/index' })
  },
  onGoHabits() {
    wx.navigateTo({ url: '/pages/habits/index' })
  },
  onHabitLongPress(e) {
    // 长按图标进入习惯页；记下时间戳避免松手时又被当成一次打卡
    this._habitLongpressAt = Date.now()
    this.onGoHabits()
  },
  onGoDecision() {
    wx.navigateTo({ url: '/pages/tools/decision/index' })
  },
  onModTap(e) {
    const key = e.currentTarget.dataset.key
    if (key === 'todo') return this.onGoTodo()
    if (key === 'vault') return this.onGoVault()
    if (key === 'docs') return this.onGoDocs()
    if (key === 'vehicle') return this.onGoVehicle()
    if (key === 'ledger') return this.onGoLedger()
    if (key === 'subscriptions') return this.onGoSubscriptions()
  },
})
