-- A laptop location is often 100 m off, and the old 20 m fence did not include
-- the doctor's accuracy. Raise the shipped defaults: radius 20 -> 60, accuracy
-- cap 40/120/150 -> 200. A value an admin already chose is left alone.
-- Safe to run again: after the first update the WHERE clauses match nothing.

UPDATE app_settings
SET setting_value = '60'
WHERE setting_key = 'attendance_radius_m' AND setting_value = '20';

UPDATE app_settings
SET setting_value = '200'
WHERE setting_key = 'attendance_accuracy_cap_m' AND setting_value IN ('40', '120', '150');

INSERT INTO app_settings (setting_key, setting_value)
SELECT 'attendance_indoor_default', '0' FROM DUAL
WHERE NOT EXISTS (
  SELECT 1 FROM app_settings WHERE setting_key = 'attendance_indoor_default'
);
