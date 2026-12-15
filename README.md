# 智能厨房 · 微信小程序

配合 [智能厨房燃气安全系统](https://github.com/mikey12377/Smart_Kitchen) 设备端使用的微信小程序。

设备端把状态上报到华为云 IoTDA，小程序通过华为云的接口读取属性、下发命令。

---

## 功能

四个页面（底部 tab）：

| 页面 | 内容 |
|---|---|
| 监控 | 可燃气体浓度（ppm）、窗户开度、风扇/燃气阀/报警三路状态；开窗、关窗、开风扇、触发报警四个按钮 |
| 曲线 | 60 秒浓度曲线，带一条红色报警阈值线，上方显示当前值 / 峰值 / 采样点数 |
| 记录 | 设备端 Flash 里的报警摘要（累计次数、最近一次时间、触发/峰值）+ 小程序本地记录 |
| 设置 | 华为云参数配置、是否使用模拟数据（mock） |

数据每 1 秒刷新一次（设置里可调）。

---

## 截图

| 监控 | 曲线 | 记录 |
|---|---|---|
| ![监控](docs/img/miniapp_monitor.jpg) | ![曲线](docs/img/miniapp_chart.jpg) | ![记录](docs/img/miniapp_history.jpg) |

---

## 数据来源

小程序不直接和设备通信，而是调用华为云 IoTDA 的应用侧接口：

```
1. POST  https://iam.{region}.myhuaweicloud.com/v3/auth/tokens
          → 获取 X-Subject-Token
2. GET   https://{iotdaInstance}.iotda-app.{region}.myhuaweicloud.com/v5/iot/{projectId}/devices/{deviceId}/shadow
          → 读取设备影子里的属性
3. POST  https://{iotdaInstance}.iotda-app.{region}.myhuaweicloud.com/v5/iot/{projectId}/devices/{deviceId}/commands
          → 下发命令
```

Token 会缓存，提前 4 小时过期前刷新。

### 用到的设备属性

| 属性 | 说明 |
|---|---|
| gasPpm | 估算浓度（ppm，参考量） |
| gasValue | ADC 码值（0~4095）+ |
| danger | 是否危险 |
| baseline | 洁净空气基线 |
| gasMax | 上电以来峰值 |
| windowPos | 窗户位置 0~2048 |
| fan / valve / alarm | 三路输出状态 |
| uptime | 运行秒数 |
| alarmCount | 累计报警次数 |
| lastAlarmTime | 最近一次报警时间（字符串，如 `2026-12-14 19:38:06`） |
| lastAlarmGas / lastAlarmPeak | 最近一次触发读数 / 峰值 |

> `lastAlarmTime` 设备端新固件上报的是已经格式化好的字符串（UTC+8）；旧固件是 UTC 秒，`pages/history/history.js` 里两种都兼容。

### 下发的命令

`on_off` 的取值为 `on` / `off`：

| command_name | 作用 |
|---|---|
| fan | 开/关风扇 |
| window | 开/关窗户 |
| alarm | 开/关报警 |

危险状态下设备会拒绝"关窗"，小程序会弹出提示。

---

## 配置

### 方式一：页面上填（推荐）

打开小程序 → 设置页，填这些项后点「保存设置」：

| 字段 | 从哪里找 |
|---|---|
| region | 如 `cn-south-4` |
| projectId | 华为云控制台总览里的项目 ID |
| deviceId | 设备详情页的 device_id |
| iamUser | 我的凭证 → IAM 用户名 |
| iamPassword | 该 IAM 用户的密码（只存在本机，不会上传） |
| iamDomain | 账号名（不是 IAM 用户名） |
| iotdaInstance | 设备接入地址的第一段，如 `911830d69a` |
| iamHost / iotdaHost | 一般留空，自动拼域名 |
| refreshMs | 刷新周期，默认 2000 |

### 方式二：改默认值

`utils/api.js` 的 `DEFAULTS` 和 `app.js` 的首次启动播种里现在是占位符：

```js
projectId: 'YOUR_PROJECT_ID',
deviceId: 'YOUR_DEVICE_ID',
iamUser: 'YOUR_IAM_USER',
iamDomain: 'YOUR_IAM_DOMAIN',
iotdaInstance: 'YOUR_IOTDA_INSTANCE',
```

可以改成自己的，但**不建议把密码写进代码**。

### 模拟数据（mock）

设置页的「模拟数据」开关打开后，不访问华为云，改用 `utils/mock.js` 生成假数据，行为和真机一致：

- 气体超过基线+500 判危险，低于基线+350 解除
- 危险时自动开窗、开风扇、切阀、报警
- 危险时拒绝关窗 / 关风扇 / 解除报警
- 窗户 2048 步约 8 秒走完

还没接云的时候可以用它先把界面跑起来。

---

## 本地运行

1. 安装微信开发者工具
2. 导入本项目目录
3. `project.config.json` 里的 `appid` 是作者自己的，导入时可以在工具里选「游客模式」或换成自己的 appid
4. 编译预览

---

## 项目结构

```
app.js / app.json / app.wxss     全局配置、首次启动播种配置
utils/
  api.js        数据层：统一 getSnapshot() / sendCommand()，mock 与真实通道切换
  mock.js       模拟数据
  records.js    报警记录（存本地 storage）
  mq2.js        ADC 码值 → ppm 换算（与设备端同一套公式）
pages/
  index/        监控页
  chart/        曲线页（canvas 2d 绘制）
  history/      记录页
  settings/     设置页
components/
  navigation-bar/  自定义导航栏（当前未启用）
docs/img/       截图
```

---

## 已知限制与后续改进

- **报警记录只有小程序在前台时才能记**（微信不允许后台常驻）。想做到"没人看着也能记"，要靠设备端 Flash（已经做了）或者云函数定时轮询
- 需要先拿 IAM token 才能查影子，token 过期会报 401，代码里会自动清空缓存重取
- 设备端属性别名（service_id / property 名）要和华为云物模型一致，否则解析不到
- 真机调试要求把 `iam.*.myhuaweicloud.com` 和 `*.iotda-app.*.myhuaweicloud.com` 加进小程序后台的 request 合法域名（开发者工具里勾「不校验合法域名」可以先跳过）

---

## 许可

本项目仅供学习与毕业设计使用。
