ALTER TABLE academic_years
  ADD COLUMN IF NOT EXISTS is_current BOOLEAN NOT NULL DEFAULT FALSE;

UPDATE academic_years a
JOIN (
  SELECT college_id, MAX(id) AS current_id
  FROM academic_years
  WHERE college_id IS NOT NULL AND is_active = TRUE
  GROUP BY college_id
) current_year ON current_year.current_id = a.id
SET a.is_current = TRUE;

CREATE TABLE IF NOT EXISTS notifications (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  college_id BIGINT UNSIGNED NOT NULL,
  recipient_user_id BIGINT UNSIGNED NOT NULL,
  notification_type VARCHAR(40) NOT NULL,
  title VARCHAR(160) NOT NULL,
  message VARCHAR(1000) NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY ix_notifications_recipient (college_id, recipient_user_id, is_read, created_at),
  CONSTRAINT fk_notifications_college FOREIGN KEY (college_id) REFERENCES colleges(id) ON DELETE CASCADE,
  CONSTRAINT fk_notifications_user FOREIGN KEY (recipient_user_id) REFERENCES users(id) ON DELETE CASCADE
);

UPDATE pages
SET module_id = (SELECT id FROM modules WHERE slug = 'app-settings'),
    name = 'Semester Subject Allocation',
    sort_order = 130
WHERE slug = 'semester-subject-allocation';

INSERT IGNORE INTO roles_pages (role_id, page_id)
SELECT r.id, p.id
FROM roles r
JOIN pages p ON p.slug = 'semester-subject-allocation'
WHERE r.name = 'Administration' AND r.college_id IS NOT NULL;
