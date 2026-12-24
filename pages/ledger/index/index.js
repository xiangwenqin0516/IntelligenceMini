const api = require('../../../utils/api')
const fmt = require('../../../utils/format')
const ld = require('../../../utils/ledger')

Page({
  data: {
    month: ld.monthKey(new Date()),
    monthLabel: '',
    loading: false,
    accounts: [],
    totalBalance: '0.00',
    groups: [],
    filters: [
      { value: 'ALL', label: '全部' },
      { value: 'EXPENSE', label: '支出' },
      { value: 'INCOME', label: '收入' },
      { value: 'TRANSFER', label: '转账' },
    ],
    filter: 'ALL',
    summary: { income: '0.00', expense: '0.00', balance: '0.00' },
    budgets: [],
  },

  onShow() {
    this.load()
  },

  load() {
    this.setData({ loading: true })
    const r = ld.monthRange(this.data.month)
    this.setData({ monthLabel: r.label })

    Promise.all([
      api.ledger.listAccounts(),
      api.ledger.listEntries({ from: r.from, to: r.to }),
      api.ledger.stats(r.from, r.to),
      api.ledger.listBudgets(this.data.month),
    ])
      .then((res) => {
        const accounts = res[0] || []
        const entries = res[1] || []
        const stats = res[2] || {}
        const budgets = res[3] || []

        let total = 0
        accounts.forEach((a) => {
          total += Number(a.balance || 0)
        })

        const filtered =
          this.data.filter === 'ALL'
            ? entries
            : entries.filter((e) => e.type === this.data.filter)

        this.setData({
          loading: false,
          accounts: accounts.map((a) =>
            Object.assign({}, a, {
              balanceText: fmt.money(a.balance),
              negative: Number(a.balance || 0) < 0,
              typeLabel: ld.accountTypeLabel(a.type),
            })
          ),
          totalBalance: fmt.money(total),
          groups: ld.groupEntries(filtered),
          summary: {
            income: fmt.money(stats.totalIncome),
            expense: fmt.money(stats.totalExpense),
            balance: fmt.money(stats.balance),
          },
          budgets: budgets.map((b) => ({
            id: b.id,
            label:
              b.scope === 'CATEGORY'
                ? (b.categoryIcon || '') + (b.categoryName || b.categoryCode)
                : '总预算',
            periodText: ld.PERIOD_LABELS[b.period] || b.period,
            usedText: fmt.money(b.used),
            amountText: fmt.money(b.amount),
            percent: Math.min(100, Number(b.usagePercent || 0)),
            status: b.status,
            statusText:
              b.status === 'OVER' ? '超支' : b.status === 'WARNING' ? '接近上限' : '正常',
            statusClass:
              b.status === 'OVER'
                ? 'lg-budget--over'
                : b.status === 'WARNING'
                  ? 'lg-budget--warn'
                  : '',
          })),
        })
      })
      .catch(() => this.setData({ loading: false }))
  },

  noop() {},

  // ---------- 月份切换 ----------
  onPrevMonth() {
    this.setData({ month: ld.shiftMonth(this.data.month, -1) }, () => this.load())
  },
  onNextMonth() {
    this.setData({ month: ld.shiftMonth(this.data.month, 1) }, () => this.load())
  },
  onThisMonth() {
    this.setData({ month: ld.monthKey(new Date()) }, () => this.load())
  },

  // ---------- 类型筛选 ----------
  onFilter(e) {
    this.setData({ filter: e.currentTarget.dataset.value }, () => this.load())
  },

  // ---------- 导航 ----------
  onAddEntry() {
    wx.navigateTo({ url: '/pages/ledger/entry/index' })
  },
  onQuickEntry() {
    wx.navigateTo({ url: '/pages/ledger/quick/index' })
  },
  onGoBills() {
    wx.navigateTo({ url: '/pages/ledger/bills/index' })
  },
  onGoSubscriptions() {
    wx.navigateTo({ url: '/pages/ledger/subscriptions/index' })
  },
  onGoAsk() {
    wx.navigateTo({ url: '/pages/ledger/ask/index' })
  },
  onGoStats() {
    wx.navigateTo({ url: '/pages/ledger/stats/index?month=' + this.data.month })
  },
  onGoBudgets() {
    wx.navigateTo({ url: '/pages/ledger/budgets/index?month=' + this.data.month })
  },
  onGoAccounts() {
    wx.navigateTo({ url: '/pages/ledger/accounts/index' })
  },
  onGoCategories() {
    wx.navigateTo({ url: '/pages/ledger/categories/index' })
  },
  onEntryTap(e) {
    const id = e.currentTarget.dataset.id
    wx.navigateTo({ url: '/pages/ledger/entry/index?id=' + id })
  },
})
