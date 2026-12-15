/**
 * 假数据模拟器
 *
 * 目的：在还没接华为云的时候，让界面"活"起来，而且行为要尽量像真板子。
 *
 * 模拟的规则和 STM32 那边完全一致：
 *   1. 气体超过 基线+500 判定危险，低于 基线+350 才解除（回差，防止继电器反复吸合）
 *   2. 危险时自动：开窗、风扇开、燃气阀切断、报警响
 *   3. 危险状态下拒绝：关窗 / 关风扇 / 解除报警（安全优先）
 *   4. 窗户 2048 步走完约 8 秒，和真机节拍接近
 */

const mq2 = require('./mq2')

const TOTAL_STEPS = 2048
const STEP_PER_TICK = 128      // 每 500 ms 走 128 步 → 2048 步约 8 秒

const state = {
  baseline: 300,
  gas: 318,
  gasMax: 318,
  danger: 0,
  windowPos: 0,
  windowTarget: 0,
  uptime: 0,
  leak: false,

  /* 语音/云端下发的"手动强制"，与真实危险取或，和板子上的 voice_* 变量对应 */
  manualFan: 0,
  manualAlarm: 0,

  /* 最终输出 */
  fan: 0,
  valve: 0,
  alarm: 0
}

function noise(n) {
  return (Math.random() - 0.5) * n
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v))
}

function tick() {
  state.uptime += 0.5

  /* ---- 气体浓度：向目标值靠拢 + 噪声 ---- */
  const target = state.leak ? 950 : 300
  state.gas += (target - state.gas) * 0.12 + noise(14)
  state.gas = clamp(state.gas, 0, 4095)
  state.gasMax = Math.max(state.gasMax, state.gas)

  /* ---- 回差判定 ---- */
  if (state.gas > state.baseline + 500) {
    state.danger = 1
  } else if (state.gas < state.baseline + 350) {
    state.danger = 0
  }

  /* ---- 危险时自动联动 ---- */
  if (state.danger) {
    state.windowTarget = TOTAL_STEPS
    state.manualFan = 1
    state.manualAlarm = 1
  }

  /* ---- 综合输出：真实危险 || 手动强制 ---- */
  state.fan = (state.danger || state.manualFan) ? 1 : 0
  state.valve = state.danger ? 1 : 0
  state.alarm = (state.danger || state.manualAlarm) ? 1 : 0

  /* ---- 步进电机按步移动 ---- */
  if (state.windowPos < state.windowTarget) {
    state.windowPos = Math.min(state.windowPos + STEP_PER_TICK, state.windowTarget)
  } else if (state.windowPos > state.windowTarget) {
    state.windowPos = Math.max(state.windowPos - STEP_PER_TICK, state.windowTarget)
  }
}

setInterval(tick, 500)

/* ---------------- 对外接口 ---------------- */

function snapshot() {
  return Promise.resolve({
    gasValue: Math.round(state.gas),
    gasPpm: mq2.adcToPpm(state.gas, state.baseline),
    danger: state.danger,
    baseline: state.baseline,
    gasMax: Math.round(state.gasMax),
    windowPos: state.windowPos,
    fan: state.fan,
    valve: state.valve,
    alarm: state.alarm,
    uptime: Math.floor(state.uptime)
  })
}

/**
 * 下发命令。name: window | fan | alarm，onOff: 'on' | 'off'
 * 被安全逻辑拒绝时 reject，界面会弹提示 —— 和真机行为一致
 */
function command(name, onOff) {
  const on = onOff === 'on'

  if (name === 'window') {
    if (!on && state.danger) {
      return Promise.reject({ msg: '危险状态下拒绝关窗' })
    }
    state.windowTarget = on ? TOTAL_STEPS : 0
  } else if (name === 'fan') {
    if (!on && state.danger) {
      return Promise.reject({ msg: '危险状态下拒绝关风扇' })
    }
    state.manualFan = on ? 1 : 0
  } else if (name === 'alarm') {
    if (!on && state.danger) {
      return Promise.reject({ msg: '危险状态下拒绝解除报警' })
    }
    state.manualAlarm = on ? 1 : 0
  } else {
    return Promise.reject({ msg: '未知命令' })
  }

  return Promise.resolve(true)
}

function setLeak(v) {
  state.leak = !!v
}

function isLeak() {
  return state.leak
}

module.exports = {
  snapshot,
  command,
  setLeak,
  isLeak
}
