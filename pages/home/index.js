const api = require('../../utils/api')
const fmt = require('../../utils/format')
const ld = require('../../utils/ledger')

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
  },

  onShow() {
    this.load()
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
