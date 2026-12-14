import type { PrivateContentData } from '../../modules/private-vault/types';

const PATH_OR_URL_TOKEN =
  /^(?:https?:\/\/|mailto:|file:\/\/|asset:|www\.|[a-z0-9_.-]+\.[a-z]{2,5}(?:[/?#]|$)|.*[\\/])/i;
const WORD_JOINED_UNDERSCORE =
  /(?<=[A-Za-z0-9\u0900-\u097F])_+(?=[A-Za-z0-9\u0900-\u097F])/g;

/**
 * Replaces word-joining underscores in human-facing titles/verses/letters
 * (e.g. "You_Hold_My_Heart" -> "You Hold My Heart",
 * "Teri_aankhon_mein_jo_roshan_hai" -> "Teri aankhon mein jo roshan hai")
 * without mutating stored originals, IDs, filenames, URLs, or Markdown emphasis.
 */
export function sanitizeDisplayText(text: string): string {
  if (!text || !text.includes('_')) return text;

  const segments = text.split(/(\s+)/);
  let changed = false;

  const mapped = segments.map((seg) => {
    if (!seg || /^\s+$/.test(seg) || !seg.includes('_')) return seg;
    if (PATH_OR_URL_TOKEN.test(seg)) return seg;
    if (/^_+[^_]+_+$/.test(seg)) return seg;
    const cleaned = seg.replace(WORD_JOINED_UNDERSCORE, ' ');
    if (cleaned !== seg) changed = true;
    return cleaned;
  });

  return changed ? mapped.join('') : text;
}

export function sanitizePrivateContentForDisplay(
  content: PrivateContentData,
): PrivateContentData {
  return {
    gallery: content.gallery,
    letters: content.letters.map((letter) => ({
      ...letter,
      title: sanitizeDisplayText(letter.title),
      content: sanitizeDisplayText(letter.content),
    })),
    shayari: content.shayari.map((item) => ({
      ...item,
      title: sanitizeDisplayText(item.title),
      category: sanitizeDisplayText(item.category),
      lines: item.lines.map(sanitizeDisplayText),
    })),
    homeMessage: {
      title: sanitizeDisplayText(content.homeMessage.title),
      body: sanitizeDisplayText(content.homeMessage.body),
      signature: sanitizeDisplayText(content.homeMessage.signature),
    },
  };
}
