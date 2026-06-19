const BASE_MS = 1000;
const JITTER_MIN_FACTOR = 0.8;
const JITTER_RANGE = 0.4;

export function computeBackoffMs(attempt: number): number {
  const baseDelay = BASE_MS * 2 ** attempt;
  const jitterFactor = JITTER_MIN_FACTOR + Math.random() * JITTER_RANGE;
  return Math.round(baseDelay * jitterFactor);
}
