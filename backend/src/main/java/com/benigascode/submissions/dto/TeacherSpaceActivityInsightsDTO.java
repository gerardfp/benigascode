package com.benigascode.submissions.dto;

import com.benigascode.learning.dto.TagDTO;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record TeacherSpaceActivityInsightsDTO(
    UUID spaceId,
    String spaceName,
    Instant spaceCreatedAt,
    List<StudentSeries> students
) {
    public record StudentSeries(
        UUID id,
        String fullName,
        String username,
        Instant createdAt,
        List<TagDTO> tags,
        List<ActivityEvent> events
    ) {}

    public record ActivityEvent(
        String exerciseKey,
        String type,   // SUBMISSION | PREVIEW
        String status, // PASSED | PARTIAL | FAILED | UNKNOWN
        long timestampMs
    ) {}
}
