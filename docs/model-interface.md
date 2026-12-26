# Transition model interface

No trained model ships with After Hours. Training and validation are pending until there is enough labeled material. This page describes what a candidate has to look like so `npm run evaluate` can compare it with the two heuristics.

## Shape

A candidate is an ES module whose default export is:

```js
export default {
  id: 'my-model',
  name: 'My model',
  train(examples) {
    // examples: [{ id, pair, label, window }] and never the pair under test
    return window => ({ verdict: 'rough', score: 0.8 })
  }
}
```

- `label` is `clean`, `rough`, `cut` or `breakdown`.
- `verdict` is `rough`, `fine` or `uncertain`. Use `uncertain` when the window has too little evidence.
- `score` runs from 0 to 1, where 1 is most likely rough.
- `window.rows` has ten rows per second. Each has `regularity`, `clutter`, `confidence`, `bass`, `mid`, `high`, `uneven`, `out` and `silent`, all from 0 to 1. `out` means the bass is withdrawn or the signal has paused.
- `window.legacy` is the first version's energy value and exists only for its baseline.

## Splits and scoring

Evaluation leaves out one track pair at a time. Every version of the same two tracks stays on one side of the split, so a model cannot score well by recognizing a track. Name pairs consistently when labeling, because the pair name defines the split.

The report counts missed rough blends, false alarms on clean blends, false alarms on intentional cuts and breakdowns, and uncertain verdicts. A candidate should beat the current heuristic on missed rough blends without raising false alarms on intentional moments.

## Limits

The features come from a master mix. A model built on them can say a passage sounds rhythmically uneven. It cannot say which deck caused it.
