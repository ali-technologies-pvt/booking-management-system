-- Team members with no working hours could never be booked, so the booking page showed every
-- day as fully booked. Give them the same default new members now get: Mon to Sat, 9:00 to 18:00.
INSERT INTO staff_hours (id, tenant_id, staff_id, weekday, start_min, end_min)
WITH RECURSIVE days(weekday) AS (SELECT 1 UNION ALL SELECT weekday + 1 FROM days WHERE weekday < 6)
SELECT upper(hex(randomblob(13))), s.tenant_id, s.id, days.weekday, 540, 1080
FROM staff s CROSS JOIN days
WHERE NOT EXISTS (SELECT 1 FROM staff_hours h WHERE h.staff_id = s.id);
