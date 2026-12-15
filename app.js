/**
 * 首次启动写入默认配置。
 *
 * 注意：微信本地缓存一旦存在，代码里 DEFAULTS 的新值就不会生效，
 * 所以这里用 SEED_VERSION 做一次版本迁移——版本号变了就重新播种一遍，
 * 但会保留用户已经填过的密码。
 */
const api = require('./utils/api')
const records = require('./utils/records')

const SEED_VERSION = 2

App({
  data: {
    snapshot: null          // 最近一次成功拉到的设备快照，页面可以直接读
  },

  onLaunch() {
    const cfg = wx.getStorageSync('cfg')
    if (cfg && cfg.v === SEED_VERSION) return

    wx.setStorageSync('cfg', {
      v: SEED_VERSION,
      useMock: true,                  // 先用假数据，确认界面正常后再关掉
      region: 'cn-south-4',
      projectId: 'YOUR_PROJECT_ID',
      deviceId: 'YOUR_DEVICE_ID',
      iamUser: 'YOUR_IAM_USER',
      iamPassword: (cfg && cfg.iamPassword) || '',
      iamDomain: 'YOUR_IAM_DOMAIN', // 账号名，不是子用户名
      iotdaInstance: 'YOUR_IOTDA_INSTANCE',    // IoTDA 实例前缀
      iamHost: '',
      iotdaHost: '',
      refreshMs: 2000
    })
  },

  /* 全局轮询：不管当前停在哪一页，都持续拉数据并记录报警，
     这样切到"曲线"或"设置"页时也不会漏记。 */
  onShow() {
    this.startPoller()
  },

  onHide() {
    this.stopPoller()
  },

  startPoller() {
    if (this.poller) return
    this.poller = setInterval(() => {
      api.getSnapshot().then((s) => {
        this.data.snapshot = s
        records.check(s)          // 报警边沿检测 + 落盘
      }).catch(() => {})
    }, 2000)
  },

  stopPoller() {
    if (this.poller) {
      clearInterval(this.poller)
      this.poller = null
    }
  }
})
