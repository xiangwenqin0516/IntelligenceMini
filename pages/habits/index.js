const api = require('../../utils/api')
const fmt = require('../../utils/format')

/**
 * 习惯打卡页
 *
 * 离线兜底策略：
 *   1. 列表缓存到 storage（habit_cache），断网时仍能展示。
 *   2. 断网时的打卡写进本地队列（habit_offline_queue），队列按 (habitId, date) 合并取 max(count)。
 *   3. onShow 且检测到有网时，把队列按 mode 'SET'（幂等）补传；全部成功才清空队列。
 */

const CACHE_KEY = 'habit_cache'
const QUEUE_KEY = 'habit_offline_queue'

const ICONS = ['💧', '🏃', '📖', '🧘', '🍎', '💊', '🧹', '✍️', '🌱', '💤', '🏋️', '🚿']
const COLORS = ['#1677ff', '#52c41a', '#fa8c16', '#cf1322', '#722ed1', '#13c2c2']
const WEEK_HEAD = ['一', '二', '三', '四', '五', '六', '日']

function pad(n) {
  return n < 10 ? '0' + n : '' + n
}

function monthKeyOf(d) {
  return d.getFullYear() + '-' + pad(d.getMonth() + 1)
}

/** 网络是否可用；拿不到网络类型时按在线处理（宁可多试一次接口） */
function isOnline() {
  return new Promise(function (resolve) {
    if (!wx.getNetworkType) return resolve(true)
    wx.getNetworkType({
      success: function (res) {
        resolve(res.networkType !== 'none')
      },
      fail: function () {
        resolve(true)
      },
    })
  })
}

/** 后端习惯 -> 视图模型 */
function decorate(h) {
  const target = Math.max(1, Number(h.targetCount || 1))
  const count = Number(h.todayCount || 0)
  return {
    id: h.id,
    name: h.name || '',
    icon: h.icon || '💧',
    color: h.color || COLORS[0],
    targetCount: target,
    todayCount: count,
    streak: Number(h.streak || 0),
    rate: Math.round(Number(h.completionRate || 0)),
    sortOrder: Number(h.sortOrder || 0),
    done: count >= target,
    justChecked: false,
    progress: Math.min(100, Math.round((count * 100) / target)),
  }
}

/**
 * 生成当月热力图格子（周一开头，7 列）
 * level: 0 未打卡 / 1 已打卡未达标 / 2 已达标
 */
function buildCalendar(monthKey, counts, target, todayKey) {
  const parts = String(monthKey).split('-')
  const year = Number(parts[0])
  const mon = Number(parts[1])
  const days = new Date(year, mon, 0).getDate()
  const first = new Date(year, mon - 1, 1)
  const offset = (first.getDay() + 6) % 7 // 周一 = 0

  const cells = []
  for (let i = 0; i < offset; i++) {
    cells.push({ key: 'pad-' + i, day: '', date: '', count: 0, level: 0, today: false })
  }
  for (let d = 1; d <= days; d++) {
    const date = monthKey + '-' + pad(d)
    const c = Number((counts && counts[date]) || 0)
    let level = 0
    if (c > 0) level = c >= target ? 2 : 1
    cells.push({
      key: date,
      day: d,
      date: date,
      count: c,
      level: level,
      today: date === todayKey,
    })
  }
  while (cells.length % 7 !== 0) {
    cells.push({ key: 'pad-' + cells.length, day: '', date: '', count: 0, level: 0, today: false })
  }
  return cells
}

