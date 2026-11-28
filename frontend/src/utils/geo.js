import { isNativeApp } from '../native/platform';
import { apiError, locationPermission } from '../native/permissions';

function fromCoords(coords) {
  return {
    latitude: coords.latitude,
    longitude: coords.longitude,
    accuracy: coords.accuracy,
  };
}

function browserFix(highAccuracy) {
  if (!navigator.geolocation) return Promise.reject(apiError('LOCATION_REQUIRED'));
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (position) => resolve(fromCoords(position.coords)),
      (error) => {
        if (error && error.code === 1) reject(apiError('LOCATION_DENIED'));
        else if (error && error.code === 3) reject(apiError('LOCATION_TIMEOUT'));
        else reject(apiError('LOCATION_REQUIRED'));
      },
      { enableHighAccuracy: highAccuracy, timeout: highAccuracy ? 15000 : 12000, maximumAge: highAccuracy ? 0 : 15000 },
    );
  });
}

async function capacitorFix(highAccuracy) {
  const { Geolocation } = await import('@capacitor/geolocation');
  try {
    const position = await Geolocation.getCurrentPosition({
      enableHighAccuracy: highAccuracy,
      timeout: highAccuracy ? 15000 : 12000,
      maximumAge: highAccuracy ? 0 : 15000,
    });
    return fromCoords(position.coords);
  } catch (error) {
    const message = String(error?.message || '');
    if (/denied|permission/i.test(message)) throw apiError('LOCATION_DENIED');
    if (/timeout/i.test(message)) throw apiError('LOCATION_TIMEOUT');
    throw apiError('LOCATION_REQUIRED');
  }
}

function deniedError(error) {
  return error?.response?.data?.error === 'LOCATION_DENIED';
}

function keepBetter(best, sample) {
  if (!sample || !Number.isFinite(sample.latitude) || !Number.isFinite(sample.longitude)) return best;
  if (!best) return sample;
  if (!Number.isFinite(sample.accuracy)) return best;
  if (!Number.isFinite(best.accuracy) || sample.accuracy < best.accuracy) return sample;
  return best;
}

// Watch for several seconds and keep the most accurate fix. Stops early once
// accuracy is within targetAccuracy meters. A denied permission is not retried.
export function bestPosition({ timeoutMs = 9000, targetAccuracy = 30, onSample } = {}) {
  const watch = isNativeApp() ? watchCapacitor : watchBrowser;
  return watch({ timeoutMs, targetAccuracy, onSample }).catch((error) => {
    if (deniedError(error)) throw error;
    return readPosition();
  });
}

function watchBrowser({ timeoutMs, targetAccuracy, onSample }) {
  if (!navigator.geolocation) return Promise.reject(apiError('LOCATION_REQUIRED'));
  return new Promise((resolve, reject) => {
    let best = null;
    let settled = false;
    let watchId = null;
    let timer = null;
    const stop = () => {
      if (watchId != null) navigator.geolocation.clearWatch(watchId);
    };
    const finish = (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      stop();
      if (best) resolve(best);
      else reject(error || apiError('LOCATION_TIMEOUT'));
    };
    timer = setTimeout(() => finish(), timeoutMs);
    watchId = navigator.geolocation.watchPosition(
      (position) => {
        best = keepBetter(best, fromCoords(position.coords));
        if (onSample && best) onSample(best);
        if (best && Number.isFinite(best.accuracy) && best.accuracy <= targetAccuracy) finish();
      },
      (error) => {
        if (error && error.code === 1) finish(apiError('LOCATION_DENIED'));
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: timeoutMs },
    );
  });
}

async function watchCapacitor({ timeoutMs, targetAccuracy, onSample }) {
  const permission = await locationPermission();
  if (permission === 'denied') throw apiError('LOCATION_DENIED');
  const { Geolocation } = await import('@capacitor/geolocation');
  return new Promise((resolve, reject) => {
    let best = null;
    let settled = false;
    let watchId = null;
    let timer = null;
    const stop = () => {
      if (watchId) Geolocation.clearWatch({ id: watchId }).catch(() => {});
    };
    const finish = (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      stop();
      if (best) resolve(best);
      else reject(error || apiError('LOCATION_TIMEOUT'));
    };
    timer = setTimeout(() => finish(), timeoutMs);
    Geolocation.watchPosition(
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 0 },
      (position, err) => {
        if (err) {
          const message = String(err.message || err || '');
          if (/denied|permission/i.test(message)) finish(apiError('LOCATION_DENIED'));
          return;
        }
        if (!position?.coords) return;
        best = keepBetter(best, fromCoords(position.coords));
        if (onSample && best) onSample(best);
        if (best && Number.isFinite(best.accuracy) && best.accuracy <= targetAccuracy) finish();
      },
    ).then((id) => {
      watchId = id;
      if (settled) stop();
    }).catch((error) => finish(error));
  });
}

// High accuracy first. If that fix is missing or times out, try a coarser one.
// A denied permission is not retried.
export async function readPosition() {
  if (isNativeApp()) {
    const permission = await locationPermission();
    if (permission === 'denied') throw apiError('LOCATION_DENIED');
    try {
      return await capacitorFix(true);
    } catch (error) {
      if (error.response?.data?.error === 'LOCATION_DENIED') throw error;
      try {
        return await capacitorFix(false);
      } catch (second) {
        if (second.response?.data?.error === 'LOCATION_DENIED') throw second;
      }
    }
  }
  try {
    return await browserFix(true);
  } catch (error) {
    if (error.response?.data?.error === 'LOCATION_DENIED') throw error;
    return browserFix(false);
  }
}
