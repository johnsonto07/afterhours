// Scores the baselines, and optionally a candidate model, on labels exported from the
// Transition lab. Usage: npm run evaluate -- labels.json [candidate.js]
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { BASELINES, evaluate, readiness, report } from '../src/eval/evaluate.js'

const [file, candidate] = process.argv.slice(2)
if (!file) { console.error('Usage: npm run evaluate -- labels.json [candidate.js]'); process.exit(2) }
const { version, examples } = JSON.parse(await readFile(file, 'utf8'))
if (version !== 1 || !Array.isArray(examples)) throw new Error('That is not a labels export from the Transition lab.')
const models = [...BASELINES]
if (candidate) models.push((await import(pathToFileURL(resolve(candidate)))).default)
const ready = readiness(examples)
console.log(`${examples.length} examples, ${ready.pairs} track pairs, ${ready.matched} with both clean and rough versions, ${ready.intentional} intentional.`)
if (!ready.enough) console.log('Too few examples for a conclusion. Aim for 10 matched pairs and 10 intentional moments.')
for (const r of evaluate(examples, models)) console.log(report(r))
