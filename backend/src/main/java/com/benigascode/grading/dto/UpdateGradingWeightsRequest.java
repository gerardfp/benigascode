package com.benigascode.grading.dto;

import java.util.Map;
import java.util.UUID;

public record UpdateGradingWeightsRequest(
        Map<UUID, Double> weights
) {
}
