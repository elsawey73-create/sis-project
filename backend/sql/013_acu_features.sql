-- Faculties, admissions, billing, waitlist, skills, and verifiable documents.
-- New columns on older tables are added by scripts/migrate.js so this file
-- stays valid on MariaDB 10.4 and MySQL 8. Safe to run again.

CREATE TABLE IF NOT EXISTS faculties (
  id INT AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(20) NOT NULL,
  name_ar VARCHAR(200) NOT NULL,
  name_en VARCHAR(200) NOT NULL,
  UNIQUE KEY uq_faculty_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS programs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  faculty_id INT NULL,
  department_id INT NOT NULL,
  code VARCHAR(20) NOT NULL,
  name_ar VARCHAR(200) NOT NULL,
  name_en VARCHAR(200) NOT NULL,
  total_credits INT NOT NULL DEFAULT 140,
  UNIQUE KEY uq_program_code (code),
  CONSTRAINT fk_program_faculty FOREIGN KEY (faculty_id) REFERENCES faculties (id),
  CONSTRAINT fk_program_dept FOREIGN KEY (department_id) REFERENCES departments (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS course_corequisites (
  course_id INT NOT NULL,
  corequisite_id INT NOT NULL,
  PRIMARY KEY (course_id, corequisite_id),
  CONSTRAINT fk_coreq_course FOREIGN KEY (course_id) REFERENCES courses (id) ON DELETE CASCADE,
  CONSTRAINT fk_coreq_other FOREIGN KEY (corequisite_id) REFERENCES courses (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS program_requirements (
  id INT AUTO_INCREMENT PRIMARY KEY,
  program_id INT NOT NULL,
  course_id INT NOT NULL,
  kind ENUM('required', 'elective', 'project') NOT NULL,
  elective_group VARCHAR(40) NULL,
  min_credits DECIMAL(5,1) NULL,
  KEY idx_req_program (program_id),
  CONSTRAINT fk_req_program FOREIGN KEY (program_id) REFERENCES programs (id) ON DELETE CASCADE,
  CONSTRAINT fk_req_course FOREIGN KEY (course_id) REFERENCES courses (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS admission_applications (
  id INT AUTO_INCREMENT PRIMARY KEY,
  full_name_ar VARCHAR(200) NOT NULL,
  full_name_en VARCHAR(200) NULL,
  email VARCHAR(200) NOT NULL,
  phone VARCHAR(40) NULL,
  national_id VARCHAR(40) NULL,
  program_id INT NULL,
  qualification VARCHAR(200) NULL,
  qualification_score DECIMAL(6,2) NULL,
  status ENUM('pending', 'accepted', 'rejected') NOT NULL DEFAULT 'pending',
  review_note VARCHAR(500) NULL,
  reviewed_by INT NULL,
  student_user_id INT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_application_status (status),
  CONSTRAINT fk_app_program FOREIGN KEY (program_id) REFERENCES programs (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS admission_documents (
  id INT AUTO_INCREMENT PRIMARY KEY,
  application_id INT NOT NULL,
  kind VARCHAR(40) NOT NULL,
  file_name VARCHAR(200) NOT NULL,
  file_mime VARCHAR(80) NULL,
  file_blob MEDIUMBLOB NULL,
  CONSTRAINT fk_doc_app FOREIGN KEY (application_id) REFERENCES admission_applications (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS regulations (
  id INT AUTO_INCREMENT PRIMARY KEY,
  faculty_id INT NULL,
  title VARCHAR(200) NOT NULL,
  body TEXT NOT NULL,
  limits_json TEXT NOT NULL,
  active TINYINT(1) NOT NULL DEFAULT 1,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_reg_faculty FOREIGN KEY (faculty_id) REFERENCES faculties (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS fee_plans (
  id INT AUTO_INCREMENT PRIMARY KEY,
  program_id INT NULL,
  semester_id INT NULL,
  mode ENUM('per_credit', 'flat') NOT NULL,
  amount DECIMAL(10,2) NOT NULL,
  currency VARCHAR(8) NOT NULL DEFAULT 'EGP',
  CONSTRAINT fk_fee_program FOREIGN KEY (program_id) REFERENCES programs (id),
  CONSTRAINT fk_fee_semester FOREIGN KEY (semester_id) REFERENCES semesters (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS scholarships (
  id INT AUTO_INCREMENT PRIMARY KEY,
  student_id INT NOT NULL,
  name VARCHAR(200) NOT NULL,
  kind ENUM('percent', 'amount') NOT NULL,
  value DECIMAL(10,2) NOT NULL,
  active TINYINT(1) NOT NULL DEFAULT 1,
  KEY idx_scholarship_student (student_id),
  CONSTRAINT fk_scholarship_student FOREIGN KEY (student_id) REFERENCES students (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS invoices (
  id INT AUTO_INCREMENT PRIMARY KEY,
  student_id INT NOT NULL,
  semester_id INT NOT NULL,
  credits DECIMAL(6,1) NOT NULL,
  gross DECIMAL(10,2) NOT NULL,
  discount DECIMAL(10,2) NOT NULL DEFAULT 0,
  net DECIMAL(10,2) NOT NULL,
  status ENUM('open', 'partial', 'paid') NOT NULL DEFAULT 'open',
  UNIQUE KEY uq_invoice_student_term (student_id, semester_id),
  CONSTRAINT fk_invoice_student FOREIGN KEY (student_id) REFERENCES students (user_id),
  CONSTRAINT fk_invoice_semester FOREIGN KEY (semester_id) REFERENCES semesters (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS payments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  invoice_id INT NOT NULL,
  amount DECIMAL(10,2) NOT NULL,
  method VARCHAR(40) NOT NULL,
  note VARCHAR(200) NULL,
  paid_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_payment_invoice (invoice_id),
  CONSTRAINT fk_payment_invoice FOREIGN KEY (invoice_id) REFERENCES invoices (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS financial_holds (
  student_id INT NOT NULL PRIMARY KEY,
  blocks_registration TINYINT(1) NOT NULL DEFAULT 1,
  hides_results TINYINT(1) NOT NULL DEFAULT 0,
  reason VARCHAR(300) NULL,
  CONSTRAINT fk_hold_student FOREIGN KEY (student_id) REFERENCES students (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS section_waitlist (
  id INT AUTO_INCREMENT PRIMARY KEY,
  offering_id INT NOT NULL,
  student_id INT NOT NULL,
  position INT NOT NULL,
  status ENUM('waiting', 'offered', 'accepted', 'expired', 'cancelled') NOT NULL DEFAULT 'waiting',
  offer_expires_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_wait_student (offering_id, student_id),
  CONSTRAINT fk_wait_offering FOREIGN KEY (offering_id) REFERENCES course_offerings (id),
  CONSTRAINT fk_wait_student FOREIGN KEY (student_id) REFERENCES students (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS section_swaps (
  id INT AUTO_INCREMENT PRIMARY KEY,
  student_a INT NOT NULL,
  enrollment_a INT NOT NULL,
  student_b INT NOT NULL,
  enrollment_b INT NOT NULL,
  status ENUM('pending', 'confirmed', 'rejected', 'cancelled') NOT NULL DEFAULT 'pending',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_swap_a FOREIGN KEY (student_a) REFERENCES students (user_id),
  CONSTRAINT fk_swap_b FOREIGN KEY (student_b) REFERENCES students (user_id),
  CONSTRAINT fk_swap_ea FOREIGN KEY (enrollment_a) REFERENCES enrollments (id),
  CONSTRAINT fk_swap_eb FOREIGN KEY (enrollment_b) REFERENCES enrollments (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS skills (
  id INT AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(40) NOT NULL,
  name_ar VARCHAR(200) NOT NULL,
  name_en VARCHAR(200) NOT NULL,
  UNIQUE KEY uq_skill_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS course_skills (
  course_id INT NOT NULL,
  skill_id INT NOT NULL,
  weight DECIMAL(4,2) NOT NULL DEFAULT 1,
  PRIMARY KEY (course_id, skill_id),
  CONSTRAINT fk_cs_course FOREIGN KEY (course_id) REFERENCES courses (id) ON DELETE CASCADE,
  CONSTRAINT fk_cs_skill FOREIGN KEY (skill_id) REFERENCES skills (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS career_tracks (
  id INT AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(40) NOT NULL,
  name_ar VARCHAR(200) NOT NULL,
  name_en VARCHAR(200) NOT NULL,
  UNIQUE KEY uq_track_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS track_skills (
  track_id INT NOT NULL,
  skill_id INT NOT NULL,
  weight DECIMAL(4,2) NOT NULL DEFAULT 1,
  PRIMARY KEY (track_id, skill_id),
  CONSTRAINT fk_ts_track FOREIGN KEY (track_id) REFERENCES career_tracks (id) ON DELETE CASCADE,
  CONSTRAINT fk_ts_skill FOREIGN KEY (skill_id) REFERENCES skills (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS issued_documents (
  id INT AUTO_INCREMENT PRIMARY KEY,
  student_id INT NOT NULL,
  kind ENUM('transcript', 'enrollment') NOT NULL,
  serial VARCHAR(40) NOT NULL,
  payload_hash CHAR(64) NOT NULL,
  signature CHAR(64) NOT NULL,
  payload_json MEDIUMTEXT NOT NULL,
  issued_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_document_serial (serial),
  KEY idx_document_student (student_id),
  CONSTRAINT fk_document_student FOREIGN KEY (student_id) REFERENCES students (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS early_warnings (
  id INT AUTO_INCREMENT PRIMARY KEY,
  student_id INT NOT NULL,
  score INT NOT NULL,
  level VARCHAR(20) NOT NULL,
  reasons_json TEXT NOT NULL,
  notified_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_warning_student (student_id, id),
  CONSTRAINT fk_radar_student FOREIGN KEY (student_id) REFERENCES students (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
