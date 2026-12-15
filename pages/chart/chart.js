const api = require('../../utils/api')
const mq2 = require('../../utils/mq2')

const MAX_POINTS = 60          // 保留最近 60 个点（1 秒 1 个 → 1 分钟）
const ALARM_DELTA = 500

Page({
  data: {
    latest: 0,
    peak: 0,
    count: 0,
    alarmLine: 0,          // 报警阈值（ppm），由设备基线换算
    maxPoints: MAX_POINTS
  },

  points: [],

  onReady() {
    this.initCanvas()
  },

  onShow() {
    this.load()
    this.stop()
    this.timer = setInterval(() => this.load(), 1000)
  },

  onHide() {
    this.stop()
  },

  onUnload() {
    this.stop()
  },

  stop() {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
  },

  /* 初始化 canvas 2d（要按屏幕像素比放大，否则手机上会糊） */
  initCanvas() {
    wx.createSelectorQuery()
      .select('#chart')
      .fields({ node: true, size: true })
      .exec((res) => {
        if (!res || !res[0] || !res[0].node) return

        const canvas = res[0].node
        const width = res[0].width
        const height = res[0].height
        const dpr = wx.getSystemInfoSync().pixelRatio || 2

        canvas.width = width * dpr
        canvas.height = height * dpr

        const ctx = canvas.getContext('2d')
        ctx.scale(dpr, dpr)

        this.canvas = canvas
        this.ctx = ctx
        this.w = width
        this.h = height

        this.draw()
      })
  },

  load() {
    api.getSnapshot().then((s) => {
      const base = s.baseline || 300
      const ppm = (typeof s.gasPpm === 'number') ? s.gasPpm : mq2.adcToPpm(s.gasValue, base)
      this.points.push(ppm)
      if (this.points.length > MAX_POINTS) this.points.shift()

      let peak = 0
      for (let i = 0; i < this.points.length; i++) {
        if (this.points[i] > peak) peak = this.points[i]
      }

      this.setData({
        count: this.points.length,
        latest: ppm,
        peak: peak,
        alarmLine: mq2.adcToPpm(base + ALARM_DELTA, base)
      })

      this.draw()
    }).catch(() => {})
  },

  draw() {
    const ctx = this.ctx
    if (!ctx) return

    const w = this.w
    const h = this.h
    const pl = 44
    const pr = 12
    const pt = 16
    const pb = 24
    const cw = w - pl - pr
    const ch = h - pt - pb

    ctx.clearRect(0, 0, w, h)

    /* Y 轴上限：至少覆盖报警阈值，数据更大就跟着涨 */
    let maxV = Math.max(800, this.data.alarmLine * 1.2)
    for (let i = 0; i < this.points.length; i++) {
      if (this.points[i] + 100 > maxV) maxV = this.points[i] + 100
    }

    /* 网格 + 刻度 */
    ctx.strokeStyle = '#1e293b'
    ctx.lineWidth = 1
    ctx.fillStyle = '#64748b'
    ctx.font = '10px sans-serif'
    ctx.textAlign = 'right'

    for (let i = 0; i <= 4; i++) {
      const y = pt + (ch * i) / 4
      ctx.beginPath()
      ctx.moveTo(pl, y)
      ctx.lineTo(w - pr, y)
      ctx.stroke()
      ctx.fillText(String(Math.round(maxV * (1 - i / 4))), pl - 8, y + 3)
    }

    /* 报警阈值线 */
    const alarmV = this.data.alarmLine
    if (alarmV < maxV) {
      const ay = pt + ch * (1 - alarmV / maxV)
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.85)'
      ctx.setLineDash([5, 5])
      ctx.beginPath()
      ctx.moveTo(pl, ay)
      ctx.lineTo(w - pr, ay)
      ctx.stroke()
      ctx.setLineDash([])
    }

    const pts = this.points
    if (pts.length < 2) return

    const stepX = cw / (MAX_POINTS - 1)

    /* 折线 */
    ctx.strokeStyle = '#22d3ee'
    ctx.lineWidth = 2
    ctx.beginPath()
    for (let i = 0; i < pts.length; i++) {
      const x = pl + stepX * i
      const y = pt + ch * (1 - pts[i] / maxV)
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.stroke()

    /* 折线下方渐变填充 */
    const lastX = pl + stepX * (pts.length - 1)
    ctx.lineTo(lastX, pt + ch)
    ctx.lineTo(pl, pt + ch)
    ctx.closePath()

    const grad = ctx.createLinearGradient(0, pt, 0, pt + ch)
    grad.addColorStop(0, 'rgba(34, 211, 238, 0.35)')
    grad.addColorStop(1, 'rgba(34, 211, 238, 0.02)')
    ctx.fillStyle = grad
    ctx.fill()

    /* 最新点高亮 */
    const ly = pt + ch * (1 - pts[pts.length - 1] / maxV)
    ctx.beginPath()
    ctx.arc(lastX, ly, 4, 0, Math.PI * 2)
    ctx.fillStyle = '#22d3ee'
    ctx.fill()
  }
})
