const api = require('../../utils/api')
const records = require('../../utils/records')
const mq2 = require('../../utils/mq2')

Page({
  data: {
    items: [],
    count: 0,
    dev: null,
    devErr: false,     // 拉取失败
    devMock: false     // 当前是模拟数据（没有 alarmCount 这个字段）
  },

  onShow() {
    this.setData({ devMock: api.getConfig().useMock })
    this.load()
    this.loadDevice()
  },

  /* App 端记录（只有小程序在前台时才记） */
  load() {
    const raw = records.list()
    const items = raw.map(function (r) {
      return {
        t: r.t,
        time: records.fmtTime(r.t),
        gas: r.gas,
        ppm: r.ppm || 0,
        peak: r.peak,
        peakPpm: r.peakPpm || 0,
        dur: r.ongoing ? '进行中' : records.fmtDur(r.dur),
        ongoing: !!r.ongoing
      }
    })
    this.setData({ items: items, count: items.length })
  },

  /* 设备端日志摘要（写在 Flash 里，掉电不丢） */
  loadDevice() {
    api.getSnapshot().then((s) => {
      const t = s.lastAlarmTime
      /* 新固件上报的是已格式化好的字符串（UTC+8）；旧固件是 UTC 秒，两者都兼容 */
      let timeText = '时间未知（未联网）'
      if (typeof t === 'string' && t && t !== 'Unknown') {
        timeText = t
      } else if (t > 0) {
        timeText = records.fmtTime(t * 1000)
      }
      this.setData({
        devErr: false,
        dev: {
          count: s.alarmCount || 0,
          time: timeText,
          gas: mq2.adcToPpm(s.lastAlarmGas || 0, s.baseline || 300),
          peak: mq2.adcToPpm(s.lastAlarmPeak || 0, s.baseline || 300)
        }
      })
    }).catch(() => {
      this.setData({ dev: null, devErr: true })
    })
  },

  clearAll() {
    const that = this
    wx.showModal({
      title: '清空 App 端记录',
      content: '只清空手机里的记录，设备端 Flash 的日志不受影响。',
      confirmColor: '#ef4444',
      success: function (res) {
        if (res.confirm) {
          records.clear()
          that.load()
          wx.showToast({ title: '已清空', icon: 'none' })
        }
      }
    })
  }
})
