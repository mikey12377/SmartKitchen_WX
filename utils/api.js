/**
 * 数据层：界面只认这里，不关心数据从哪来
 *
 *   useMock = true   → utils/mock.js 假数据（默认，先看效果）
 *   useMock = false  → 华为云 IoTDA REST API（填好参数后切换）
 *
 * 真实通道用的三个接口：
 *   1. POST https://iam.{region}.myhuaweicloud.com/v3/auth/tokens      取 X-Subject-Token
 *   2. GET  https://iotda.{region}.myhuaweicloud.com/v5/iot/{project}/devices/{device}/shadow
 *   3. POST https://iotda.{region}.myhuaweicloud.com/v5/iot/{project}/devices/{device}/commands
 */
const mock = require('./mock')

const DEFAULTS = {
  useMock: true,
  region: 'cn-south-4',
  projectId: 'YOUR_PROJECT_ID',
  deviceId: 'YOUR_DEVICE_ID',
  iamUser: 'YOUR_IAM_USER',
  iamPassword: '',
  iamDomain: 'YOUR_IAM_DOMAIN',
  iotdaInstance: 'YOUR_IOTDA_INSTANCE',  // IoTDA 实例前缀
  iamHost: '',        // 留空则自动用 iam.{region}.myhuaweicloud.com
  iotdaHost: '',      // 留空则自动用 {iotdaInstance}.iotda-app.{region}.myhuaweicloud.com
  refreshMs: 2000
}

/* ---------------- 配置 ---------------- */

function getConfig() {
  const saved = wx.getStorageSync('cfg') || {}
  return Object.assign({}, DEFAULTS, saved)
}

function saveConfig(cfg) {
  wx.setStorageSync('cfg', Object.assign({}, getConfig(), cfg))
}

/* ---------------- 华为云通道 ---------------- */

let tokenCache = { value: '', expireAt: 0 }

function iamHost(cfg) {
  const h = (cfg.iamHost || '').trim()
  return h || ('iam.' + cfg.region + '.myhuaweicloud.com')
}

/* IoTDA 是"实例化部署"：应用侧域名是 {实例前缀}.iotda-app.{region}.myhuaweicloud.com
   写成通用的 iotda.{region}.myhuaweicloud.com 会 DNS 解析失败。 */
function iotdaHost(cfg) {
  const h = (cfg.iotdaHost || '').trim()
  if (h) return h
  const inst = (cfg.iotdaInstance || '').trim()
  if (inst) return inst + '.iotda-app.' + cfg.region + '.myhuaweicloud.com'
  return 'iotda.' + cfg.region + '.myhuaweicloud.com'
}

/* 取 IAM token，提前 4 小时刷新 */
function getToken(cfg) {
  if (tokenCache.value && Date.now() < tokenCache.expireAt) {
    return Promise.resolve(tokenCache.value)
  }
  return new Promise(function (resolve, reject) {
    wx.request({
      url: 'https://' + iamHost(cfg) + '/v3/auth/tokens',
      method: 'POST',
      header: { 'Content-Type': 'application/json' },
      timeout: 8000,
      data: {
        auth: {
          identity: {
            methods: ['password'],
            password: {
              user: {
                name: cfg.iamUser,
                password: cfg.iamPassword,
                domain: { name: cfg.iamDomain }
              }
            }
          },
          scope: { project: { name: cfg.region } }
        }
      },
      success: function (res) {
        const t = (res.header && (res.header['X-Subject-Token'] || res.header['x-subject-token'])) || ''
        if ((res.statusCode === 201 || res.statusCode === 200) && t) {
          tokenCache.value = t
          tokenCache.expireAt = Date.now() + 20 * 3600 * 1000
          resolve(t)
        } else {
          reject({ msg: '取 token 失败 (' + res.statusCode + ')' })
        }
      },
      fail: function (err) {
        reject({ msg: netErrText(err) })
      }
    })
  })
}

/* 把 wx.request 的原始错误原因带出来，方便排查
   （常见：request:fail url not in domain list / timeout / ssl handshake failed） */
function netErrText(err) {
  const m = (err && err.errMsg) ? err.errMsg : 'unknown'
  console.error('[net]', m)
  return '失败：' + m
}

/* 把设备影子拍平成界面用的字段 */
function parseShadow(data) {
  const out = {
    gasValue: 0, gasPpm: 0, danger: 0, baseline: 300, gasMax: 0,
    windowPos: 0, fan: 0, valve: 0, alarm: 0, uptime: 0,
    /* 设备端 Flash 日志摘要（掉电保留） */
    alarmCount: 0, lastAlarmTime: 0, lastAlarmGas: 0, lastAlarmPeak: 0
  }
  const shadow = (data && data.shadow) || []
  for (let i = 0; i < shadow.length; i++) {
    const p = shadow[i].reported && shadow[i].reported.properties
    if (p) Object.assign(out, p)
  }
  return out
}

function fetchShadow(cfg) {
  return getToken(cfg).then(function (token) {
    return new Promise(function (resolve, reject) {
      wx.request({
        url: 'https://' + iotdaHost(cfg) + '/v5/iot/' + cfg.projectId +
             '/devices/' + cfg.deviceId + '/shadow',
        header: { 'X-Auth-Token': token },
        timeout: 5000,
        success: function (res) {
          if (res.statusCode === 200) {
            resolve(parseShadow(res.data))
          } else if (res.statusCode === 401) {
            tokenCache.value = ''                       // token 失效，下次重取
            reject({ msg: 'token 失效，请重试' })
          } else {
            reject({ msg: '查询失败 (' + res.statusCode + ')' })
          }
        },
        fail: function (err) {
          reject({ msg: netErrText(err) })
        }
      })
    })
  })
}

function sendCommandReal(cfg, name, onOff) {
  return getToken(cfg).then(function (token) {
    return new Promise(function (resolve, reject) {
      wx.request({
        url: 'https://' + iotdaHost(cfg) + '/v5/iot/' + cfg.projectId +
             '/devices/' + cfg.deviceId + '/commands',
        method: 'POST',
        header: {
          'X-Auth-Token': token,
          'Content-Type': 'application/json'
        },
        timeout: 8000,
        data: {
          service_id: 'stm32',        // 必须和产品模型里的服务名一致
          command_name: name,
          paras: { on_off: onOff }
        },
        success: function (res) {
          if (res.statusCode === 200 || res.statusCode === 201) {
            resolve(true)
          } else if (res.statusCode === 401) {
            tokenCache.value = ''
            reject({ msg: 'token 失效，请重试' })
          } else {
            reject({ msg: '下发失败 (' + res.statusCode + ')' })
          }
        },
        fail: function (err) {
          reject({ msg: netErrText(err) })
        }
      })
    })
  })
}

/* ---------------- 对外统一接口 ---------------- */

function getSnapshot() {
  const cfg = getConfig()
  return cfg.useMock ? mock.snapshot() : fetchShadow(cfg)
}

function sendCommand(name, onOff) {
  const cfg = getConfig()
  return cfg.useMock ? mock.command(name, onOff) : sendCommandReal(cfg, name, onOff)
}

module.exports = {
  getConfig: getConfig,
  saveConfig: saveConfig,
  getSnapshot: getSnapshot,
  sendCommand: sendCommand
}
