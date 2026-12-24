/**
 * 记账本小程序端共享工具。
 *
 * 只放展示层的常量与纯函数，不发请求（请求在 utils/api.js 的 ledger 分组）。
 * 注意：本文件不引入任何自定义组件，小程序端一律内联 WXML。
 */
const fmt = require('./format')

const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

/** 支付方式中文名（与后端 LedgerConstants.PAYMENT_METHOD_LABELS 一致） */
const PAYMENT_LABELS = {
  CASH: '现金',
  WECHAT: '微信',
  ALIPAY: '支付宝',
  CARD: '银行卡',
  OTHER: '其他',
}

/** 账户类型中文名（与后端 LedgerConstants.ACCOUNT_TYPE_LABELS 一致） */
const ACCOUNT_TYPE_LABELS = {
  CASH: '现金',
  WECHAT: '微信',
  ALIPAY: '支付宝',
  BANK_CARD: '银行卡',
  CREDIT_CARD: '信用卡',
  OTHER: '其他',
}

/** 流水类型中文名 */
const TYPE_LABELS = {
  EXPENSE: '支出',
  INCOME: '收入',
  TRANSFER: '转账',
}

/** 预算周期中文名 */
const PERIOD_LABELS = {
  MONTHLY: '每月',
  WEEKLY: '每周',
  YEARLY: '每年',
}

/** 预算范围中文名 */
const SCOPE_LABELS = {
  TOTAL: '总预算',
  CATEGORY: '分类预算',
}

function pad(n) {
  return n < 10 ? '0' + n : '' + n
}

function ymd(d) {
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
}

/** 'YYYY-MM' */
function monthKey(d) {
  return d.getFullYear() + '-' + pad(d.getMonth() + 1)
}

/** 月份偏移：'2026-12' + 1 -> '2027-01' */
function shiftMonth(mk, delta) {
  const p = mk.split('-')
  let y = parseInt(p[0], 10)
  let m = parseInt(p[1], 10) + delta
  while (m < 1) {
    m += 12
    y -= 1
  }
  while (m > 12) {
    m -= 12
    y += 1
  }
  return y + '-' + pad(m)
}

/** 'YYYY-MM' -> {from, to, label} */
function monthRange(mk) {
  const p = mk.split('-')
  const y = parseInt(p[0], 10)
  const m = parseInt(p[1], 10)
  const last = new Date(y, m, 0).getDate()
  return {
    from: mk + '-01',
    to: mk + '-' + pad(last),
    label: y + '年' + m + '月',
  }
}

/** 日期分组头：今天 / 昨天 / 12月13日 */
function dateLabel(d) {
  const t = fmt.today()
  if (d === t) return '今天'
  const y = new Date()
  y.setDate(y.getDate() - 1)
  if (d === ymd(y)) return '昨天'
  const p = d.split('-')
  return parseInt(p[1], 10) + '月' + parseInt(p[2], 10) + '日'
}

/** 星期几 */
function weekLabel(ymdStr) {
  const w = new Date(ymdStr.replace(/-/g, '/')).getDay()
  return WEEK[w] || ''
}

function paymentLabel(method) {
  if (!method) return ''
  return PAYMENT_LABELS[method] || '其他'
}

/**
 * 账户类型 → 默认支付方式（付款账户与支付方式联动用）。
 * 账户有 6 种类型，支付方式只有 5 种，银行卡/信用卡统一归 CARD。
 */
const ACCOUNT_PAYMENT_METHOD = {
  CASH: 'CASH',
  WECHAT: 'WECHAT',
  ALIPAY: 'ALIPAY',
  BANK_CARD: 'CARD',
  CREDIT_CARD: 'CARD',
  OTHER: 'OTHER',
}

function paymentMethodForAccount(account) {
  if (!account) return ''
  return ACCOUNT_PAYMENT_METHOD[account.type] || 'OTHER'
}

function accountTypeLabel(type) {
  if (!type) return '其他'
  return ACCOUNT_TYPE_LABELS[type] || '其他'
}

function typeLabel(type) {
  return TYPE_LABELS[type] || type || ''
}

/**
 * 解析类别的扩展字段 schema。
 * 格式与后端 ledger.LedgerMetaSchema 一致：{ fields: [...] }
 */
function parseMetaFields(json) {
  var o
  try {
    o = JSON.parse(json || '{}')
  } catch (e) {
    return []
  }
  return Array.isArray(o.fields) ? o.fields : []
}

/**
 * 把一条流水装饰成模板直接可用的字段。
 */
function decorateEntry(e) {
  const amt = Number(e.amount || 0)
  const isTransfer = e.type === 'TRANSFER'
  let amountText = fmt.money(amt)
  let amountClass = 'lg-amt--move'
  if (e.type === 'EXPENSE') {
    amountText = '-' + amountText
    amountClass = 'lg-amt--out'
  } else if (e.type === 'INCOME') {
    amountText = '+' + amountText
    amountClass = 'lg-amt--in'
  }
  const meta = e.description || e.merchant || ''
  return Object.assign({}, e, {
    amountText: amountText,
    amountClass: amountClass,
    isTransfer: isTransfer,
    icon: isTransfer ? '⇄' : e.categoryIcon || '•',
    title: isTransfer
      ? e.accountName + ' → ' + (e.transferAccountName || '?')
      : e.categoryName || e.categoryCode,
    sub: isTransfer ? '转账' : [meta, e.accountName].filter(Boolean).join(' · '),
    payLabel: paymentLabel(e.paymentMethod),
  })
}

/**
 * 按日期分组流水（倒序），并算每天的小计。
 */
function groupEntries(entries) {
  const map = {}
  const order = []
  entries.forEach((e) => {
    const d = e.occurredAt
    if (!map[d]) {
      map[d] = { date: d, items: [], expense: 0, income: 0 }
      order.push(d)
    }
    const g = map[d]
    g.items.push(decorateEntry(e))
    if (e.type === 'EXPENSE') g.expense += Number(e.amount || 0)
    else if (e.type === 'INCOME') g.income += Number(e.amount || 0)
  })
  return order.map((d) => {
    const g = map[d]
    g.label = dateLabel(d)
    g.week = weekLabel(d)
    g.expenseText = g.expense > 0 ? fmt.money(g.expense) : ''
    g.incomeText = g.income > 0 ? fmt.money(g.income) : ''
    return g
  })
}

module.exports = {
  PAYMENT_LABELS,
  ACCOUNT_TYPE_LABELS,
  TYPE_LABELS,
  PERIOD_LABELS,
  SCOPE_LABELS,
  pad,
  ymd,
  monthKey,
  shiftMonth,
  monthRange,
  dateLabel,
  weekLabel,
  paymentLabel,
  paymentMethodForAccount,
  accountTypeLabel,
  typeLabel,
  parseMetaFields,
  decorateEntry,
  groupEntries,
}
