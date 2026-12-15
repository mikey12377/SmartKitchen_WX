const api = require('../../utils/api')
const records = require('../../utils/records')

const TOTAL_STEPS = 2048

function pad(n) {
  return n < 10 ? '0' + n : '' + n
}

function fmtUptime(sec) {
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = sec % 60
  return pad(h) + ':' + pad(m) + ':' + pad(s)
}

Page({
  data: {
    ok: true,
    mock: true,
    tip: '',
    gasValue: 0,
    gasPpm: 0,
    danger: 0,
    percent: 0,
    windowPos: 0,
    fan: 0,
    valve: 0,
    alarm: 0,
    uptime: '00:00:00',
    refreshSec: 1
  },

  onShow() {
    const cfg = api.getConfig()
    this.setData({ mock: cfg.useMock })
    this.errNotified = false
    this.refresh()
    this.start()
  },

  onHide() {
    this.stop()
  },

  onUnload() {
    this.stop()
  },

  start() {
    this.stop()
    this.timer = setInterval(() => this.refresh(), 1000)
  },

  stop() {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
  },

  refresh() {
    api.getSnapshot().then((s) => {
      this.setData({
        ok: true,
        tip: '',
        gasValue: s.gasValue,
        gasPpm: s.gasPpm || 0,
        danger: s.danger,
        windowPos: s.windowPos,
        percent: Math.round((s.windowPos / TOTAL_STEPS) * 100),
        fan: s.fan,
        valve: s.valve,
        alarm: s.alarm,
        uptime: fmtUptime(s.uptime || 0)
      })
      records.check(s)      /* 顺手做一次报警边沿检测（和全局轮询共用状态，不会重复记） */
    }).catch((e) => {
      const msg = (e && e.msg) || '连接失败'
      this.setData({ ok: false, tip: msg })

      /* 每次进入页面只在第一次失败时弹一次，方便看清微信返回的原始错误原因 */
      if (!this.errNotified) {
        this.errNotified = true
        wx.showModal({
          title: '网络请求失败',
          content: msg,
          showCancel: false
        })
      }
    })
  },

  onCmd(e) {
    const name = e.currentTarget.dataset.name
    const on = e.currentTarget.dataset.on

    api.sendCommand(name, on).then(() => {
      wx.showToast({ title: '已下发', icon: 'success', duration: 800 })
      this.refresh()
    }).catch((err) => {
      wx.showToast({
        title: (err && err.msg) || '被拒绝',
        icon: 'none',
        duration: 1500
      })
    })
  }
})
