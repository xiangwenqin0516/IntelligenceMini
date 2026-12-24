/**
 * 本地强密码生成器（保管箱「生成强密码」用）。
 *
 * - 字符集排除易混淆字符：0 O o、1 l I i
 * - 保证 小写 / 大写 / 数字 / 符号 各至少一个
 * - 生成后洗牌，避免固定位置泄露字符类型
 * - 只在本地生成，不经过网络
 */

const LOWER = 'abcdefghjkmnpqrstuvwxyz'
const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
const DIGIT = '23456789'
const SYMBOL = '!@#$%^&*-_=+?'

function pick(chars) {
  return chars.charAt(Math.floor(Math.random() * chars.length))
}

/** 生成长度 length（8-64，默认 16）的强密码 */
function generate(length) {
  const len = Math.max(8, Math.min(64, Number(length) || 16))
  const all = LOWER + UPPER + DIGIT + SYMBOL
  const chars = [pick(LOWER), pick(UPPER), pick(DIGIT), pick(SYMBOL)]
  while (chars.length < len) chars.push(pick(all))
  // Fisher-Yates 洗牌
  for (let i = chars.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    const t = chars[i]
    chars[i] = chars[j]
    chars[j] = t
  }
  return chars.join('')
}

module.exports = { generate }
