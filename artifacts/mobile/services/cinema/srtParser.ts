/**
 * Pure Subtitle Parser (.SRT, .VTT, and Anime .ASS/.SSA) & Fast Binary Search Cue Lookup.
 */

export interface SrtCue {
  index: number;
  startSec: number;
  endSec: number;
  text: string;
}

function parseSrtTimestamp(raw: string): number | null {
  const clean = raw.trim();
  const m = /^(?:(\d{1,2}):)?(\d{2}):(\d{2})[,.](\d{1,3})$/.exec(clean);
  if (!m) return null;
  const hrs = m[1] ? Number(m[1]) : 0;
  const mins = Number(m[2]);
  const secs = Number(m[3]);
  const ms = Number(m[4].padEnd(3, '0'));
  if (![hrs, mins, secs, ms].every(Number.isFinite)) return null;
  return hrs * 3600 + mins * 60 + secs + ms / 1000;
}

function parseAssTimestamp(raw: string): number | null {
  const m = /^(\d{1,2}):(\d{2}):(\d{2})[.](\d{1,3})$/.exec(raw.trim());
  if (!m) return null;
  const hrs = Number(m[1]);
  const mins = Number(m[2]);
  const secs = Number(m[3]);
  const centis = Number(m[4].padEnd(3, '0').slice(0, 3));
  if (![hrs, mins, secs, centis].every(Number.isFinite)) return null;
  return hrs * 3600 + mins * 60 + secs + centis / 1000;
}

function stripSubtitleMarkup(text: string): string {
  return text
    .replace(/\\N/g, '\n')
    .replace(/\\n/g, '\n')
    .replace(/\\h/g, ' ')
    .replace(/<\/?(?:i|b|u|font|span|c)[^>]*>/gi, '')
    .replace(/\{\\[^}]*\}/g, '')
    .trim();
}

export function parseAssSubtitleContent(raw: string): SrtCue[] {
  if (!raw || typeof raw !== 'string') return [];
  const normalized = raw.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = normalized.split('\n');
  let formatCols = ['Layer', 'Start', 'End', 'Style', 'Name', 'MarginL', 'MarginR', 'MarginV', 'Effect', 'Text'];
  const cues: SrtCue[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.toLowerCase().startsWith('format:')) {
      const cols = trimmed.slice(7).split(',').map((c) => c.trim());
      if (cols.includes('Start') && cols.includes('End') && cols.includes('Text')) {
        formatCols = cols;
      }
      continue;
    }
    if (!trimmed.toLowerCase().startsWith('dialogue:')) continue;
    const body = trimmed.slice(9).trimStart();
    const parts: string[] = [];
    let rest = body;
    for (let i = 0; i < formatCols.length - 1; i += 1) {
      const commaIdx = rest.indexOf(',');
      if (commaIdx === -1) break;
      parts.push(rest.slice(0, commaIdx).trim());
      rest = rest.slice(commaIdx + 1);
    }
    parts.push(rest);
    const startIdx = formatCols.indexOf('Start');
    const endIdx = formatCols.indexOf('End');
    const textIdx = formatCols.indexOf('Text');
    if (startIdx < 0 || endIdx < 0 || textIdx < 0) continue;
    const startSec = parseAssTimestamp(parts[startIdx] ?? '');
    const endSec = parseAssTimestamp(parts[endIdx] ?? '');
    const text = stripSubtitleMarkup(parts[textIdx] ?? '');
    if (startSec === null || endSec === null || endSec < startSec || !text) continue;
    cues.push({ index: cues.length + 1, startSec, endSec, text });
  }

  return cues.sort((a, b) => a.startSec - b.startSec);
}

export function parseSrtContent(raw: string): SrtCue[] {
  if (!raw || typeof raw !== 'string') return [];
  const normalized = raw
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/^WEBVTT[^\n]*\n+/i, '');
  const blocks = normalized.split(/\n{2,}/);
  const cues: SrtCue[] = [];

  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trimEnd()).filter(Boolean);
    if (lines.length < 2) continue;

    let timeLineIdx = 0;
    if (!lines[0].includes('-->')) {
      timeLineIdx = 1;
    }
    const timeLine = lines[timeLineIdx];
    if (!timeLine || !timeLine.includes('-->')) continue;
    const [startRaw, endRaw] = timeLine.split('-->').map((s) => s.trim().split(/\s+/)[0]);
    const startSec = parseSrtTimestamp(startRaw);
    const endSec = parseSrtTimestamp(endRaw);
    if (startSec === null || endSec === null || endSec < startSec) continue;

    const text = stripSubtitleMarkup(lines.slice(timeLineIdx + 1).join('\n'));
    if (!text) continue;

    cues.push({
      index: cues.length + 1,
      startSec,
      endSec,
      text,
    });
  }

  return cues.sort((a, b) => a.startSec - b.startSec);
}

export function parseSubtitleContent(raw: string, fileName?: string | null): SrtCue[] {
  const lower = (fileName ?? '').toLowerCase();
  if (lower.endsWith('.ass') || lower.endsWith('.ssa') || /^\[script info\]/im.test(raw) || /^dialogue:/im.test(raw)) {
    const ass = parseAssSubtitleContent(raw);
    if (ass.length > 0) return ass;
  }
  return parseSrtContent(raw);
}

export function findActiveSubtitleCue(cues: readonly SrtCue[], timeSec: number): SrtCue | null {
  if (!cues.length || !Number.isFinite(timeSec) || timeSec < 0) return null;
  let lo = 0;
  let hi = cues.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const cue = cues[mid];
    if (timeSec < cue.startSec) {
      hi = mid - 1;
    } else if (timeSec > cue.endSec) {
      lo = mid + 1;
    } else {
      return cue;
    }
  }
  return null;
}
