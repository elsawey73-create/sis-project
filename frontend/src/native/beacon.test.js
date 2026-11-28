import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeBeaconPayload, encodeBeaconPayload } from './beacon.js';

test('a beacon payload keeps the session id and the rotating token', () => {
  const bytes = encodeBeaconPayload(42, 'ab13cd4e');
  assert.deepEqual(Array.from(bytes), [0, 0, 0, 42, 0xab, 0x13, 0xcd, 0x4e]);
  assert.deepEqual(decodeBeaconPayload(bytes), { sessionId: 42, token: 'ab13cd4e' });
});

test('a short or blank beacon payload is ignored', () => {
  assert.equal(encodeBeaconPayload(1, 'abcd'), null);
  assert.equal(decodeBeaconPayload(new Uint8Array([1, 2, 3])), null);
  assert.equal(decodeBeaconPayload(encodeBeaconPayload(1, '00000000')).token, '00000000');
});
