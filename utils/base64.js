/**
 * Base64 编码（标准字母表 + '=' 补位）。
 *
 * 为什么自己实现：小程序运行时没有 btoa/atob，
 * 而保管箱自定义密钥可能是任意 Unicode（中文、emoji…），
 * 必须先按 UTF-8 编成字节再 Base64 —— 与后端
 * java.util.Base64.getEncoder().encodeToString(key.getBytes(UTF_8)) 完全一致。
 */

var CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

/** 字符串 → UTF-8 字节数组 */
function utf8Bytes(str) {
  var bytes = []
  for (var i = 0; i < str.length; i++) {
    var c = str.charCodeAt(i)
    if (c < 0x80) {
      bytes.push(c)
    } else if (c < 0x800) {
      bytes.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f))
    } else if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
      // 代理对：合并成一个码点，用 4 字节 UTF-8
      var c2 = str.charCodeAt(i + 1)
      if (c2 >= 0xdc00 && c2 <= 0xdfff) {
        i++
        var cp = 0x10000 + ((c - 0xd800) << 10) + (c2 - 0xdc00)
        bytes.push(
          0xf0 | (cp >> 18),
          0x80 | ((cp >> 12) & 0x3f),
          0x80 | ((cp >> 6) & 0x3f),
          0x80 | (cp & 0x3f)
        )
      } else {
        bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f))
      }
    } else {
      bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f))
    }
  }
  return bytes
}

/** 字节数组 → Base64 字符串 */
function bytesToBase64(bytes) {
  var out = ''
  for (var i = 0; i < bytes.length; i += 3) {
    var b0 = bytes[i]
    var b1 = bytes[i + 1]
    var b2 = bytes[i + 2]
    out += CHARS[b0 >> 2]
    out += CHARS[((b0 & 0x03) << 4) | ((b1 === undefined ? 0 : b1) >> 4)]
    out += b1 === undefined ? '=' : CHARS[((b1 & 0x0f) << 2) | ((b2 === undefined ? 0 : b2) >> 6)]
    out += b2 === undefined ? '=' : CHARS[b2 & 0x3f]
  }
  return out
}

/** 字符串 → Base64（UTF-8 字节序） */
function encode(str) {
  if (str === null || str === undefined || str === '') return ''
  return bytesToBase64(utf8Bytes(String(str)))
}

/** Base64 → 字符串（UTF-8 解码） */
function decode(b64) {
  if (!b64) return ''
  var clean = String(b64).replace(/[^A-Za-z0-9+/=]/g, '')
  var bytes = []
  for (var i = 0; i < clean.length; i += 4) {
    var n0 = CHARS.indexOf(clean.charAt(i))
    var n1 = CHARS.indexOf(clean.charAt(i + 1))
    var n2 = CHARS.indexOf(clean.charAt(i + 2))
    var n3 = CHARS.indexOf(clean.charAt(i + 3))
    bytes.push((n0 << 2) | (n1 >> 4))
    if (n2 !== -1 && clean.charAt(i + 2) !== '=') bytes.push(((n1 & 0x0f) << 4) | (n2 >> 2))
    if (n3 !== -1 && clean.charAt(i + 3) !== '=') bytes.push(((n2 & 0x03) << 6) | n3)
  }
  // UTF-8 解码
  var out = ''
  for (var j = 0; j < bytes.length; ) {
    var b = bytes[j]
    if (b < 0x80) {
      out += String.fromCharCode(b)
      j += 1
    } else if (b >= 0xc0 && b < 0xe0) {
      out += String.fromCharCode(((b & 0x1f) << 6) | (bytes[j + 1] & 0x3f))
      j += 2
    } else if (b >= 0xe0 && b < 0xf0) {
      out += String.fromCharCode(
        ((b & 0x0f) << 12) | ((bytes[j + 1] & 0x3f) << 6) | (bytes[j + 2] & 0x3f)
      )
      j += 3
    } else {
      var cp =
        ((b & 0x07) << 18) |
        ((bytes[j + 1] & 0x3f) << 12) |
        ((bytes[j + 2] & 0x3f) << 6) |
        (bytes[j + 3] & 0x3f)
      cp -= 0x10000
      out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff))
      j += 4
    }
  }
  return out
}

module.exports = { encode, decode }
