// Classroom beacon. 4 bytes of session id plus 4 bytes of rotating token.
// The same layout is written by BleBeaconPlugin on Android.
export const BLE_SERVICE_UUID = '0000f11d-0000-1000-8000-00805f9b34fb';

export function encodeBeaconPayload(sessionId, tokenHex) {
  const token = String(tokenHex || '').toLowerCase();
  const id = Number(sessionId);
  if (!Number.isInteger(id) || id < 0 || id > 0xffffffff || !/^[0-9a-f]{8}$/.test(token)) return null;
  const bytes = new Uint8Array(8);
  bytes[0] = (id >>> 24) & 0xff;
  bytes[1] = (id >>> 16) & 0xff;
  bytes[2] = (id >>> 8) & 0xff;
  bytes[3] = id & 0xff;
  for (let i = 0; i < 4; i += 1) bytes[4 + i] = Number.parseInt(token.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}

export function decodeBeaconPayload(input) {
  const bytes = toBytes(input);
  if (!bytes || bytes.length < 8) return null;
  const sessionId = (((bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3]) >>> 0);
  let token = '';
  for (let i = 0; i < 4; i += 1) token += bytes[4 + i].toString(16).padStart(2, '0');
  return { sessionId, token };
}

export function bleCoverage(students) {
  const verified = (students || []).filter((row) => row.verify_method === 'ble' && row.beacon_rssi != null);
  const weak = (students || []).filter((row) => row.verify_method !== 'ble' && row.beacon_rssi != null);
  const levels = verified.map((row) => Number(row.beacon_rssi)).filter((n) => Number.isFinite(n));
  return {
    count: verified.length,
    weak: weak.length,
    weakest: levels.length ? Math.min(...levels) : null,
    strongest: levels.length ? Math.max(...levels) : null,
  };
}

export function toBytes(value) {
  if (!value) return null;
  if (value instanceof Uint8Array) return value;
  if (typeof DataView !== 'undefined' && value instanceof DataView) {
    return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  }
  if (value.buffer && Number.isFinite(value.byteLength)) {
    return new Uint8Array(value.buffer, value.byteOffset || 0, value.byteLength);
  }
  return null;
}
