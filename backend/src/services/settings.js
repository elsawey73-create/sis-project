const db = require('../config/db');

const DEFAULTS = {
  attendance_radius_m: 60,
  attendance_accuracy_cap_m: 200,
  attendance_indoor_default: 0,
  attendance_ble_rssi_min: -80,
  absence_limit_pct: 25,
};

const KEYS = Object.keys(DEFAULTS);

function clampSetting(key, value) {
  const n = Number(value);
  if (!KEYS.includes(key) || !Number.isFinite(n)) return null;
  if (key === 'attendance_radius_m') return Math.round(Math.min(500, Math.max(5, n)));
  if (key === 'attendance_accuracy_cap_m') return Math.round(Math.min(500, Math.max(20, n)));
  if (key === 'attendance_indoor_default') return n >= 0.5 ? 1 : 0;
  if (key === 'attendance_ble_rssi_min') return Math.round(Math.min(-40, Math.max(-100, n)));
  return Math.round(Math.min(100, Math.max(1, n)));
}

function envNumber(name, key) {
  const raw = process.env[name];
  if (raw == null || String(raw).trim() === '') return null;
  return clampSetting(key, raw);
}

async function getNumber(key) {
  const fallback = DEFAULTS[key];
  const [[row]] = await db.query('SELECT setting_value FROM app_settings WHERE setting_key = ?', [key]);
  const n = Number(row ? row.setting_value : fallback);
  return Number.isFinite(n) ? n : fallback;
}

async function attendanceLimits() {
  const radiusEnv = envNumber('ATTENDANCE_RADIUS_M', 'attendance_radius_m');
  const capEnv = envNumber('ATTENDANCE_ACCURACY_CAP_M', 'attendance_accuracy_cap_m');
  const indoorEnv = envNumber('ATTENDANCE_INDOOR_MODE', 'attendance_indoor_default');
  const rssiEnv = envNumber('ATTENDANCE_BLE_RSSI_MIN', 'attendance_ble_rssi_min');
  return {
    radiusM: radiusEnv == null ? await getNumber('attendance_radius_m') : radiusEnv,
    accuracyCapM: capEnv == null ? await getNumber('attendance_accuracy_cap_m') : capEnv,
    indoorDefault: (indoorEnv == null ? await getNumber('attendance_indoor_default') : indoorEnv) >= 1,
    bleRssiMin: rssiEnv == null ? await getNumber('attendance_ble_rssi_min') : rssiEnv,
    absenceLimitPct: await getNumber('absence_limit_pct'),
  };
}

async function listSettings() {
  const out = {};
  for (const key of KEYS) out[key] = await getNumber(key);
  return out;
}

async function setSetting(key, value, userId) {
  const stored = clampSetting(key, value);
  if (stored == null) return null;
  await db.query(
    `INSERT INTO app_settings (setting_key, setting_value, updated_by) VALUES (?,?,?)
     ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_by = VALUES(updated_by)`,
    [key, String(stored), userId || null]
  );
  return stored;
}

module.exports = { DEFAULTS, KEYS, clampSetting, getNumber, attendanceLimits, listSettings, setSetting };
