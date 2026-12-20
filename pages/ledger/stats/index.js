const api = require('../../../utils/api')
const fmt = require('../../../utils/format')
const ld = require('../../../utils/ledger')

Page({
  data: {
    month: ld.monthKey(new Date()),
    monthLabel: '',
    loading: false,
    summary: {
      income: '0.00',
      expense: '0.00',
      balance: '0.00',
      avg: '0.00',
      count: 0,
    },
    expenseCats: [],
    incomeCats: [],
    payments: [],
    accounts: [],
    trend: [],
    trendMax: 0,
  },

  onLoad(options) {
    if (options && options.month) this.setData({ month: options.month })
    this.load()
    // onLoad 后紧随的首次 onShow 不再重复请求
    this._skipNextShow = true
  },

  onShow() {
    if (this._skipNextShow) {
      this._skipNextShow = false
      return
    }
    this.load()
  },

  load() {
    const r = ld.monthRange(this.data.month)
    this.setData({ monthLabel: r.label, loading: true })

    api.ledger
      .stats(r.from, r.to)
      .then((s) => {
        s = s || {}
        const byCat = s.byCategory || []
        const expense = byCat.filter((c) => c.kind !== 'INCOME')
        const income = byCat.filter((c) => c.kind === 'INCOME')

        const monthly = s.monthlyTrend || []
        // 全期最大值：所有月份共用同一基准，柱高跨月可比
        let trendMax = 0
        monthly.forEach((m) => {
          trendMax = Math.max(trendMax, Number(m.income || 0), Number(m.expense || 0))
        })
        const trend = monthly.map((m) => ({
          month: m.month,
          label: String(m.month).replace(/^\d{4}-/, ''),
          incomeText: fmt.money(m.income),
          expenseText: fmt.money(m.expense),
          expenseH: this.barH(Number(m.expense || 0), trendMax),
          incomeH: this.barH(Number(m.income || 0), trendMax),
        }))

        this.setData({
          loading: false,
          summary: {
            income: fmt.money(s.totalIncome),
            expense: fmt.money(s.totalExpense),
            balance: fmt.money(s.balance),
            avg: fmt.money(s.avgExpensePerDay),
            count: s.count || 0,
          },
          expenseCats: expense.map((c) =>
            Object.assign({}, c, {
              amountText: fmt.money(c.amount),
              percent: Math.min(100, Number(c.percent || 0)),
            })
          ),
          incomeCats: income.map((c) =>
            Object.assign({}, c, {
              amountText: fmt.money(c.amount),
              percent: Math.min(100, Number(c.percent || 0)),
            })
          ),
          payments: (s.byPaymentMethod || []).map((p) =>
            Object.assign({}, p, {
              amountText: fmt.money(p.amount),
              percent: Math.min(100, Number(p.percent || 0)),
            })
          ),
          accounts: (s.byAccount || []).map((a) =>
            Object.assign({}, a, {
              expenseText: fmt.money(a.expense),
              incomeText: fmt.money(a.income),
              balanceText: fmt.money(a.balance),
            })
          ),
          trend: trend,
          trendMax: trendMax,
        })
      })
      .catch(() => this.setData({ loading: false }))
  },

  /** 相对全期最大值的高度百分比 */
  barH(v, max) {
    const base = Math.max(max, 1)
    return Math.max(3, Math.round((v / base) * 100))
  },

  noop() {},

  onPrevMonth() {
    this.setData({ month: ld.shiftMonth(this.data.month, -1) }, () => this.load())
  },
  onNextMonth() {
    this.setData({ month: ld.shiftMonth(this.data.month, 1) }, () => this.load())
  },
  onThisMonth() {
    this.setData({ month: ld.monthKey(new Date()) }, () => this.load())
  },
})
