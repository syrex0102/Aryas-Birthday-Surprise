import type { PrivateContentData } from '../../modules/private-vault/types';

const PATH_OR_URL_TOKEN =
  /^(?:https?:\/\/|mailto:|file:\/\/|asset:|www\.|[a-z0-9_.-]+\.(?:com|org|net|io|app|dev|png|jpg|jpeg|webp|gif|mp3|m4a|wav|pdf|txt|json|ts|tsx|js|kt)(?:[/?#]|$)|.*[\\/])/i;

const WORD_JOIN_PAIR = /([A-Za-z0-9\u0900-\u097F’'])_+([A-Za-z0-9\u0900-\u097F])/g;

/**
 * Removes unintended underscore formatting artifacts from human-facing
 * Letters, Shayari, and Home titles/previews/body lines without changing
 * any original wording, spelling, punctuation, Hindi/Marathi/English letters,
 * emojis, line breaks, or legitimate URLs/file paths.
 */
export function sanitizeDisplayText(text: string): string {
  if (!text || !text.includes('_')) return text;

  const lines = text.split('\n');
  let anyChanged = false;

  const cleanedLines = lines.map((line) => {
    if (!line.includes('_')) return line;
    const tokens = line.split(/(\s+)/);
    let lineChanged = false;

    const cleanedTokens = tokens.map((token) => {
      if (!token || /^\s+$/.test(token) || !token.includes('_')) return token;
      if (PATH_OR_URL_TOKEN.test(token)) return token;

      let next = token;

      // Replace repeated or word-joining underscores between letters/digits/apostrophes
      let prev: string;
      do {
        prev = next;
        next = next.replace(WORD_JOIN_PAIR, '$1 $2');
      } while (next !== prev);

      // Strip pure underscore divider tokens (e.g. "___")
      if (/^_+$/.test(next)) {
        next = '';
      } else {
        // Strip leading or trailing formatting/Markdown underscores around words or punctuation
        next = next.replace(/^_+/, '').replace(/_+$/, '');
        // Catch underscores right before trailing punctuation or right after opening punctuation
        next = next
          .replace(/^([("'“‘\[])_+/, '$1')
          .replace(/_+([)"'”’.,!?;:।॥\]])+$/, '$1')
          .replace(/_+/g, ' ');
      }

      if (next !== token) lineChanged = true;
      return next;
    });

    if (!lineChanged) return line;
    anyChanged = true;
    const leadingIndent = /^(\s*)/.exec(line)?.[1] ?? '';
    const joined = cleanedTokens.join('').replace(/ {2,}/g, ' ').trim();
    return joined ? `${leadingIndent}${joined}` : '';
  });

  return anyChanged ? cleanedLines.join('\n') : text;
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
