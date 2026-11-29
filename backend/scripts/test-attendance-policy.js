const test = require('node:test');
const assert = require('node:assert/strict');
const {
  QR_TTL_SECONDS,
  QR_GRACE_SECONDS,
  DEFAULT_RADIUS_M,
  DEFAULT_ACCURACY_CAP_M,
  acceptedStoredToken,
  haversineMeters,
  evaluateLocation,
  evaluateBeacon,
  DEFAULT_BLE_RSSI_MIN,
  currentQrAccepts,
  deviceDecision,
  absenceStanding,
  decodePhoto,
} = require('../src/domain/attendancePolicy');
const { DEFAULTS, clampSetting } = require('../src/services/settings');

test('QR lifetime is 60 seconds and the previous code has a 60 second grace', () => {
  assert.equal(QR_TTL_SECONDS, 60);
  assert.equal(QR_GRACE_SECONDS, 60);
});

test('the current code and the immediately previous code are accepted until they expire', () => {
  const now = 1_000_000;
  const stored = [
    { token: 'current', expiresAtMs: now + 60_000 },
    { token: 'previous', expiresAtMs: now + 20_000 },
  ];
  assert.equal(acceptedStoredToken({ presentedToken: 'current', stored, nowMs: now }), true);
  assert.equal(acceptedStoredToken({ presentedToken: 'previous', stored, nowMs: now }), true);
  assert.equal(acceptedStoredToken({ presentedToken: 'previous', stored, nowMs: now + 20_000 }), false);
  assert.equal(acceptedStoredToken({ presentedToken: 'older', stored, nowMs: now }), false);
  assert.equal(currentQrAccepts({
    presentedToken: 'aaa', activeToken: 'aaa', expiresAtMs: now, nowMs: now,
  }), false);
});

test('haversine is about 11.1 m per 0.0001 degree of latitude', () => {
  const meters = haversineMeters(30, 31, 30.0001, 31);
  assert.ok(meters > 10.5 && meters < 11.7, `got ${meters}`);
});

test('location allows a reading inside the radius plus reported accuracy', () => {
  const near = evaluateLocation({
    doctorLat: 30, doctorLng: 31, studentLat: 30.00018, studentLng: 31,
    studentAccuracy: 15, radiusM: 20, accuracyCapM: 40,
  });
  assert.equal(near.ok, true, JSON.stringify(near));
  assert.ok(near.distanceM > 18 && near.distanceM < 22);

  const far = evaluateLocation({
    doctorLat: 30, doctorLng: 31, studentLat: 30.0005, studentLng: 31,
    studentAccuracy: 5, radiusM: 20, accuracyCapM: 150,
  });
  assert.equal(far.ok, false);
  assert.equal(far.code, 'TOO_FAR');
  assert.ok(far.distanceM > 50);
  assert.equal(far.allowedM, 25);
});

test('a normal indoor accuracy is accepted when the point is inside radius plus that accuracy', () => {
  const indoor = evaluateLocation({
    doctorLat: 30, doctorLng: 31, studentLat: 30.0009, studentLng: 31,
    studentAccuracy: 121.9, radiusM: 20, accuracyCapM: 150,
  });
  assert.equal(indoor.ok, true, JSON.stringify(indoor));
  assert.ok(indoor.distanceM > 90 && indoor.distanceM < 110, indoor.distanceM);
  assert.equal(indoor.allowedM, 141.9);
});

test('a poor GPS fix is rejected instead of expanding the fence', () => {
  const poor = evaluateLocation({
    doctorLat: 30, doctorLng: 31, studentLat: 30.001, studentLng: 31,
    studentAccuracy: 180, radiusM: 20, accuracyCapM: 150,
  });
  assert.equal(poor.ok, false);
  assert.equal(poor.code, 'GPS_INACCURATE');
  assert.equal(poor.accuracyM, 180);
  assert.equal(poor.capM, 150);
  assert.equal(poor.allowedM, 170);
});

test('the shipped fence is 60 m and the accuracy cap is 200 m', () => {
  assert.equal(DEFAULT_RADIUS_M, 60);
  assert.equal(DEFAULT_ACCURACY_CAP_M, 200);
  assert.equal(DEFAULTS.attendance_radius_m, 60);
  assert.equal(DEFAULTS.attendance_accuracy_cap_m, 200);
  assert.equal(DEFAULTS.attendance_indoor_default, 0);
  assert.equal(clampSetting('attendance_indoor_default', 'yes'), null);
  assert.equal(clampSetting('attendance_indoor_default', 1), 1);
  assert.equal(clampSetting('attendance_radius_m', 20), 20);
});

