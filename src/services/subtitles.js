// Subtitle workshop: parse, fix, and export SRT / VTT / ASS. Pure functions
// over cue lists — the frontend editor and the API share this code.
function parseTimecodeSrt(s) {
  const m = String(s || '').trim().match(/(\d+):(\d{2}):(\d{2})[,.](\d{3})/);
  if (!m) return null;
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4]) / 1000;
}

function formatSrtTime(sec) {
  const ms = Math.round(sec * 1000);
  const h = String(Math.floor(ms / 3600000)).padStart(2, '0');
  const m = String(Math.floor(ms / 60000) % 60).padStart(2, '0');
  const s = String(Math.floor(ms / 1000) % 60).padStart(2, '0');
  const r = String(ms % 1000).padStart(3, '0');
  return `${h}:${m}:${s},${r}`;
}

function formatVttTime(sec) {
  return formatSrtTime(sec).replace(',', '.');
}

function formatAssTime(sec) {
  const cs = Math.round(sec * 100);
  const h = Math.floor(cs / 360000);
  const m = String(Math.floor(cs / 6000) % 60).padStart(2, '0');
  const s = String(Math.floor(cs / 100) % 60).padStart(2, '0');
  const r = String(cs % 100).padStart(2, '0');
  return `${h}:${m}:${s}.${r}`;
}

function parseSrt(text) {
  const cues = [];
  const blocks = String(text || '').replace(/\r\n/g, '\n').split(/\n\s*\n/);
  for (const block of blocks) {
    const lines = block.split('\n').filter(l => l.trim() !== '');
    if (lines.length < 2) continue;
    let i = 0;
    if (/^\d+$/.test(lines[0].trim())) i = 1;
    if (i >= lines.length) continue;
    const m = lines[i].match(/(.+?)\s*-->\s*(.+)/);
    if (!m) continue;
    const start = parseTimecodeSrt(m[1]);
    const end = parseTimecodeSrt(m[2]);
    if (start == null || end == null || end <= start) continue;
    cues.push({ start, end, text: lines.slice(i + 1).join('\n') });
  }
  return cues;
}

function parseVtt(text) {
  const body = String(text || '').replace(/\r\n/g, '\n').replace(/^WEBVTT[^\n]*\n/, '');
  return parseSrt(body);
}

function parse(text, format) {
  if (format === 'vtt') return parseVtt(text);
  return parseSrt(text);
}

function toSrt(cues) {
  return cues.map((c, i) => `${i + 1}\n${formatSrtTime(c.start)} --> ${formatSrtTime(c.end)}\n${c.text}`).join('\n\n') + (cues.length ? '\n' : '');
}

function toVtt(cues) {
  return 'WEBVTT\n\n' + cues.map(c => `${formatVttTime(c.start)} --> ${formatVttTime(c.end)}\n${c.text}`).join('\n\n') + (cues.length ? '\n' : '');
}

function toAss(cues) {
  const header = '[Script Info]\nTitle: PrimeDownloader subtitles\nScriptType: v4.00+\n\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\nStyle: Default,Arial,20,&H00FFFFFF,&H0000FFFF,&H00000000,&H80000000,0,0,0,0,100,100,0,0,1,2,0,2,10,10,10,1\n\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n';
  const lines = cues.map(c => `Dialogue: 0,${formatAssTime(c.start)},${formatAssTime(c.end)},Default,,0,0,0,,${String(c.text).replace(/\n/g, '\\N')}`);
  return header + lines.join('\n') + (lines.length ? '\n' : '');
}

function exportSubs(cues, format) {
  if (format === 'vtt') return { content: toVtt(cues), ext: 'vtt', contentType: 'text/vtt' };
  if (format === 'ass') return { content: toAss(cues), ext: 'ass', contentType: 'text/plain' };
  return { content: toSrt(cues), ext: 'srt', contentType: 'text/plain' };
}

// Auto-fix: sort by start, renumber, clamp overlaps (end <= next start),
// drop empty cues and cues shorter than 0.2s. Returns { cues, fixes[] }.
function autoFix(cues) {
  const fixes = [];
  const sorted = [...cues].sort((a, b) => a.start - b.start);
  if (sorted.length !== cues.length || sorted.some((c, i) => c !== cues[i])) fixes.push('Sorted cues by start time.');
  const out = [];
  for (let i = 0; i < sorted.length; i++) {
    const c = { ...sorted[i] };
    if (!String(c.text || '').trim()) { fixes.push(`Dropped empty cue at ${formatSrtTime(c.start)}.`); continue; }
    if (c.end - c.start < 0.2) { c.end = c.start + 0.2; fixes.push(`Stretched a cue shorter than 0.2s at ${formatSrtTime(c.start)}.`); }
    const next = sorted[i + 1];
    if (next && c.end > next.start) { c.end = next.start; fixes.push(`Fixed an overlap at ${formatSrtTime(c.start)}.`); }
    out.push(c);
  }
  return { cues: out, fixes };
}

function findReplace(cues, find, replace, { caseSensitive = false } = {}) {
  if (!find) return { cues, replaced: 0 };
  const flags = caseSensitive ? 'g' : 'gi';
  const re = new RegExp(find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), flags);
  let replaced = 0;
  const out = cues.map(c => {
    const next = String(c.text).replace(re, match => { replaced += 1; return replace; });
    return { ...c, text: next };
  });
  return { cues: out, replaced };
}

module.exports = { parseSrt, parseVtt, parse, toSrt, toVtt, toAss, exportSubs, autoFix, findReplace, formatSrtTime };
