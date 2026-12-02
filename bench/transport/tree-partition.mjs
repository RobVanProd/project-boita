/** The old control and current production tree use the same centred strips.
 * Only change the tree installation key; the grass uses a separate partition. */
export function treeCellWidth(source, width) {
  if (![128, 256].includes(width)) throw Error('Unsupported study width ' + width);
  const pattern = /const key = Math\.floor\(\(p\.z \+ (?:64|128)\) \/ (?:128|256)\);/g;
  if ([...source.matchAll(pattern)].length !== 1) throw Error('Tree partition control has changed');
  return source.replace(pattern, 'const key = Math.floor((p.z + ' + width / 2 + ') / ' + width + ');');
}
