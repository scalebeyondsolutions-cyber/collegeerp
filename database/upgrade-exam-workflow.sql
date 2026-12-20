-- Run after database/schema.sql for existing installations.
ALTER TABLE exams
  ADD COLUMN IF NOT EXISTS exam_type VARCHAR(80) NOT NULL DEFAULT 'General',
  ADD COLUMN IF NOT EXISTS start_date DATE NULL,
  ADD COLUMN IF NOT EXISTS end_date DATE NULL;

ALTER TABLE grades
  ADD COLUMN IF NOT EXISTS grade_point DECIMAL(4,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS description VARCHAR(255) NOT NULL DEFAULT '';

ALTER TABLE exam_schedule_sections
  ADD COLUMN IF NOT EXISTS marks_submitted BOOLEAN NOT NULL DEFAULT FALSE;

UPDATE exam_schedule_sections ess
JOIN exam_schedules sc ON sc.id = ess.schedule_id
JOIN exams e ON e.id = sc.exam_id
SET ess.marks_submitted = TRUE
WHERE EXISTS (
  SELECT 1
  FROM students s
  WHERE s.college_id = e.college_id
    AND s.academic_year_id = e.academic_year_id
    AND s.course_id = e.course_id
    AND s.degree_id = e.degree_id
    AND s.course_year_id = e.year_id
    AND s.semester_id = e.semester_id
    AND s.class_name = e.class_name
    AND s.section = ess.section
    AND s.status = 'Active'
)
AND NOT EXISTS (
  SELECT 1
  FROM students s
  WHERE s.college_id = e.college_id
    AND s.academic_year_id = e.academic_year_id
    AND s.course_id = e.course_id
    AND s.degree_id = e.degree_id
    AND s.course_year_id = e.year_id
    AND s.semester_id = e.semester_id
    AND s.class_name = e.class_name
    AND s.section = ess.section
    AND s.status = 'Active'
    AND NOT EXISTS (
      SELECT 1
      FROM exam_marks m
      WHERE m.schedule_id = sc.id
        AND m.student_id = s.id
    )
);
