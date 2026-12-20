CREATE TABLE IF NOT EXISTS classroom_work_items (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  college_id BIGINT UNSIGNED NOT NULL,
  staff_id BIGINT UNSIGNED NOT NULL,
  academic_year_id BIGINT UNSIGNED NOT NULL,
  semester_id BIGINT UNSIGNED NOT NULL,
  subject_id BIGINT UNSIGNED NOT NULL,
  class_name VARCHAR(80) NOT NULL DEFAULT '',
  section VARCHAR(80) NOT NULL DEFAULT '',
  type ENUM('assignment', 'activity', 'note') NOT NULL,
  title VARCHAR(180) NOT NULL,
  description TEXT NOT NULL,
  start_date DATE NULL,
  due_date DATE NULL,
  attachment_name VARCHAR(255) NULL,
  attachment_data_url LONGTEXT NULL,
  is_published BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY ix_classroom_work_scope (college_id, type, academic_year_id, semester_id, subject_id, start_date),
  KEY ix_classroom_work_staff (college_id, staff_id, type, start_date),
  CONSTRAINT fk_classroom_work_college FOREIGN KEY (college_id) REFERENCES colleges(id) ON DELETE CASCADE,
  CONSTRAINT fk_classroom_work_staff FOREIGN KEY (staff_id) REFERENCES staff(id) ON DELETE CASCADE,
  CONSTRAINT fk_classroom_work_year FOREIGN KEY (academic_year_id) REFERENCES academic_years(id) ON DELETE CASCADE,
  CONSTRAINT fk_classroom_work_semester FOREIGN KEY (semester_id) REFERENCES semesters(id) ON DELETE CASCADE,
  CONSTRAINT fk_classroom_work_subject FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS classroom_work_submissions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  college_id BIGINT UNSIGNED NOT NULL,
  work_item_id BIGINT UNSIGNED NOT NULL,
  student_id BIGINT UNSIGNED NOT NULL,
  status ENUM('Submitted', 'Completed', 'Rejected') NOT NULL DEFAULT 'Submitted',
  submitted_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reviewed_by BIGINT UNSIGNED NULL,
  reviewed_at TIMESTAMP NULL,
  UNIQUE KEY uq_classroom_submission (college_id, work_item_id, student_id),
  KEY ix_classroom_submission_status (college_id, work_item_id, status),
  CONSTRAINT fk_classroom_submission_college FOREIGN KEY (college_id) REFERENCES colleges(id) ON DELETE CASCADE,
  CONSTRAINT fk_classroom_submission_work FOREIGN KEY (work_item_id) REFERENCES classroom_work_items(id) ON DELETE CASCADE,
  CONSTRAINT fk_classroom_submission_student FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
  CONSTRAINT fk_classroom_submission_reviewer FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL
);

INSERT IGNORE INTO modules (name, slug, sort_order) VALUES
  ('Student Portal', 'student-portal', 140),
  ('Staff Portal', 'staff-portal', 150),
  ('Activities', 'activities', 70);

INSERT IGNORE INTO pages (module_id, name, slug, path, sort_order)
SELECT m.id, seed.name, seed.slug, CONCAT('/', seed.slug), seed.sort_order
FROM modules m
JOIN (
  SELECT 'student-portal' AS module_slug, 'My Activities' AS name, 'student-my-activities' AS slug, 80 AS sort_order
  UNION ALL SELECT 'staff-portal', 'Assign Activities', 'assign-activities', 80
) seed ON seed.module_slug = m.slug;

INSERT IGNORE INTO roles_pages (role_id, page_id)
SELECT DISTINCT rp.role_id, new_page.id
FROM roles_pages rp
JOIN pages old_page ON old_page.id = rp.page_id
JOIN pages new_page ON new_page.slug = 'student-my-activities'
WHERE old_page.slug IN ('student-my-assignments', 'student-my-notes');

INSERT IGNORE INTO roles_pages (role_id, page_id)
SELECT DISTINCT rp.role_id, new_page.id
FROM roles_pages rp
JOIN pages old_page ON old_page.id = rp.page_id
JOIN pages new_page ON new_page.slug = 'assign-activities'
WHERE old_page.slug IN ('assign-assignments', 'assign-notes');

UPDATE pages SET name = 'Activities' WHERE slug = 'activity';
