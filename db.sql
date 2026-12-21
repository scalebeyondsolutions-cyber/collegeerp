-- Complete fresh-install schema. Keep synchronized with the other fresh-install schema file.
-- Existing installations must use the documented one-time upgrade scripts instead.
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
  landing_page_id BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_roles_college_name (college_id, name),
  CONSTRAINT fk_roles_college FOREIGN KEY (college_id) REFERENCES colleges(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_roles_landing_page FOREIGN KEY (landing_page_id) REFERENCES pages(id)
    ON DELETE SET NULL ON UPDATE CASCADE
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

CREATE TABLE IF NOT EXISTS departments (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  college_id BIGINT UNSIGNED NULL,
  name VARCHAR(120) NOT NULL,
  type ENUM('Academic', 'Non Academic') NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_departments_college_name (college_id, name),
  CONSTRAINT fk_departments_college FOREIGN KEY (college_id) REFERENCES colleges(id)
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS courses (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  college_id BIGINT UNSIGNED NULL,
  department_id BIGINT UNSIGNED NULL,
  code VARCHAR(30) NOT NULL,
  name VARCHAR(120) NOT NULL,
  description VARCHAR(500) NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_courses_college_code (college_id, code),
  CONSTRAINT fk_courses_department FOREIGN KEY (department_id) REFERENCES departments(id)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT fk_courses_college FOREIGN KEY (college_id) REFERENCES colleges(id)
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS degrees (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  college_id BIGINT UNSIGNED NULL,
  course_id BIGINT UNSIGNED NOT NULL,
  name VARCHAR(120) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_degrees_college_course_name (college_id, course_id, name),
  CONSTRAINT fk_degrees_course FOREIGN KEY (course_id) REFERENCES courses(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_degrees_college FOREIGN KEY (college_id) REFERENCES colleges(id)
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS course_years (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  college_id BIGINT UNSIGNED NULL,
  course_id BIGINT UNSIGNED NOT NULL,
  degree_id BIGINT UNSIGNED NOT NULL,
  name VARCHAR(80) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_course_years_college_degree_name (college_id, degree_id, name),
  CONSTRAINT fk_course_years_course FOREIGN KEY (course_id) REFERENCES courses(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_course_years_degree FOREIGN KEY (degree_id) REFERENCES degrees(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_course_years_college FOREIGN KEY (college_id) REFERENCES colleges(id)
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS semesters (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  college_id BIGINT UNSIGNED NULL,
  course_id BIGINT UNSIGNED NOT NULL,
  degree_id BIGINT UNSIGNED NOT NULL,
  year_id BIGINT UNSIGNED NOT NULL,
  name VARCHAR(80) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_semesters_college_year_name (college_id, year_id, name),
  CONSTRAINT fk_semesters_course FOREIGN KEY (course_id) REFERENCES courses(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_semesters_degree FOREIGN KEY (degree_id) REFERENCES degrees(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_semesters_year FOREIGN KEY (year_id) REFERENCES course_years(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_semesters_college FOREIGN KEY (college_id) REFERENCES colleges(id)
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS academic_years (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  college_id BIGINT UNSIGNED NULL,
  code VARCHAR(40) NOT NULL,
  name VARCHAR(120) NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  is_current BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_academic_years_college_code (college_id, code),
  CONSTRAINT fk_academic_years_college FOREIGN KEY (college_id) REFERENCES colleges(id)
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS academic_batches (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  college_id BIGINT UNSIGNED NULL,
  code VARCHAR(40) NOT NULL,
  name VARCHAR(120) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_academic_batches_college_code (college_id, code),
  CONSTRAINT fk_academic_batches_college FOREIGN KEY (college_id) REFERENCES colleges(id)
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS regulations (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  college_id BIGINT UNSIGNED NULL,
  code VARCHAR(40) NOT NULL,
  name VARCHAR(120) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_regulations_college_code (college_id, code),
  CONSTRAINT fk_regulations_college FOREIGN KEY (college_id) REFERENCES colleges(id)
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS holidays (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  college_id BIGINT UNSIGNED NULL,
  code VARCHAR(40) NOT NULL,
  name VARCHAR(120) NOT NULL,
  holiday_date DATE NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_holidays_college_code (college_id, code),
  CONSTRAINT fk_holidays_college FOREIGN KEY (college_id) REFERENCES colleges(id)
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS meta_data (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  college_id BIGINT UNSIGNED NOT NULL,
  name VARCHAR(120) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_meta_data_college_name (college_id, name),
  CONSTRAINT fk_meta_data_college FOREIGN KEY (college_id) REFERENCES colleges(id)
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS meta_data_values (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  meta_data_id BIGINT UNSIGNED NOT NULL,
  code VARCHAR(40) NOT NULL,
  name VARCHAR(120) NOT NULL,
  sequence_order INT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_meta_values_code (meta_data_id, code),
  UNIQUE KEY uq_meta_values_name (meta_data_id, name),
  CONSTRAINT fk_meta_values_meta_data FOREIGN KEY (meta_data_id) REFERENCES meta_data(id)
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS subjects (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  college_id BIGINT UNSIGNED NULL,
  code VARCHAR(40) NOT NULL,
  name VARCHAR(120) NOT NULL,
  subject_type_id BIGINT UNSIGNED NULL,
  regulation_id BIGINT UNSIGNED NULL,
  syllabus TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_subjects_college_code (college_id, code),
  CONSTRAINT fk_subjects_type FOREIGN KEY (subject_type_id) REFERENCES meta_data_values(id)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT fk_subjects_regulation FOREIGN KEY (regulation_id) REFERENCES regulations(id)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT fk_subjects_college FOREIGN KEY (college_id) REFERENCES colleges(id)
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS students (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  college_id BIGINT UNSIGNED NULL,
  student_no VARCHAR(40) NOT NULL,
  title_id BIGINT UNSIGNED NULL,
  first_name VARCHAR(120) NOT NULL DEFAULT '',
  last_name VARCHAR(120) NOT NULL DEFAULT '',
  roll_no VARCHAR(40) NOT NULL DEFAULT '',
  registration_no VARCHAR(60) NOT NULL DEFAULT '',
  name VARCHAR(120) NOT NULL,
  email VARCHAR(190) NOT NULL DEFAULT '',
  mobile_no VARCHAR(30) NOT NULL DEFAULT '',
  gender_id BIGINT UNSIGNED NULL,
  date_of_birth DATE NULL,
  admission_category_id BIGINT UNSIGNED NULL,
  nationality VARCHAR(100) NOT NULL DEFAULT '',
  aadhaar_no VARCHAR(30) NOT NULL DEFAULT '',
  religion_id BIGINT UNSIGNED NULL,
  community_id BIGINT UNSIGNED NULL,
  caste VARCHAR(100) NOT NULL DEFAULT '',
  student_type_id BIGINT UNSIGNED NULL,
  address TEXT NULL,
  country VARCHAR(100) NOT NULL DEFAULT '',
  state VARCHAR(100) NOT NULL DEFAULT '',
  district VARCHAR(100) NOT NULL DEFAULT '',
  city VARCHAR(100) NOT NULL DEFAULT '',
  blood_group_id BIGINT UNSIGNED NULL,
  father_name VARCHAR(120) NOT NULL DEFAULT '',
  father_mobile_no VARCHAR(30) NOT NULL DEFAULT '',
  father_email VARCHAR(190) NOT NULL DEFAULT '',
  father_education VARCHAR(120) NOT NULL DEFAULT '',
  father_profession VARCHAR(120) NOT NULL DEFAULT '',
  father_blood_group_id BIGINT UNSIGNED NULL,
  mother_name VARCHAR(120) NOT NULL DEFAULT '',
  mother_mobile_no VARCHAR(30) NOT NULL DEFAULT '',
  mother_email VARCHAR(190) NOT NULL DEFAULT '',
  mother_education VARCHAR(120) NOT NULL DEFAULT '',
  mother_profession VARCHAR(120) NOT NULL DEFAULT '',
  mother_blood_group_id BIGINT UNSIGNED NULL,
  guardian_name VARCHAR(120) NOT NULL DEFAULT '',
  guardian_mobile_no VARCHAR(30) NOT NULL DEFAULT '',
  guardian_email VARCHAR(190) NOT NULL DEFAULT '',
  admission_year_id BIGINT UNSIGNED NULL,
  academic_batch_id BIGINT UNSIGNED NULL,
  regulation_id BIGINT UNSIGNED NULL,
  academic_year_id BIGINT UNSIGNED NULL,
  department_id BIGINT UNSIGNED NULL,
  degree_id BIGINT UNSIGNED NULL,
  course_year_id BIGINT UNSIGNED NULL,
  semester_id BIGINT UNSIGNED NULL,
  date_of_enrollment DATE NULL,
  admission_status_id BIGINT UNSIGNED NULL,
  fee_category_id BIGINT UNSIGNED NULL,
  university_register_no VARCHAR(60) NOT NULL DEFAULT '',
  college_enrollment_no VARCHAR(60) NOT NULL DEFAULT '',
  class_name VARCHAR(80) NOT NULL DEFAULT '',
  section VARCHAR(80) NOT NULL DEFAULT '',
  course_id BIGINT UNSIGNED NULL,
  student_user_id BIGINT UNSIGNED NULL,
  parent_user_id BIGINT UNSIGNED NULL,
  image_data_url MEDIUMTEXT NULL,
  is_parent_portal BOOLEAN NOT NULL DEFAULT FALSE,
  is_student_portal BOOLEAN NOT NULL DEFAULT FALSE,
  is_hostel BOOLEAN NOT NULL DEFAULT FALSE,
  is_transport BOOLEAN NOT NULL DEFAULT FALSE,
  status ENUM('Active', 'Inactive') NOT NULL DEFAULT 'Active',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_students_college_student_no (college_id, student_no),
  CONSTRAINT fk_students_college FOREIGN KEY (college_id) REFERENCES colleges(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_students_course FOREIGN KEY (course_id) REFERENCES courses(id)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT fk_students_title FOREIGN KEY (title_id) REFERENCES meta_data_values(id) ON DELETE SET NULL,
  CONSTRAINT fk_students_gender FOREIGN KEY (gender_id) REFERENCES meta_data_values(id) ON DELETE SET NULL,
  CONSTRAINT fk_students_admission_category FOREIGN KEY (admission_category_id) REFERENCES meta_data_values(id) ON DELETE SET NULL,
  CONSTRAINT fk_students_religion FOREIGN KEY (religion_id) REFERENCES meta_data_values(id) ON DELETE SET NULL,
  CONSTRAINT fk_students_community FOREIGN KEY (community_id) REFERENCES meta_data_values(id) ON DELETE SET NULL,
  CONSTRAINT fk_students_type FOREIGN KEY (student_type_id) REFERENCES meta_data_values(id) ON DELETE SET NULL,
  CONSTRAINT fk_students_blood_group FOREIGN KEY (blood_group_id) REFERENCES meta_data_values(id) ON DELETE SET NULL,
  CONSTRAINT fk_students_father_blood_group FOREIGN KEY (father_blood_group_id) REFERENCES meta_data_values(id) ON DELETE SET NULL,
  CONSTRAINT fk_students_mother_blood_group FOREIGN KEY (mother_blood_group_id) REFERENCES meta_data_values(id) ON DELETE SET NULL,
  CONSTRAINT fk_students_admission_year FOREIGN KEY (admission_year_id) REFERENCES academic_years(id) ON DELETE SET NULL,
  CONSTRAINT fk_students_batch FOREIGN KEY (academic_batch_id) REFERENCES academic_batches(id) ON DELETE SET NULL,
  CONSTRAINT fk_students_regulation FOREIGN KEY (regulation_id) REFERENCES regulations(id) ON DELETE SET NULL,
  CONSTRAINT fk_students_academic_year FOREIGN KEY (academic_year_id) REFERENCES academic_years(id) ON DELETE SET NULL,
  CONSTRAINT fk_students_department FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE SET NULL,
  CONSTRAINT fk_students_degree FOREIGN KEY (degree_id) REFERENCES degrees(id) ON DELETE SET NULL,
  CONSTRAINT fk_students_year FOREIGN KEY (course_year_id) REFERENCES course_years(id) ON DELETE SET NULL,
  CONSTRAINT fk_students_semester FOREIGN KEY (semester_id) REFERENCES semesters(id) ON DELETE SET NULL,
  CONSTRAINT fk_students_admission_status FOREIGN KEY (admission_status_id) REFERENCES meta_data_values(id) ON DELETE SET NULL,
  CONSTRAINT fk_students_fee_category FOREIGN KEY (fee_category_id) REFERENCES meta_data_values(id) ON DELETE SET NULL,
  CONSTRAINT fk_students_student_user FOREIGN KEY (student_user_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_students_parent_user FOREIGN KEY (parent_user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS staff (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  college_id BIGINT UNSIGNED NOT NULL,
  employee_no VARCHAR(40) NOT NULL,
  title_id BIGINT UNSIGNED NULL,
  first_name VARCHAR(120) NOT NULL,
  last_name VARCHAR(120) NOT NULL DEFAULT '',
  gender_id BIGINT UNSIGNED NULL,
  date_of_birth DATE NULL,
  religion_id BIGINT UNSIGNED NULL,
  category_id BIGINT UNSIGNED NULL,
  marital_status_id BIGINT UNSIGNED NULL,
  mobile_no VARCHAR(30) NOT NULL DEFAULT '',
  email VARCHAR(190) NOT NULL DEFAULT '',
  blood_group_id BIGINT UNSIGNED NULL,
  employee_category_id BIGINT UNSIGNED NULL,
  joining_date DATE NULL,
  department_id BIGINT UNSIGNED NULL,
  designation_id BIGINT UNSIGNED NULL,
  employment_status_id BIGINT UNSIGNED NULL,
  mode_of_employment_id BIGINT UNSIGNED NULL,
  reporting_to BIGINT UNSIGNED NULL,
  aadhaar_no VARCHAR(30) NOT NULL DEFAULT '',
  pan_code VARCHAR(30) NOT NULL DEFAULT '',
  bank_name VARCHAR(120) NOT NULL DEFAULT '',
  bank_account VARCHAR(80) NOT NULL DEFAULT '',
  ifsc_code VARCHAR(20) NOT NULL DEFAULT '',
  login_id VARCHAR(120) NOT NULL DEFAULT '',
  role_id BIGINT UNSIGNED NULL,
  relieving_date DATE NULL,
  termination_reason TEXT NULL,
  is_reporting_person BOOLEAN NOT NULL DEFAULT FALSE,
  is_login_access BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  image_data_url MEDIUMTEXT NULL,
  user_id BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_staff_college_employee (college_id, employee_no),
  UNIQUE KEY uq_staff_user (user_id),
  CONSTRAINT fk_staff_college FOREIGN KEY (college_id) REFERENCES colleges(id) ON DELETE CASCADE,
  CONSTRAINT fk_staff_department FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE SET NULL,
  CONSTRAINT fk_staff_role FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE SET NULL,
  CONSTRAINT fk_staff_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_staff_reporting FOREIGN KEY (reporting_to) REFERENCES staff(id) ON DELETE SET NULL,
  CONSTRAINT fk_staff_title FOREIGN KEY (title_id) REFERENCES meta_data_values(id) ON DELETE SET NULL,
  CONSTRAINT fk_staff_gender FOREIGN KEY (gender_id) REFERENCES meta_data_values(id) ON DELETE SET NULL,
  CONSTRAINT fk_staff_religion FOREIGN KEY (religion_id) REFERENCES meta_data_values(id) ON DELETE SET NULL,
  CONSTRAINT fk_staff_category FOREIGN KEY (category_id) REFERENCES meta_data_values(id) ON DELETE SET NULL,
  CONSTRAINT fk_staff_marital FOREIGN KEY (marital_status_id) REFERENCES meta_data_values(id) ON DELETE SET NULL,
  CONSTRAINT fk_staff_blood_group FOREIGN KEY (blood_group_id) REFERENCES meta_data_values(id) ON DELETE SET NULL,
  CONSTRAINT fk_staff_employee_category FOREIGN KEY (employee_category_id) REFERENCES meta_data_values(id) ON DELETE SET NULL,
  CONSTRAINT fk_staff_designation FOREIGN KEY (designation_id) REFERENCES meta_data_values(id) ON DELETE SET NULL,
  CONSTRAINT fk_staff_employment_status FOREIGN KEY (employment_status_id) REFERENCES meta_data_values(id) ON DELETE SET NULL,
  CONSTRAINT fk_staff_mode_employment FOREIGN KEY (mode_of_employment_id) REFERENCES meta_data_values(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS semester_subjects (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  college_id BIGINT UNSIGNED NOT NULL,
  academic_year_id BIGINT UNSIGNED NOT NULL,
  semester_id BIGINT UNSIGNED NOT NULL,
  subject_id BIGINT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_semester_subject (college_id, academic_year_id, semester_id, subject_id),
  KEY ix_semester_subject_year (college_id, academic_year_id, semester_id),
  CONSTRAINT fk_semester_subject_college FOREIGN KEY (college_id) REFERENCES colleges(id) ON DELETE CASCADE,
  CONSTRAINT fk_semester_subject_academic_year FOREIGN KEY (academic_year_id) REFERENCES academic_years(id) ON DELETE CASCADE,
  CONSTRAINT fk_semester_subject_semester FOREIGN KEY (semester_id) REFERENCES semesters(id) ON DELETE CASCADE,
  CONSTRAINT fk_semester_subject_subject FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS staff_semester_subject_allocations (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  college_id BIGINT UNSIGNED NOT NULL,
  staff_id BIGINT UNSIGNED NOT NULL,
  academic_year_id BIGINT UNSIGNED NOT NULL,
  semester_id BIGINT UNSIGNED NOT NULL,
  subject_id BIGINT UNSIGNED NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_staff_semester_subject (college_id, staff_id, academic_year_id, semester_id, subject_id),
  KEY ix_staff_semester_subject_scope (college_id, staff_id, academic_year_id, semester_id),
  CONSTRAINT fk_staff_semester_subject_college FOREIGN KEY (college_id) REFERENCES colleges(id) ON DELETE CASCADE,
  CONSTRAINT fk_staff_semester_subject_staff FOREIGN KEY (staff_id) REFERENCES staff(id) ON DELETE CASCADE,
  CONSTRAINT fk_staff_semester_subject_academic_year FOREIGN KEY (academic_year_id) REFERENCES academic_years(id) ON DELETE CASCADE,
  CONSTRAINT fk_staff_semester_subject_semester FOREIGN KEY (semester_id) REFERENCES semesters(id) ON DELETE CASCADE,
  CONSTRAINT fk_staff_semester_subject_subject FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS semester_staff_roles (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  college_id BIGINT UNSIGNED NOT NULL,
  academic_year_id BIGINT UNSIGNED NOT NULL,
  semester_id BIGINT UNSIGNED NOT NULL,
  incharge_staff_id BIGINT UNSIGNED NULL,
  placement_coordinator_staff_id BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_semester_staff_roles (college_id, academic_year_id, semester_id),
  CONSTRAINT fk_semester_staff_roles_college FOREIGN KEY (college_id) REFERENCES colleges(id) ON DELETE CASCADE,
  CONSTRAINT fk_semester_staff_roles_academic_year FOREIGN KEY (academic_year_id) REFERENCES academic_years(id) ON DELETE CASCADE,
  CONSTRAINT fk_semester_staff_roles_semester FOREIGN KEY (semester_id) REFERENCES semesters(id) ON DELETE CASCADE,
  CONSTRAINT fk_semester_staff_roles_incharge FOREIGN KEY (incharge_staff_id) REFERENCES staff(id) ON DELETE SET NULL,
  CONSTRAINT fk_semester_staff_roles_placement FOREIGN KEY (placement_coordinator_staff_id) REFERENCES staff(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS staff_experience (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  staff_id BIGINT UNSIGNED NOT NULL,
  from_date DATE NOT NULL,
  to_date DATE NULL,
  worked_institution VARCHAR(180) NOT NULL,
  total_experience_year DECIMAL(5,2) NOT NULL DEFAULT 0,
  designation VARCHAR(120) NOT NULL,
  CONSTRAINT fk_staff_experience_staff FOREIGN KEY (staff_id) REFERENCES staff(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS staff_education (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  staff_id BIGINT UNSIGNED NOT NULL,
  course_degree VARCHAR(120) NOT NULL,
  year_of_completion SMALLINT UNSIGNED NULL,
  percentage DECIMAL(5,2) NULL,
  studied_institution VARCHAR(180) NOT NULL,
  CONSTRAINT fk_staff_education_staff FOREIGN KEY (staff_id) REFERENCES staff(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS staff_semester_allocations (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  college_id BIGINT UNSIGNED NOT NULL,
  staff_id BIGINT UNSIGNED NOT NULL,
  academic_year_id BIGINT UNSIGNED NOT NULL,
  course_id BIGINT UNSIGNED NOT NULL,
  degree_id BIGINT UNSIGNED NOT NULL,
  year_id BIGINT UNSIGNED NOT NULL,
  semester_id BIGINT UNSIGNED NOT NULL,
  class_name VARCHAR(80) NOT NULL,
  section VARCHAR(80) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_staff_semester_class (college_id, staff_id, academic_year_id, semester_id, class_name, section),
  KEY ix_staff_semester_scope (college_id, semester_id, class_name, section),
  CONSTRAINT fk_staff_sem_college FOREIGN KEY (college_id) REFERENCES colleges(id) ON DELETE CASCADE,
  CONSTRAINT fk_staff_sem_staff FOREIGN KEY (staff_id) REFERENCES staff(id) ON DELETE CASCADE,
  CONSTRAINT fk_staff_sem_academic_year FOREIGN KEY (academic_year_id) REFERENCES academic_years(id) ON DELETE CASCADE,
  CONSTRAINT fk_staff_sem_course FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE,
  CONSTRAINT fk_staff_sem_degree FOREIGN KEY (degree_id) REFERENCES degrees(id) ON DELETE CASCADE,
  CONSTRAINT fk_staff_sem_year FOREIGN KEY (year_id) REFERENCES course_years(id) ON DELETE CASCADE,
  CONSTRAINT fk_staff_sem_semester FOREIGN KEY (semester_id) REFERENCES semesters(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS staff_subject_allocations (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  college_id BIGINT UNSIGNED NOT NULL,
  staff_id BIGINT UNSIGNED NOT NULL,
  academic_year_id BIGINT UNSIGNED NOT NULL,
  semester_id BIGINT UNSIGNED NOT NULL,
  subject_id BIGINT UNSIGNED NOT NULL,
  class_name VARCHAR(80) NOT NULL,
  section VARCHAR(80) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_staff_subject_class (college_id, staff_id, academic_year_id, semester_id, subject_id, class_name, section),
  KEY ix_staff_subject_scope (college_id, semester_id, class_name, section),
  CONSTRAINT fk_staff_subject_college FOREIGN KEY (college_id) REFERENCES colleges(id) ON DELETE CASCADE,
  CONSTRAINT fk_staff_subject_staff FOREIGN KEY (staff_id) REFERENCES staff(id) ON DELETE CASCADE,
  CONSTRAINT fk_staff_subject_academic_year FOREIGN KEY (academic_year_id) REFERENCES academic_years(id) ON DELETE CASCADE,
  CONSTRAINT fk_staff_subject_semester FOREIGN KEY (semester_id) REFERENCES semesters(id) ON DELETE CASCADE,
  CONSTRAINT fk_staff_subject_subject FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS student_attendance (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  college_id BIGINT UNSIGNED NOT NULL,
  student_id BIGINT UNSIGNED NOT NULL,
  academic_year_id BIGINT UNSIGNED NULL,
  semester_id BIGINT UNSIGNED NULL,
  class_name VARCHAR(80) NOT NULL DEFAULT '',
  section VARCHAR(80) NOT NULL DEFAULT '',
  attendance_date DATE NOT NULL,
  status ENUM('Present', 'Absent', 'OD') NOT NULL,
  marked_by BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_student_attendance_date (college_id, student_id, attendance_date),
  KEY ix_student_attendance_month (college_id, attendance_date, semester_id, class_name, section),
  CONSTRAINT fk_student_attendance_college FOREIGN KEY (college_id) REFERENCES colleges(id) ON DELETE CASCADE,
  CONSTRAINT fk_student_attendance_student FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
  CONSTRAINT fk_student_attendance_year FOREIGN KEY (academic_year_id) REFERENCES academic_years(id) ON DELETE SET NULL,
  CONSTRAINT fk_student_attendance_semester FOREIGN KEY (semester_id) REFERENCES semesters(id) ON DELETE SET NULL,
  CONSTRAINT fk_student_attendance_marker FOREIGN KEY (marked_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS staff_attendance (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  college_id BIGINT UNSIGNED NOT NULL,
  staff_id BIGINT UNSIGNED NOT NULL,
  attendance_date DATE NOT NULL,
  status ENUM('Present', 'Absent', 'OD') NOT NULL,
  day_type ENUM('Full Day', 'Half Day') NOT NULL DEFAULT 'Full Day',
  in_time TIME NULL,
  out_time TIME NULL,
  marked_by BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_staff_attendance_date (college_id, staff_id, attendance_date),
  KEY ix_staff_attendance_month (college_id, attendance_date, staff_id),
  CONSTRAINT fk_staff_attendance_college FOREIGN KEY (college_id) REFERENCES colleges(id) ON DELETE CASCADE,
  CONSTRAINT fk_staff_attendance_staff FOREIGN KEY (staff_id) REFERENCES staff(id) ON DELETE CASCADE,
  CONSTRAINT fk_staff_attendance_marker FOREIGN KEY (marked_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS notifications (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  college_id BIGINT UNSIGNED NOT NULL,
  recipient_user_id BIGINT UNSIGNED NOT NULL,
  notification_type VARCHAR(40) NOT NULL,
  title VARCHAR(160) NOT NULL,
  message VARCHAR(1000) NOT NULL,
  event_key VARCHAR(190) NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY ix_notifications_recipient (college_id, recipient_user_id, is_read, created_at),
  UNIQUE KEY uq_notifications_event (college_id, recipient_user_id, event_key),
  CONSTRAINT fk_notifications_college FOREIGN KEY (college_id) REFERENCES colleges(id) ON DELETE CASCADE,
  CONSTRAINT fk_notifications_user FOREIGN KEY (recipient_user_id) REFERENCES users(id) ON DELETE CASCADE
);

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

CREATE TABLE IF NOT EXISTS grading_systems (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  college_id BIGINT UNSIGNED NOT NULL,
  name VARCHAR(120) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_grading_system_college_name (college_id, name),
  CONSTRAINT fk_grading_system_college FOREIGN KEY (college_id) REFERENCES colleges(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS grades (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  grading_system_id BIGINT UNSIGNED NOT NULL,
  name VARCHAR(40) NOT NULL,
  from_mark DECIMAL(5,2) NOT NULL,
  to_mark DECIMAL(5,2) NOT NULL,
  grade_point DECIMAL(4,2) NOT NULL DEFAULT 0,
  description VARCHAR(255) NOT NULL DEFAULT '',
  result ENUM('Pass', 'Fail') NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_grade_system_name (grading_system_id, name),
  CONSTRAINT fk_grade_system FOREIGN KEY (grading_system_id) REFERENCES grading_systems(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS exams (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  college_id BIGINT UNSIGNED NOT NULL,
  academic_year_id BIGINT UNSIGNED NOT NULL,
  course_id BIGINT UNSIGNED NOT NULL,
  degree_id BIGINT UNSIGNED NOT NULL,
  year_id BIGINT UNSIGNED NOT NULL,
  semester_id BIGINT UNSIGNED NOT NULL,
  class_name VARCHAR(80) NOT NULL,
  name VARCHAR(120) NOT NULL,
  exam_type VARCHAR(80) NOT NULL DEFAULT 'General',
  start_date DATE NULL,
  end_date DATE NULL,
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  created_by BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_exam_class_name (college_id, academic_year_id, semester_id, class_name, name),
  KEY ix_exams_class (college_id, academic_year_id, semester_id, class_name),
  CONSTRAINT fk_exams_college FOREIGN KEY (college_id) REFERENCES colleges(id) ON DELETE CASCADE,
  CONSTRAINT fk_exams_academic_year FOREIGN KEY (academic_year_id) REFERENCES academic_years(id) ON DELETE CASCADE,
  CONSTRAINT fk_exams_course FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE,
  CONSTRAINT fk_exams_degree FOREIGN KEY (degree_id) REFERENCES degrees(id) ON DELETE CASCADE,
  CONSTRAINT fk_exams_year FOREIGN KEY (year_id) REFERENCES course_years(id) ON DELETE CASCADE,
  CONSTRAINT fk_exams_semester FOREIGN KEY (semester_id) REFERENCES semesters(id) ON DELETE CASCADE,
  CONSTRAINT fk_exams_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS exam_sections (
  exam_id BIGINT UNSIGNED NOT NULL,
  section VARCHAR(80) NOT NULL,
  marks_published BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (exam_id, section),
  CONSTRAINT fk_exam_sections_exam FOREIGN KEY (exam_id) REFERENCES exams(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS exam_schedules (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  exam_id BIGINT UNSIGNED NOT NULL,
  subject_id BIGINT UNSIGNED NOT NULL,
  exam_date DATE NOT NULL,
  session VARCHAR(80) NOT NULL,
  from_time TIME NOT NULL,
  to_time TIME NOT NULL,
  is_grade BOOLEAN NOT NULL DEFAULT FALSE,
  is_mark BOOLEAN NOT NULL DEFAULT TRUE,
  grading_system_id BIGINT UNSIGNED NULL,
  total_marks DECIMAL(7,2) NULL,
  pass_mark DECIMAL(7,2) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_exam_schedule_slot (exam_id, subject_id, exam_date, from_time),
  CONSTRAINT fk_exam_schedule_exam FOREIGN KEY (exam_id) REFERENCES exams(id) ON DELETE CASCADE,
  CONSTRAINT fk_exam_schedule_subject FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE RESTRICT,
  CONSTRAINT fk_exam_schedule_grading FOREIGN KEY (grading_system_id) REFERENCES grading_systems(id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS exam_schedule_sections (
  schedule_id BIGINT UNSIGNED NOT NULL,
  section VARCHAR(80) NOT NULL,
  marks_submitted BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (schedule_id, section),
  CONSTRAINT fk_exam_schedule_sections_schedule FOREIGN KEY (schedule_id) REFERENCES exam_schedules(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS exam_marks (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  schedule_id BIGINT UNSIGNED NOT NULL,
  student_id BIGINT UNSIGNED NOT NULL,
  score DECIMAL(7,2) NULL,
  grade_id BIGINT UNSIGNED NULL,
  remarks VARCHAR(500) NOT NULL DEFAULT '',
  entered_by BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_exam_mark_student (schedule_id, student_id),
  CONSTRAINT fk_exam_marks_schedule FOREIGN KEY (schedule_id) REFERENCES exam_schedules(id) ON DELETE CASCADE,
  CONSTRAINT fk_exam_marks_student FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
  CONSTRAINT fk_exam_marks_grade FOREIGN KEY (grade_id) REFERENCES grades(id) ON DELETE RESTRICT,
  CONSTRAINT fk_exam_marks_entered_by FOREIGN KEY (entered_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS period_timings (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  college_id BIGINT UNSIGNED NOT NULL,
  academic_year_id BIGINT UNSIGNED NULL,
  name VARCHAR(80) NOT NULL,
  from_time TIME NOT NULL,
  to_time TIME NOT NULL,
  period_number SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  sort_order INT NOT NULL DEFAULT 0,
  is_break BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_periods_college_session_name (college_id, academic_year_id, name),
  KEY ix_periods_college_session_active (college_id, academic_year_id, is_active, period_number),
  CONSTRAINT fk_periods_college FOREIGN KEY (college_id) REFERENCES colleges(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_periods_academic_year FOREIGN KEY (academic_year_id) REFERENCES academic_years(id)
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

CREATE TABLE IF NOT EXISTS timetable_schedules (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  college_id BIGINT UNSIGNED NOT NULL,
  academic_year_id BIGINT UNSIGNED NOT NULL,
  course_id BIGINT UNSIGNED NOT NULL,
  degree_id BIGINT UNSIGNED NOT NULL,
  year_id BIGINT UNSIGNED NOT NULL,
  semester_id BIGINT UNSIGNED NOT NULL,
  class_name VARCHAR(80) NOT NULL,
  section VARCHAR(80) NOT NULL,
  working_days VARCHAR(100) NOT NULL DEFAULT 'Monday,Tuesday,Wednesday,Thursday,Friday,Saturday',
  status ENUM('Draft', 'Published') NOT NULL DEFAULT 'Draft',
  created_by BIGINT UNSIGNED NULL,
  published_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_timetable_schedule_section (college_id, academic_year_id, course_id, degree_id, year_id, semester_id, class_name, section),
  KEY ix_timetable_schedule_status (college_id, status, academic_year_id),
  CONSTRAINT fk_timetable_schedules_college FOREIGN KEY (college_id) REFERENCES colleges(id) ON DELETE CASCADE,
  CONSTRAINT fk_timetable_schedules_academic_year FOREIGN KEY (academic_year_id) REFERENCES academic_years(id) ON DELETE RESTRICT,
  CONSTRAINT fk_timetable_schedules_course FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE RESTRICT,
  CONSTRAINT fk_timetable_schedules_degree FOREIGN KEY (degree_id) REFERENCES degrees(id) ON DELETE RESTRICT,
  CONSTRAINT fk_timetable_schedules_year FOREIGN KEY (year_id) REFERENCES course_years(id) ON DELETE RESTRICT,
  CONSTRAINT fk_timetable_schedules_semester FOREIGN KEY (semester_id) REFERENCES semesters(id) ON DELETE RESTRICT,
  CONSTRAINT fk_timetable_schedules_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS timetable_slots (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  timetable_id BIGINT UNSIGNED NOT NULL,
  college_id BIGINT UNSIGNED NOT NULL,
  academic_year_id BIGINT UNSIGNED NOT NULL,
  day ENUM('Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday') NOT NULL,
  period_id BIGINT UNSIGNED NOT NULL,
  entry_type ENUM('class', 'free') NOT NULL DEFAULT 'class',
  subject_id BIGINT UNSIGNED NULL,
  staff_id BIGINT UNSIGNED NULL,
  room_name VARCHAR(80) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_timetable_slot (timetable_id, day, period_id),
  UNIQUE KEY uq_timetable_staff_slot (college_id, academic_year_id, day, period_id, staff_id),
  UNIQUE KEY uq_timetable_room_slot (college_id, academic_year_id, day, period_id, room_name),
  KEY ix_timetable_slots_period (period_id, day),
  KEY ix_timetable_slots_staff (staff_id, day, period_id),
  CONSTRAINT fk_timetable_slots_schedule FOREIGN KEY (timetable_id) REFERENCES timetable_schedules(id) ON DELETE CASCADE,
  CONSTRAINT fk_timetable_slots_college FOREIGN KEY (college_id) REFERENCES colleges(id) ON DELETE CASCADE,
  CONSTRAINT fk_timetable_slots_academic_year FOREIGN KEY (academic_year_id) REFERENCES academic_years(id) ON DELETE CASCADE,
  CONSTRAINT fk_timetable_slots_period FOREIGN KEY (period_id) REFERENCES period_timings(id) ON DELETE RESTRICT,
  CONSTRAINT fk_timetable_slots_subject FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE RESTRICT,
  CONSTRAINT fk_timetable_slots_staff FOREIGN KEY (staff_id) REFERENCES staff(id) ON DELETE RESTRICT
);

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
  ('Platform Setup', 'platform-setup', 0),
  ('System Settings', 'system-settings', 10),
  ('App Settings', 'app-settings', 20),
  ('Students', 'students', 30),
  ('Staff', 'staff', 40),
  ('Student Attendance', 'student-attendance', 50),
  ('Staff Attendance', 'staff-attendance', 60),
  ('Activities', 'activities', 70),
  ('Club', 'club', 80),
  ('Certificates', 'certificates', 85),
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
  UNION ALL SELECT 'app-settings', 'Staff Semester Allocation', 'staff-sem-allocation', 80
  UNION ALL SELECT 'app-settings', 'Academic Year', 'academic-year', 90
  UNION ALL SELECT 'app-settings', 'Academic Batch', 'academic-batch', 100
  UNION ALL SELECT 'app-settings', 'Regulation', 'regulation', 110
  UNION ALL SELECT 'app-settings', 'Holidays', 'holidays', 120
  UNION ALL SELECT 'students', 'Add Student', 'add-student', 10
  UNION ALL SELECT 'students', 'Student', 'student', 20
  UNION ALL SELECT 'students', 'View Students', 'view-students', 30
  UNION ALL SELECT 'staff', 'Add Staff', 'add-staff', 10
  UNION ALL SELECT 'staff', 'Staffs', 'staffs', 20
  UNION ALL SELECT 'student-attendance', 'Attendance Entry', 'student-attendance-entry', 10
  UNION ALL SELECT 'student-attendance', 'Attendance View', 'student-attendance-view', 20
  UNION ALL SELECT 'student-attendance', 'Attendance Monthly View', 'student-attendance-monthly-view', 30
  UNION ALL SELECT 'student-attendance', 'Attendance Report', 'student-attendance-report', 40
  UNION ALL SELECT 'staff-attendance', 'Attendance Entry', 'staff-attendance-entry', 10
  UNION ALL SELECT 'staff-attendance', 'Attendance View', 'staff-attendance-view', 20
  UNION ALL SELECT 'staff-attendance', 'Attendance Monthly View', 'staff-attendance-monthly-view', 30
  UNION ALL SELECT 'staff-attendance', 'Attendance to Biometric Record', 'staff-attendance-to-biometric-record', 40
  UNION ALL SELECT 'staff-attendance', 'Attendance Report', 'staff-attendance-report', 50
  UNION ALL SELECT 'activities', 'Assignment', 'assignment', 10
  UNION ALL SELECT 'activities', 'Activities', 'activity', 20
  UNION ALL SELECT 'activities', 'Notes', 'notes', 30
  UNION ALL SELECT 'club', 'Clubs', 'clubs', 10
  UNION ALL SELECT 'club', 'Club Attendance', 'club-attendance', 20
  UNION ALL SELECT 'club', 'Club Activity', 'club-activity', 30
  UNION ALL SELECT 'club', 'Club Achievements', 'club-achievements', 40
  UNION ALL SELECT 'certificates', 'Certificate Templates', 'certificate-templates', 10
  UNION ALL SELECT 'certificates', 'Bonofied Certificate', 'bonofied-certificate', 20
  UNION ALL SELECT 'certificates', 'Income Certificate', 'income-certificate', 30
  UNION ALL SELECT 'certificates', 'Transfer Certificate', 'transfer-certificate', 40
  UNION ALL SELECT 'certificates', 'Conduct Certificate', 'conduct-certificate', 50
  UNION ALL SELECT 'exams', 'Exams', 'exams-list', 10
  UNION ALL SELECT 'exams', 'Exam Schedule', 'exam-schedule', 20
  UNION ALL SELECT 'exams', 'Mark Entry', 'mark-entry', 30
  UNION ALL SELECT 'exams', 'Mark Sheet', 'mark-sheet', 40
  UNION ALL SELECT 'exams', 'Grading Systems', 'grading-systems', 50
  UNION ALL SELECT 'time-table', 'Period Timings', 'period-timings', 10
  UNION ALL SELECT 'time-table', 'Time Table', 'time-table-entry', 20
  UNION ALL SELECT 'time-table', 'View Time Table', 'view-time-table', 30
  UNION ALL SELECT 'time-table', 'Staff Time Table', 'staff-time-table', 40
  UNION ALL SELECT 'app-settings', 'Semester Subject Allocation', 'semester-subject-allocation', 130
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
  UNION ALL SELECT 'student-portal', 'My Activities', 'student-my-activities', 80
  UNION ALL SELECT 'student-portal', 'My Club Activities', 'student-my-club-activities', 85
  UNION ALL SELECT 'student-portal', 'My Club Achievements', 'student-my-club-achievements', 86
  UNION ALL SELECT 'student-portal', 'Notifications', 'student-notifications', 90
  UNION ALL SELECT 'student-portal', 'Staff Messages', 'teacher-message', 100
  UNION ALL SELECT 'staff-portal', 'My Attendance', 'staff-my-attendance', 10
  UNION ALL SELECT 'staff-portal', 'My Time Table', 'staff-my-time-table', 20
  UNION ALL SELECT 'staff-portal', 'Assign Marks', 'assign-marks', 30
  UNION ALL SELECT 'staff-portal', 'Student Attendance', 'staff-student-attendance', 40
  UNION ALL SELECT 'staff-portal', 'My Exam Timetable', 'staff-my-exam-timetable', 50
  UNION ALL SELECT 'staff-portal', 'Assign Assignments', 'assign-assignments', 60
  UNION ALL SELECT 'staff-portal', 'Assign Notes', 'assign-notes', 70
  UNION ALL SELECT 'staff-portal', 'Assign Activities', 'assign-activities', 80
  UNION ALL SELECT 'staff-portal', 'My Clubs', 'staff-my-clubs', 90
  UNION ALL SELECT 'staff-portal', 'My Club Activities', 'staff-my-club-activities', 100
  UNION ALL SELECT 'staff-portal', 'Club Attendance', 'staff-club-attendance', 105
  UNION ALL SELECT 'staff-portal', 'Club Achievements', 'staff-club-achievements', 108
  UNION ALL SELECT 'staff-portal', 'Notifications', 'staff-notifications', 110
  UNION ALL SELECT 'staff-portal', 'Student Messages', 'student-message', 120
) seed ON seed.module_slug = m.slug;

UPDATE pages SET name = 'Activities' WHERE slug = 'activity';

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
