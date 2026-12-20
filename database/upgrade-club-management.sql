-- Club Management schema and portal permissions. Run once after the core schema migrations.

CREATE TABLE IF NOT EXISTS clubs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  college_id BIGINT UNSIGNED NOT NULL,
  name VARCHAR(160) NOT NULL,
  code VARCHAR(40) NOT NULL,
  description TEXT NULL,
  category VARCHAR(100) NOT NULL DEFAULT '',
  logo_data_url MEDIUMTEXT NULL,
  established_on DATE NULL,
  status ENUM('Active', 'Inactive') NOT NULL DEFAULT 'Active',
  created_by BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_clubs_college_code (college_id, code),
  KEY ix_clubs_college_status (college_id, status, name),
  KEY ix_clubs_creator (created_by),
  CONSTRAINT fk_clubs_college FOREIGN KEY (college_id) REFERENCES colleges(id) ON DELETE CASCADE,
  CONSTRAINT fk_clubs_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS club_staff_coordinators (
  college_id BIGINT UNSIGNED NOT NULL,
  club_id BIGINT UNSIGNED NOT NULL,
  staff_id BIGINT UNSIGNED NOT NULL,
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (club_id, staff_id),
  KEY ix_club_staff_coordinators_college (college_id, staff_id),
  KEY ix_club_staff_coordinators_staff (staff_id),
  CONSTRAINT fk_club_staff_coordinators_college FOREIGN KEY (college_id) REFERENCES colleges(id) ON DELETE CASCADE,
  CONSTRAINT fk_club_staff_coordinators_club FOREIGN KEY (club_id) REFERENCES clubs(id) ON DELETE CASCADE,
  CONSTRAINT fk_club_staff_coordinators_staff FOREIGN KEY (staff_id) REFERENCES staff(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS club_memberships (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  college_id BIGINT UNSIGNED NOT NULL,
  club_id BIGINT UNSIGNED NOT NULL,
  student_id BIGINT UNSIGNED NOT NULL,
  status ENUM('Requested', 'Approved', 'Rejected', 'Inactive') NOT NULL DEFAULT 'Requested',
  is_student_coordinator BOOLEAN NOT NULL DEFAULT FALSE,
  requested_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reviewed_by BIGINT UNSIGNED NULL,
  reviewed_at TIMESTAMP NULL,
  UNIQUE KEY uq_club_membership_student (college_id, club_id, student_id),
  KEY ix_club_memberships_status (college_id, club_id, status),
  KEY ix_club_memberships_student (student_id),
  KEY ix_club_memberships_reviewer (reviewed_by),
  CONSTRAINT fk_club_memberships_college FOREIGN KEY (college_id) REFERENCES colleges(id) ON DELETE CASCADE,
  CONSTRAINT fk_club_memberships_club FOREIGN KEY (club_id) REFERENCES clubs(id) ON DELETE CASCADE,
  CONSTRAINT fk_club_memberships_student FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
  CONSTRAINT fk_club_memberships_reviewer FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS club_activities (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  college_id BIGINT UNSIGNED NOT NULL,
  club_id BIGINT UNSIGNED NOT NULL,
  name VARCHAR(180) NOT NULL,
  activity_type VARCHAR(80) NOT NULL DEFAULT '',
  description TEXT NULL,
  venue VARCHAR(180) NOT NULL DEFAULT '',
  activity_date DATE NOT NULL,
  start_time TIME NULL,
  end_time TIME NULL,
  participation_limit SMALLINT UNSIGNED NULL,
  staff_coordinator_id BIGINT UNSIGNED NULL,
  student_coordinator_id BIGINT UNSIGNED NULL,
  status ENUM('Draft', 'Published', 'Ongoing', 'Completed', 'Cancelled') NOT NULL DEFAULT 'Draft',
  created_by BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY ix_club_activities_scope (college_id, club_id, status, activity_date),
  KEY ix_club_activities_staff (staff_coordinator_id),
  KEY ix_club_activities_student (student_coordinator_id),
  KEY ix_club_activities_creator (created_by),
  CONSTRAINT fk_club_activities_college FOREIGN KEY (college_id) REFERENCES colleges(id) ON DELETE CASCADE,
  CONSTRAINT fk_club_activities_club FOREIGN KEY (club_id) REFERENCES clubs(id) ON DELETE CASCADE,
  CONSTRAINT fk_club_activities_staff FOREIGN KEY (staff_coordinator_id) REFERENCES staff(id) ON DELETE SET NULL,
  CONSTRAINT fk_club_activities_student FOREIGN KEY (student_coordinator_id) REFERENCES students(id) ON DELETE SET NULL,
  CONSTRAINT fk_club_activities_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS club_activity_registrations (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  college_id BIGINT UNSIGNED NOT NULL,
  activity_id BIGINT UNSIGNED NOT NULL,
  student_id BIGINT UNSIGNED NOT NULL,
  status ENUM('Requested', 'Approved', 'Rejected') NOT NULL DEFAULT 'Requested',
  registered_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reviewed_by BIGINT UNSIGNED NULL,
  reviewed_at TIMESTAMP NULL,
  UNIQUE KEY uq_club_activity_registration (college_id, activity_id, student_id),
  KEY ix_club_activity_registrations_status (college_id, activity_id, status),
  KEY ix_club_activity_registrations_activity (activity_id),
  KEY ix_club_activity_registrations_student (student_id),
  KEY ix_club_activity_registrations_reviewer (reviewed_by),
  CONSTRAINT fk_club_activity_registrations_college FOREIGN KEY (college_id) REFERENCES colleges(id) ON DELETE CASCADE,
  CONSTRAINT fk_club_activity_registrations_activity FOREIGN KEY (activity_id) REFERENCES club_activities(id) ON DELETE CASCADE,
  CONSTRAINT fk_club_activity_registrations_student FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
  CONSTRAINT fk_club_activity_registrations_reviewer FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS club_sessions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  college_id BIGINT UNSIGNED NOT NULL,
  club_id BIGINT UNSIGNED NOT NULL,
  activity_id BIGINT UNSIGNED NULL,
  name VARCHAR(180) NOT NULL,
  session_date DATE NOT NULL,
  start_time TIME NULL,
  end_time TIME NULL,
  created_by BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_club_session_name_date (college_id, club_id, session_date, name),
  KEY ix_club_sessions_activity (college_id, activity_id, session_date),
  KEY ix_club_sessions_club (club_id),
  KEY ix_club_sessions_activity_id (activity_id),
  KEY ix_club_sessions_creator (created_by),
  CONSTRAINT fk_club_sessions_college FOREIGN KEY (college_id) REFERENCES colleges(id) ON DELETE CASCADE,
  CONSTRAINT fk_club_sessions_club FOREIGN KEY (club_id) REFERENCES clubs(id) ON DELETE CASCADE,
  CONSTRAINT fk_club_sessions_activity FOREIGN KEY (activity_id) REFERENCES club_activities(id) ON DELETE SET NULL,
  CONSTRAINT fk_club_sessions_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS club_attendance (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  college_id BIGINT UNSIGNED NOT NULL,
  session_id BIGINT UNSIGNED NOT NULL,
  student_id BIGINT UNSIGNED NOT NULL,
  status ENUM('Present', 'Absent', 'On Duty', 'Permission') NOT NULL,
  marked_by BIGINT UNSIGNED NULL,
  marked_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_club_attendance_student_session (session_id, student_id),
  KEY ix_club_attendance_report (college_id, student_id, status),
  KEY ix_club_attendance_student (student_id),
  KEY ix_club_attendance_marker (marked_by),
  CONSTRAINT fk_club_attendance_college FOREIGN KEY (college_id) REFERENCES colleges(id) ON DELETE CASCADE,
  CONSTRAINT fk_club_attendance_session FOREIGN KEY (session_id) REFERENCES club_sessions(id) ON DELETE CASCADE,
  CONSTRAINT fk_club_attendance_student FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
  CONSTRAINT fk_club_attendance_marker FOREIGN KEY (marked_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS club_achievements (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  college_id BIGINT UNSIGNED NOT NULL,
  club_id BIGINT UNSIGNED NOT NULL,
  activity_id BIGINT UNSIGNED NULL,
  title VARCHAR(180) NOT NULL,
  description TEXT NULL,
  category ENUM('First Prize', 'Second Prize', 'Third Prize', 'Participation', 'Special Recognition', 'Other') NOT NULL,
  competition_name VARCHAR(180) NOT NULL DEFAULT '',
  achievement_date DATE NOT NULL,
  awarding_organization VARCHAR(180) NOT NULL DEFAULT '',
  achievement_level ENUM('Individual', 'Team') NOT NULL DEFAULT 'Team',
  status ENUM('Draft', 'Pending', 'Published', 'Rejected') NOT NULL DEFAULT 'Pending',
  created_by BIGINT UNSIGNED NULL,
  verified_by BIGINT UNSIGNED NULL,
  verified_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY ix_club_achievements_scope (college_id, club_id, status, achievement_date),
  KEY ix_club_achievements_activity (activity_id),
  KEY ix_club_achievements_creator (created_by),
  KEY ix_club_achievements_verifier (verified_by),
  CONSTRAINT fk_club_achievements_college FOREIGN KEY (college_id) REFERENCES colleges(id) ON DELETE CASCADE,
  CONSTRAINT fk_club_achievements_club FOREIGN KEY (club_id) REFERENCES clubs(id) ON DELETE CASCADE,
  CONSTRAINT fk_club_achievements_activity FOREIGN KEY (activity_id) REFERENCES club_activities(id) ON DELETE SET NULL,
  CONSTRAINT fk_club_achievements_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_club_achievements_verifier FOREIGN KEY (verified_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS club_achievement_students (
  college_id BIGINT UNSIGNED NOT NULL,
  achievement_id BIGINT UNSIGNED NOT NULL,
  student_id BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (achievement_id, student_id),
  KEY ix_club_achievement_students_student (college_id, student_id),
  KEY ix_club_achievement_students_student_id (student_id),
  CONSTRAINT fk_club_achievement_students_college FOREIGN KEY (college_id) REFERENCES colleges(id) ON DELETE CASCADE,
  CONSTRAINT fk_club_achievement_students_achievement FOREIGN KEY (achievement_id) REFERENCES club_achievements(id) ON DELETE CASCADE,
  CONSTRAINT fk_club_achievement_students_student FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS club_activity_attachments (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  college_id BIGINT UNSIGNED NOT NULL,
  activity_id BIGINT UNSIGNED NOT NULL,
  file_name VARCHAR(255) NOT NULL,
  data_url LONGTEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY ix_club_activity_attachments (college_id, activity_id),
  KEY ix_club_activity_attachments_activity_id (activity_id),
  CONSTRAINT fk_club_activity_attachments_college FOREIGN KEY (college_id) REFERENCES colleges(id) ON DELETE CASCADE,
  CONSTRAINT fk_club_activity_attachments_activity FOREIGN KEY (activity_id) REFERENCES club_activities(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS club_achievement_attachments (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  college_id BIGINT UNSIGNED NOT NULL,
  achievement_id BIGINT UNSIGNED NOT NULL,
  file_name VARCHAR(255) NOT NULL,
  data_url LONGTEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY ix_club_achievement_attachments (college_id, achievement_id),
  KEY ix_club_achievement_attachments_achievement_id (achievement_id),
  CONSTRAINT fk_club_achievement_attachments_college FOREIGN KEY (college_id) REFERENCES colleges(id) ON DELETE CASCADE,
  CONSTRAINT fk_club_achievement_attachments_achievement FOREIGN KEY (achievement_id) REFERENCES club_achievements(id) ON DELETE CASCADE
);


INSERT IGNORE INTO modules (name, slug, sort_order) VALUES
  ('Club', 'club', 80),
  ('Student Portal', 'student-portal', 140),
  ('Staff Portal', 'staff-portal', 150);

INSERT IGNORE INTO pages (module_id, name, slug, path, sort_order)
SELECT m.id, seed.name, seed.slug, CONCAT('/', seed.slug), seed.sort_order
FROM modules m
JOIN (
  SELECT 'club' AS module_slug, 'Clubs' AS name, 'clubs' AS slug, 10 AS sort_order
  UNION ALL SELECT 'club', 'Club Attendance', 'club-attendance', 20
  UNION ALL SELECT 'club', 'Club Activity', 'club-activity', 30
  UNION ALL SELECT 'club', 'Club Achievements', 'club-achievements', 40
  UNION ALL SELECT 'student-portal', 'My Clubs', 'student-my-clubs', 70
  UNION ALL SELECT 'student-portal', 'My Club Activities', 'student-my-club-activities', 85
  UNION ALL SELECT 'student-portal', 'My Club Achievements', 'student-my-club-achievements', 86
  UNION ALL SELECT 'staff-portal', 'My Clubs', 'staff-my-clubs', 90
  UNION ALL SELECT 'staff-portal', 'My Club Activities', 'staff-my-club-activities', 100
  UNION ALL SELECT 'staff-portal', 'Club Attendance', 'staff-club-attendance', 105
  UNION ALL SELECT 'staff-portal', 'Club Achievements', 'staff-club-achievements', 108
) seed ON seed.module_slug = m.slug;

INSERT IGNORE INTO roles_pages (role_id, page_id)
SELECT r.id, p.id
FROM roles r
JOIN college_modules cm ON cm.college_id = r.college_id
JOIN modules m ON m.id = cm.module_id AND m.slug = 'club'
JOIN pages p ON p.module_id = m.id
WHERE r.college_id IS NOT NULL AND r.name = 'Administration';

INSERT IGNORE INTO roles_pages (role_id, page_id)
SELECT DISTINCT rp.role_id, added.id
FROM roles_pages rp
JOIN pages existing ON existing.id = rp.page_id
JOIN pages added ON added.slug IN ('staff-my-club-activities', 'staff-club-attendance', 'staff-club-achievements')
WHERE existing.slug = 'staff-my-clubs';

INSERT IGNORE INTO roles_pages (role_id, page_id)
SELECT DISTINCT rp.role_id, added.id
FROM roles_pages rp
JOIN pages existing ON existing.id = rp.page_id
JOIN pages added ON added.slug IN ('student-my-club-activities', 'student-my-club-achievements')
WHERE existing.slug = 'student-my-clubs';