export function createRandom(seed = 1) {
  let state = (seed % 2147483646) + 1
  const next = () => (state = state * 16807 % 2147483647) / 2147483647
  next()
  return { next, range: (a, b) => a + (b - a) * next(), pick: list => list[Math.floor(next() * list.length)] }
}
