const api = require('../../utils/api')
const mock = require('../../utils/mock')

Page({
  data: {
    cfg: {},
    leak: false
  },

  onShow() {
    this.setData({
      cfg: api.getConfig(),
      leak: mock.isLeak()
    })
  },

  /* 输入框：更新 cfg 里的对应字段 */
  onInput(e) {
    const key = e.currentTarget.dataset.key
    const patch = {}
    patch['cfg.' + key] = e.detail.value
    this.setData(patch)
  },

  /* 开关：同上 */
  onSwitch(e) {
    const key = e.currentTarget.dataset.key
    const patch = {}
    patch['cfg.' + key] = e.detail.value
    this.setData(patch)
  },

  /* 模拟漏气：直接作用到 mock 上，不需要保存 */
  onLeak(e) {
    mock.setLeak(e.detail.value)
    this.setData({ leak: e.detail.value })
  },

  save() {
    api.saveConfig(this.data.cfg)
    wx.showToast({ title: '已保存', icon: 'success', duration: 1200 })
  }
})
