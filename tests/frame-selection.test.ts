import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSavedFrameNumbers, parseSettleFrameCount, readFrame } from '../bench/frame-selection';

test('sparse convergence samples use one-based post-warmup numbers and preserve the final boundary', () => {
  assert.deepEqual(parseSavedFrameNumbers('64, 1,16,32,16', 64), [1,16,32,64]);
  assert.deepEqual(parseSavedFrameNumbers(undefined, 64), []);
  for (const invalid of ['', '0', '65', '16,', '-1', '2.5', '1e1', 'true']) {
    assert.throws(() => parseSavedFrameNumbers(invalid, 64), /--save-at/);
  }
});

test('a final image reads the actual last frame even when the last sparse sample was earlier', async () => {
  let renderedFrame = 16, readCount = 0;
  const read = async () => { readCount++; return {imageFrame: renderedFrame}; };
  const earlier = await readFrame(15, null, read);
  renderedFrame = 65;
  const final = await readFrame(64, earlier, read);
  assert.equal(final.value.imageFrame, 65);
  assert.equal(final.index, 64);
  assert.equal(readCount, 2);
  // Saving the final frame separately does not require reading its pixels twice.
  assert.equal(await readFrame(64, final, read), final);
  assert.equal(readCount, 2);
});

test('longer still-image settling does not silently change video or performance protocols', () => {
  assert.equal(parseSettleFrameCount(undefined, 'capture'), 64);
  assert.equal(parseSettleFrameCount(undefined, 'benchmark'), 4);
  assert.equal(parseSettleFrameCount(undefined, 'video'), 4);
  assert.equal(parseSettleFrameCount('96', 'capture'), 96);
  for (const invalid of ['', '0', '-1', '1.5', 'Infinity', 'true', '9007199254740992']) {
    assert.throws(() => parseSettleFrameCount(invalid, 'capture'), /--settle-frames/);
  }
});
