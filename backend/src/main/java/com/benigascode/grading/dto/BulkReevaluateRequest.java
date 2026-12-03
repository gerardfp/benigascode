package com.benigascode.grading.dto;

import java.util.UUID;

public record BulkReevaluateRequest(
        UUID studentId,
        UUID exerciseId
) {
}
