-- One-time upgrade from the original CollegeERP schema.
-- Back up the database before running. Run this file once, then run schema.sql.
USE collegeerp;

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

ALTER TABLE pages MODIFY COLUMN module_id BIGINT UNSIGNED NULL;
ALTER TABLE roles DROP INDEX name;
ALTER TABLE roles ADD COLUMN college_id BIGINT UNSIGNED NULL AFTER id;
ALTER TABLE roles ADD UNIQUE KEY uq_roles_college_name (college_id, name);
ALTER TABLE roles ADD CONSTRAINT fk_roles_college FOREIGN KEY (college_id) REFERENCES colleges(id)
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE users ADD COLUMN organization_id BIGINT UNSIGNED NULL AFTER id;
ALTER TABLE users ADD COLUMN college_id BIGINT UNSIGNED NULL AFTER organization_id;
ALTER TABLE users ADD COLUMN username VARCHAR(120) NULL UNIQUE AFTER college_id;
ALTER TABLE users ADD COLUMN must_change_password BOOLEAN NOT NULL DEFAULT FALSE AFTER is_active;
ALTER TABLE users MODIFY COLUMN email VARCHAR(190) NULL;
ALTER TABLE users ADD CONSTRAINT fk_users_organization FOREIGN KEY (organization_id) REFERENCES organizations(id)
  ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE users ADD CONSTRAINT fk_users_college FOREIGN KEY (college_id) REFERENCES colleges(id)
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE courses DROP INDEX code;
ALTER TABLE courses ADD COLUMN college_id BIGINT UNSIGNED NULL AFTER id;
ALTER TABLE courses ADD UNIQUE KEY uq_courses_college_code (college_id, code);
ALTER TABLE courses ADD CONSTRAINT fk_courses_college FOREIGN KEY (college_id) REFERENCES colleges(id)
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE students DROP INDEX student_no;
ALTER TABLE students ADD COLUMN college_id BIGINT UNSIGNED NULL AFTER id;
ALTER TABLE students ADD COLUMN class_name VARCHAR(80) NOT NULL DEFAULT '' AFTER email;
ALTER TABLE students ADD COLUMN section VARCHAR(80) NOT NULL DEFAULT '' AFTER class_name;
ALTER TABLE students ADD UNIQUE KEY uq_students_college_student_no (college_id, student_no);
ALTER TABLE students ADD CONSTRAINT fk_students_college FOREIGN KEY (college_id) REFERENCES colleges(id)
  ON DELETE CASCADE ON UPDATE CASCADE;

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
