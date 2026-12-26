/**
 * 日期 / 金额 / 数字格式化
 *
 * 后端时间格式：2026-01-15T10:30:00.000+08:00（Jackson ISO-8601）
 * 注意：iOS 不支持 `new Date('2026-01-15T10:30:00.000+08:00')`，
 * 需要先把时区偏移换成 Z，否则会变成 Invalid Date。
 */

function pad(n) {
  return n < 10 ? '0' + n : '' + n
}

/** ISO 字符串 -> Date（兼容 iOS） */
function parse(iso) {
  if (!iso) return null
  if (typeof iso === 'number') return new Date(iso)
  if (iso instanceof Date) return iso
  var s = String(iso).trim()
  // 去掉末尾的时区偏移并转成 UTC
  var m = s.match(/^(.*?)(?:([+-])(\d{2}):?(\d{2}))?$/)
  if (!m) return new Date(s)
  var base = m[1]
  if (m[2]) {
    var sign = m[2] === '+' ? -1 : 1
    var offset = sign * (parseInt(m[3], 10) * 60 + parseInt(m[4], 10)) * 60000
    base = base.replace('T', ' ').replace(/\.\d+$/, '')
    var d = new Date(base.replace(/-/g, '/'))
    if (!isNaN(d.getTime())) return new Date(d.getTime() + offset)
  }
  return new Date(s)
}

/** ISO -> 'YYYY-MM-DD HH:mm' */
function formatDateTime(iso) {
  var d = parse(iso)
  if (!d || isNaN(d.getTime())) return ''
  return (
    d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
    ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes())
  )
}

/** ISO -> 'YYYY-MM-DD' */
function formatDate(iso) {
  var d = parse(iso)
  if (!d || isNaN(d.getTime())) return ''
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
}

/**
 * 用户名修改冷却：一个月内只允许改一次。
 *
 * @param {string} changedAt 最近一次修改用户名的时刻（ISO），空表示从未改过
 * @param {number} days 冷却天数
 * @returns {{locked: boolean, nextText: string, changedText: string}}
 *   locked=true 表示还在冷却期，nextText 是下次可修改时间
 */
function usernameCooldown(changedAt, days) {
  var res = { locked: false, nextText: '', changedText: '' }
  if (!changedAt) return res
  var last = parse(changedAt)
  if (!last || isNaN(last.getTime())) return res
  res.changedText = formatDateTime(changedAt)
  var next = new Date(last.getTime() + (days || 30) * 24 * 3600 * 1000)
  if (next.getTime() > Date.now()) {
    res.locked = true
    res.nextText = formatDateTime(next)
  }
  return res
}

/** 'YYYY-MM-DD' -> 'M月D日' */function formatCnDate(ymd) {
  if (!ymd) return ''
  var p = String(ymd).split('-')
  if (p.length < 3) return ymd
  return parseInt(p[1], 10) + '月' + parseInt(p[2], 10) + '日'
}

/** 今天 'YYYY-MM-DD' */
function today() {
  var d = new Date()
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
}

/** 金额：1234.5 -> '1234.50' */
function money(n) {
  var v = Number(n)
  if (isNaN(v)) return '0.00'
  return v.toFixed(2)
}

/** 金额带符号：'¥ 1234.50' */
function yuan(n) {
  return '¥ ' + money(n)
}

/** 保留 n 位小数并去掉多余的 0 */
function num(n, digits) {
  var d = digits === undefined ? 2 : digits
  var v = Number(n)
  if (isNaN(v)) return '—'
  return v.toFixed(d).replace(/\.?0+$/, '') || '0'
}

/** 数字千分位 */
function thousands(n) {
  var v = Number(n)
  if (isNaN(v)) return '0'
  var s = String(Math.round(v))
  return s.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

/** 秒级时间戳 -> 'YYYY-MM-DD HH:mm' */
function fromTimestamp(ts) {
  if (!ts) return ''
  return formatDateTime(new Date(Number(ts)))
}

module.exports = {
  parse,
  formatDateTime,
  formatDate,
  formatCnDate,
  today,
  money,
  yuan,
  num,
  thousands,
  fromTimestamp,
  usernameCooldown,
}
