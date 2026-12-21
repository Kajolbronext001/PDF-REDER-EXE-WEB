/**
 * Synthesizes a clean, warm 2-second glass startup chime and gentle study-timer bell
 * using the browser Web Audio API — completely offline with zero external audio files.
 */

let sharedCtx: AudioContext | null = null;

function getAudioCtx(): AudioContext | null {
  try {
    const AudioCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return null;
    if (!sharedCtx) sharedCtx = new AudioCtor();
    return sharedCtx;
  } catch {
    return null;
  }
}

export function playStartupChime(): boolean {
  const ctx = getAudioCtx();
  if (!ctx) return false;
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => undefined);
  }

  const now = ctx.currentTime;
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.001, now);
  master.gain.linearRampToValueAtTime(0.14, now + 0.08);
  master.gain.exponentialRampToValueAtTime(0.0008, now + 2.0);
  master.connect(ctx.destination);

  // Soft Cmaj9 glass chord arpeggio lasting exactly 2 seconds
  const notes = [
    { freq: 523.25, delay: 0.0 },   // C5
    { freq: 659.25, delay: 0.14 },  // E5
    { freq: 783.99, delay: 0.28 },  // G5
    { freq: 987.77, delay: 0.42 },  // B5
    { freq: 1174.66, delay: 0.56 }, // D6
  ];

  for (const n of notes) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(n.freq, now + n.delay);
    g.gain.setValueAtTime(0.001, now + n.delay);
    g.gain.linearRampToValueAtTime(0.28, now + n.delay + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.95);
    osc.connect(g);
    g.connect(master);
    osc.start(now + n.delay);
    osc.stop(now + 2.0);
  }

  return ctx.state === 'running';
}

export function playStudyBell(): void {
  const ctx = getAudioCtx();
  if (!ctx) return;
  if (ctx.state === 'suspended') ctx.resume().catch(() => undefined);

  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(880, now);
  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(0.15, now + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0008, now + 1.2);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 1.25);
}
