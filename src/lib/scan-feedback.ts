let audioContext: AudioContext | null = null;

function beep(frequency: number, durationMs: number, startOffsetMs = 0) {
  const AudioCtor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtor) return;
  audioContext ??= new AudioCtor();
  const ctx = audioContext;
  if (ctx.state === "suspended") void ctx.resume();

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const start = ctx.currentTime + startOffsetMs / 1000;
  osc.frequency.value = frequency;
  osc.type = "square";
  // Quiet, short, with a fast fade-out so it doesn't click — a counter hears this all day.
  gain.gain.setValueAtTime(0.06, start);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + durationMs / 1000);
  osc.connect(gain).connect(ctx.destination);
  osc.start(start);
  osc.stop(start + durationMs / 1000 + 0.02);
}

/**
 * Audible + haptic confirmation of a scan, so the cashier doesn't have to look at the
 * screen to know it registered. Never throws: audio/vibration are unavailable in
 * plenty of browsers and contexts, and a missing beep must not break billing.
 */
export function scanFeedback(kind: "success" | "error") {
  try {
    if (kind === "success") {
      beep(1800, 70);
      navigator.vibrate?.(40);
    } else {
      beep(320, 140);
      beep(240, 180, 170);
      navigator.vibrate?.([70, 50, 70]);
    }
  } catch {
    // Feedback is best-effort only.
  }
}
