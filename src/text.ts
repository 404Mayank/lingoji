/** Drops the accents of Latin letters. In other scripts the marks make a different word: "काम", "कम". */
export function tokenize(text: string): string[] {
  return text.normalize("NFKD").toLowerCase().replace(/[’'\u0300-\u036f\u20e3\ufe0f]/g, "").match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}]*/gu) ?? [];
}

/** Emoji compared without skin tone, and without the variation selector, which sources disagree on. */
export function plain(emoji: string): string {
  return emoji.replace(/[\ufe0f\u{1f3fb}-\u{1f3ff}]/gu, "");
}

export function normalize(v: Float32Array): Float32Array {
  let n = 0;
  for (let i = 0; i < v.length; i++) n += v[i] * v[i];
  n = Math.sqrt(n);
  if (n > 0) for (let i = 0; i < v.length; i++) v[i] /= n;
  return v;
}
