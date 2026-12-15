/**
 * Deterministic romantic signature pool for Shayari 1–1550.
 * Keeps every original Shayari's poetry lines, punctuation, Hindi/Marathi/English wording,
 * and emojis completely untouched while varying only the displayed closing signature.
 */
export const SHAYARI_SIGNATURE_POOL: readonly string[] = [
  '— Yours, Anup ❤️',
  '— Forever yours, Anup',
  '— From your loving Anup',
  '— With love, Anup',
  '— Your Anup ❤️',
  '— Only yours, Anup',
  '— From your love',
  '— Always yours',
  '— With endless love',
  '— Your forever person',
  '— Lovingly, Anup',
  '— From my heart to yours',
  '— Your one and only, Anup',
  '— Forever and always, yours',
  '— All my love, Anup',
  '— Tere Liye, Hamesha',
  '— Yours in every lifetime, Anup',
  '— Endlessly yours, Anup ❤️',
  '— Wrapped in love, Anup',
  '— Always by your side, Anup',
  '— Truly yours, Anup',
  '— Held in your heart, Anup',
  '— Ever yours, Anup',
  '— Written with love for you',
  '— Just for you, my Arya ❤️',
  '— Forever devoted to you',
  '— Yours through every season, Anup',
  '— With all my heart, Anup',
  '— Only for you, Arya',
  '— Yours today and always, Anup',
] as const;

export function getShayariSignature(id: number): string {
  const safeId = Number.isFinite(id) && id > 0 ? Math.trunc(id) : 1;
  const zeroBased = safeId - 1;
  const poolLen = SHAYARI_SIGNATURE_POOL.length;
  // Coprime stride (7 mod 30) plus round offset avoids adjacent and periodic repeats across 1..1550
  const index = (zeroBased * 7 + Math.floor(zeroBased / poolLen)) % poolLen;
  return SHAYARI_SIGNATURE_POOL[index];
}
