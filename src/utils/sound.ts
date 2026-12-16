import type { NotificationSoundType } from '../types/banking';

export type { NotificationSoundType };

const SOUND_STORAGE_KEY = 'nexabank_notification_sound';

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;

  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

export function isNotificationSoundEnabled(): boolean {
  try {
    const stored = localStorage.getItem(SOUND_STORAGE_KEY);
    if (stored === null) return true;
    return stored === 'true';
  } catch {
    return true;
  }
}

export function setNotificationSoundEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(SOUND_STORAGE_KEY, String(enabled));
  } catch {
    // Ignore storage errors in restricted environments
  }
}

interface ToneStep {
  frequency: number;
  startOffset: number;
  duration: number;
  gain: number;
  wave: OscillatorType;
}

const SOUND_PATTERNS: Record<NotificationSoundType, ToneStep[]> = {
  // Bright uplifting major triad shimmer for money credited / deposit
  deposit: [
    { frequency: 523.25, startOffset: 0, duration: 0.09, gain: 0.055, wave: 'sine' },
    { frequency: 659.25, startOffset: 0.055, duration: 0.1, gain: 0.06, wave: 'sine' },
    { frequency: 783.99, startOffset: 0.11, duration: 0.11, gain: 0.065, wave: 'sine' },
    { frequency: 1046.5, startOffset: 0.165, duration: 0.25, gain: 0.075, wave: 'sine' },
  ],
  // Crisp cash-dispenser descending cadence for withdrawal / debit
  withdraw: [
    { frequency: 783.99, startOffset: 0, duration: 0.075, gain: 0.06, wave: 'triangle' },
    { frequency: 659.25, startOffset: 0.085, duration: 0.085, gain: 0.055, wave: 'triangle' },
    { frequency: 523.25, startOffset: 0.175, duration: 0.18, gain: 0.06, wave: 'sine' },
  ],
  // Swift ascending fifth dispatch for IMPS / NEFT / RTGS transfers
  transfer: [
    { frequency: 587.33, startOffset: 0, duration: 0.09, gain: 0.055, wave: 'sine' },
    { frequency: 880.0, startOffset: 0.07, duration: 0.11, gain: 0.065, wave: 'sine' },
    { frequency: 1174.66, startOffset: 0.145, duration: 0.22, gain: 0.07, wave: 'sine' },
  ],
  // Warm welcome chime on portal sign-in
  login: [
    { frequency: 659.25, startOffset: 0, duration: 0.14, gain: 0.055, wave: 'sine' },
    { frequency: 987.77, startOffset: 0.1, duration: 0.26, gain: 0.065, wave: 'sine' },
  ],
  // Soft closing two-note fade on sign-out or reset
  logout: [
    { frequency: 587.33, startOffset: 0, duration: 0.12, gain: 0.045, wave: 'sine' },
    { frequency: 440.0, startOffset: 0.1, duration: 0.2, gain: 0.04, wave: 'sine' },
  ],
  // Light double-ping when adding or updating a beneficiary
  beneficiary: [
    { frequency: 880.0, startOffset: 0, duration: 0.08, gain: 0.05, wave: 'sine' },
    { frequency: 1108.73, startOffset: 0.075, duration: 0.16, gain: 0.06, wave: 'sine' },
  ],
  // Crisp authoritative chime for security preferences, passwords, freeze/unfreeze
  security: [
    { frequency: 698.46, startOffset: 0, duration: 0.1, gain: 0.06, wave: 'triangle' },
    { frequency: 1046.5, startOffset: 0.095, duration: 0.2, gain: 0.065, wave: 'triangle' },
  ],
  // Friendly three-note chime for support tickets and updates
  support: [
    { frequency: 783.99, startOffset: 0, duration: 0.08, gain: 0.05, wave: 'sine' },
    { frequency: 987.77, startOffset: 0.07, duration: 0.09, gain: 0.055, wave: 'sine' },
    { frequency: 1174.66, startOffset: 0.145, duration: 0.18, gain: 0.06, wave: 'sine' },
  ],
  // Quick crisp high tick for CSV/statement exports
  export: [
    { frequency: 1046.5, startOffset: 0, duration: 0.06, gain: 0.045, wave: 'sine' },
    { frequency: 1567.98, startOffset: 0.055, duration: 0.14, gain: 0.05, wave: 'sine' },
  ],
  // Decisive administrative operations triad
  admin: [
    { frequency: 659.25, startOffset: 0, duration: 0.08, gain: 0.055, wave: 'triangle' },
    { frequency: 830.61, startOffset: 0.07, duration: 0.08, gain: 0.055, wave: 'triangle' },
    { frequency: 987.77, startOffset: 0.14, duration: 0.18, gain: 0.06, wave: 'triangle' },
  ],
  success: [
    { frequency: 880, startOffset: 0, duration: 0.12, gain: 0.065, wave: 'sine' },
    { frequency: 1174.66, startOffset: 0.085, duration: 0.22, gain: 0.075, wave: 'sine' },
  ],
  info: [
    { frequency: 783.99, startOffset: 0, duration: 0.14, gain: 0.055, wave: 'sine' },
    { frequency: 1046.5, startOffset: 0.075, duration: 0.18, gain: 0.05, wave: 'sine' },
  ],
  warning: [
    { frequency: 659.25, startOffset: 0, duration: 0.11, gain: 0.065, wave: 'triangle' },
    { frequency: 659.25, startOffset: 0.14, duration: 0.14, gain: 0.06, wave: 'triangle' },
  ],
  error: [
    { frequency: 523.25, startOffset: 0, duration: 0.12, gain: 0.07, wave: 'triangle' },
    { frequency: 392.0, startOffset: 0.11, duration: 0.2, gain: 0.065, wave: 'triangle' },
  ],
};

function schedulePattern(ctx: AudioContext, type: NotificationSoundType): void {
  const now = ctx.currentTime;
  const steps = SOUND_PATTERNS[type] ?? SOUND_PATTERNS.info;

  for (const step of steps) {
    const osc = ctx.createOscillator();
    const gainNode = ctx.createGain();

    osc.type = step.wave;
    osc.frequency.setValueAtTime(step.frequency, now + step.startOffset);

    const t0 = now + step.startOffset;
    const tEnd = t0 + step.duration;

    gainNode.gain.setValueAtTime(0.0001, t0);
    gainNode.gain.linearRampToValueAtTime(step.gain, t0 + 0.012);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, tEnd);

    osc.connect(gainNode);
    gainNode.connect(ctx.destination);

    osc.start(t0);
    osc.stop(tEnd + 0.02);
  }
}

export function playNotificationSound(
  type: NotificationSoundType = 'info',
  options?: { force?: boolean }
): void {
  if (!options?.force && !isNotificationSoundEnabled()) {
    return;
  }

  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      ctx
        .resume()
        .then(() => {
          schedulePattern(ctx, type);
        })
        .catch(() => {
          // Ignore autoplay restrictions when not triggered by a user gesture
        });
      return;
    }

    schedulePattern(ctx, type);
  } catch {
    // Audio playback is best-effort and must never disrupt banking workflows
  }
}
