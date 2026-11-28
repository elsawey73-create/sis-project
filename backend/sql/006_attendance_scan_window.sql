-- Indoor phones often report 50–120 m of GPS accuracy. The first release stored 40,
-- which rejected those scans. Raise only the untouched default.
-- Safe to run again: the WHERE clause matches nothing after the first update.

UPDATE app_settings
SET setting_value = '120'
WHERE setting_key = 'attendance_accuracy_cap_m' AND setting_value = '40';
