-- Bluetooth attendance. The minimum RSSI is negative dBm; -80 accepts a
-- typical phone a few metres away. A value an admin already chose is left alone.

INSERT INTO app_settings (setting_key, setting_value)
SELECT 'attendance_ble_rssi_min', '-80' FROM DUAL
WHERE NOT EXISTS (
  SELECT 1 FROM app_settings WHERE setting_key = 'attendance_ble_rssi_min'
);
