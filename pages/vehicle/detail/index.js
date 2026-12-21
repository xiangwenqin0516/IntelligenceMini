const api = require('../../../utils/api')
const fmt = require('../../../utils/format')

const LABEL_MAP = {
  GASOLINE_92: '92# 汽油',
  GASOLINE_95: '95# 汽油',
  GASOLINE_98: '98# 汽油',
  DIESEL: '柴油',
  ELECTRIC: '电',
  HYBRID: '混动',
}

Page({
  data: {
    id: null,
    vehicle: null,
    categories: [],
    expenses: [],
    stats: null,
    statItems: [],
    byCategory: [],
    chartData: [],
    chartBars: [],
    chartAnchor: '',
    monthlyDetail: [],
    from: '',
    to: '',
    loading: false,
  },

  onLoad(options) {
    const id = Number(options.id)
    this.setData({ id })
    this.load()
  },

  onShow() {
    if (this.data.vehicle) this.load()
  },

  load() {
    this.setData({ loading: true })
    const vid = this.data.id
    const from = this.data.from || undefined
    const to = this.data.to || undefined

    Promise.all([
      api.vehicle.getVehicle(vid),
      api.expense.listCategories(),
      api.expense.listExpenses(vid),
      api.expense.stats(vid, from, to),
    ])
      .then((res) => {
        const vehicle = res[0]
        const categories = res[1] || []
        const expenses = res[2] || []
        const stats = res[3]

        const isElectric = vehicle.fuelType === 'ELECTRIC'
        const catMap = {}
        categories.forEach((c) => {
          catMap[c.code] = c
        })

        // 电车：FUEL 类别在界面上按「充电」展示
        const catName = (code, c) =>
          isElectric && code === 'FUEL' ? '充电' : (c ? c.name : code)
        const catIcon = (code, c) =>
          isElectric && code === 'FUEL' ? '⚡' : (c ? c.icon || '' : '')

        const unit = isElectric ? 'kWh/100km' : 'L/100km'

        const list = expenses.map((r) => {
          const c = catMap[r.categoryCode]
          return {
            id: r.id,
            categoryCode: r.categoryCode,
            categoryLabel: c
              ? (catIcon(r.categoryCode, c) ? catIcon(r.categoryCode, c) + ' ' : '') +
                catName(r.categoryCode, c)
              : r.categoryCode,
            isSystem: c ? !!c.isSystem : false,
            occurredAt: r.occurredAt,
            amountText: fmt.money(r.amount),
            odometerKm: r.odometerKm,
            description: r.description || '',
            notes: r.notes || '',
            consumptionText:
              r.fuelConsumptionLPer100km === null || r.fuelConsumptionLPer100km === undefined
                ? ''
                : fmt.num(r.fuelConsumptionLPer100km) + ' ' + unit,
          }
        })

        // ---- 统计 ----
        const statItems = stats
          ? [
              { label: '总花费', value: '¥ ' + fmt.money(stats.totalSpent), color: '#cf1322' },
              { label: '总记录数', value: stats.totalCount + ' 条' },
              { label: '总行驶公里', value: fmt.thousands(stats.totalDistanceKm) + ' km' },
              {
                label: (isElectric ? '平均电耗 (' : '平均油耗 (') + unit + ')',
                value:
                  stats.avgConsumptionLPer100km === null ||
                  stats.avgConsumptionLPer100km === undefined
                    ? '—'
                    : fmt.num(stats.avgConsumptionLPer100km),
                color: '#1677ff',
              },
            ]
          : []

        const byCategory = []
        if (stats && stats.byCategory) {
          Object.keys(stats.byCategory).forEach((code) => {
            const cat = stats.byCategory[code]
            const c = catMap[code]
            byCategory.push({
              code,
              name: catName(code, c),
              count: cat.count,
              spentText: fmt.money(cat.spent),
            })
          })
        }

        // 月度花费柱状图（用 totalSpent，避免 Web 端按类别总额推算每月的口径错误）
        const trend = (stats && stats.monthlyTrend) || []
        const chartData = trend.map((m) => ({
          label: m.month.slice(2),
          value: Number(m.totalSpent) || 0,
          text: fmt.money(m.totalSpent),
        }))

        // 柱状图高度按最大值归一化（原先由 bar-chart 组件的 observer 计算，现内联到页面）
        // 直接给 rpx 高度：图表改成横向滚动 + 固定列宽后，每列高度与柱子高度需各自确定
        const CHART_BAR_MAX = 140 // rpx
        let chartMax = 0
        chartData.forEach((i) => {
          if (i.value > chartMax) chartMax = i.value
        })
        const chartBars = chartData.map((i) => {
          const pct = chartMax > 0 ? i.value / chartMax : 0
          return {
            label: i.label,
            text: i.text,
            heightRpx: pct > 0 ? Math.max(6, Math.round(pct * CHART_BAR_MAX)) : 4,
          }
        })

        // 月度明细：与费用记录一致倒序（最新月份在前），默认收起
        const monthlyDetail = trend
          .map((m) => {
            const cats = []
            const by = m.byCategory || {}
            Object.keys(by).forEach((code) => {
              if (!by[code]) return
              const c = catMap[code]
              cats.push({ code, name: catName(code, c), text: fmt.money(by[code]) })
            })
            return {
              month: m.month,
              totalSpentText: fmt.money(m.totalSpent),
              cats,
              expanded: false,
            }
          })
          .reverse()

        this.setData({
          loading: false,
          vehicle: Object.assign({}, vehicle, {
            fuelTypeLabel: LABEL_MAP[vehicle.fuelType] || vehicle.fuelType,
          }),
          categories,
          expenses: list,
          stats,
          statItems,
          byCategory,
          chartData,
          chartBars,
          chartAnchor: chartBars.length ? 'col-' + (chartBars.length - 1) : '',
          monthlyDetail,
        })
      })
      .catch(() => this.setData({ loading: false }))
  },

  /** 展开 / 收起某个月份的类别明细 */
  onToggleMonth(e) {
    const index = Number(e.currentTarget.dataset.index)
    const list = this.data.monthlyDetail.slice()
    const target = list[index]
    if (!target || !target.cats || !target.cats.length) return
    list[index] = Object.assign({}, target, { expanded: !target.expanded })
    this.setData({ monthlyDetail: list })
  },

  onFromChange(e) {
    this.setData({ from: e.detail.value }, () => this.load())
  },

  onToChange(e) {
    this.setData({ to: e.detail.value }, () => this.load())
  },

  onClearRange() {
    this.setData({ from: '', to: '' }, () => this.load())
  },

  onAddRecord() {
    wx.navigateTo({
      url: '/pages/vehicle/record/index?vehicleId=' + this.data.id,
    })
  },

  onEditRecord(e) {
    wx.navigateTo({
      url:
        '/pages/vehicle/record/index?vehicleId=' +
        this.data.id +
        '&id=' +
        e.currentTarget.dataset.id,
    })
  },

  onDeleteRecord(e) {
    const id = Number(e.currentTarget.dataset.id)
    wx.showModal({
      title: '删除此条记录？',
      content: '此操作不可撤销。',
      confirmText: '删除',
      confirmColor: '#cf1322',
      success: (res) => {
        if (!res.confirm) return
        api.expense
          .deleteExpense(id)
          .then(() => {
            wx.showToast({ title: '已删除', icon: 'success' })
            this.load()
          })
          .catch(() => {})
      },
    })
  },

  onGoList() {
    wx.navigateBack()
  },
})
