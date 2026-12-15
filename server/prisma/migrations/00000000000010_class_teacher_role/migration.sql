-- The Class Teacher built in role for schools that already exist. New schools get it on registration.
-- A school that already has its own role with this name keeps it and is skipped.
INSERT INTO roles (id, school_id, key, name, description, is_system, updated_at)
SELECT gen_random_uuid(), s.id, 'class_teacher', 'Class Teacher', 'Give with Teacher. May admit students into their own class', true, now()
FROM schools s
ON CONFLICT DO NOTHING;

-- Teachers who are class teachers this year keep the ability to enrol.
INSERT INTO user_roles (school_id, user_id, role_id)
SELECT DISTINCT t.school_id, t.user_id, r.id
FROM teachers t
JOIN teacher_assignments a ON a.school_id = t.school_id AND a.teacher_id = t.id AND a.is_class_teacher
JOIN academic_years y ON y.school_id = a.school_id AND y.id = a.academic_year_id AND y.is_current
JOIN roles r ON r.school_id = t.school_id AND r.key = 'class_teacher'
WHERE t.user_id IS NOT NULL AND t.status <> 'LEFT'
ON CONFLICT DO NOTHING;
