-- One-time migration for existing CollegeERP installations.
-- Back up the database, run schema.sql first, then run this file once.
USE collegeerp;

ALTER TABLE roles
  ADD COLUMN landing_page_id BIGINT UNSIGNED NULL,
  ADD CONSTRAINT fk_roles_landing_page FOREIGN KEY (landing_page_id) REFERENCES pages(id)
    ON DELETE SET NULL ON UPDATE CASCADE;

INSERT IGNORE INTO roles_pages (role_id, page_id)
SELECT r.id, p.id
FROM roles r
JOIN college_modules cm ON cm.college_id = r.college_id
JOIN modules m ON m.id = cm.module_id
JOIN pages p ON p.module_id = m.id
WHERE r.college_id IS NOT NULL
  AND r.name = 'Administration'
  AND p.slug IN (
    'staff-subject-allocation', 'staff-sem-allocation',
    'student-attendance-report', 'staff-attendance-report',
    'grading-systems', 'exams-list', 'exam-schedule', 'mark-entry', 'mark-sheet',
    'student-my-exam-timetable', 'student-my-marksheet'
  );
