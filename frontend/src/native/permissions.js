import { isNativeApp } from './platform';

// 'granted', 'denied', or 'unknown' when the native plugin is not in this build.
export async function cameraPermission() {
  if (!isNativeApp()) return 'unknown';
  try {
    const { Camera } = await import('@capacitor/camera');
    const current = await Camera.checkPermissions();
    if (current.camera === 'granted' || current.photos === 'granted') return 'granted';
    const next = await Camera.requestPermissions({ permissions: ['camera', 'photos'] });
    if (next.camera === 'granted' || next.photos === 'granted') return 'granted';
    if (next.camera === 'denied' && next.photos === 'denied') return 'denied';
    return 'unknown';
  } catch {
    return 'unknown';
  }
}

export async function locationPermission() {
  if (!isNativeApp()) return 'unknown';
  try {
    const { Geolocation } = await import('@capacitor/geolocation');
    const current = await Geolocation.checkPermissions();
    if (current.location === 'granted' || current.coarseLocation === 'granted') return 'granted';
    const next = await Geolocation.requestPermissions();
    if (next.location === 'granted' || next.coarseLocation === 'granted') return 'granted';
    if (next.location === 'denied' && next.coarseLocation === 'denied') return 'denied';
    return 'unknown';
  } catch {
    return 'unknown';
  }
}

export function apiError(code) {
  const error = new Error(code);
  error.response = { data: { error: code } };
  return error;
}
