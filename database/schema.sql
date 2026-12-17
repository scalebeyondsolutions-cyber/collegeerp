CREATE DATABASE IF NOT EXISTS collegeerp;
USE collegeerp;

CREATE TABLE IF NOT EXISTS modules (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  slug VARCHAR(120) NOT NULL UNIQUE,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS pages (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  module_id BIGINT UNSIGNED NULL,
  name VARCHAR(100) NOT NULL,
  slug VARCHAR(120) NOT NULL UNIQUE,
  path VARCHAR(180) NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_pages_module FOREIGN KEY (module_id) REFERENCES modules(id)
    ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS organizations (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(40) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  organisation VARCHAR(180) NOT NULL DEFAULT '',
  address_line_1 VARCHAR(180) NOT NULL DEFAULT '',
  address_line_2 VARCHAR(180) NOT NULL DEFAULT '',
  location VARCHAR(120) NOT NULL DEFAULT '',
  country VARCHAR(100) NOT NULL DEFAULT '',
  state VARCHAR(100) NOT NULL DEFAULT '',
  district VARCHAR(100) NOT NULL DEFAULT '',
  pincode VARCHAR(20) NOT NULL DEFAULT '',
  mobile_no VARCHAR(30) NOT NULL DEFAULT '',
  email_id VARCHAR(190) NOT NULL DEFAULT '',
  contact_person VARCHAR(120) NOT NULL DEFAULT '',
  contact_no VARCHAR(30) NOT NULL DEFAULT '',
  gst VARCHAR(40) NOT NULL DEFAULT '',
  pan VARCHAR(20) NOT NULL DEFAULT '',
  msme VARCHAR(80) NOT NULL DEFAULT '',
  logo_data_url MEDIUMTEXT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS organization_modules (
  organization_id BIGINT UNSIGNED NOT NULL,
  module_id BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (organization_id, module_id),
  CONSTRAINT fk_organization_modules_organization FOREIGN KEY (organization_id) REFERENCES organizations(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_organization_modules_module FOREIGN KEY (module_id) REFERENCES modules(id)
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS colleges (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  organization_id BIGINT UNSIGNED NOT NULL,
  code VARCHAR(40) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  company VARCHAR(180) NOT NULL DEFAULT '',
  address_line_1 VARCHAR(180) NOT NULL DEFAULT '',
  address_line_2 VARCHAR(180) NOT NULL DEFAULT '',
  location VARCHAR(120) NOT NULL DEFAULT '',
  country VARCHAR(100) NOT NULL DEFAULT '',
  state VARCHAR(100) NOT NULL DEFAULT '',
  district VARCHAR(100) NOT NULL DEFAULT '',
  pincode VARCHAR(20) NOT NULL DEFAULT '',
  mobile_no VARCHAR(30) NOT NULL DEFAULT '',
  email_id VARCHAR(190) NOT NULL DEFAULT '',
  contact_person VARCHAR(120) NOT NULL DEFAULT '',
  contact_no VARCHAR(30) NOT NULL DEFAULT '',
  gst VARCHAR(40) NOT NULL DEFAULT '',
  pan VARCHAR(20) NOT NULL DEFAULT '',
  msme VARCHAR(80) NOT NULL DEFAULT '',
  license_valid_from DATE NULL,
  license_valid_to DATE NULL,
  logo_data_url MEDIUMTEXT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_colleges_organization FOREIGN KEY (organization_id) REFERENCES organizations(id)
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS college_modules (
  college_id BIGINT UNSIGNED NOT NULL,
  module_id BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (college_id, module_id),
  CONSTRAINT fk_college_modules_college FOREIGN KEY (college_id) REFERENCES colleges(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_college_modules_module FOREIGN KEY (module_id) REFERENCES modules(id)
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS roles (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  college_id BIGINT UNSIGNED NULL,
  name VARCHAR(80) NOT NULL,
  description VARCHAR(255) NOT NULL DEFAULT '',
  is_system_admin BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_roles_college_name (college_id, name),
  CONSTRAINT fk_roles_college FOREIGN KEY (college_id) REFERENCES colleges(id)
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS roles_pages (
  role_id BIGINT UNSIGNED NOT NULL,
  page_id BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (role_id, page_id),
  CONSTRAINT fk_roles_pages_role FOREIGN KEY (role_id) REFERENCES roles(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_roles_pages_page FOREIGN KEY (page_id) REFERENCES pages(id)
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS users (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  organization_id BIGINT UNSIGNED NULL,
  college_id BIGINT UNSIGNED NULL,
  username VARCHAR(120) NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(190) NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role_id BIGINT UNSIGNED NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_users_organization FOREIGN KEY (organization_id) REFERENCES organizations(id)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT fk_users_college FOREIGN KEY (college_id) REFERENCES colleges(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_users_role FOREIGN KEY (role_id) REFERENCES roles(id)
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS courses (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  college_id BIGINT UNSIGNED NULL,
  code VARCHAR(30) NOT NULL,
  name VARCHAR(120) NOT NULL,
  description VARCHAR(500) NOT NULL DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_courses_college_code (college_id, code),
  CONSTRAINT fk_courses_college FOREIGN KEY (college_id) REFERENCES colleges(id)
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS students (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  college_id BIGINT UNSIGNED NULL,
  student_no VARCHAR(40) NOT NULL,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(190) NOT NULL DEFAULT '',
  class_name VARCHAR(80) NOT NULL DEFAULT '',
  section VARCHAR(80) NOT NULL DEFAULT '',
  course_id BIGINT UNSIGNED NULL,
  status ENUM('Active', 'Inactive') NOT NULL DEFAULT 'Active',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_students_college_student_no (college_id, student_no),
  CONSTRAINT fk_students_college FOREIGN KEY (college_id) REFERENCES colleges(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_students_course FOREIGN KEY (course_id) REFERENCES courses(id)
    ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS period_timings (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  college_id BIGINT UNSIGNED NOT NULL,
  name VARCHAR(80) NOT NULL,
  from_time TIME NOT NULL,
  to_time TIME NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_periods_college_name (college_id, name),
  CONSTRAINT fk_periods_college FOREIGN KEY (college_id) REFERENCES colleges(id)
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS timetable_entries (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  college_id BIGINT UNSIGNED NOT NULL,
  academic_year VARCHAR(20) NOT NULL,
  class_name VARCHAR(80) NOT NULL,
  section VARCHAR(80) NOT NULL,
  day ENUM('Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday') NOT NULL,
  period_id BIGINT UNSIGNED NOT NULL,
  subject_name VARCHAR(120) NOT NULL DEFAULT '',
  teacher_name VARCHAR(120) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_timetable_class_slot (college_id, academic_year, class_name, section, day, period_id),
  KEY ix_timetable_teacher (college_id, teacher_name),
  CONSTRAINT fk_timetable_college FOREIGN KEY (college_id) REFERENCES colleges(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_timetable_period FOREIGN KEY (period_id) REFERENCES period_timings(id)
    ON DELETE RESTRICT ON UPDATE CASCADE
);

INSERT IGNORE INTO modules (name, slug, sort_order) VALUES
  ('Platform Setup', 'platform-setup', 0),
  ('System Settings', 'system-settings', 10),
  ('App Settings', 'app-settings', 20),
  ('Students', 'students', 30),
  ('Staff', 'staff', 40),
  ('Student Attendance', 'student-attendance', 50),
  ('Staff Attendance', 'staff-attendance', 60),
  ('Activities', 'activities', 70),
  ('Club', 'club', 80),
  ('Exams', 'exams', 90),
  ('Time Table', 'time-table', 100),
  ('Semester Management', 'semester-management', 110),
  ('Lab Records', 'lab-records', 120),
  ('Exam Cell', 'exam-cell', 130),
  ('Student Portal', 'student-portal', 140),
  ('Staff Portal', 'staff-portal', 150);

INSERT IGNORE INTO pages (module_id, name, slug, path, sort_order)
SELECT m.id, seed.name, seed.slug, CONCAT('/', seed.slug), seed.sort_order
FROM modules m
JOIN (
  SELECT 'platform-setup' AS module_slug, 'Organization' AS name, 'organization' AS slug, 10 AS sort_order
  UNION ALL SELECT 'platform-setup', 'College', 'college', 20
  UNION ALL SELECT 'platform-setup', 'Modules', 'modules', 30
  UNION ALL SELECT 'system-settings', 'Roles', 'roles', 10
  UNION ALL SELECT 'system-settings', 'Users', 'users', 20
  UNION ALL SELECT 'system-settings', 'Master Data', 'master-data', 30
  UNION ALL SELECT 'app-settings', 'Department', 'department', 10
  UNION ALL SELECT 'app-settings', 'Course', 'course', 20
  UNION ALL SELECT 'app-settings', 'Degree', 'degree', 30
  UNION ALL SELECT 'app-settings', 'Year', 'year', 40
  UNION ALL SELECT 'app-settings', 'Semester', 'semester', 50
  UNION ALL SELECT 'app-settings', 'Subjects', 'subjects', 60
  UNION ALL SELECT 'app-settings', 'Staff Subject Allocation', 'staff-subject-allocation', 70
  UNION ALL SELECT 'app-settings', 'Staff Sem Allocation', 'staff-sem-allocation', 80
  UNION ALL SELECT 'students', 'Add Student', 'add-student', 10
  UNION ALL SELECT 'students', 'Student', 'student', 20
  UNION ALL SELECT 'students', 'View Students', 'view-students', 30
  UNION ALL SELECT 'staff', 'Add Staff', 'add-staff', 10
  UNION ALL SELECT 'staff', 'Staffs', 'staffs', 20
  UNION ALL SELECT 'student-attendance', 'Attendance Entry', 'student-attendance-entry', 10
  UNION ALL SELECT 'student-attendance', 'Attendance View', 'student-attendance-view', 20
  UNION ALL SELECT 'student-attendance', 'Attendance Monthly View', 'student-attendance-monthly-view', 30
  UNION ALL SELECT 'staff-attendance', 'Attendance Entry', 'staff-attendance-entry', 10
  UNION ALL SELECT 'staff-attendance', 'Attendance View', 'staff-attendance-view', 20
  UNION ALL SELECT 'staff-attendance', 'Attendance Monthly View', 'staff-attendance-monthly-view', 30
  UNION ALL SELECT 'staff-attendance', 'Attendance to Biometric Record', 'staff-attendance-to-biometric-record', 40
  UNION ALL SELECT 'activities', 'Assignment', 'assignment', 10
  UNION ALL SELECT 'activities', 'Activity', 'activity', 20
  UNION ALL SELECT 'activities', 'Notes', 'notes', 30
  UNION ALL SELECT 'club', 'Clubs', 'clubs', 10
  UNION ALL SELECT 'club', 'Club Attendance', 'club-attendance', 20
  UNION ALL SELECT 'club', 'Club Activity', 'club-activity', 30
  UNION ALL SELECT 'club', 'Club Achievements', 'club-achievements', 40
  UNION ALL SELECT 'exams', 'Exams', 'exams-list', 10
  UNION ALL SELECT 'exams', 'Exam Schedule', 'exam-schedule', 20
  UNION ALL SELECT 'exams', 'Mark Entry', 'mark-entry', 30
  UNION ALL SELECT 'exams', 'Mark Sheet', 'mark-sheet', 40
  UNION ALL SELECT 'time-table', 'Period Timings', 'period-timings', 10
  UNION ALL SELECT 'time-table', 'Time Table', 'time-table-entry', 20
  UNION ALL SELECT 'time-table', 'View Time Table', 'view-time-table', 30
  UNION ALL SELECT 'time-table', 'Staff Time Table', 'staff-time-table', 40
  UNION ALL SELECT 'semester-management', 'Semester Subject Allocation', 'semester-subject-allocation', 10
  UNION ALL SELECT 'semester-management', 'Student Management', 'student-management', 20
  UNION ALL SELECT 'lab-records', 'Lab Content', 'lab-content', 10
  UNION ALL SELECT 'lab-records', 'Student Lab Allocation', 'student-lab-allocation', 20
  UNION ALL SELECT 'lab-records', 'Lab Printout', 'lab-printout', 30
  UNION ALL SELECT 'exam-cell', 'University Exams', 'university-exams', 10
  UNION ALL SELECT 'exam-cell', 'Rooms', 'exam-rooms', 20
  UNION ALL SELECT 'exam-cell', 'Room Allocation', 'room-allocation', 30
  UNION ALL SELECT 'exam-cell', 'Seating Print', 'seating-print', 40
  UNION ALL SELECT 'exam-cell', 'Internal and External Allocation', 'internal-external-allocation', 50
  UNION ALL SELECT 'exam-cell', 'Expense Calculation', 'expense-calculation', 60
  UNION ALL SELECT 'student-portal', 'My Attendance', 'student-my-attendance', 10
  UNION ALL SELECT 'student-portal', 'My Time Table', 'student-my-time-table', 20
  UNION ALL SELECT 'student-portal', 'My Marksheet', 'student-my-marksheet', 30
  UNION ALL SELECT 'student-portal', 'My Exam Timetable', 'student-my-exam-timetable', 40
  UNION ALL SELECT 'student-portal', 'My Assignments', 'student-my-assignments', 50
  UNION ALL SELECT 'student-portal', 'My Notes', 'student-my-notes', 60
  UNION ALL SELECT 'student-portal', 'My Clubs', 'student-my-clubs', 70
  UNION ALL SELECT 'student-portal', 'My Club Activities', 'student-my-club-activities', 80
  UNION ALL SELECT 'student-portal', 'Notifications', 'student-notifications', 90
  UNION ALL SELECT 'student-portal', 'Teacher Message', 'teacher-message', 100
  UNION ALL SELECT 'staff-portal', 'My Attendance', 'staff-my-attendance', 10
  UNION ALL SELECT 'staff-portal', 'My Time Table', 'staff-my-time-table', 20
  UNION ALL SELECT 'staff-portal', 'Assign Marks', 'assign-marks', 30
  UNION ALL SELECT 'staff-portal', 'Student Attendance', 'staff-student-attendance', 40
  UNION ALL SELECT 'staff-portal', 'My Exam Timetable', 'staff-my-exam-timetable', 50
  UNION ALL SELECT 'staff-portal', 'Assign Assignments', 'assign-assignments', 60
  UNION ALL SELECT 'staff-portal', 'Assign Notes', 'assign-notes', 70
  UNION ALL SELECT 'staff-portal', 'My Clubs', 'staff-my-clubs', 80
  UNION ALL SELECT 'staff-portal', 'My Club Activities', 'staff-my-club-activities', 90
  UNION ALL SELECT 'staff-portal', 'Notifications', 'staff-notifications', 100
  UNION ALL SELECT 'staff-portal', 'Student Message', 'student-message', 110
) seed ON seed.module_slug = m.slug;

UPDATE roles
SET name = 'Superadmin',
    description = 'Platform administrator for organizations, colleges, and modules.'
WHERE college_id IS NULL AND name = 'Administrator' AND is_system_admin = TRUE;

DELETE FROM roles_pages
WHERE role_id IN (
  SELECT id FROM roles WHERE college_id IS NULL AND is_system_admin = TRUE
);

INSERT INTO roles (college_id, name, description, is_system_admin)
SELECT NULL, 'Superadmin', 'Platform administrator for organizations, colleges, and modules.', TRUE
WHERE NOT EXISTS (
  SELECT 1 FROM roles WHERE college_id IS NULL AND name = 'Superadmin' AND is_system_admin = TRUE
);

INSERT IGNORE INTO roles_pages (role_id, page_id)
SELECT r.id, p.id
FROM roles r
JOIN pages p ON p.slug IN ('organization', 'college', 'modules')
WHERE r.is_system_admin = TRUE AND r.college_id IS NULL;
