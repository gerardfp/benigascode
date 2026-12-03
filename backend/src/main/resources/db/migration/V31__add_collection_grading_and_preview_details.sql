-- V31: Soporte de calificacion de colecciones (ponderaciones y notas manuales) y detalle completo en preview_runs

ALTER TABLE preview_runs ADD COLUMN IF NOT EXISTS source_code TEXT;
ALTER TABLE preview_runs ADD COLUMN IF NOT EXISTS language VARCHAR(50);
ALTER TABLE preview_runs ADD COLUMN IF NOT EXISTS compile_stdout TEXT;
ALTER TABLE preview_runs ADD COLUMN IF NOT EXISTS compile_stderr TEXT;
ALTER TABLE preview_runs ADD COLUMN IF NOT EXISTS test_results_json TEXT;

CREATE TABLE IF NOT EXISTS collection_grading_weights (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    teaching_space_id UUID NOT NULL REFERENCES teaching_spaces(id) ON DELETE CASCADE,
    collection_id UUID NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
    exercise_id UUID NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
    weight NUMERIC(8, 4) NOT NULL DEFAULT 1.0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_collection_grading_weights UNIQUE (teaching_space_id, collection_id, exercise_id)
);

CREATE INDEX IF NOT EXISTS idx_col_grading_weights_space_col
    ON collection_grading_weights(teaching_space_id, collection_id);

CREATE TABLE IF NOT EXISTS collection_grade_overrides (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    teaching_space_id UUID NOT NULL REFERENCES teaching_spaces(id) ON DELETE CASCADE,
    collection_id UUID NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    exercise_id UUID NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
    manual_grade NUMERIC(5, 2) NOT NULL,
    updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_collection_grade_overrides UNIQUE (teaching_space_id, collection_id, student_id, exercise_id)
);

CREATE INDEX IF NOT EXISTS idx_col_grade_overrides_space_col
    ON collection_grade_overrides(teaching_space_id, collection_id);