test('a laptop fix about 120 m off passes once the doctor accuracy is included', () => {
  const doctorLat = 30;
  const doctorLng = 31;
  const studentLat = doctorLat + (127.8 / 111320);
  const shared = {
    doctorLat, doctorLng, studentLat, studentLng: doctorLng,
    studentAccuracy: 15.9, radiusM: 60, accuracyCapM: 200,
  };
  const ignored = evaluateLocation(shared);
  assert.equal(ignored.ok, false);
  assert.equal(ignored.code, 'TOO_FAR');
  assert.ok(Math.abs(ignored.distanceM - 127.8) < 1, ignored.distanceM);
  assert.equal(ignored.allowedM, 75.9);
  assert.equal(ignored.studentAccuracyM, 15.9);
  assert.equal(ignored.doctorAccuracyM, null);

  const reported = evaluateLocation({ ...shared, radiusM: 20 });
  assert.equal(reported.allowedM, 35.9);
  assert.equal(reported.ok, false);

  const withDoctor = evaluateLocation({ ...shared, doctorAccuracy: 120 });
  assert.equal(withDoctor.ok, true, JSON.stringify(withDoctor));
  assert.equal(withDoctor.allowedM, 195.9);
  assert.equal(withDoctor.doctorAccuracyM, 120);
  assert.ok(withDoctor.distanceM <= withDoctor.allowedM);
});

test('indoor mode records a far fix and does not reject it', () => {
  const indoor = evaluateLocation({
    doctorLat: 30, doctorLng: 31, studentLat: 30.002, studentLng: 31,
    studentAccuracy: 15.9, doctorAccuracy: 120, radiusM: 60, accuracyCapM: 200,
    indoorMode: true,
  });
  assert.equal(indoor.ok, true);
  assert.equal(indoor.indoor, true);
  assert.equal(indoor.code, null);
  assert.ok(indoor.distanceM > 200, indoor.distanceM);

  const missing = evaluateLocation({
    doctorLat: 30, doctorLng: 31, studentLat: null, studentLng: null,
    studentAccuracy: null, radiusM: 60, accuracyCapM: 200, indoorMode: true,
  });
  assert.equal(missing.ok, true);
  assert.equal(missing.distanceM, null);
});

test('a live beacon with a strong RSSI is accepted, and a weak one is not', () => {
  assert.equal(DEFAULT_BLE_RSSI_MIN, -80);
  assert.equal(clampSetting('attendance_ble_rssi_min', -80), -80);
  assert.equal(clampSetting('attendance_ble_rssi_min', -20), -40);
  const now = 1_000_000;
  const stored = [{ token: 'ab13cd4e', expiresAtMs: now + 60_000 }];
  const strong = evaluateBeacon({
    presentedToken: 'AB13CD4E', stored, rssi: -70, rssiMin: -80, nowMs: now,
  });
  assert.equal(strong.ok, true);
  assert.equal(strong.rssi, -70);
  const weak = evaluateBeacon({
    presentedToken: 'ab13cd4e', stored, rssi: -90, rssiMin: -80, nowMs: now,
  });
  assert.equal(weak.ok, false);
  assert.equal(weak.code, 'BEACON_WEAK');
  assert.equal(weak.rssi, -90);
  const wrong = evaluateBeacon({
    presentedToken: 'ffffffff', stored, rssi: -50, rssiMin: -80, nowMs: now,
  });
  assert.equal(wrong.code, 'BEACON_INVALID');
  const expired = evaluateBeacon({
    presentedToken: 'ab13cd4e', stored, rssi: -50, rssiMin: -80, nowMs: now + 60_000,
  });
  assert.equal(expired.code, 'BEACON_EXPIRED');
});

test('a scan without coordinates is rejected when the session has a fence', () => {
  const missing = evaluateLocation({
    doctorLat: 30, doctorLng: 31, studentLat: null, studentLng: null,
    studentAccuracy: 5, radiusM: 20, accuracyCapM: 40,
  });
  assert.equal(missing.code, 'LOCATION_REQUIRED');
});

test('a device can record one student per session', () => {
  assert.deepEqual(deviceDecision({ existingStudentId: null, studentId: 4 }), { ok: true, code: null });
  assert.equal(deviceDecision({ existingStudentId: 4, studentId: 4 }).code, 'ALREADY_RECORDED');
  assert.equal(deviceDecision({ existingStudentId: 4, studentId: 9 }).code, 'DEVICE_ALREADY_USED');
  assert.equal(deviceDecision({ existingStudentId: 9, studentId: 4 }).ok, false);
});

test('absence warning stays above the limit, and approaching starts at 80 percent of it', () => {
  const none = absenceStanding({ attended: 0, totalSessions: 0, limitPct: 25 });
  assert.equal(none.warning, false);
  assert.equal(none.approaching, false);

  const half = absenceStanding({ attended: 1, totalSessions: 2, limitPct: 25 });
  assert.equal(half.absent_pct, 50);
  assert.equal(half.warning, true);

  const exact = absenceStanding({ attended: 3, totalSessions: 4, limitPct: 25 });
  assert.equal(exact.absent_pct, 25);
  assert.equal(exact.warning, false);
  assert.equal(exact.approaching, true);
});

test('a face photo must be a reasonably sized JPEG', () => {
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xdb]), Buffer.alloc(40, 1)]);
  const ok = decodePhoto(jpeg.toString('base64'));
  assert.equal(ok.ok, true);
  assert.equal(ok.mime, 'image/jpeg');
  assert.equal(decodePhoto('').code, 'PHOTO_REQUIRED');
  assert.equal(decodePhoto(Buffer.from('hello world hello world hello world').toString('base64')).code, 'PHOTO_REQUIRED');
  const huge = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(900001, 2)]);
  assert.equal(decodePhoto(huge.toString('base64')).code, 'PHOTO_TOO_LARGE');
});
