-- Run once on existing installations after the attendance, classroom, exam, and club upgrades.
ALTER TABLE notifications
  ADD COLUMN IF NOT EXISTS event_key VARCHAR(190) NULL;

CREATE UNIQUE INDEX uq_notifications_event
  ON notifications (college_id, recipient_user_id, event_key);

CREATE TABLE IF NOT EXISTS student_staff_messages (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  college_id BIGINT UNSIGNED NOT NULL,
  student_id BIGINT UNSIGNED NOT NULL,
  staff_id BIGINT UNSIGNED NOT NULL,
  sender_user_id BIGINT UNSIGNED NOT NULL,
  recipient_user_id BIGINT UNSIGNED NOT NULL,
  body VARCHAR(3000) NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY ix_student_staff_messages_thread (college_id, student_id, staff_id, created_at),
  KEY ix_student_staff_messages_recipient (college_id, recipient_user_id, is_read, created_at),
  CONSTRAINT fk_student_staff_messages_college FOREIGN KEY (college_id) REFERENCES colleges(id) ON DELETE CASCADE,
  CONSTRAINT fk_student_staff_messages_student FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
  CONSTRAINT fk_student_staff_messages_staff FOREIGN KEY (staff_id) REFERENCES staff(id) ON DELETE CASCADE,
  CONSTRAINT fk_student_staff_messages_sender FOREIGN KEY (sender_user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_student_staff_messages_recipient FOREIGN KEY (recipient_user_id) REFERENCES users(id) ON DELETE CASCADE
);

INSERT IGNORE INTO modules (name, slug, sort_order) VALUES
  ('Student Portal', 'student-portal', 140),
  ('Staff Portal', 'staff-portal', 150);

INSERT IGNORE INTO pages (module_id, name, slug, path, sort_order)
SELECT m.id, seed.name, seed.slug, CONCAT('/', seed.slug), seed.sort_order
FROM modules m
JOIN (
  SELECT 'student-portal' AS module_slug, 'Notifications' AS name, 'student-notifications' AS slug, 90 AS sort_order
  UNION ALL SELECT 'student-portal', 'Staff Messages', 'teacher-message', 100
  UNION ALL SELECT 'staff-portal', 'Notifications', 'staff-notifications', 110
  UNION ALL SELECT 'staff-portal', 'Student Messages', 'student-message', 120
) seed ON seed.module_slug = m.slug;

UPDATE pages SET name = 'Staff Messages' WHERE slug = 'teacher-message';
UPDATE pages SET name = 'Student Messages' WHERE slug = 'student-message';

INSERT IGNORE INTO roles_pages (role_id, page_id)
SELECT DISTINCT rp.role_id, added_page.id
FROM roles_pages rp
JOIN pages existing_page ON existing_page.id = rp.page_id
JOIN pages added_page ON added_page.slug = 'student-notifications'
WHERE existing_page.slug IN ('student-my-attendance', 'student-my-assignments', 'student-my-marksheet',
                             'student-my-exam-timetable', 'teacher-message');

INSERT IGNORE INTO roles_pages (role_id, page_id)
SELECT DISTINCT rp.role_id, added_page.id
FROM roles_pages rp
JOIN pages existing_page ON existing_page.id = rp.page_id
JOIN pages added_page ON added_page.slug = 'teacher-message'
WHERE existing_page.slug IN ('student-my-attendance', 'student-my-assignments', 'student-my-marksheet',
                             'student-my-exam-timetable');

INSERT IGNORE INTO roles_pages (role_id, page_id)
SELECT DISTINCT rp.role_id, added_page.id
FROM roles_pages rp
JOIN pages existing_page ON existing_page.id = rp.page_id
JOIN pages added_page ON added_page.slug = 'staff-notifications'
WHERE existing_page.slug IN ('staff-my-attendance', 'staff-my-exam-timetable',
                             'staff-student-attendance', 'staff-my-club-activities');

INSERT IGNORE INTO roles_pages (role_id, page_id)
SELECT DISTINCT rp.role_id, added_page.id
FROM roles_pages rp
JOIN pages existing_page ON existing_page.id = rp.page_id
JOIN pages added_page ON added_page.slug = 'student-message'
WHERE existing_page.slug IN ('staff-my-attendance', 'staff-my-exam-timetable',
                             'staff-student-attendance', 'staff-my-club-activities');
