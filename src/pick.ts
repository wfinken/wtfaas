// Choosing a reply: random by default, repeatable when the caller sends a seed.

export function hash(text: string): number {
  // FNV-1a, then a final mix. Without the mix, coin flips and 20-entry pools correlate.
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/** The namespace keeps one seed from landing on the same position in every pool. */
export function pick<T>(items: readonly T[], seed: string, namespace: string): T {
  const number = seed ? hash(`${seed}:${namespace}`) : crypto.getRandomValues(new Uint32Array(1))[0];
  return items[number % items.length];
}
