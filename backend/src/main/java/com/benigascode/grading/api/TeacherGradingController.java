package com.benigascode.grading.api;

import com.benigascode.grading.dto.*;
import com.benigascode.grading.service.CollectionGradingService;
import com.benigascode.identity.domain.User;
import com.benigascode.identity.service.UserService;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

@RestController
@RequestMapping("/api/v1/teacher/grading")
@PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
public class TeacherGradingController {

    private final CollectionGradingService gradingService;
    private final UserService userService;

    public TeacherGradingController(CollectionGradingService gradingService, UserService userService) {
        this.gradingService = gradingService;
        this.userService = userService;
    }

    @GetMapping("/spaces/{spaceId}/collections/{collectionId}")
    public ResponseEntity<CollectionGradingMatrixDTO> getGradingMatrix(
            @PathVariable UUID spaceId,
            @PathVariable UUID collectionId) {
        User teacher = userService.getCurrentUser();
        return ResponseEntity.ok(gradingService.getGradingMatrix(spaceId, collectionId, teacher));
    }

    @PutMapping("/spaces/{spaceId}/collections/{collectionId}/weights")
    public ResponseEntity<CollectionGradingMatrixDTO> updateWeights(
            @PathVariable UUID spaceId,
            @PathVariable UUID collectionId,
            @RequestBody UpdateGradingWeightsRequest request) {
        User teacher = userService.getCurrentUser();
        return ResponseEntity.ok(gradingService.updateWeights(spaceId, collectionId, request, teacher));
    }

    @PutMapping("/spaces/{spaceId}/collections/{collectionId}/students/{studentId}/exercises/{exerciseId}/grade")
    public ResponseEntity<Void> setManualGrade(
            @PathVariable UUID spaceId,
            @PathVariable UUID collectionId,
            @PathVariable UUID studentId,
            @PathVariable UUID exerciseId,
            @RequestBody SetManualGradeRequest request) {
        User teacher = userService.getCurrentUser();
        gradingService.setManualGrade(spaceId, collectionId, studentId, exerciseId,
                request != null ? request.manualGrade() : null, teacher);
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/spaces/{spaceId}/collections/{collectionId}/students/{studentId}/exercises/{exerciseId}/grade")
    public ResponseEntity<Void> clearManualGrade(
            @PathVariable UUID spaceId,
            @PathVariable UUID collectionId,
            @PathVariable UUID studentId,
            @PathVariable UUID exerciseId) {
        User teacher = userService.getCurrentUser();
        gradingService.setManualGrade(spaceId, collectionId, studentId, exerciseId, null, teacher);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/spaces/{spaceId}/collections/{collectionId}/reevaluate")
    public ResponseEntity<BulkReevaluateResponse> reevaluate(
            @PathVariable UUID spaceId,
            @PathVariable UUID collectionId,
            @RequestBody(required = false) BulkReevaluateRequest request) {
        User teacher = userService.getCurrentUser();
        UUID studentId = request != null ? request.studentId() : null;
        UUID exerciseId = request != null ? request.exerciseId() : null;
        return ResponseEntity.ok(gradingService.bulkReevaluate(spaceId, collectionId, studentId, exerciseId, teacher));
    }

    @GetMapping("/students/{studentId}/exercises/{exerciseId}/timeline")
    public ResponseEntity<StudentExerciseTimelineDTO> getStudentExerciseTimeline(
            @PathVariable UUID studentId,
            @PathVariable UUID exerciseId) {
        User teacher = userService.getCurrentUser();
        return ResponseEntity.ok(gradingService.getStudentExerciseTimeline(studentId, exerciseId, teacher));
    }
}
