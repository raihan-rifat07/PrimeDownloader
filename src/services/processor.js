const { spawn, execFile } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

// Natural-language video processing: a plain-English instruction becomes
// ffmpeg arguments. Rules first (no key needed); nothing is guessed — an
// instruction that matches no rule is rejected with what it understood.
function parseTimecode(s) {
  if (s == null) return null;
  const str = String(s).trim();
  if (/^\d+(\.\d+)?$/.test(str)) return Number(str);
  const m = str.match(/^(?:(\d+):)?([0-5]?\d):([0-5]?\d(?:\.\d+)?)$/);
  if (!m) return null;
  return Number(m[1] || 0) * 3600 + Number(m[2]) * 60 + Number(m[3]);
}

function parseInstruction(instruction) {
  const raw = String(instruction || '').trim();
  const text = raw.toLowerCase();
  const ops = [];
  let m;
  // cut / trim / clip: "cut 0:10 to 0:45", "trim from 10s to 45s", "clip 1:00-1:30"
  m = text.match(/(?:cut|trim|clip)(?:\s+(?:from|the|video))?\s+(\d+(?::\d{1,2}){0,2}(?:\.\d+)?s?)\s*(?:to|-|–|—|until)\s*(\d+(?::\d{1,2}){0,2}(?:\.\d+)?s?)/);
  if (m) {
    const start = parseTimecode(m[1].replace(/s$/, ''));
    const end = parseTimecode(m[2].replace(/s$/, ''));
    if (start != null && end != null && end > start) ops.push({ type: 'cut', start, end });
  }
  // extract audio: "extract audio", "audio only", "to mp3/m4a/opus"
  m = text.match(/(?:extract|save|convert)(?:\s+the)?\s+audio(?:\s+(?:as|to)\s+(mp3|m4a|opus|wav))?/);
  if (m || /audio only/.test(text)) {
    ops.push({ type: 'audio', format: (m && m[1]) || 'mp3' });
  }
  // convert: "convert to webm/mp4/mkv/mov/wav"
  m = text.match(/convert(?:\s+(?:to|into))?\s+(mp4|webm|mkv|mov|avi|wav)/);
  if (m) ops.push({ type: 'convert', format: m[1] });
  // resize: "resize to 720p", "scale to 1280x720", "make it 1080p"
  m = text.match(/(?:resize|scale|make it)(?:\s+to)?\s+(\d{3,4})p/);
  if (m) ops.push({ type: 'resize', height: Number(m[1]) });
  m = text.match(/(?:resize|scale)(?:\s+to)?\s+(\d{3,4})x(\d{3,4})/);
  if (m) ops.push({ type: 'resize', width: Number(m[1]), height: Number(m[2]) });
  // mute: "remove audio", "mute it"
  if (/remove (?:the )?audio|mute/.test(text)) ops.push({ type: 'mute' });
  // speed: "2x speed", "speed up 1.5x", "slow down 0.5x"
  m = text.match(/(?:speed(?:\s+up)?|faster|slower)\s*(?:to\s*)?(\d+(?:\.\d+)?)x/);
  if (m) ops.push({ type: 'speed', factor: Number(m[1]) });
  return { raw, ops };
}

function buildFfmpegArgs(input, output, ops) {
  const args = ['-y', '-i', input];
  const cut = ops.find(o => o.type === 'cut');
  const audioOp = ops.find(o => o.type === 'audio');
  const convertOp = ops.find(o => o.type === 'convert');
  const wavConvert = convertOp && convertOp.format === 'wav';
  const resize = ops.find(o => o.type === 'resize');
  const speed = ops.find(o => o.type === 'speed');
  const mute = ops.find(o => o.type === 'mute');
  const filters = [];
  if (resize) {
    if (resize.width && resize.height) filters.push(`scale=${resize.width}:${resize.height}`);
    else filters.push(`scale=-2:${resize.height}`);
  }
  if (speed) {
    const f = speed.factor;
    if (f > 0 && f <= 4) filters.push(`setpts=${(1 / f).toFixed(3)}*PTS`);
  }
  if (filters.length) args.push('-vf', filters.join(','));
  if (cut) args.push('-ss', String(cut.start), '-to', String(cut.end));
  if (audioOp) {
    args.push('-vn', '-c:a', audioOp.format === 'wav' ? 'pcm_s16le' : 'libopus');
    if (audioOp.format === 'mp3') args.splice(args.length - 1, 1, 'libmp3lame');
    if (audioOp.format === 'm4a') args.splice(args.length - 1, 1, 'aac');
  } else if (wavConvert) {
    args.push('-vn', '-c:a', 'pcm_s16le');
  } else if (mute) {
    args.push('-an');
  }
  if (speed) args.push('-af', `atempo=${speed.factor}`);
  args.push(output);
  return args;
}

function processFile(input, output, instruction) {
  return new Promise((resolve, reject) => {
    const { raw, ops } = parseInstruction(instruction);
    if (!ops.length) {
      reject(new Error(`Could not understand the instruction: "${raw}". Try "cut 0:10 to 0:45", "extract audio as mp3", "convert to webm", "resize to 720p", "mute", or "2x speed".`));
      return;
    }
    if (!fs.existsSync(input)) {
      reject(new Error('Input file not found.'));
      return;
    }
    const args = buildFfmpegArgs(input, output, ops);
    const child = spawn('ffmpeg', args, { timeout: 10 * 60 * 1000 });
    let stderr = '';
    child.stderr.on('data', d => { stderr += d; });
    child.on('error', err => reject(new Error(`ffmpeg failed to start: ${err.message}`)));
    child.on('close', code => {
      if (code === 0 && fs.existsSync(output)) resolve({ ops, output });
      else reject(new Error(`ffmpeg failed: ${stderr.trim().split('\n').filter(Boolean).pop() || `exit ${code}`}`));
    });
  });
}

function ffmpegVersion() {
  return new Promise(resolve => {
    execFile('ffmpeg', ['-version'], { timeout: 10000 }, (err, stdout) => {
      if (err) return resolve(null);
      resolve(String(stdout || '').split('\n')[0] || null);
    });
  });
}

module.exports = { parseInstruction, parseTimecode, buildFfmpegArgs, processFile, ffmpegVersion };
