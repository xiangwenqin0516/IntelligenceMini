/**
 * 随机决定器（纯本地，不依赖后端）
 *
 * 候选项持久化到 storage（decision_items），抽取历史持久化到 decision_history。
 * 抽取模式：随机抽取（等概率）/ 加权随机（按权重）/ 排除已选（抽中过的本轮不再参与）。
 */

const ITEMS_KEY = 'decision_items'
const HISTORY_KEY = 'decision_history'
const MAX_HISTORY = 10

const EMOJIS = ['🎯', '🍜', '🎬', '🏃', '💰', '🧠', '🎲', '☕', '🎮', '🛒', '✈️', '🧹', '🛋️', '🗑️', '📺', '🎧']
const WEIGHTS = [1, 2, 3, 5]

const TEMPLATES = [
  {
    key: 'who',
    name: '谁做什么',
    icon: '🧹',
    items: [
      { icon: '🧹', text: '我洗碗', weight: 1 },
      { icon: '🗑️', text: '我倒垃圾', weight: 1 },
      { icon: '🛋️', text: '我拖地', weight: 1 },
    ],
  },
  {
    key: 'eat',
    name: '吃什么',
    icon: '🍜',
    items: [
      { icon: '🍜', text: '面条', weight: 1 },
      { icon: '🍲', text: '火锅', weight: 1 },
      { icon: '🍚', text: '盖饭', weight: 1 },
      { icon: '🍢', text: '烧烤', weight: 1 },
    ],
  },
  {
    key: 'go',
    name: '去哪儿',
    icon: '🏞️',
    items: [
      { icon: '🏞️', text: '公园', weight: 1 },
      { icon: '🏬', text: '商场', weight: 1 },
      { icon: '🏠', text: '在家', weight: 1 },
      { icon: '🎬', text: '看电影', weight: 1 },
    ],
  },
]

function nowText() {
  const d = new Date()
  const pad = function (n) {
    return n < 10 ? '0' + n : '' + n
  }
  return (
    pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes())
  )
}

function uid() {
  return Date.now() + '_' + Math.floor(Math.random() * 100000)
}

/** 加权抽取：权重全为 0 时退化为等概率 */
function weightedPick(list) {
  let total = 0
  list.forEach(function (it) {
    total += Math.max(0, Number(it.weight) || 0)
  })
  if (total <= 0) return list[Math.floor(Math.random() * list.length)]

  let r = Math.random() * total
  for (let i = 0; i < list.length; i++) {
    r -= Math.max(0, Number(list[i].weight) || 0)
    if (r < 0) return list[i]
  }
  return list[list.length - 1]
}

