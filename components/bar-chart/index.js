/**
 * 轻量柱状图（纯 view 实现，不依赖 echarts / canvas）。
 * 用于替代 Web 端 @ant-design/plots 的 Line 图。
 * 数据：[{ label: '2026-01', value: 6.2 }]
 */
Component({
  options: { addGlobalClass: true },
  properties: {
    items: { type: Array, value: [] },
    barHeight: { type: Number, value: 240 },
  },
  data: {
    bars: [],
    max: 0,
  },
  observers: {
    items: function (items) {
      if (!items || !items.length) {
        this.setData({ bars: [], max: 0 })
        return
      }
      var max = 0
      items.forEach(function (i) {
        var v = Number(i.value) || 0
        if (v > max) max = v
      })
      var bars = items.map(function (i) {
        var v = Number(i.value) || 0
        var pct = max > 0 ? (v / max) * 100 : 0
        return {
          label: i.label,
          value: v,
          text: i.text !== undefined ? i.text : String(v),
          height: pct > 0 ? Math.max(3, Math.round(pct)) : 2,
        }
      })
      this.setData({ bars: bars, max: max })
    },
  },
})
