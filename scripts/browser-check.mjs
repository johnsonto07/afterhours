// Drives the real page in Chromium with a generated WAV and a simulated microphone.
// Usage: node scripts/browser-check.mjs [output-folder] [base-path]
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { synthesize } from '../test/helpers/signal.js'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const root = fileURLToPath(new URL('..', import.meta.url)), out = process.argv[2] ?? join(root, '.browser-check'), base = process.argv[3] ?? '/project/'
await mkdir(out, { recursive: true })

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' }
const server = createServer(async (req, res) => {
  let path = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  if (!path.startsWith(base)) return res.writeHead(404).end()
  path = normalize(path.slice(base.length)) || 'index.html'
  if (path === '.' || path === '/') path = 'index.html'
  try { const body = await readFile(join(root, path)); res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' }).end(body) } catch { res.writeHead(404).end() }
}).listen(0, '127.0.0.1')
await new Promise(r => server.on('listening', r))
const url = `http://127.0.0.1:${server.address().port}${base}`

export function wav(samples, rate) {
  const b = Buffer.alloc(44 + samples.length * 2)
  b.write('RIFF', 0); b.writeUInt32LE(36 + samples.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22)
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(samples.length * 2, 40)
  samples.forEach((s, i) => b.writeInt16LE(Math.max(-1, Math.min(1, s)) * 32767, 44 + i * 2))
  return b
}
const mix = join(out, 'steady-124.wav'), broken = join(out, 'broken.mp3')
await writeFile(mix, wav(synthesize({ seconds: 40, bassline: true }), 44100))
await writeFile(broken, 'this is not audio')

const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-audio-capture=${mix}`, '--autoplay-policy=no-user-gesture-required', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const results = [], problems = []
const check = async (name, run) => { try { const note = await run(); results.push(['pass', name, note ?? '']) } catch (e) { results.push(['FAIL', name, String(e.message).split('\n')[0]]) } }

async function visit(prefs = {}, options = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, ...options })
  const page = await context.newPage()
  page.on('pageerror', e => problems.push('page error: ' + e.message))
  page.on('console', m => { if (m.type() === 'error') problems.push('console: ' + m.text()) })
  page.on('response', r => { if (r.status() >= 400) problems.push(r.status() + ' ' + r.url()) })
  await page.addInitScript(p => {
    if (!localStorage.getItem('after-hours:prefs')) localStorage.setItem('after-hours:prefs', JSON.stringify(p))
    window.audits = { contexts: [], tracks: [], urls: 0, worklets: 0, asked: 0 }
    const AC = window.AudioContext; window.AudioContext = class extends AC { constructor(...a) { super(...a); audits.contexts.push(this) } }
    const W = window.AudioWorkletNode; window.AudioWorkletNode = class extends W { constructor(...a) { super(...a); audits.worklets++ } }
    const g = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
    navigator.mediaDevices.getUserMedia = async c => { audits.asked++; if (window.slowGrant) await new Promise(r => setTimeout(r, window.slowGrant)); const s = await g(c); audits.tracks.push(...s.getTracks()); return s }
    const make = URL.createObjectURL, drop = URL.revokeObjectURL
    URL.createObjectURL = x => { audits.urls++; return make.call(URL, x) }; URL.revokeObjectURL = x => { audits.urls--; return drop.call(URL, x) }
  }, { seen: true, quality: 'flat', ...prefs })
  await page.goto(url)
  await page.waitForSelector('body[data-screen="landing"] #enter')
  return page
}
const text = (page, id) => page.textContent('#' + id)
const energy = async page => parseInt(await text(page, 'energy'))
const wait = (page, s) => page.waitForTimeout(s * 1000)
const pick = (page, name) => page.getByRole('radio', { name }).click()
async function toSetup(page, source, mode) { await page.click('#enter'); if (mode) await pick(page, mode); await page.click('#venues-next'); await pick(page, source) }
let nudge = 0
const wake = page => page.mouse.move(300 + ++nudge % 50, 300)
const released = page => page.evaluate(() => ({ open: audits.contexts.filter(c => c.state !== 'closed').length, live: audits.tracks.filter(t => t.readyState === 'live').length, urls: audits.urls, asked: audits.asked }))
const allReleased = async page => { await wait(page, 0.3); const r = await released(page); assert.deepEqual([r.open, r.live, r.urls], [0, 0, 0], JSON.stringify(r)) }

const suites = {
  async demo() {
    const page = await visit()
    await check('no microphone request on load', async () => assert.equal((await released(page)).asked, 0))
    await page.click('#to-dashboard')
    await check('empty dashboard explains itself', async () => assert.match(await page.textContent('#dashboard'), /No sets yet/))
    await page.screenshot({ path: join(out, 'dashboard-empty.png') })
    await page.click('#home')
    await toSetup(page, 'Silent demo')
    await page.waitForSelector('#start:not([disabled])'); await page.click('#start')
    await check('demo starts with no tempo, then finds one', async () => {
      assert.equal(await text(page, 'bpm'), '—'); await wait(page, 13)
      const bpm = parseInt(await text(page, 'bpm')); assert.ok(Math.abs(bpm - 124) <= 2); return bpm + ' BPM, energy ' + await energy(page) + '%'
    })
    await page.screenshot({ path: join(out, 'play-demo.png') })
    await check('controls hide, and Escape brings them back', async () => {
      await page.mouse.move(300, 300); await wait(page, 3.8); assert.ok(await page.evaluate(() => document.body.classList.contains('calm')))
      await page.keyboard.press('Escape'); assert.ok(!await page.evaluate(() => document.body.classList.contains('calm')))
    })
    await check('H hides the HUD', async () => { await page.keyboard.press('h'); assert.ok(await page.evaluate(() => document.body.classList.contains('bare'))); await page.keyboard.press('h') })
    await check('drift hides the tempo and cools the room', async () => {
      const before = await energy(page); await page.click('#patterns button:nth-child(2)'); await wait(page, 9)
      assert.equal(await text(page, 'bpm'), '—'); const after = await energy(page); assert.ok(after < before - 15); return `${before}% to ${after}%`
    })
    await page.keyboard.press('b'); await wake(page); await page.click('#diagnostics'); await wait(page, 0.5)
    await check('diagnostics explain the state', async () => assert.match(await page.textContent('#dev'), /uneven|disagree|grid/i))
    await page.screenshot({ path: join(out, 'diagnostics.png') })
    await wake(page); await page.click('#end'); await page.waitForSelector('#recap:not([hidden])')
    await check('demo recap gives no coaching', async () => assert.match(await page.textContent('#recap'), /Demo sets have no feedback/))
    await page.getByRole('button', { name: 'Dashboard' }).click()
    await check('demo is not counted as practice', async () => assert.match(await page.textContent('#dashboard'), /No sets yet/))
    await page.context().close()
  },
  async file() {
    const page = await visit()
    await toSetup(page, 'Audio file')
    await page.setInputFiles('#file', broken)
    await check('an unreadable file is explained and released', async () => { await page.waitForFunction(() => document.getElementById('setup-error').textContent); assert.match(await text(page, 'setup-error'), /cannot play/); assert.ok(await page.isDisabled('#start')); await allReleased(page) })
    await page.setInputFiles('#file', mix); await page.waitForSelector('#start:not([disabled])')
    await page.click('#start'); await wait(page, 13)
    await check('local file: tempo within 2 BPM after 12 s', async () => { const b = parseInt(await text(page, 'bpm')); assert.ok(Math.abs(b - 124) <= 2, 'got ' + await text(page, 'bpm')); return b + ' BPM' })
    await check('seeking clears the old pulse', async () => { await page.evaluate(() => { const s = document.getElementById('seek'); s.value = 22; s.dispatchEvent(new Event('change')) }); await wait(page, 0.6); assert.equal(await text(page, 'bpm'), '—') })
    await wait(page, 7)
    await check('tempo returns after the seek', async () => assert.ok(Math.abs(parseInt(await text(page, 'bpm')) - 124) <= 2))
    await page.mouse.move(400, 400); await page.click('#toggle'); await wait(page, 0.4)
    await check('pause stops the clock', async () => { const a = await text(page, 'clock'); await wait(page, 0.6); assert.equal(await text(page, 'clock'), a); assert.equal(await text(page, 'toggle'), 'Play') })
    await page.setInputFiles('#file', mix); await wait(page, 1.2)
    await check('replacing a file leaves one source open', async () => { const r = await released(page); assert.equal(r.urls, 1); return JSON.stringify(r) })
    await page.click('#home')
    await check('leaving an active set asks first', async () => { assert.ok(await page.isVisible('#confirm')); await page.getByRole('button', { name: 'Cancel' }).click(); assert.ok(await page.isVisible('#hud')) })
    await page.mouse.move(410, 400); await wake(page); await page.click('#end'); await page.waitForSelector('#recap:not([hidden])')
    await check('End set releases contexts, tracks and URLs', () => allReleased(page))
    await page.screenshot({ path: join(out, 'recap.png') })
    await page.reload(); await page.waitForSelector('#to-dashboard'); await page.click('#to-dashboard')
    await check('the set survives a refresh', async () => assert.equal(await page.locator('.sessions tbody tr').count(), 1))
    await page.getByRole('button', { name: 'Open' }).click(); await wait(page, 0.3)
    await page.screenshot({ path: join(out, 'dashboard.png') })
    await check('export contains the timeline and no audio', async () => {
      const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export JSON' }).click()])
      const data = JSON.parse(await readFile(await d.path(), 'utf8')); assert.ok(data.sessions[0].timeline.samples.length > 10); return JSON.stringify(data).length + ' bytes'
    })
    await check('free play does not touch career', async () => assert.equal(await page.evaluate(() => localStorage.getItem('after-hours:career')), null))
    await page.getByRole('button', { name: /^Delete set from/ }).click(); await page.click('#confirm-yes'); await wait(page, 0.3)
    await check('deleting a set works', async () => assert.match(await page.textContent('#dashboard'), /No sets yet/))
    await page.context().close()
  },
  async live() {
    const page = await visit({}, { permissions: ['microphone'] })
    await toSetup(page, 'Mic or line in')
    await page.evaluate(() => { window.slowGrant = 900 })
    await page.click('#connect'); await wait(page, 0.2); await pick(page, 'Audio file'); await wait(page, 1.6)
    await check('a late permission grant after cancelling is released', () => allReleased(page))
    await page.evaluate(() => { window.slowGrant = 0 })
    await pick(page, 'Mic or line in')
    await check('Start waits for a signal', async () => assert.ok(await page.isDisabled('#start')))
    await page.click('#connect'); await page.waitForSelector('#start:not([disabled])', { timeout: 9000 })
    await page.screenshot({ path: join(out, 'setup.png') })
    await page.click('#start'); await wait(page, 13)
    await check('simulated mic: tempo within 2 BPM after 12 s', async () => { const t = await text(page, 'bpm'); assert.ok(Math.abs(parseInt(t) - 124) <= 2, 'got ' + t); return t + ' BPM' })
    await check('one listener per input, and crowd sound is off for a mic', async () => { const r = await released(page); assert.equal(r.open, 1); assert.equal(await text(page, 'crowd-sound'), 'Crowd sound off') })
    await page.evaluate(() => { const t = audits.tracks.at(-1); t.stop(); t.dispatchEvent(new Event('ended')) }); await wait(page, 0.3)
    await check('a lost input pauses the set and offers Reconnect', async () => { assert.ok(await page.isVisible('#notice')); await page.click('#notice-fix'); await page.waitForSelector('#notice', { state: 'hidden' }); assert.equal((await released(page)).live, 1) })
    await page.evaluate(() => audits.contexts.at(-1).suspend()); await wait(page, 0.4)
    await check('a suspended context can be resumed', async () => { assert.match(await text(page, 'notice-text'), /paused audio/); await page.click('#notice-fix'); await page.waitForSelector('#notice', { state: 'hidden' }) })
    await page.mouse.move(400, 300); await wake(page); await page.click('#end'); await page.waitForSelector('#recap:not([hidden])')
    await check('ending a live set stops the mic', () => allReleased(page))
    await page.context().close()
  },
  async edges() {
    const denied = await visit()
    await denied.evaluate(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('no', 'NotAllowedError')) })
    await toSetup(denied, 'Mic or line in'); await denied.click('#connect'); await wait(denied, 0.4)
    await check('denied permission is explained', async () => { assert.match(await text(denied, 'setup-error'), /blocked/); await allReleased(denied) })
    await denied.context().close()

    const blocked = await visit()
    await blocked.addInitScript(() => { IDBFactory.prototype.open = () => { throw new DOMException('no', 'SecurityError') } })
    await blocked.reload(); await blocked.waitForSelector('#enter')
    await toSetup(blocked, 'Silent demo'); await blocked.waitForSelector('#start:not([disabled])'); await blocked.click('#start'); await wait(blocked, 4.5); await wake(blocked); await blocked.click('#end')
    await check('blocked storage still gives a recap', async () => { await blocked.waitForSelector('#recap:not([hidden])'); assert.match(await blocked.textContent('#recap'), /blocking storage/) })
    await blocked.context().close()

    const old = await visit()
    await old.evaluate(() => { delete AudioContext.prototype.audioWorklet; window.AudioWorkletNode = undefined })
    await toSetup(old, 'Audio file'); await old.setInputFiles('#file', mix); await old.waitForSelector('#start:not([disabled])'); await old.click('#start'); await wait(old, 13)
    await check('fallback listener without AudioWorklet finds the tempo', async () => { const t = await text(old, 'bpm'); assert.ok(Math.abs(parseInt(t) - 124) <= 2, 'got ' + t); return t + ' BPM' })
    await old.context().close()

    const career = await visit()
    await toSetup(career, 'Audio file', 'Career')
    await check('career hides the demo and publishes objectives', async () => { assert.equal(await career.getByRole('radio', { name: 'Silent demo' }).count(), 0); assert.match(await text(career, 'setup-room'), /3 minutes/) })
    await career.click('#setup-back')
    await check('later gigs are locked in career only', async () => { assert.equal(await career.locator('.card:disabled').count(), 5); await pick(career, 'Free play'); assert.equal(await career.locator('.card:disabled').count(), 0) })
    await career.screenshot({ path: join(out, 'venues.png') })
    await career.context().close()

    const phone = await visit({}, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' })
    await check('phone layout has no sideways scroll', async () => { assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth)) })
    await toSetup(phone, 'Silent demo'); await phone.waitForSelector('#start:not([disabled])'); await phone.screenshot({ path: join(out, 'phone-setup.png') }); await phone.click('#start'); await wait(phone, 5)
    await check('touch reveals controls', async () => { await phone.touchscreen.tap(200, 300); assert.ok(await phone.isVisible('#end')) })
    await phone.screenshot({ path: join(out, 'phone-play.png') })
    await phone.context().close()
  }
}
suites.stage = async () => {
  const page = await visit({ quality: 'low', source: 'demo' })
  const visible = p => p.evaluate(() => ({ flat: !document.getElementById('club').hidden && getComputedStyle(document.getElementById('club')).display !== 'none', deep: !document.getElementById('stage').hidden }))
  await check('3D room is running', async () => { assert.ok((await visible(page)).deep) })
  await page.click('#enter')
  for (const i of [1, 2, 3, 5]) { await page.click(`.card:nth-child(${i})`); await wait(page, 0.5) }
  await check('visiting other rooms works', async () => assert.match(await page.textContent('.card[aria-pressed="true"]'), /festival/))
  await page.setViewportSize({ width: 700, height: 900 }); await wait(page, 0.6)
  await check('the canvas follows a resize', async () => { const s = await page.evaluate(() => { const c = document.getElementById('stage'); return c.width / c.height }); assert.ok(Math.abs(s - 700 / 900) < 0.02, String(s)) })
  await page.evaluate(() => document.getElementById('stage').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext()); await wait(page, 1)
  await check('a lost 3D context falls back to the 2D room', async () => assert.ok((await visible(page)).flat && !(await visible(page)).deep))
  await page.context().close()

  const none = await visit({ quality: 'flat' })
  await none.addInitScript(() => { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return t.startsWith('webgl') ? null : get.call(this, t, ...a) }; localStorage.setItem('after-hours:prefs', JSON.stringify({ seen: false, quality: 'auto' })) })
  await none.reload(); await none.waitForSelector('#enter:visible')
  await check('no WebGL uses the 2D room, and the intro can be skipped', async () => { assert.ok((await visible(none)).flat); await none.click('#skip'); assert.ok(!await none.isVisible('#skip')) })
  problems.splice(0, problems.length, ...problems.filter(p => !/WebGL/.test(p)))
  await none.context().close()

  const calm = await visit({ seen: false }, { reducedMotion: 'reduce' })
  await check('reduced motion has no intro', async () => { assert.ok(!await calm.isVisible('#skip')); assert.ok(await calm.evaluate(() => document.documentElement.classList.contains('reduced'))) })
  await calm.context().close()
}
suites.lab = async () => {
  const page = await visit()
  await page.click('#to-dashboard'); await page.getByRole('button', { name: 'Transition lab' }).click(); await page.waitForSelector('#lab-file')
  await page.setInputFiles('#lab-file', mix); await page.waitForSelector('#lab audio:not([hidden])')
  const mark = async (at, name) => { await page.evaluate(t => new Promise(r => { const a = document.querySelector('#lab audio'); a.onseeked = r; a.currentTime = t }), at); await page.getByRole('button', { name }).click() }
  await mark(16, 'Mark start'); await mark(28, 'Mark end'); await page.fill('#pair', 'A into B'); await page.getByRole('button', { name: 'Save example' }).click(); await wait(page, 1.5)
  await check('a tagged blend is analyzed and listed', async () => { assert.match(await page.textContent('#lab'), /0:16 to 0:28/); assert.match(await page.textContent('#lab'), /preview/) })
  await check('labels are stored without audio', async () => {
    const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export labels' }).click()]); const data = JSON.parse(await readFile(await d.path(), 'utf8'))
    assert.equal(data.examples[0].label, 'clean'); assert.ok(Math.abs(data.examples[0].window.rows.length - 120) < 3); await writeFile(join(out, 'labels.json'), JSON.stringify(data))
  })
  await page.screenshot({ path: join(out, 'lab.png') })
  await page.context().close()
}
suites.records = async () => {
  const page = await visit({ mode: 'practice' })
  await page.evaluate(async size => {
    const { createStore } = await import(new URL('./src/session/store.js', location.href).href), store = await createStore()
    for (let k = 0; k < 9; k++) {
      const id = 'fixture-' + k, n = 600 + k * 40, samples = Array.from({ length: n }, (_, t) => ({ t, energy: 0.3 + 0.5 * Math.min(1, t / 80) - (t > 300 && t < 340 ? 0.3 : 0) + 0.05 * Math.sin(t / 19 + k), confidence: 0.8, bpm: 124, pulse: t > 300 && t < 340 ? 'uneven' : 'steady', state: 'groove', media: t }))
      const events = [{ t: 300, type: 'uneven', text: 'Kick spacing became uneven', confidence: 0.8, media: 5 }, { t: 340, type: 'steady', text: 'Kick spacing settled into a steady pulse', confidence: 0.8, media: 8 }, { t: 420, type: 'breakdown', text: 'Bass dropped back while upper bands continued', confidence: 0.8, media: 12 }, { t: 440, type: 'drop', text: 'Kick energy returned after a stretch without bass', confidence: 0.8, media: 20 }]
      await store.put({ sessions: { id, startedAt: new Date(Date.UTC(2026, 10, 2 + k * 3, 20)).toISOString(), duration: n, venue: ['warehouse', 'house', 'underground'][k % 3], mode: k % 2 ? 'practice' : 'free', source: 'file', demo: false, label: 'steady-124.wav', file: { name: 'steady-124.wav', size, duration: 40 }, energy: 0.45 + k * 0.03, peak: 0.85, steady: 0.6 + k * 0.03, drops: 1, bookmarks: 0, goals: [], complete: true }, timelines: { id, samples, events, bookmarks: [] } })
    }
  }, (await readFile(mix)).length)
  await page.click('#to-dashboard')
  await check('trends and filters', async () => { assert.equal(await page.locator('.sessions tbody tr').count(), 9); await page.locator('#dashboard select').first().selectOption('house'); await wait(page, 0.3); assert.equal(await page.locator('.sessions tbody tr').count(), 3); await page.locator('#dashboard select').first().selectOption('all'); await wait(page, 0.3) })
  await page.screenshot({ path: join(out, 'dashboard-full.png'), fullPage: false })
  await page.getByRole('button', { name: 'Open' }).first().click(); await wait(page, 0.3)
  await check('feedback is timed, and marking a moment intentional removes it', async () => {
    const notes = page.locator('.notes'); assert.match(await notes.textContent(), /uneven at 5:00 and settled 40 s later/); assert.ok(await notes.locator('li').count() <= 3)
    await page.screenshot({ path: join(out, 'review.png') })
    await page.locator('.moments li', { hasText: 'uneven' }).getByRole('button', { name: 'Intentional' }).click(); await wait(page, 0.3); assert.ok(!/uneven/.test(await notes.textContent()))
  })
  await check('replay asks for the same file and starts near the moment', async () => {
    await page.locator('.moments li', { hasText: 'returned' }).getByRole('button').first().click(); await page.setInputFiles('#replay-file', broken); assert.match(await page.textContent('#dashboard'), /That is not steady-124.wav/)
    await page.setInputFiles('#replay-file', mix); await wait(page, 0.7); const at = await page.evaluate(() => document.querySelector('#dashboard audio').currentTime); assert.ok(at > 16.5 && at < 19, String(at))
  })
  await page.click('#home'); await toSetup(page, 'Silent demo')
  await page.selectOption('#exercise', 'recover'); await page.waitForSelector('#start:not([disabled])'); await page.click('#start'); await wait(page, 0.5)
  await check('practice shows its objective during the set', async () => assert.match(await text(page, 'objectives'), /within 15 s/))
  await page.context().close()
}
const only = process.env.SUITES?.split(',') ?? Object.keys(suites)
await Promise.all(only.map(async name => { try { await suites[name]() } catch (e) { results.push(['FAIL', name + ' suite stopped', String(e.message).split('\n').slice(0, 3).join(' ')]) } }))
await browser.close(); server.close()
for (const [state, name, note] of results) console.log(state.padEnd(5), name + (note ? '  [' + note + ']' : ''))
for (const p of new Set(problems)) console.log('NOTE ', p)
const failed = results.filter(r => r[0] === 'FAIL').length
console.log(`${results.length - failed} passed, ${failed} failed`)
process.exitCode = failed ? 1 : 0