Page({
  data: {
    items: [],
    history: [],
    mode: 'PLAIN',
    excludeUsed: false,
    drawing: false,
    result: null,
    candidateCount: 0,

    newText: '',
    newIcon: '🎯',
    newWeight: 1,

    emojiVisible: false,
    emojiTarget: 'new',
    emojiList: EMOJIS,
    weightList: WEIGHTS,
    templates: TEMPLATES,
  },

  onLoad() {
    this.loadLocal()
  },

  noop() {},

  onUnload() {
    if (this._timer) {
      clearInterval(this._timer)
      this._timer = null
    }
  },

  // ---------- 本地持久化 ----------
  loadLocal() {
    let items = []
    let history = []
    try {
      const raw = wx.getStorageSync(ITEMS_KEY)
      if (Array.isArray(raw)) items = raw
      const h = wx.getStorageSync(HISTORY_KEY)
      if (Array.isArray(h)) history = h
    } catch (e) {
      items = []
      history = []
    }
    this.setData({ items: items, history: history }, () => this.refreshCount())
  },

  saveItems() {
    try {
      wx.setStorageSync(ITEMS_KEY, this.data.items || [])
    } catch (e) {
      // 忽略
    }
  },

  saveHistory() {
    try {
      wx.setStorageSync(HISTORY_KEY, this.data.history || [])
    } catch (e) {
      // 忽略
    }
  },

  refreshCount() {
    this.setData({ candidateCount: this.pickCandidates().length })
  },

  /** 本轮可参与的候选 */
  pickCandidates() {
    const exclude = this.data.excludeUsed
    return (this.data.items || []).filter(function (it) {
      if (!it.text) return false
      if (exclude && it.used) return false
      return true
    })
  },

  // ---------- 模式 ----------
  onMode(e) {
    this.setData({ mode: e.currentTarget.dataset.value })
  },

  onToggleExclude(e) {
    this.setData({ excludeUsed: !!e.detail.value }, () => this.refreshCount())
  },

  onResetRound() {
    const items = (this.data.items || []).map(function (it) {
      return Object.assign({}, it, { used: false })
    })
    this.setData({ items: items }, () => {
      this.saveItems()
      this.refreshCount()
    })
    wx.showToast({ title: '本轮已重置', icon: 'none' })
  },

  // ---------- 候选项增删改 ----------
  onItemText(e) {
    const id = e.currentTarget.dataset.id
    const items = (this.data.items || []).map(function (it) {
      return it.id === id ? Object.assign({}, it, { text: e.detail.value }) : it
    })
    this.setData({ items: items }, () => {
      this.saveItems()
      this.refreshCount()
    })
  },

  onItemWeight(e) {
    const id = e.currentTarget.dataset.id
    const weight = Math.max(0, Number(e.detail.value) || 0)
    const items = (this.data.items || []).map(function (it) {
      return it.id === id ? Object.assign({}, it, { weight: weight }) : it
    })
    this.setData({ items: items }, () => this.saveItems())
  },

  onDeleteItem(e) {
    const id = e.currentTarget.dataset.id
    const items = (this.data.items || []).filter(function (it) {
      return it.id !== id
    })
    this.setData({ items: items }, () => {
      this.saveItems()
      this.refreshCount()
    })
  },

  onNewText(e) {
    this.setData({ newText: e.detail.value })
  },

  onNewWeight(e) {
    this.setData({ newWeight: Math.max(0, Number(e.detail.value) || 0) })
  },

  onAddItem() {
    const text = (this.data.newText || '').trim()
    if (!text) return wx.showToast({ title: '请输入候选项', icon: 'none' })
    const item = {
      id: uid(),
      icon: this.data.newIcon || '🎯',
      text: text,
      weight: Math.max(0, Number(this.data.newWeight) || 1),
      used: false,
    }
    this.setData(
      { items: (this.data.items || []).concat([item]), newText: '' },
      () => {
        this.saveItems()
        this.refreshCount()
      }
    )
  },

  // ---------- emoji 选择 ----------
  onOpenEmoji(e) {
    const target = e.currentTarget.dataset.id || 'new'
    this.setData({ emojiVisible: true, emojiTarget: target })
  },

  onCloseEmoji() {
    this.setData({ emojiVisible: false })
  },

  onPickEmoji(e) {
    const emoji = e.currentTarget.dataset.emoji
    const target = this.data.emojiTarget
    if (target === 'new') {
      this.setData({ newIcon: emoji, emojiVisible: false })
      return
    }
    const items = (this.data.items || []).map(function (it) {
      return it.id === target ? Object.assign({}, it, { icon: emoji }) : it
    })
    this.setData({ items: items, emojiVisible: false }, () => this.saveItems())
  },

  // ---------- 抽取 ----------
  onDraw() {
    if (this.data.drawing) return
    const candidates = this.pickCandidates()
    if (candidates.length < 2) {
      wx.showToast({ title: '至少添加两个候选项', icon: 'none' })
      return
    }

    const picked =
      this.data.mode === 'WEIGHT'
        ? weightedPick(candidates)
        : candidates[Math.floor(Math.random() * candidates.length)]

    this.setData({ drawing: true, result: null })

    const self = this
    let tick = 0
    this._timer = setInterval(function () {
      tick++
      const c = candidates[Math.floor(Math.random() * candidates.length)]
      self.setData({ result: { icon: c.icon, text: c.text } })
      if (tick >= 12) {
        clearInterval(self._timer)
        self._timer = null
        self.setData({ drawing: false, result: { icon: picked.icon, text: picked.text } })
        self.afterPick(picked)
      }
    }, 80)
  },

  afterPick(picked) {
    let items = this.data.items || []
    if (this.data.excludeUsed) {
      items = items.map(function (it) {
        return it.id === picked.id ? Object.assign({}, it, { used: true }) : it
      })
    }
    const entry = { id: uid(), icon: picked.icon, text: picked.text, time: nowText() }
    const history = [entry].concat(this.data.history || []).slice(0, MAX_HISTORY)

    this.setData({ items: items, history: history }, () => {
      this.saveItems()
      this.saveHistory()
      this.refreshCount()
    })
  },

  onClearHistory() {
    wx.showModal({
      title: '清空抽取历史？',
      content: '历史记录将被删除',
      confirmText: '清空',
      confirmColor: '#cf1322',
      success: (res) => {
        if (!res.confirm) return
        this.setData({ history: [] }, () => this.saveHistory())
      },
    })
  },

  // ---------- 模板 ----------
  onLoadTemplate(e) {
    const key = e.currentTarget.dataset.key
    const tpl = TEMPLATES.filter(function (t) {
      return t.key === key
    })[0]
    if (!tpl) return
    const items = tpl.items.map(function (it) {
      return {
        id: uid(),
        icon: it.icon,
        text: it.text,
        weight: it.weight || 1,
        used: false,
      }
    })
    this.setData({ items: items }, () => {
      this.saveItems()
      this.refreshCount()
    })
    wx.showToast({ title: '已载入「' + tpl.name + '」模板', icon: 'none' })
  },
})
