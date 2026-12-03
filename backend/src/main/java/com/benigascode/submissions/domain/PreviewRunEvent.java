package com.benigascode.submissions.domain;

import com.benigascode.identity.domain.User;
import jakarta.persistence.*;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "preview_runs")
public class PreviewRunEvent {

    @Id
    @GeneratedValue(strategy = GenerationType.AUTO)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "student_id", nullable = false)
    private User student;

    @Column(name = "exercise_id")
    private UUID exerciseId;

    @Column(name = "exercise_slug", length = 100)
    private String exerciseSlug;

    @Column(name = "compile_success", nullable = false)
    private boolean compileSuccess;

    @Column(name = "tests_passed", nullable = false)
    private int testsPassed;

    @Column(name = "total_tests", nullable = false)
    private int totalTests;

    @Column(name = "status", nullable = false, length = 20)
    private String status = "FAILED"; // PASSED, PARTIAL, FAILED, UNKNOWN

    @Column(name = "source_code", columnDefinition = "TEXT")
    private String sourceCode;

    @Column(name = "language", length = 50)
    private String language;

    @Column(name = "compile_stdout", columnDefinition = "TEXT")
    private String compileStdout;

    @Column(name = "compile_stderr", columnDefinition = "TEXT")
    private String compileStderr;

    @Column(name = "test_results_json", columnDefinition = "TEXT")
    private String testResultsJson;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt = Instant.now();

    public PreviewRunEvent() {
    }

    public PreviewRunEvent(User student, UUID exerciseId, String exerciseSlug, boolean compileSuccess, int testsPassed, int totalTests, String status, Instant createdAt) {
        this(student, exerciseId, exerciseSlug, compileSuccess, testsPassed, totalTests, status, null, null, null, null, null, createdAt);
    }

    public PreviewRunEvent(User student, UUID exerciseId, String exerciseSlug, boolean compileSuccess, int testsPassed, int totalTests, String status,
                           String sourceCode, String language, String compileStdout, String compileStderr, String testResultsJson, Instant createdAt) {
        this.student = student;
        this.exerciseId = exerciseId;
        this.exerciseSlug = exerciseSlug;
        this.compileSuccess = compileSuccess;
        this.testsPassed = testsPassed;
        this.totalTests = totalTests;
        this.status = status != null ? status : "FAILED";
        this.sourceCode = sourceCode;
        this.language = language;
        this.compileStdout = compileStdout;
        this.compileStderr = compileStderr;
        this.testResultsJson = testResultsJson;
        this.createdAt = createdAt != null ? createdAt : Instant.now();
    }

    public static String computeStatus(boolean compileSuccess, int testsPassed, int totalTests) {
        if (!compileSuccess) {
            return "FAILED";
        }
        if (totalTests <= 0) {
            return "PASSED";
        }
        if (testsPassed >= totalTests) {
            return "PASSED";
        }
        if (testsPassed > 0) {
            return "PARTIAL";
        }
        return "FAILED";
    }

    public UUID getId() {
        return id;
    }

    public User getStudent() {
        return student;
    }

    public UUID getExerciseId() {
        return exerciseId;
    }

    public String getExerciseSlug() {
        return exerciseSlug;
    }

    public boolean isCompileSuccess() {
        return compileSuccess;
    }

    public int getTestsPassed() {
        return testsPassed;
    }

    public int getTotalTests() {
        return totalTests;
    }

    public String getStatus() {
        return status;
    }

    public String getSourceCode() {
        return sourceCode;
    }

    public String getLanguage() {
        return language;
    }

    public String getCompileStdout() {
        return compileStdout;
    }

    public String getCompileStderr() {
        return compileStderr;
    }

    public String getTestResultsJson() {
        return testResultsJson;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }
}
