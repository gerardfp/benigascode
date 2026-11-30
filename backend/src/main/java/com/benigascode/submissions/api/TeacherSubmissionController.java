package com.benigascode.submissions.api;

import com.benigascode.content.repository.ExerciseVersionRepository;
import com.benigascode.submissions.repository.StudentWorkspaceRepository;
import com.benigascode.identity.service.TeacherStudentService;
import com.benigascode.identity.domain.User;
import com.benigascode.identity.service.UserService;
import com.benigascode.submissions.dto.*;
import com.benigascode.submissions.service.StudentProgressService;
import com.benigascode.submissions.service.SubmissionService;
import com.benigascode.submissions.service.TeacherSpaceActivityInsightsService;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/teacher")
@PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
public class TeacherSubmissionController {

    private final SubmissionService submissionService;
    private final StudentProgressService progressService;
    private final TeacherSpaceActivityInsightsService spaceActivityInsightsService;
    private final UserService userService;
    private final TeacherStudentService studentService;
    private final StudentWorkspaceRepository workspaceRepository;
    private final ExerciseVersionRepository exerciseVersionRepository;

    public TeacherSubmissionController(SubmissionService submissionService,
                                       StudentProgressService progressService,
                                       TeacherSpaceActivityInsightsService spaceActivityInsightsService,
                                       UserService userService,
                                       TeacherStudentService studentService,
                                       StudentWorkspaceRepository workspaceRepository,
                                       ExerciseVersionRepository exerciseVersionRepository) {
        this.studentService = studentService;
        this.workspaceRepository = workspaceRepository;
        this.exerciseVersionRepository = exerciseVersionRepository;
        this.submissionService = submissionService;
        this.progressService = progressService;
        this.spaceActivityInsightsService = spaceActivityInsightsService;
        this.userService = userService;
    }

    // 1. Insights de actividad temporal por alumno en un espacio docente
    @GetMapping("/spaces/{spaceId}/activity-insights")
    public ResponseEntity<TeacherSpaceActivityInsightsDTO> getSpaceActivityInsights(
            @PathVariable UUID spaceId,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant to) {
        User teacher = userService.getCurrentUser();
        return ResponseEntity.ok(spaceActivityInsightsService.getSpaceActivityInsights(spaceId, from, to, teacher));
    }

    // 1.1 Insights legados
    @GetMapping("/insights")
    public ResponseEntity<TeacherInsightsDTO> getTeacherInsights(
            @RequestParam(required = false) UUID courseId,
            @RequestParam(required = false) UUID groupId,
            @RequestParam(required = false) UUID studentId) {
        User teacher = userService.getCurrentUser();
        return ResponseEntity.ok(progressService.getTeacherInsights(courseId, groupId, studentId, teacher));
    }

    // 2. Explorador integral de entregas con filtros avanzados
    @GetMapping("/submissions")
    public ResponseEntity<List<TeacherSubmissionItemDTO>> getSubmissions(
            @RequestParam(required = false) UUID courseId,
            @RequestParam(required = false) UUID spaceId,
            @RequestParam(required = false) UUID groupId,
            @RequestParam(required = false) UUID studentId,
            @RequestParam(required = false) UUID exerciseId,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant since) {
        User teacher = userService.getCurrentUser();
        UUID effectiveSpaceId = spaceId != null ? spaceId : courseId;
        return ResponseEntity.ok(submissionService.getTeacherSubmissions(effectiveSpaceId, groupId, studentId, exerciseId, status, search, since, teacher));
    }

    @GetMapping("/preview-activity")
    @org.springframework.transaction.annotation.Transactional(readOnly = true)
    public List<PreviewActivityDTO> getPreviewActivity(
            @RequestParam(required = false) UUID spaceId,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant since) {
        var studentIds = studentService.listStudents(spaceId, null, null).stream().map(s -> s.id()).toList();
        if (studentIds.isEmpty()) return List.of();
        return workspaceRepository.findByStudentIdInAndLastPreviewAtGreaterThanEqualOrderByLastPreviewAtDesc(studentIds, since)
                .stream().map(w -> new PreviewActivityDTO(w.getStudent().getId(), w.getExercise().getId(),
                        exerciseVersionRepository.findLatestByExerciseId(w.getExercise().getId())
                                .map(v -> v.getTitle()).orElse(w.getExercise().getSlug()), w.getLastPreviewAt())).toList();
    }

    // 3. Detalle completo de una entrega con código y tests
    @GetMapping("/submissions/{id}")
    public ResponseEntity<TeacherSubmissionDetailDTO> getSubmissionDetail(@PathVariable UUID id) {
        User teacher = userService.getCurrentUser();
        return ResponseEntity.ok(submissionService.getTeacherSubmissionDetail(id, teacher));
    }

    // Endpoints por espacio docente y legados por compatibilidad
    @GetMapping({"/spaces/{id}/submissions", "/courses/{id}/submissions"})
    public ResponseEntity<List<SubmissionDTO>> getSubmissionsForSpace(@PathVariable UUID id) {
        User teacher = userService.getCurrentUser();
        return ResponseEntity.ok(submissionService.getSubmissionsForCourse(id, teacher));
    }

    @GetMapping({"/spaces/{id}/progress", "/courses/{id}/progress"})
    public ResponseEntity<List<StudentProgressDTO>> getSpaceProgress(@PathVariable UUID id) {
        User teacher = userService.getCurrentUser();
        return ResponseEntity.ok(progressService.getCourseProgress(id, teacher));
    }

    @GetMapping("/students/{studentId}/progress")
    public ResponseEntity<List<StudentProgressDTO>> getStudentProgress(@PathVariable UUID studentId) {
        User teacher = userService.getCurrentUser();
        return ResponseEntity.ok(progressService.getStudentProgress(studentId, teacher));
    }
}
