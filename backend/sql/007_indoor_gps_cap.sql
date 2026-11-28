-- Indoor phones commonly report 100–150 m of accuracy. Raise the shipped
-- defaults (40, then 120) to 150. A value an admin already chose is left alone.
-- Safe to run again: after the first update the WHERE clause matches nothing.

UPDATE app_settings
SET setting_value = '150'
WHERE setting_key = 'attendance_accuracy_cap_m' AND setting_value IN ('40', '120');
