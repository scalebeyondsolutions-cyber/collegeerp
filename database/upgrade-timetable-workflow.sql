-- Run once on existing installations after the academic management and
-- semester-assignment migrations. Fresh installations already include this
-- schema in db.sql.

ALTER TABLE period_timings
  ADD COLUMN IF NOT EXISTS academic_year_id BIGINT UNSIGNED NULL AFTER college_id;

ALTER TABLE period_timings
  ADD COLUMN IF NOT EXISTS period_number SMALLINT UNSIGNED NOT NULL DEFAULT 1 AFTER to_time;

ALTER TABLE period_timings
  ADD COLUMN IF NOT EXISTS is_break BOOLEAN NOT NULL DEFAULT FALSE AFTER sort_order;

ALTER TABLE period_timings
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE AFTER is_break;

UPDATE period_timings p
JOIN (
  SELECT id, ROW_NUMBER() OVER (
    PARTITION BY college_id, COALESCE(academic_year_id, 0)
    ORDER BY sort_order, from_time, id
  ) AS period_number
  FROM period_timings
) ordered_periods ON ordered_periods.id = p.id
SET p.period_number = ordered_periods.period_number;

ALTER TABLE period_timings
  ADD KEY ix_periods_college_fk (college_id),
  ADD KEY ix_periods_academic_year_fk (academic_year_id),
  ADD UNIQUE KEY uq_periods_college_session_name (college_id, academic_year_id, name),
  ADD KEY ix_periods_college_session_active (college_id, academic_year_id, is_active, period_number);

ALTER TABLE period_timings
  DROP INDEX uq_periods_college_name;

ALTER TABLE period_timings
  ADD CONSTRAINT fk_periods_academic_year FOREIGN KEY (academic_year_id) REFERENCES academic_years(id)
    ON DELETE CASCADE ON UPDATE CASCADE;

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
