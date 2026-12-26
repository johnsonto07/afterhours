// Prints renderer statistics during a busy drop in every room, then checks that visiting
// all rooms twice does not grow memory. Usage: node scripts/profile.mjs [auto|high|low]
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
const { chromium } = createRequire(import.meta.url)('playwright')
const quality = process.argv[2] ?? 'auto', port = 8123
const server = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], { cwd: new URL('..', import.meta.url).pathname, stdio: 'ignore' })
await new Promise(r => setTimeout(r, 700))
const browser = await chromium.launch({ headless: process.env.HEADED ? false : true, args: process.env.HEADED ? [] : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  await page.goto(`http://127.0.0.1:${port}`)
  const rows = await page.evaluate(async quality => {
    const load = p => import(new URL(p, location.href).href)
    const { createStage } = await load('./src/render/stage.js'), { createCrowd } = await load('./src/sim/crowd.js'), { VENUES } = await load('./src/venues.js')
    const stage = createStage(document.getElementById('stage'), { quality }), rows = []
    const visit = (venue, frames) => {
      const crowd = createCrowd({ venue })
      stage.setVenue(venue, crowd.room)
      const o = { state: 'groove', pulse: 'steady', confidence: 1, regularity: 1, period: 0.484, events: [], bassOutFor: 0, silentFor: 0 }
      for (let i = 0; i < 700; i++) crowd.step({ ...o, phase: i / 30 / 0.484 % 1 })
      crowd.step({ ...o, state: 'drop', phase: 0, kick: true, events: [{ type: 'drop' }] })
      const step0 = performance.now(); for (let i = 0; i < 40; i++) crowd.step({ ...o, state: 'drop', phase: i / 14.5 % 1 }); const sim = (performance.now() - step0) / 40
      const t0 = performance.now(), gl = document.getElementById('stage').getContext('webgl2')
      for (let i = 0; i < frames; i++) stage.frame({ dt: 0.0167, alpha: 1, room: crowd.room, light: 1, playing: true })
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
      return { room: venue.id, 'frame ms': +((performance.now() - t0) / frames).toFixed(1), 'script ms': +stage.info().script.toFixed(2), 'sim step ms': +sim.toFixed(3), ...(({ calls, triangles, geometries, programs, textures, people }) => ({ calls, triangles, geometries, programs, textures, people }))(stage.info()) }
    }
    for (const v of VENUES) rows.push(visit(v, 12))
    const first = rows.map(r => r.geometries)
    const again = VENUES.map(v => visit(v, 3).geometries)
    const gl = document.getElementById('stage').getContext('webgl2'), ext = gl.getExtension('WEBGL_debug_renderer_info')
    return { rows, first, again, gpu: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown', agent: navigator.userAgent, heap: Math.round((performance.memory?.usedJSHeapSize ?? 0) / 1e6) }
  }, quality)
  console.log(rows.gpu + '\n' + rows.agent + '\nquality ' + quality + ', 1280 x 800')
  console.table(rows.rows)
  console.log('geometries first visit', rows.first.join(), 'second visit', rows.again.join(), 'heap', rows.heap + ' MB')
} finally { await browser.close(); server.kill() }
