ALTER TABLE collections ADD COLUMN IF NOT EXISTS exam_mode BOOLEAN NOT NULL DEFAULT FALSE;
CREATE INDEX IF NOT EXISTS idx_collections_exam_mode ON collections(exam_mode) WHERE exam_mode = TRUE;
