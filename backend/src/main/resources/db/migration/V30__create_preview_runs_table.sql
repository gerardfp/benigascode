-- V30: Registrar historico ligero de ejecuciones de prueba (preview-runs) para Insights del Profesor
CREATE TABLE IF NOT EXISTS preview_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    exercise_id UUID REFERENCES exercises(id) ON DELETE SET NULL,
    exercise_slug VARCHAR(100),
    compile_success BOOLEAN NOT NULL DEFAULT FALSE,
    tests_passed INT NOT NULL DEFAULT 0,
    total_tests INT NOT NULL DEFAULT 0,
    status VARCHAR(20) NOT NULL DEFAULT 'UNKNOWN',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_preview_runs_student_created ON preview_runs(student_id, created_at);
CREATE INDEX IF NOT EXISTS idx_preview_runs_created_at ON preview_runs(created_at);
CREATE INDEX IF NOT EXISTS idx_preview_runs_exercise_id ON preview_runs(exercise_id);
CREATE INDEX IF NOT EXISTS idx_preview_runs_exercise_slug ON preview_runs(exercise_slug);

-- Backfill inicial a partir de last_preview_at existente en student_workspaces
INSERT INTO preview_runs (id, student_id, exercise_id, exercise_slug, compile_success, tests_passed, total_tests, status, created_at)
SELECT
    gen_random_uuid(),
    sw.student_id,
    sw.exercise_id,
    e.slug,
    COALESCE(sp.best_score > 0, FALSE),
    COALESCE(sp.tests_passed, 0),
    COALESCE(sp.total_tests, 0),
    CASE
        WHEN sp.best_score >= 100 THEN 'PASSED'
        WHEN sp.tests_passed > 0 OR sp.best_score > 0 THEN 'PARTIAL'
        ELSE 'UNKNOWN'
    END,
    sw.last_preview_at
FROM student_workspaces sw
LEFT JOIN exercises e ON e.id = sw.exercise_id
LEFT JOIN student_progress sp ON sp.student_id = sw.student_id AND sp.exercise_id = sw.exercise_id AND sp.activity_id IS NULL
WHERE sw.last_preview_at IS NOT NULL;
