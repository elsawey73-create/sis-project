-- Advisor role support, rooms, coursework, and warnings.
-- Existing rows are kept. New enrollment approvals default to approved.
-- Safe to run again.

CREATE TABLE IF NOT EXISTS rooms (
  id INT AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(40) NOT NULL,
  building VARCHAR(120) NOT NULL,
  floor_label VARCHAR(40) NULL,
  name_ar VARCHAR(200) NULL,
  name_en VARCHAR(200) NULL,
  UNIQUE KEY uq_rooms_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS advisor_students (
  advisor_id INT NOT NULL,
  student_id INT NOT NULL,
  assigned_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (student_id),
  KEY idx_advisor_students (advisor_id),
  CONSTRAINT fk_advisor_user FOREIGN KEY (advisor_id) REFERENCES users (id),
  CONSTRAINT fk_advisor_student FOREIGN KEY (student_id) REFERENCES students (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS academic_warnings (
  id INT AUTO_INCREMENT PRIMARY KEY,
  student_id INT NOT NULL,
  advisor_id INT NOT NULL,
  level VARCHAR(20) NOT NULL,
  message VARCHAR(500) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_warnings_student (student_id),
  CONSTRAINT fk_warn_student FOREIGN KEY (student_id) REFERENCES students (user_id),
  CONSTRAINT fk_warn_advisor FOREIGN KEY (advisor_id) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS assignments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  offering_id INT NOT NULL,
  title VARCHAR(200) NOT NULL,
  body TEXT NULL,
  due_at DATETIME NULL,
  created_by INT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_assignments_offering (offering_id),
  CONSTRAINT fk_asg_offering FOREIGN KEY (offering_id) REFERENCES course_offerings (id) ON DELETE CASCADE,
  CONSTRAINT fk_asg_author FOREIGN KEY (created_by) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS assignment_submissions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  assignment_id INT NOT NULL,
  student_id INT NOT NULL,
  note TEXT NULL,
  file_name VARCHAR(200) NULL,
  file_mime VARCHAR(80) NULL,
  file_blob MEDIUMBLOB NULL,
  grade DECIMAL(5,2) NULL,
  submitted_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_submission (assignment_id, student_id),
  CONSTRAINT fk_sub_assignment FOREIGN KEY (assignment_id) REFERENCES assignments (id) ON DELETE CASCADE,
  CONSTRAINT fk_sub_student FOREIGN KEY (student_id) REFERENCES students (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS quizzes (
  id INT AUTO_INCREMENT PRIMARY KEY,
  offering_id INT NOT NULL,
  title VARCHAR(200) NOT NULL,
  opens_at DATETIME NULL,
  closes_at DATETIME NULL,
  created_by INT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_quizzes_offering (offering_id),
  CONSTRAINT fk_quiz_offering FOREIGN KEY (offering_id) REFERENCES course_offerings (id) ON DELETE CASCADE,
  CONSTRAINT fk_quiz_author FOREIGN KEY (created_by) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS quiz_questions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  quiz_id INT NOT NULL,
  kind ENUM('mcq', 'tf') NOT NULL,
  prompt VARCHAR(500) NOT NULL,
  choices_json TEXT NULL,
  answer VARCHAR(200) NOT NULL,
  KEY idx_quiz_q (quiz_id),
  CONSTRAINT fk_qq_quiz FOREIGN KEY (quiz_id) REFERENCES quizzes (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS quiz_attempts (
  id INT AUTO_INCREMENT PRIMARY KEY,
  quiz_id INT NOT NULL,
  student_id INT NOT NULL,
  score DECIMAL(5,2) NOT NULL,
  answers_json TEXT NULL,
  submitted_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_attempt (quiz_id, student_id),
  CONSTRAINT fk_attempt_quiz FOREIGN KEY (quiz_id) REFERENCES quizzes (id) ON DELETE CASCADE,
  CONSTRAINT fk_attempt_student FOREIGN KEY (student_id) REFERENCES students (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS lecture_materials (
  id INT AUTO_INCREMENT PRIMARY KEY,
  offering_id INT NOT NULL,
  title VARCHAR(200) NOT NULL,
  file_name VARCHAR(200) NULL,
  file_mime VARCHAR(80) NULL,
  file_blob MEDIUMBLOB NULL,
  created_by INT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_materials_offering (offering_id),
  CONSTRAINT fk_mat_offering FOREIGN KEY (offering_id) REFERENCES course_offerings (id) ON DELETE CASCADE,
  CONSTRAINT fk_mat_author FOREIGN KEY (created_by) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS chat_feedback (
  message_id BIGINT NOT NULL PRIMARY KEY,
  student_id INT NOT NULL,
  vote TINYINT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_feedback_student FOREIGN KEY (student_id) REFERENCES students (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
