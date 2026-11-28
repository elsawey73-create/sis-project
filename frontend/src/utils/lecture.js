import api from '../api/axios';
import { bestPosition } from './geo';

// A new session samples location for up to about 9 seconds. Resuming an open
// session keeps the stored fix; the doctor can refresh it from the session screen.
export async function startLecture({ classId, resume, indoorMode, autoCloseMinutes, onSample }) {
  const body = { class_id: classId };
  if (!resume) {
    const place = await bestPosition({ onSample });
    body.latitude = place.latitude;
    body.longitude = place.longitude;
    body.accuracy = place.accuracy;
    body.indoor_mode = !!indoorMode;
    if (Number.isFinite(autoCloseMinutes) && autoCloseMinutes >= 5) body.auto_close_minutes = autoCloseMinutes;
  }
  const response = await api.post('/attendance/qr', body);
  return response.data.session_id;
}
