const api = require('../../../utils/api')
const fmt = require('../../../utils/format')

const EXAMPLES = ['上个月餐饮花了多少', '本月支出多少', '今年一共花了多少']

const PERIODS = [
  { value: 'weekly', label: '周报' },
  { value: 'monthly', label: '月报' },
]

const EMPTY_STAT = { from: '', to: '', expenseText: '0.00', incomeText: '0.00', balanceText: '0.00', count: 0 }

function statOf(d) {
  const o = d || {}
  return {
    from: o.from || '',
    to: o.to || '',
    expenseText: fmt.money(o.totalExpense),
    incomeText: fmt.money(o.totalIncome),
    balanceText: fmt.money(o.balance),
    count: Number(o.count || 0),
  }
}

/** 周报 / 月报响应 -> 模板视图模型 */
function decorateReport(r) {
  const d = r || {}
  const tops = (d.topCategories || []).map((c) => {
    const percent = Number(c.percent || 0)
    return {
      code: c.code || c.name || String(percent),
      name: c.name || c.code || '其他',
      icon: c.icon || '•',
      amountText: fmt.money(c.amount),
      percent: Math.max(0, Math.min(100, percent)),
      percentText: fmt.num(percent, 1),
      count: Number(c.count || 0),
    }
  })
  return {
    period: d.period || '',
    from: d.from || '',
    to: d.to || '',
    title: d.title || (d.period === 'weekly' ? '周报' : '月报'),
    incomeText: fmt.money(d.totalIncome),
    expenseText: fmt.money(d.totalExpense),
    balanceText: fmt.money(d.balance),
    count: Number(d.count || 0),
    avgText: fmt.money(d.avgExpensePerDay),
    topCategories: tops,
    narrative: d.narrative || '',
    generatedText: d.generatedAt ? fmt.formatDateTime(d.generatedAt) : '',
  }
}

Page({
  data: {
    // 问账
    question: '',
    examples: EXAMPLES,
    asking: false,
    asked: false,
    answer: '',
    stat: EMPTY_STAT,
    askError: '',

    // 周报 / 月报
    periods: PERIODS,
    period: 'monthly',
    reportDate: fmt.today(),
    today: fmt.today(),
    reportLoading: false,
    reportLoaded: false,
    report: {},
    reportError: '',
  },

  // ---------- 问账 ----------
  onQuestion(e) {
    this.setData({ question: e.detail.value })
  },

  onExample(e) {
    this.setData({ question: e.currentTarget.dataset.q || '' })
  },

  onAsk() {
    if (this.data.asking) return
    const question = (this.data.question || '').trim()
    if (!question) return wx.showToast({ title: '先输入要问的问题', icon: 'none' })

    this.setData({ asking: true, askError: '' })
    api.ledger
      .ask(question)
      .then((r) => {
        const d = r || {}
        this.setData({
          asking: false,
          asked: true,
          answer: d.answer || '',
          stat: statOf(d),
        })
      })
      .catch((e) => {
        this.setData({ asking: false, askError: (e && e.message) || '提问失败，请稍后再试' })
      })
  },

  // ---------- 周报 / 月报 ----------
  onPeriod(e) {
    this.setData({ period: e.currentTarget.dataset.value })
  },

  onReportDate(e) {
    this.setData({ reportDate: e.detail.value })
  },

  onClearReportDate() {
    this.setData({ reportDate: '' })
  },

  onReport() {
    if (this.data.reportLoading) return
    this.setData({ reportLoading: true, reportError: '' })
    api.ledger
      .report(this.data.period, this.data.reportDate || '')
      .then((r) => {
        this.setData({ reportLoading: false, reportLoaded: true, report: decorateReport(r) })
      })
      .catch((e) => {
        this.setData({ reportLoading: false, reportError: (e && e.message) || '生成失败，请稍后再试' })
      })
  },
})
