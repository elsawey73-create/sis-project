import { listenForBeacon } from '../native/beaconScan';
import api from '../api/axios';
import { getDeviceIdentity } from './deviceId';
import { readPosition } from './geo';

// Photo is required. Location is attempted first. A denied or timed-out fix is
// remembered: if the server says the session needs a location, that specific
// failure is shown instead of a generic one. A session without a fence still scans.
export async function submitAttendance({ sessionId, token, photo }) {
  const identity = await getDeviceIdentity();
  let place = {};
  let locationError = null;
  let beacon = null;
  try {
    beacon = await listenForBeacon(sessionId);
  } catch {
    beacon = null;
  }
  try {
    place = await readPosition();
  } catch (error) {
    locationError = error;
  }
  try {
    return await api.post('/attendance/scan', {
      session_id: Number(sessionId),
      token,
      photo,
      device_id: identity.device_id,
      device_signals: identity.device_signals,
      latitude: place.latitude,
      longitude: place.longitude,
      accuracy: place.accuracy,
      beacon_token: beacon?.token,
      beacon_rssi: beacon?.rssi,
    });
  } catch (error) {
    const code = error.response?.data?.error;
    if (locationError && (code === 'LOCATION_REQUIRED' || code === 'GPS_INACCURATE')) {
      throw locationError;
    }
    throw error;
  }
}
