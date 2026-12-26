import { $, h, time, percent, MODES } from './dom.js'
import { lineChart } from './chart.js'
import { review } from '../session/coaching.js'
import { EXERCISES, GIGS } from '../session/goals.js'
import { isUnlocked, nextGig } from '../session/career.js'
import { venueById, VENUES } from '../venues.js'

const when = iso => new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
const modeName = id => MODES.find(m => m.id === id)?.name ?? id
const stat = (label, value) => h('div', {}, h('dt', {}, label), h('dd', {}, value))

export function download(name, data) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
  h('a', { href: url, download: name }).click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function createRecords({ store, career, setCareer, confirm, actions }) {
  let player = null
  const stopPlayer = () => { if (player) { player.audio.pause(); URL.revokeObjectURL(player.url); player = null } }

  function details(summary, timeline) {
    const samples = timeline?.samples ?? [], holder = h('div'), replay = h('div')
    const saveLabels = async () => { await store.put({ timelines: timeline }) }

    function play(moment) {
      if (!summary.file || moment.media == null) return
      const go = () => { player.audio.currentTime = Math.max(0, moment.media - 3); player.audio.play() }
      if (player) return go()
      const picker = h('input', { type: 'file', accept: 'audio/*,.mp3,.wav', id: 'replay-file' }), message = h('p', { className: 'problem', role: 'alert' })
      picker.onchange = () => {
        const file = picker.files[0]
        if (!file) return
        if (file.name !== summary.file.name || file.size !== summary.file.size) { message.textContent = `That is not ${summary.file.name} from this set.`; return }
        const url = URL.createObjectURL(file), audio = h('audio', { src: url, controls: true })
        player = { audio, url }
        replay.replaceChildren(h('p', { className: 'faint' }, 'Click a moment to hear it, starting 3 seconds before.'), audio)
        go()
      }
      replay.replaceChildren(h('label', { htmlFor: 'replay-file' }, `Choose ${summary.file.name} again to listen. Recordings are never kept.`), h('br'), picker, message)
      picker.focus()
    }

    function draw() {
      const { notes, exercise } = summary.demo ? { notes: [], exercise: null } : review({ samples, events: timeline?.events ?? [], duration: summary.duration })
      const moments = [...(timeline?.events ?? []), ...(timeline?.bookmarks ?? [])].sort((a, b) => a.t - b.t)
      const mark = (event, label) => h('button', { className: 'small', 'aria-pressed': String(event.label === label), onclick: async () => { event.label = event.label === label ? undefined : label; await saveLabels(); draw() } }, label === 'intentional' ? 'Intentional' : 'Misread')
      holder.replaceChildren(
        h('div', { className: 'block' }, h('h3', {}, 'Crowd energy over the set'),
          samples.length > 2
            ? lineChart({ points: samples.map(s => ({ x: s.t, y: s.energy, note: s.bpm ? Math.round(s.bpm) + ' BPM' : s.state })), moments: moments.filter(m => m.type !== 'steady'), onMoment: play, label: `Crowd energy from start to ${time(summary.duration)}, average ${percent(summary.energy)}` })
            : h('p', {}, 'This set was too short for a timeline.'), replay),
        h('div', { className: 'split block' },
          h('div', {}, h('h3', {}, 'What the signal showed'),
            notes.length ? h('ol', { className: 'notes' }, notes.map(n => h('li', {}, h('strong', {}, n.measured), h('p', {}, n.response ?? ''), h('p', { className: 'faint' }, `Confidence ${percent(n.confidence)}`))))
              : h('p', {}, summary.demo ? 'Demo sets have no feedback.' : 'There was not enough clear evidence to comment on this set.'),
            exercise && !summary.demo ? h('p', {}, h('strong', {}, 'Try next: '), exercise.text, ' ', h('button', { className: 'small', onclick: () => actions.practice(exercise.id) }, 'Set up this exercise')) : null,
            h('p', { className: 'faint' }, 'These come from the master mix alone. They cannot show which deck moved, where a phrase ended or what you meant to do.')),
          h('div', {}, h('h3', {}, 'Moments'),
            moments.length ? h('ul', { className: 'moments' }, moments.map(m => h('li', {},
              h('button', { className: 'small', disabled: !summary.file || m.media == null, title: summary.file ? 'Listen' : 'Listening needs a set played from a file', onclick: () => play(m) }, time(m.t)), h('span', {}, m.text),
              ['uneven', 'silence', 'breakdown', 'drop'].includes(m.type) ? [mark(m, 'intentional'), mark(m, 'misread')] : null)))
              : h('p', {}, 'No moments were logged.'))))
    }
    draw()
    return holder
  }

  const goalList = summary => summary.goals?.length ? h('div', { className: 'block' }, h('h3', {}, summary.gig ? GIGS.find(g => g.id === summary.gig)?.name : EXERCISES.find(e => e.id === summary.exercise)?.name),
    h('ul', {}, summary.goals.map(g => h('li', {}, `${g.done ? 'Done' : 'Not yet'}: ${g.text}${g.done || g.seconds <= 3 ? '' : ` (best ${time(g.best)})`}`)))) : null
  const figures = s => h('dl', { className: 'stats' }, stat('Played', time(s.duration)), stat('Average energy', percent(s.energy)), stat('Peak energy', percent(s.peak)), s.demo ? null : stat('Steady pulse', percent(s.steady)), stat('Kick returns', s.drops))

  function recap(summary, timeline, reward) {
    stopPlayer()
    const venue = venueById(summary.venue)
    $('recap').replaceChildren(
      h('div', { className: 'heading' }, h('h2', { id: 'recap-title', tabIndex: -1 }, summary.energy > 0.6 ? 'They stayed with you.' : summary.energy > 0.35 ? 'The room was listening.' : 'Lights up.'),
        h('div', { className: 'row' }, h('button', { className: 'main', onclick: actions.again }, 'Play again'), h('button', { onclick: actions.rooms }, 'Change room'), h('button', { onclick: actions.dashboard }, 'Dashboard'))),
      h('p', {}, `${venue.name}, ${modeName(summary.mode).toLowerCase()}, ${summary.demo ? 'silent demo' : summary.label}.`),
      store.persistent && !store.failed ? '' : h('p', { className: 'problem' }, 'Your browser is blocking storage, so this set will be gone when you close the tab. Export it to keep it.'),
      figures(summary), goalList(summary) ?? '',
      reward ? h('p', {}, reward.gained ? `You earned ${reward.gained} reputation.` : 'No new reputation this time. You can retry any gig.', reward.unlocked.length ? ` Unlocked: ${reward.unlocked.map(g => g.name).join(', ')}.` : '') : '',
      details(summary, timeline), h('div', { className: 'row' }, h('button', { onclick: () => download(`after-hours-${summary.id.slice(0, 10)}.json`, { version: 1, sessions: [{ ...summary, timeline }] }) }, 'Export this set')))
  }

  const filter = { venue: 'all', mode: 'all', demo: false }
  async function dashboard(selected = null) {
    stopPlayer()
    const all = (await store.all('sessions')).sort((a, b) => b.startedAt.localeCompare(a.startedAt)), real = all.filter(s => !s.demo)
    const root = $('dashboard'), c = career(), next = nextGig(c)
    const shown = all.filter(s => (filter.demo || !s.demo) && (filter.venue === 'all' || s.venue === filter.venue) && (filter.mode === 'all' || s.mode === filter.mode))
    const trend = shown.filter(s => !s.demo && s.duration >= 30).slice(0, 30).reverse()
    const choice = (key, label, options) => h('label', {}, label, h('select', { onchange: e => { filter[key] = e.target.value; dashboard() } }, options.map(([v, n]) => new Option(n, v, false, filter[key] === v))))
    const opened = selected && all.find(s => s.id === selected), timeline = opened && await store.get('timelines', selected)
    const remove = async s => { if (await confirm('Delete this set?', 'Its timeline and bookmarks are deleted too. This cannot be undone.', 'Delete set')) { await store.remove(['sessions', 'timelines'], s.id); dashboard() } }
    const exportAll = async () => { const t = new Map((await store.all('timelines')).map(x => [x.id, x])); download('after-hours-sessions.json', { version: 1, exportedAt: new Date().toISOString(), career: c, sessions: all.map(s => ({ ...s, timeline: t.get(s.id) ?? null })) }) }
    const clear = async () => { if (await confirm('Delete every set?', `All ${all.length} saved sets and their timelines are deleted. Career progress stays.`, 'Delete all sets')) { await store.clear(['sessions', 'timelines']); dashboard() } }
    const reset = async () => { if (await confirm('Reset career?', 'Reputation and unlocked gigs go back to the start. Saved sets stay.', 'Reset career')) { setCareer(null); dashboard() } }

    root.replaceChildren(
      h('div', { className: 'heading' }, h('h2', { id: 'dashboard-title', tabIndex: -1 }, 'Dashboard'), h('div', { className: 'row' }, h('button', { onclick: actions.lab }, 'Transition lab'), h('button', { className: 'main', onclick: actions.rooms }, 'Start set'))),
      store.persistent ? '' : h('p', { className: 'problem' }, 'Your browser is blocking storage. Sets are kept only until you close this tab.'),
      real.length ? h('dl', { className: 'stats' }, stat('Sets', real.length), stat('Time played', time(real.reduce((s, x) => s + x.duration, 0))), stat('Reputation', c.reputation))
        : h('div', { className: 'block' }, h('h3', {}, 'No sets yet'), h('p', {}, 'After your first set, this page shows how the room responded, when kick spacing changed and how that moves from week to week. A ten-minute mix is plenty to start.')),
      opened ? h('div', { className: 'block' }, h('div', { className: 'heading' }, h('h3', {}, `${venueById(opened.venue).name}, ${when(opened.startedAt)}`), h('div', { className: 'row' }, h('button', { className: 'small', onclick: () => remove(opened) }, 'Delete'), h('button', { className: 'small', onclick: () => dashboard() }, 'Close'))), opened.complete ? '' : h('p', { className: 'faint' }, 'This set was cut off before End set.'), figures(opened), goalList(opened) ?? '', details(opened, timeline)) : '',
      trend.length > 1 ? h('div', { className: 'split block' },
        h('div', {}, h('h3', {}, 'Average crowd energy by set'), lineChart({ points: trend.map((s, i) => ({ x: i, y: s.energy, label: when(s.startedAt), note: venueById(s.venue).name })), dots: true, xLabel: i => when(trend[Math.round(i)]?.startedAt ?? trend[0].startedAt), name: 'Average', width: 560, height: 180, label: 'Average crowd energy for recent sets' })),
        h('div', {}, h('h3', {}, 'Steady pulse by set'), lineChart({ points: trend.map((s, i) => ({ x: i, y: s.steady, label: when(s.startedAt) })), dots: true, xLabel: i => when(trend[Math.round(i)]?.startedAt ?? trend[0].startedAt), name: 'Steady', width: 330, height: 180, label: 'Share of each set with a steady pulse' }))) : '',
      all.length ? h('div', { className: 'block' }, h('h3', {}, 'Sets'),
        h('div', { className: 'row' }, choice('venue', 'Room', [['all', 'All rooms'], ...VENUES.map(v => [v.id, v.name])]), choice('mode', 'Mode', [['all', 'All modes'], ...MODES.map(m => [m.id, m.name])]),
          h('label', { className: 'row' }, h('input', { type: 'checkbox', checked: filter.demo, onchange: e => { filter.demo = e.target.checked; dashboard() } }), 'Show demos')),
        shown.length ? h('div', { className: 'scroll' }, h('table', { className: 'sessions' },
          h('thead', {}, h('tr', {}, ['When', 'Room', 'Mode', 'Length', 'Energy', 'Steady', 'Bookmarks', ''].map(x => h('th', { scope: 'col' }, x)))),
          h('tbody', {}, shown.slice(0, 200).map(s => h('tr', {}, [when(s.startedAt) + (s.demo ? ' (demo)' : ''), venueById(s.venue).name, modeName(s.mode), time(s.duration), percent(s.energy), s.demo ? '—' : percent(s.steady), s.bookmarks].map(x => h('td', {}, x)),
            h('td', {}, h('button', { className: 'small', onclick: () => { dashboard(s.id); root.scrollTop = 0 } }, 'Open'), ' ', h('button', { className: 'small', 'aria-label': 'Delete set from ' + when(s.startedAt), onclick: () => remove(s) }, 'Delete'))))))) : h('p', { style: 'margin-top:12px' }, 'No sets match these filters.'),
        h('div', { className: 'row', style: 'margin-top:14px' }, h('button', { className: 'small', onclick: exportAll }, 'Export JSON'), h('button', { className: 'small', onclick: clear }, 'Delete all sets'))) : '',
      h('div', { className: 'block' }, h('h3', {}, 'Career'),
        h('p', {}, next ? `Next: ${next.name} at ${venueById(next.venue).name}.` : 'Every objective is complete.'),
        h('ul', {}, GIGS.map(g => h('li', {}, `${g.name}: ` + (isUnlocked(g, c) ? `${g.goals.filter(x => c.earned[g.id + x.id]).length} of ${g.goals.length} objectives` : `needs ${g.needs} reputation`)))),
        h('div', { className: 'row' }, h('button', { className: 'small', onclick: () => actions.career(next) }, 'Play a gig'), c.reputation || Object.keys(c.plays).length ? h('button', { className: 'small', onclick: reset }, 'Reset career') : null)))
  }
  return { recap, dashboard, stopPlayer }
}
