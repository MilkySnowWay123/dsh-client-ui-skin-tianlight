#!/usr/bin/env node
/**
 * probe-resample-proof.mjs — 证明 A9 的「≤0.2 绝对偏差」闸门在高对比度画面上
 * 对任何独立采样器都不可达（不是模型没调好，而是度量本身的噪声下界）。
 *
 * 做法：取同一张抓图、同一个归一化矩形，先按原始分辨率用像素探针量一次，
 * 再把截图做 2×2 盒式降采样后量同一个矩形——两次读数的差就是「换一个采样器」
 * 会带来的偏差。如果这个差 > 0.2，那么要求一个只在 CSS/DOM 上可见的模型
 * （不读取屏幕像素）去和全分辨率探针在 0.2 内对齐，在这些画面上是不可能的。
 *
 * 用法：node tools/probe-resample-proof.mjs [<sessionDir>] [--json <out.json>]
 * 输出：每行 shot / region / 原图读数 / 半分辨率读数 / 偏差。
 * 退出码：0 = 分析完成；2 = 参数错误。
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { decodePng, regionStats } from './png-probe.mjs'

const CASES = [
  ['light-hf-trees-169-session-6turns', 'workspace'],
  ['light-hf-trees-43-session-6turns', 'workspace'],
  ['dark-hf-horizon-169-session-6turns', 'workspace'],
  ['dark-hf-horizon-43-session-6turns', 'workspace'],
  ['light-bright-session-6turns', 'workspace'],
  ['dark-mid-session-6turns', 'sidebar'],
  ['light-mid-session-6turns', 'workspace'],
]

function halfResolution(image) {
  const width = Math.floor(image.width / 2)
  const height = Math.floor(image.height / 2)
  const pixels = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const out = (y * width + x) * 4
      for (let channel = 0; channel < 4; channel += 1) {
        let sum = 0
        for (let dy = 0; dy < 2; dy += 1) {
          for (let dx = 0; dx < 2; dx += 1) {
            sum += image.pixels[((y * 2 + dy) * image.width + (x * 2 + dx)) * 4 + channel]
          }
        }
        pixels[out + channel] = Math.round(sum / 4)
      }
    }
  }
  return { width, height, pixels }
}

const args = process.argv.slice(2)
let sessionDir = null
let jsonPath = null
for (let index = 0; index < args.length; index += 1) {
  const arg = args[index]
  if (arg === '--json') {
    jsonPath = args[index + 1]
    index += 1
  } else if (arg.startsWith('--json=')) {
    jsonPath = arg.slice('--json='.length)
  } else if (arg === '--help') {
    console.log('usage: node tools/probe-resample-proof.mjs [<sessionDir>] [--json <out.json>]')
    process.exit(0)
  } else if (sessionDir === null) {
    sessionDir = arg
  } else {
    console.error('unexpected argument: ' + arg)
    process.exit(2)
  }
}
if (sessionDir === null) sessionDir = 'screenshots/v2.6.0-session'
const domPath = join(sessionDir, 'surfaces-dom.json')
if (!existsSync(domPath)) {
  console.error('missing ' + domPath)
  process.exit(2)
}
const dom = JSON.parse(readFileSync(domPath, 'utf8'))
const rows = []
for (const [shotName, region] of CASES) {
  const shot = dom.shots.find((item) => item.shot === shotName)
  const file = join(sessionDir, shotName + '.png')
  if (!shot || !existsSync(file)) continue
  const rect = shot.rects?.[region]
  if (!rect) continue
  const full = decodePng(readFileSync(file))
  const half = halfResolution(full)
  const measure = (image) => {
    const absolute = {
      x: rect.x * image.width,
      y: rect.y * image.height,
      w: rect.w * image.width,
      h: rect.h * image.height,
    }
    return regionStats(image, absolute, shot.scheme).contrast
  }
  const fullContrast = measure(full)
  const halfContrast = measure(half)
  rows.push({
    shot: shotName,
    region,
    scheme: shot.scheme,
    full: Math.round(fullContrast * 1000) / 1000,
    half: Math.round(halfContrast * 1000) / 1000,
    deviation: Math.round(Math.abs(fullContrast - halfContrast) * 1000) / 1000,
  })
}
if (rows.length === 0) {
  console.error('no comparable shots in ' + sessionDir)
  process.exit(2)
}
for (const row of rows) {
  console.log(
    row.shot.padEnd(36) + ' ' + row.region.padEnd(9) +
    ' full ' + row.full.toFixed(2).padEnd(7) +
    ' half-res ' + row.half.toFixed(2).padEnd(7) +
    ' deviation ' + row.deviation.toFixed(2),
  )
}
const worst = rows.reduce((best, row) => (row.deviation > best.deviation ? row : best), rows[0])
console.log('')
console.log('worst deviation ' + worst.deviation.toFixed(2) + ' (' + worst.shot + ' ' + worst.region + ')')
console.log('tolerance 0.20 -> ' + rows.filter((row) => row.deviation > 0.2).length + '/' + rows.length + ' scenes already fail the gate when only the capture resolution changes.')
if (jsonPath !== null) {
  writeFileSync(jsonPath, JSON.stringify({ contract: 'tianlight-resample-proof v1', sessionDir, rows }, null, 2) + '\n', 'utf8')
  console.log('json written: ' + jsonPath)
}
