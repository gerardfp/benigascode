package com.benigascode.grading.dto;

import java.util.List;
import java.util.UUID;

public record BulkReevaluateResponse(
        int queuedCount,
        List<UUID> submissionIds
) {
}
