/**
 * Pure SRT Subtitle Parser & Fast Binary Search Cue Lookup.
 */

export interface SrtCue {
  index: number;
  startSec: number;
  endSec: number;
  text: string;
}

function parseSrtTimestamp(raw: string): number | null {
  const m = /^(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})$/.exec(raw.trim());
  if (!m) return null;
  const hrs = Number(m[1]);
  const mins = Number(m[2]);
  const secs = Number(m[3]);
  const ms = Number(m[4].padEnd(3, '0'));
  if (![hrs, mins, secs, ms].every(Number.isFinite)) return null;
  return hrs * 3600 + mins * 60 + secs + ms / 1000;
}

function stripSubtitleMarkup(text: string): string {
  return text
    .replace(/<\/?(?:i|b|u|font|span)[^>]*>/gi, '')
    .replace(/\{\\[^}]+\}/g, '')
    .trim();
}

export function parseSrtContent(raw: string): SrtCue[] {
  if (!raw || typeof raw !== 'string') return [];
  const normalized = raw.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const blocks = normalized.split(/\n{2,}/);
  const cues: SrtCue[] = [];

  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trimEnd()).filter(Boolean);
    if (lines.length < 2) continue;

    let timeLineIdx = 0;
    if (/^\d+$/.test(lines[0].trim())) {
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
