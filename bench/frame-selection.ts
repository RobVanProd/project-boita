/** One-based frame numbers after warm-up, for sparse temporal diagnostics. */
export function parseSavedFrameNumbers(value: string | undefined, frameCount: number): number[] {
  if (value === undefined) return [];
  const tokens = value.split(',').map(token => token.trim());
  if (!Number.isSafeInteger(frameCount) || frameCount < 1 || tokens.some(token => !/^\d+$/.test(token))) {
    throw new Error('--save-at needs comma-separated positive frame numbers, for example --save-at=1,16,32,64.');
  }
  const numbers = tokens.map(Number);
  if (numbers.some(number => !Number.isSafeInteger(number) || number < 1 || number > frameCount)) {
    throw new Error(`--save-at frame numbers must lie between 1 and --frames=${frameCount}, excluding warm-up.`);
  }
  return [...new Set(numbers)].sort((a, b) => a - b);
}

export interface FrameReadback<T> { index: number; value: T }

/** Still-image review needs longer temporal settling than allocation warm-up. */
export function parseSettleFrameCount(value: string | undefined, mode: string): number {
  const count = value === undefined ? (mode === 'capture' ? 64 : 4) : Number(value);
  if (!Number.isSafeInteger(count) || count < 1) throw new Error('--settle-frames must be a positive integer.');
  return count;
}

/** An earlier sparse sample must never be reused as the final output image. */
export async function readFrame<T>(index: number, previous: FrameReadback<T> | null, read: () => Promise<T>): Promise<FrameReadback<T>> {
  return previous?.index === index ? previous : {index, value: await read()};
}