Page({
  data: {
    loading: true,
    fromCache: false,
    offline: false,
    habits: [],

    // 顶部统计卡（stat-grid）
    stats: [],

    // 月历热力图
    monthLabel: '',
    monthKey: '',
    calendarHabitId: null,
    calendarCells: [],
    weekHead: WEEK_HEAD,

    // 新建 / 编辑弹层
    sheetVisible: false,
    editingId: null,
    submitting: false,
    emojiList: ICONS,
    colorList: COLORS,
    form: { name: '', icon: ICONS[0], color: COLORS[0], targetCount: 1, sortOrder: 0 },
  },

  onShow() {
    const self = this
    isOnline().then(function (online) {
      self.setData({ offline: !online })
      if (online) self.flushQueue()
      self.load()
    })
  },

  noop() {},

  // ---------- 数据加载 ----------
  load() {
    const self = this
    api.habit
      .list({ silent: true })
      .then(function (list) {
        const habits = (list || []).map(decorate)
        self._raw = list || []
        self.setData({ habits: habits, loading: false, fromCache: false })
        self.saveCache(self._raw)
        self.buildStats(habits, null)
        self.ensureCalendar(habits)
      })
      .catch(function () {
        // 离线 / 接口异常：回落到本地缓存
        const cachedRaw = self.loadCache()
        const cached = cachedRaw.map(decorate)
        self._raw = cachedRaw
        self.setData({ habits: cached, loading: false, fromCache: true })
        self.buildStats(cached, null)
        self.ensureCalendar(cached)
      })

    api.habit
      .summary({ silent: true })
      .then(function (s) {
        self.buildStats(self.data.habits, s)
      })
      .catch(function () {})
  },

  /** 统计卡：今日完成 / 最长连续 / 平均完成率 */
  buildStats(habits, summary) {
    const list = habits || []
    const done = list.filter(function (h) {
      return h.todayCount >= h.targetCount
    }).length
    const total = list.length

    let maxStreak = 0
    let rateSum = 0
    list.forEach(function (h) {
      if (h.streak > maxStreak) maxStreak = h.streak
      rateSum += h.rate
    })
    const avgRate = total ? Math.round(rateSum / total) : 0

    const s = summary || {}
    const todayTotal = Number(s.todayTotal || total)
    const todayDone = Number(s.todayDone === undefined ? done : s.todayDone)

    this.setData({
      stats: [
        { label: '今日完成', value: todayDone + '/' + todayTotal, sub: '达标 / 总数' },
        { label: '最长连续', value: String(maxStreak), sub: '天' },
        { label: '平均完成率', value: avgRate + '%', sub: '近 30 天' },
      ],
    })
  },

  // ---------- 月历 ----------
  ensureCalendar(habits) {
    const list = habits || []
    if (!list.length) {
      this.setData({ calendarHabitId: null, calendarCells: [], monthLabel: '', monthKey: '' })
      return
    }
    const exists = list.some((h) => h.id === this.data.calendarHabitId)
    const id = exists ? this.data.calendarHabitId : list[0].id
    this.setData({ calendarHabitId: id }, () => this.loadCalendar())
  },

  loadCalendar() {
    const id = this.data.calendarHabitId
    const month = this.data.monthKey || monthKeyOf(new Date())
    const habit = (this.data.habits || []).filter(function (h) {
      return h.id === id
    })[0]
    const target = habit ? habit.targetCount : 1

    this.setData({
      monthKey: month,
      monthLabel: Number(month.split('-')[1]) + ' 月',
    })

    api.habit
      .calendar(id, month)
      .then((rows) => {
        const counts = {}
        ;(rows || []).forEach(function (r) {
          counts[r.date] = Number(r.count || 0)
        })
        this.setData({
          calendarCells: buildCalendar(month, counts, target, fmt.today()),
        })
      })
      .catch(() => {
        this.setData({ calendarCells: buildCalendar(month, {}, target, fmt.today()) })
      })
  },

  onPickCalendarHabit(e) {
    const id = Number(e.currentTarget.dataset.id)
    this.setData({ calendarHabitId: id }, () => this.loadCalendar())
  },

  onPrevMonth() {
    this.shiftMonth(-1)
  },

  onNextMonth() {
    this.shiftMonth(1)
  },

  shiftMonth(delta) {
    const cur = this.data.monthKey || monthKeyOf(new Date())
    const parts = cur.split('-')
    const d = new Date(Number(parts[0]), Number(parts[1]) - 1 + delta, 1)
    this.setData({ monthKey: monthKeyOf(d) }, () => this.loadCalendar())
  },

  // ---------- 打卡 ----------
  onCheckin(e) {
    // 长按会先触发 longpress，这里兜底避免长按后又被当成点击
    if (this._longpressAt && Date.now() - this._longpressAt < 800) return

    const id = Number(e.currentTarget.dataset.id)
    const habit = (this.data.habits || []).filter(function (h) {
      return h.id === id
    })[0]
    if (!habit) return

    const next = habit.todayCount + 1
    const self = this

    // 乐观更新：图标变亮、计数 +1
    this.patchHabit(id, {
      todayCount: next,
      done: next >= habit.targetCount,
      justChecked: true,
      progress: Math.min(100, Math.round((next * 100) / habit.targetCount)),
    })
    this.buildStats(this.data.habits, null)
    this.flashIcon(id)

    isOnline().then(function (online) {
      if (!online) {
        // 离线：写进本地队列，联网后补传
        self.enqueue(id, fmt.today(), next)
        self.syncRaw(id, next)
        wx.showToast({ title: '已离线记录，联网后自动补传', icon: 'none' })
        return
      }
      api.habit
        .checkin(id, { mode: 'ADD' })
        .then(function (r) {
          const count = r && typeof r.todayCount === 'number' ? r.todayCount : next
          self.patchHabit(id, {
            todayCount: count,
            done: count >= habit.targetCount,
            progress: Math.min(100, Math.round((count * 100) / habit.targetCount)),
          })
          self.buildStats(self.data.habits, null)
          self.syncRaw(id, count)
          self.loadCalendar()
        })
        .catch(function () {
          // 失败回滚
          self.patchHabit(id, {
            todayCount: habit.todayCount,
            done: habit.todayCount >= habit.targetCount,
            progress: habit.progress,
          })
          self.buildStats(self.data.habits, null)
          wx.showToast({ title: '打卡失败，已回滚', icon: 'none' })
        })
    })
  },

  flashIcon(id) {
    const self = this
    clearTimeout(this._flashTimer)
    this._flashTimer = setTimeout(function () {
      self.patchHabit(id, { justChecked: false })
    }, 1200)
  },

  patchHabit(id, patch) {
    const habits = (this.data.habits || []).map(function (h) {
      return h.id === id ? Object.assign({}, h, patch) : h
    })
    this.setData({ habits: habits })
  },

  // ---------- 离线队列 ----------
  readQueue() {
    try {
      const q = wx.getStorageSync(QUEUE_KEY)
      return Array.isArray(q) ? q : []
    } catch (e) {
      return []
    }
  },

  writeQueue(list) {
    try {
      wx.setStorageSync(QUEUE_KEY, list || [])
    } catch (e) {
      // 存储失败忽略：打卡本身已经乐观更新到界面
    }
  },

  /** 同一 (habitId, date) 只保留更大的 count */
  enqueue(habitId, date, count) {
    const queue = this.readQueue()
    const hit = queue.filter(function (q) {
      return q.habitId === habitId && q.date === date
    })[0]
    if (hit) {
      if (Number(hit.count) >= Number(count)) return
      hit.count = Number(count)
    } else {
      queue.push({ habitId: habitId, date: date, count: Number(count) })
    }
    this.writeQueue(queue)
  },

  /**
   * 补传离线队列：按 (habitId, date) 合并取 max(count)，用 mode 'SET' 幂等写入。
   * 全部成功才清空队列；失败的条目保留等待下次。
   */
  flushQueue() {
    const queue = this.readQueue()
    if (!queue.length) return

    const merged = {}
    queue.forEach(function (q) {
      const key = q.habitId + '_' + q.date
      if (!merged[key] || Number(merged[key].count) < Number(q.count)) {
        merged[key] = { habitId: q.habitId, date: q.date, count: Number(q.count) }
      }
    })
    const list = Object.keys(merged).map(function (k) {
      return merged[k]
    })
    if (!list.length) return

    const self = this
    const failed = []
    const pending = list.slice()

    function next() {
      if (!pending.length) {
        if (failed.length) {
          self.writeQueue(failed)
        } else {
          self.writeQueue([])
          self.load()
        }
        return
      }
      const item = pending.shift()
      api.habit
        .checkin(item.habitId, { mode: 'SET', count: item.count, date: item.date })
        .then(next)
        .catch(function () {
          failed.push(item)
          next()
        })
    }
    next()
  },

  // ---------- 本地缓存 ----------
  // 缓存的是后端原始结构（含 completionRate），恢复时再走 decorate
  saveCache(raw) {
    try {
      wx.setStorageSync(CACHE_KEY, raw || [])
    } catch (e) {
      // 忽略
    }
  },

  loadCache() {
    try {
      const c = wx.getStorageSync(CACHE_KEY)
      return Array.isArray(c) ? c : []
    } catch (e) {
      return []
    }
  },

  /** 同步缓存里的今日计数，保证离线刷新后进度不回退 */
  syncRaw(id, count) {
    const raw = (this._raw || []).map(function (h) {
      return h.id === id ? Object.assign({}, h, { todayCount: count }) : h
    })
    this._raw = raw
    this.saveCache(raw)
  },

  // ---------- 新建 / 编辑 ----------
  onOpenCreate() {
    this.setData({
      sheetVisible: true,
      editingId: null,
      form: { name: '', icon: ICONS[0], color: COLORS[0], targetCount: 1, sortOrder: 0 },
    })
  },

  onEditHabit(e) {
    const id = Number(e.currentTarget.dataset.id)
    const habit = (this.data.habits || []).filter(function (h) {
      return h.id === id
    })[0]
    if (!habit) return
    this.setData({
      sheetVisible: true,
      editingId: id,
      form: {
        name: habit.name,
        icon: habit.icon,
        color: habit.color,
        targetCount: habit.targetCount,
        sortOrder: habit.sortOrder,
      },
    })
  },

  /** 长按图标：先记时间戳，避免长按结束后又被当成一次点击打卡 */
  onLongPressIcon(e) {
    this._longpressAt = Date.now()
    this.onEditHabit(e)
  },

  onCloseSheet() {
    this.setData({ sheetVisible: false })
  },

  onFormInput(e) {
    const field = e.currentTarget.dataset.field
    const value = field === 'targetCount' || field === 'sortOrder' ? Number(e.detail.value) || 0 : e.detail.value
    this.setData({ ['form.' + field]: value })
  },

  onPickIcon(e) {
    const icon = e.currentTarget.dataset.icon
    this.setData({ 'form.icon': icon })
  },

  onPickColor(e) {
    const color = e.currentTarget.dataset.color
    this.setData({ 'form.color': color })
  },

  onSubmit() {
    if (this.data.submitting) return
    const name = (this.data.form.name || '').trim()
    if (!name) return wx.showToast({ title: '请输入习惯名称', icon: 'none' })

    const payload = {
      name: name,
      icon: this.data.form.icon,
      color: this.data.form.color,
      targetCount: Math.max(1, Number(this.data.form.targetCount) || 1),
      sortOrder: Number(this.data.form.sortOrder) || 0,
    }

    this.setData({ submitting: true })
    const req = this.data.editingId
      ? api.habit.update(this.data.editingId, payload)
      : api.habit.create(payload)

    req
      .then(() => {
        this.setData({ submitting: false, sheetVisible: false })
        wx.showToast({ title: this.data.editingId ? '已更新' : '已添加', icon: 'success' })
        this.load()
      })
      .catch((e) => {
        this.setData({ submitting: false })
        wx.showToast({ title: (e && e.message) || '保存失败', icon: 'none' })
      })
  },

  onDelete() {
    const id = this.data.editingId
    if (!id) return
    wx.showModal({
      title: '删除习惯？',
      content: '删除后该习惯的历史打卡也会一并移除',
      confirmText: '删除',
      confirmColor: '#cf1322',
      success: (res) => {
        if (!res.confirm) return
        api.habit
          .remove(id)
          .then(() => {
            this.setData({ sheetVisible: false })
            wx.showToast({ title: '已删除', icon: 'success' })
            this.load()
          })
          .catch(function () {})
      },
    })
  },
})
