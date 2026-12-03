package com.benigascode.grading.dto;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public record CollectionGradingMatrixDTO(
        UUID spaceId,
        String spaceName,
        UUID collectionId,
        String collectionTitle,
        String collectionSlug,
        boolean examMode,
        List<GradingExerciseColumnDTO> exercises,
        List<GradingStudentRowDTO> students,
        double totalAverageGrade
) {
    public record GradingExerciseColumnDTO(
            UUID exerciseId,
            String exerciseSlug,
            String exerciseTitle,
            int orderIndex,
            double weight,
            int configuredTotalTests,
            double averageGrade
    ) {
    }

    public record GradingStudentRowDTO(
            UUID studentId,
            String username,
            String fullName,
            String avatarUrl,
            Map<UUID, GradingCellDTO> cells,
            double averageGrade
    ) {
    }

    public record GradingCellDTO(
            UUID exerciseId,
            UUID latestSubmissionId,
            Instant latestSubmittedAt,
            Integer attemptNumber,
            String language,
            String submissionStatus,
            String evaluationStatus,
            Boolean compileSuccess,
            int testsPassed,
            int totalTests,
            int submissionCount,
            int previewCount,
            double autoGrade,
            Double manualGrade,
            double effectiveGrade
    ) {
    }
}
