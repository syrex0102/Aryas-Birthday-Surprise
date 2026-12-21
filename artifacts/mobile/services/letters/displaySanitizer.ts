import type { PrivateContentData } from '../../modules/private-vault/types';

const PATH_OR_URL_TOKEN =
  /^(?:https?:\/\/|mailto:|file:\/\/|asset:|www\.|[a-z0-9_.-]+\.(?:com|org|net|io|app|dev|png|jpg|jpeg|webp|gif|mp3|m4a|wav|pdf|txt|json|ts|tsx|js|kt)(?:[/?#]|$)|.*[\\/])/i;

const WORD_JOIN_PAIR = /([A-Za-z0-9\u0900-\u097F’'])_+([A-Za-z0-9\u0900-\u097F])/g;

export interface SanitizeDisplayOptions {
  stripEmDash?: boolean;
}

/**
 * Removes unintended underscore formatting artifacts from human-facing
 * Letters, Shayari, and Home titles/previews/body lines without changing
 * any original wording, spelling, punctuation, Hindi/Marathi/English letters,
 * emojis, line breaks, or legitimate URLs/file paths.
 * When `stripEmDash` is explicitly enabled, removes em dashes completely
 * and collapses the extra spaces they leave behind.
 */
export function sanitizeDisplayText(text: string, options: SanitizeDisplayOptions = {}): string {
  const cleanEmDash = Boolean(options.stripEmDash);
  if (!text || (!text.includes('_') && !(cleanEmDash && text.includes('\u2014')))) {
    return text;
  }

  const lines = text.split('\n');
  let anyChanged = false;

  const cleanedLines = lines.map((line) => {
    const hasUnder = line.includes('_');
    const hasEmDash = cleanEmDash && line.includes('\u2014');
    if (!hasUnder && !hasEmDash) return line;
    const tokens = line.split(/(\s+)/);
    let lineChanged = false;

    const cleanedTokens = tokens.map((token) => {
      if (!token || /^\s+$/.test(token)) return token;
      if (PATH_OR_URL_TOKEN.test(token)) return token;
      if (!token.includes('_') && !(cleanEmDash && token.includes('\u2014'))) return token;

      let next = token;

      if (hasUnder && next.includes('_')) {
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
      }

      if (cleanEmDash && next.includes('\u2014')) {
        next = next.replace(/\u2014+/g, ' ').trim();
      }

      if (next !== token) lineChanged = true;
      return next;
    });

    if (!lineChanged && !hasEmDash) return line;
    anyChanged = true;
    const leadingIndent = /^(\s*)/.exec(line)?.[1] ?? '';
    let joined = cleanedTokens.join('');
    if (cleanEmDash) {
      joined = joined.replace(/([,.;:!?])\s+(?=[^\s])/g, '$1 ');
    }
    joined = joined.replace(/ {2,}/g, ' ').trim();
    return joined ? `${leadingIndent}${joined}` : '';
  });

  return anyChanged ? cleanedLines.join('\n') : text;
}

export function sanitizePrivateContentForDisplay(
  content: PrivateContentData,
): PrivateContentData {
  return {
    gallery: content.gallery.map((item) => ({
      ...item,
      title: sanitizeDisplayText(item.title, { stripEmDash: true }),
      caption: sanitizeDisplayText(item.caption, { stripEmDash: true }),
    })),
    letters: content.letters.map((letter) => ({
      ...letter,
      title: sanitizeDisplayText(letter.title, { stripEmDash: true }),
      content: sanitizeDisplayText(letter.content, { stripEmDash: true }),
    })),
    shayari: content.shayari.map((item) => ({
      ...item,
      title: sanitizeDisplayText(item.title, { stripEmDash: true }),
      category: sanitizeDisplayText(item.category, { stripEmDash: true }),
      lines: item.lines.map((line) => sanitizeDisplayText(line, { stripEmDash: true })),
    })),
    homeMessage: {
      title: sanitizeDisplayText(content.homeMessage.title, { stripEmDash: true }),
      body: sanitizeDisplayText(content.homeMessage.body, { stripEmDash: true }),
      signature: sanitizeDisplayText(content.homeMessage.signature, { stripEmDash: true }),
    },
  };
}
