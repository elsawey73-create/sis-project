-- Student chat history and the daily question counter.
-- Predictions are computed on request and are not stored.
-- Safe to run again: tables are created only when missing.

CREATE TABLE IF NOT EXISTS chat_messages (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  student_id INT NOT NULL,
  role ENUM('user', 'assistant') NOT NULL,
  content TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_chat_student (student_id, id),
  CONSTRAINT fk_chat_student FOREIGN KEY (student_id) REFERENCES students (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS chat_usage (
  student_id INT NOT NULL,
  usage_date DATE NOT NULL,
  message_count INT NOT NULL DEFAULT 0,
  PRIMARY KEY (student_id, usage_date),
  CONSTRAINT fk_chat_usage_student FOREIGN KEY (student_id) REFERENCES students (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
