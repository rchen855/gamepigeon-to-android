// Variations, like the board size. The first letter of a game's id says which one it
// is, so both phones agree without anything extra in the link. seedOf() in games.js
// carries it into the number each game is dealt from.
export const SEEDS = 1000003;
export const modeOf = (seed, count) => Math.floor(seed / SEEDS) % count;
// A random first letter that means this variation.
export const letterFor = (mode, count, rnd) => (mode + count * Math.floor(rnd() * Math.floor(36 / count))).toString(36);
