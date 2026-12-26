// Timelines live in IndexedDB. If storage is blocked, the same calls work in memory
// and `persistent` tells the interface to say so.
const NAME = 'after-hours', VERSION = 1, STORES = ['sessions', 'timelines', 'labels', 'windows']

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(NAME, VERSION)
    request.onupgradeneeded = () => { for (const s of STORES) if (!request.result.objectStoreNames.contains(s)) request.result.createObjectStore(s, { keyPath: 'id' }) }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(new Error('blocked'))
  })
}
const finished = tx => new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onerror = tx.onabort = () => reject(tx.error) })
const result = request => new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error) })

export async function createStore() {
  let db = null
  try { db = await openDatabase() } catch { /* Private mode or a blocked database. */ }
  const memory = Object.fromEntries(STORES.map(s => [s, new Map()]))
  const store = {
    persistent: !!db, failed: false,
    async put(records) {
      for (const [name, value] of Object.entries(records)) memory[name].set(value.id, structuredClone(value))
      if (!db) return false
      try {
        const tx = db.transaction(Object.keys(records), 'readwrite')
        for (const [name, value] of Object.entries(records)) tx.objectStore(name).put(value)
        await finished(tx)
        return true
      } catch { store.failed = true; return false }
    },
    async get(name, id) { return (db && await result(db.transaction(name).objectStore(name).get(id)).catch(() => null)) || (memory[name].get(id) ?? null) },
    async all(name) {
      const rows = new Map(memory[name])
      if (db) for (const row of await result(db.transaction(name).objectStore(name).getAll()).catch(() => [])) rows.set(row.id, row)
      return [...rows.values()]
    },
    async remove(names, id) {
      for (const n of names) memory[n].delete(id)
      if (!db) return
      const tx = db.transaction(names, 'readwrite')
      for (const n of names) tx.objectStore(n).delete(id)
      await finished(tx)
    },
    async clear(names) {
      for (const n of names) memory[n].clear()
      if (!db) return
      const tx = db.transaction(names, 'readwrite')
      for (const n of names) tx.objectStore(n).clear()
      await finished(tx)
    }
  }
  return store
}

const PREFS = 'after-hours:prefs'
export const DEFAULT_PREFS = {
  motion: 'system', light: 1, muted: false, crowdVolume: 0.5, crowdSound: { file: true, live: false, demo: false },
  quality: 'auto', volume: 0.9, venue: 'warehouse', mode: 'free', source: null, exercise: 'none', seen: false
}
export function loadPrefs() {
  try { return { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(PREFS)) } } catch { return { ...DEFAULT_PREFS } }
}
export function savePrefs(prefs) { try { localStorage.setItem(PREFS, JSON.stringify(prefs)) } catch {} }
