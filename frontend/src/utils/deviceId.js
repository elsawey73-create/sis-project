import { isNativeApp } from '../native/platform';

const STORAGE_KEY = 'unidex.deviceId';

async function sha256(text) {
  if (!crypto.subtle) return 'no-subtle';
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

function browserSignals() {
  return [
    navigator.userAgent || '',
    navigator.language || '',
    String(screen.width || ''),
    String(screen.height || ''),
    Intl.DateTimeFormat().resolvedOptions().timeZone || '',
  ].join('|');
}

function persistentWebId() {
  try {
    let id = localStorage.getItem(STORAGE_KEY);
    if (!id) {
      id = (crypto.randomUUID && crypto.randomUUID()) || `web-${Date.now()}-${Math.random().toString(16).slice(2)}`;
      localStorage.setItem(STORAGE_KEY, id);
    }
    return id;
  } catch {
    return `web-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }
}

async function capacitorId() {
  const { Device } = await import('@capacitor/device');
  const info = await Device.getId();
  return info?.identifier || '';
}

// Android uses the Capacitor device id. A missing plugin or a hang falls back
// to a stored id so the scan is not aborted. The website keeps a generated id
// and also sends a hash of browser signals so the record can be audited.
export async function getDeviceIdentity() {
  if (isNativeApp()) {
    try {
      const id = await Promise.race([
        capacitorId(),
        new Promise((resolve) => { setTimeout(() => resolve(''), 3000); }),
      ]);
      if (id) return { device_id: id, device_signals: 'capacitor' };
    } catch {
      /* fall through */
    }
  }
  let signals = 'web';
  try {
    signals = await sha256(browserSignals());
  } catch {
    signals = 'web';
  }
  return { device_id: persistentWebId(), device_signals: signals };
}
