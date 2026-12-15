/**
 * MQ-2 浓度换算（与设备端保持同一套公式）
 *
 *   Rs/R0 = 11.65 * ppm^(-0.464)        数据手册 LPG（丙烷/丁烷）典型曲线
 *   基线(base) 当作洁净空气电阻 R0；Rs/R0 的比值里负载电阻 RL 会约掉
 *
 * 注意：曲线是典型值、未标定，误差约 ±30%，仅作参考量。
 */
function adcToPpm(adc, base) {
  adc = Number(adc) || 0
  base = Number(base) || 0
  if (!adc || !base) return 0

  const v = adc * 3.3 / 4095
  const v0 = base * 3.3 / 4095
  if (v <= 0 || v0 <= 0 || v >= 5 || v0 >= 5) return 0

  const ratio = ((5 - v) / v) / ((5 - v0) / v0)
  if (ratio <= 0) return 0

  let ppm = Math.pow(10, (Math.log10(ratio) - 1.0663) / -0.464)
  if (ppm < 0) ppm = 0
  if (ppm > 99999) ppm = 99999
  return Math.round(ppm)
}

module.exports = { adcToPpm: adcToPpm }
