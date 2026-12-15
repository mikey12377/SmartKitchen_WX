/**
 * 报警记录（存在手机本地，掉电不丢）
 *
 * 记录逻辑：
 *   - 轮询到 danger 由 0 变 1 时，新建一条记录（开始时间、触发读数）
 *   - 报警持续期间，不断刷新峰值和持续时长
 *   - danger 回到 0 时，把这条记录标记为结束
 *
 * 局限：只有小程序在前台运行时才能记录，微信不允许后台常驻。
 *       要做到"没人看着也能记"，得靠设备端写 Flash 或云函数定时轮询。
 */

const KEY = 'ALARM_RECORDS'
const MAX = 100          // 最多保留 100 条，超出丢最旧的

let lastDanger = -1      // -1 = 还没初始化，用来避免第一条就被当成"变化"

function load() {
  return wx.getStorageSync(KEY) || []
}

function save(list) {
  wx.setStorageSync(KEY, list.slice(0, MAX))
}

function pad(n) {
  return n < 10 ? '0' + n : '' + n
}

function fmtTime(ts) {
  const d = new Date(ts)
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
         ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds())
}

function fmtDur(sec) {
  sec = Math.max(0, Math.round(sec || 0))
  if (sec < 60) return sec + ' 秒'
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return m + ' 分 ' + s + ' 秒'
}

/**
 * 每拉到一次快照就调一次。
 * 内部用 lastDanger 做边沿检测，所以多处以不同频率调用也不会记重复。
 */
function check(s) {
  if (!s) return
  const danger = s.danger ? 1 : 0

  if (lastDanger === -1) {      // 首次：只同步状态，不产生记录
    lastDanger = danger
    return
  }

  /* ---- 上升沿：报警触发，建一条记录并立即落盘 ---- */
  if (danger === 1 && lastDanger === 0) {
    lastDanger = 1
    const list = load()
    list.unshift({
      t: Date.now(),            // 手机本地时间
      gas: s.gasValue,
      ppm: s.gasPpm || 0,
      peak: s.gasValue,
      peakPpm: s.gasPpm || 0,
      up: s.uptime || 0,        // 板子上电秒数，用来算持续时长
      dur: 0,
      ongoing: true
    })
    save(list)
    return
  }

  /* ---- 报警持续：只刷新峰值（只在峰值变大时写盘，避免每次轮询都写） ---- */
  if (danger === 1) {
    const list = load()
    if (list.length && list[0].ongoing && s.gasValue > list[0].peak) {
      list[0].peak = s.gasValue
      list[0].peakPpm = s.gasPpm || 0
      save(list)
    }
    return
  }

  /* ---- 下降沿：报警解除，封存 ---- */
  if (danger === 0 && lastDanger === 1) {
    lastDanger = 0
    const list = load()
    if (list.length && list[0].ongoing) {
      list[0].ongoing = false
      list[0].dur = Math.max(0, (s.uptime || 0) - list[0].up)
      list[0].end = Date.now()
      save(list)
    }
  }
}

function list() {
  return load()
}

function count() {
  return load().length
}

function clear() {
  wx.removeStorageSync(KEY)
}

module.exports = {
  check: check,
  list: list,
  count: count,
  clear: clear,
  fmtTime: fmtTime,
  fmtDur: fmtDur
}
