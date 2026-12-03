package com.benigascode.grading.dto;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record StudentExerciseTimelineDTO(
        UUID studentId,
        String studentName,
        String studentUsername,
        UUID exerciseId,
        String exerciseTitle,
        String exerciseSlug,
        String currentWorkspaceCode,
        String currentWorkspaceLanguage,
        Instant currentWorkspaceUpdatedAt,
        List<TimelineEventDTO> events,
        int latestSubmissionIndex
) {
    public record TimelineEventDTO(
            UUID id,
            String eventType, // "SUBMISSION" | "PREVIEW"
            Instant createdAt,
            Integer sequenceNumber, // attemptNumber for SUBMISSION, preview # for PREVIEW
            String language,
            String sourceCode,
            String submissionStatus,
            String evaluationStatus,
            Boolean compileSuccess,
            String compileStdout,
            String compileStderr,
            int testsPassed,
            int totalTests,
            Double autoGrade,
            List<TimelineTestResultDTO> testResults
    ) {
    }

    public record TimelineTestResultDTO(
            String testId,
            String testName,
            boolean isPublic,
            String status,
            int durationMs,
            String input,
            String expectedOutput,
            String actualOutput,
            String stderr
    ) {
    }
}
