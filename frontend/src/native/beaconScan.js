import { BleClient, ScanMode } from '@capacitor-community/bluetooth-le';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { BLE_SERVICE_UUID, decodeBeaconPayload, toBytes } from './beacon';

const BleBeacon = registerPlugin('BleBeacon');
const SCAN_MS = 8000;
const SETTLE_MS = 1500;
const EARLY_RSSI = -80;

export function isAndroidApp() {
  return Capacitor.getPlatform() === 'android';
}

export async function readBeaconStatus() {
  if (!isAndroidApp()) return { supported: false, enabled: false, permission: false, advertising: false, error: 'web' };
  try {
    return await BleBeacon.getStatus();
  } catch {
    return { supported: false, enabled: false, permission: false, advertising: false, error: 'unsupported' };
  }
}

export async function prepareBeacon() {
  if (!isAndroidApp()) return readBeaconStatus();
  try {
    return await BleBeacon.prepare();
  } catch {
    return readBeaconStatus();
  }
}

export async function advertiseSession({ sessionId, token }) {
  if (!isAndroidApp()) return readBeaconStatus();
  try {
    return await BleBeacon.startAdvertising({ sessionId: Number(sessionId), token });
  } catch {
    return { supported: true, enabled: true, permission: false, advertising: false, error: 'failed' };
  }
}

export async function stopBeacon() {
  if (!isAndroidApp()) return;
  try {
    await BleBeacon.stopAdvertising();
  } catch {
    // The session can end after the page is already gone.
  }
}

// Listen until the matching session beacon is comfortably strong, or for 8 seconds.
// Returns the best sample, including a weak one, so the server can fall back to GPS.
export async function listenForBeacon(sessionId) {
  if (!isAndroidApp()) return null;
  const wanted = Number(sessionId);
  let best = null;
  let settled = false;
  let settleTimer = null;
  try {
    await BleClient.initialize({ androidNeverForLocation: true });
  } catch {
    return null;
  }
  return new Promise((resolve) => {
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(maxTimer);
      clearTimeout(settleTimer);
      BleClient.stopLEScan().catch(() => {});
      resolve(best);
    };
    const maxTimer = setTimeout(finish, SCAN_MS);
    BleClient.requestLEScan({
      services: [BLE_SERVICE_UUID],
      allowDuplicates: true,
      scanMode: ScanMode.SCAN_MODE_LOW_LATENCY,
    }, (result) => {
      if (finished) return;
      const sample = sampleForSession(result, wanted);
      if (!sample) return;
      if (!best || sample.rssi > best.rssi) best = sample;
      if (!settled && best.rssi >= EARLY_RSSI) {
        settled = true;
        settleTimer = setTimeout(finish, SETTLE_MS);
      }
    }).catch(() => finish());
  });
}

function sampleForSession(result, sessionId) {
  const rssi = Number(result?.rssi);
  if (!Number.isFinite(rssi)) return null;
  const packets = Object.values(result.serviceData || {});
  for (const packet of packets) {
    const decoded = decodeBeaconPayload(toBytes(packet));
    if (decoded && decoded.sessionId === sessionId) return { token: decoded.token, rssi };
  }
  return null;
}
