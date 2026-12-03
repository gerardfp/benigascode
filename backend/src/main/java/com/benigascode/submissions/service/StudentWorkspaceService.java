package com.benigascode.submissions.service;

import com.benigascode.submissions.dto.PreviewRunRequest;
import com.benigascode.submissions.dto.PreviewRunResponse;
import com.benigascode.common.exception.ResourceNotFoundException;
import com.benigascode.content.domain.Exercise;
import com.benigascode.content.domain.ExerciseVersion;
import com.benigascode.content.repository.ExerciseRepository;
import com.benigascode.content.repository.ExerciseVersionRepository;
import com.benigascode.content.service.ContentService;
import com.benigascode.content.service.ExamAccessService;
import com.benigascode.common.util.LanguageDetector;
import com.benigascode.identity.domain.Role;
import com.benigascode.identity.domain.User;
import com.benigascode.submissions.domain.PreviewRunEvent;
import com.benigascode.submissions.domain.StudentWorkspace;
import com.benigascode.submissions.dto.SaveWorkspaceRequest;
import com.benigascode.submissions.dto.StudentWorkspaceDTO;
import com.benigascode.submissions.repository.PreviewRunEventRepository;
import com.benigascode.submissions.repository.StudentWorkspaceRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.UUID;

@Service
public class StudentWorkspaceService {

    private final StudentWorkspaceRepository workspaceRepository;
    private final PreviewRunEventRepository previewRunEventRepository;
    private final ExerciseRepository exerciseRepository;
    private final ExerciseVersionRepository exerciseVersionRepository;
    private final ContentService contentService;
    private final ExamAccessService examAccessService;
    private final ObjectMapper objectMapper;

    public StudentWorkspaceService(StudentWorkspaceRepository workspaceRepository,
                                   ExerciseRepository exerciseRepository,
                                   ExerciseVersionRepository exerciseVersionRepository,
                                   ContentService contentService,
                                   ExamAccessService examAccessService) {
        this(workspaceRepository, null, exerciseRepository, exerciseVersionRepository, contentService, examAccessService, new ObjectMapper());
    }

    public StudentWorkspaceService(StudentWorkspaceRepository workspaceRepository,
                                   PreviewRunEventRepository previewRunEventRepository,
                                   ExerciseRepository exerciseRepository,
                                   ExerciseVersionRepository exerciseVersionRepository,
                                   ContentService contentService,
                                   ExamAccessService examAccessService) {
        this(workspaceRepository, previewRunEventRepository, exerciseRepository, exerciseVersionRepository, contentService, examAccessService, new ObjectMapper());
    }

    @Autowired
    public StudentWorkspaceService(StudentWorkspaceRepository workspaceRepository,
                                   PreviewRunEventRepository previewRunEventRepository,
                                   ExerciseRepository exerciseRepository,
                                   ExerciseVersionRepository exerciseVersionRepository,
                                   ContentService contentService,
                                   ExamAccessService examAccessService,
                                   ObjectMapper objectMapper) {
        this.workspaceRepository = workspaceRepository;
        this.previewRunEventRepository = previewRunEventRepository;
        this.exerciseRepository = exerciseRepository;
        this.exerciseVersionRepository = exerciseVersionRepository;
        this.contentService = contentService;
        this.examAccessService = examAccessService;
        this.objectMapper = objectMapper != null ? objectMapper : new ObjectMapper();
    }

    private Exercise resolveExercise(UUID idOrVersionId) {
        return exerciseRepository.findById(idOrVersionId)
                .or(() -> exerciseVersionRepository.findById(idOrVersionId).map(ExerciseVersion::getExercise))
                .orElseThrow(() -> new ResourceNotFoundException("Ejercicio no encontrado"));
    }

    @Transactional
    public void recordPreview(UUID exerciseId, PreviewRunRequest request, User student) {
        recordPreview(exerciseId, request, null, student);
    }

    @Transactional
    public void recordPreview(UUID exerciseId, PreviewRunRequest request, PreviewRunResponse response, User student) {
        Exercise exercise = resolveExercise(exerciseId);
        if (examAccessService != null) {
            examAccessService.assertCanAccessExercise(student, exercise, null);
        }
        Instant now = Instant.now();
        StudentWorkspace workspace = workspaceRepository.findByStudentIdAndExerciseId(student.getId(), exercise.getId())
                .orElseGet(() -> new StudentWorkspace(student, exercise, request.sourceCode(), request.language()));
        workspace.setLastPreviewAt(now);
        workspaceRepository.save(workspace);

        if (previewRunEventRepository != null && (student.getRole() == null || student.getRole() == Role.STUDENT)) {
            boolean compileSuccess = response != null && response.compileSuccess();
            int totalTests = response != null && response.testResults() != null ? response.testResults().size() : 0;
            int testsPassed = response != null && response.testResults() != null
                    ? (int) response.testResults().stream().filter(PreviewRunResponse.PreviewTestResult::passed).count()
                    : 0;
            String status = response != null
                    ? PreviewRunEvent.computeStatus(compileSuccess, testsPassed, totalTests)
                    : "UNKNOWN";
            String detectedLang = request != null ? LanguageDetector.detect(request.sourceCode(), request.language()) : null;
            String testResultsJson = null;
            if (response != null && response.testResults() != null && !response.testResults().isEmpty()) {
                try {
                    testResultsJson = objectMapper.writeValueAsString(response.testResults());
                } catch (Exception ignored) {
                }
            }
            previewRunEventRepository.save(new PreviewRunEvent(
                    student,
                    exercise.getId(),
                    exercise.getSlug(),
                    compileSuccess,
                    testsPassed,
                    totalTests,
                    status,
                    request != null ? request.sourceCode() : null,
                    detectedLang,
                    response != null ? response.compileStdout() : null,
                    response != null ? response.compileStderr() : null,
                    testResultsJson,
                    now
            ));
        }
    }

    @Transactional(readOnly = true)
    public StudentWorkspaceDTO getWorkspace(UUID exerciseIdOrVersionId, User student) {
        Exercise exercise = resolveExercise(exerciseIdOrVersionId);
        if (examAccessService != null) {
            examAccessService.assertCanAccessExercise(student, exercise, null);
        }
        return workspaceRepository.findByStudentIdAndExerciseId(student.getId(), exercise.getId())
                .map(ws -> new StudentWorkspaceDTO(exercise.getId(), ws.getSourceCode(), ws.getUpdatedAt(), false, ws.getLanguage()))
                .orElseGet(() -> {
                    ExerciseVersion version = exerciseVersionRepository.findLatestByExerciseId(exercise.getId()).orElse(null);
                    String starterCode = version != null ? contentService.resolveStarterCode(version, null) : "";
                    if (starterCode == null) {
                        starterCode = "";
                    }
                    String defaultFallback = (version != null && version.getLanguage() != null && !"multi".equalsIgnoreCase(version.getLanguage())) ? version.getLanguage() : "java";
                    String lang = LanguageDetector.detect(starterCode, defaultFallback);
                    return new StudentWorkspaceDTO(exercise.getId(), starterCode, null, true, lang);
                });
    }

    @Transactional
    public StudentWorkspaceDTO saveWorkspace(UUID exerciseIdOrVersionId, SaveWorkspaceRequest request, User student) {
        Exercise exercise = resolveExercise(exerciseIdOrVersionId);
        if (examAccessService != null) {
            examAccessService.assertCanAccessExercise(student, exercise, null);
        }
        String lang = request.language();
        if (lang == null || lang.isBlank()) {
            lang = LanguageDetector.detect(request.sourceCode());
        }
        final String detectedLang = lang;

        StudentWorkspace workspace = workspaceRepository.findByStudentIdAndExerciseId(student.getId(), exercise.getId())
                .orElseGet(() -> new StudentWorkspace(student, exercise, request.sourceCode(), detectedLang));

        workspace.setSourceCode(request.sourceCode());
        workspace.setLanguage(detectedLang);
        workspace.setUpdatedAt(Instant.now());
        workspace = workspaceRepository.save(workspace);

        return new StudentWorkspaceDTO(exercise.getId(), workspace.getSourceCode(), workspace.getUpdatedAt(), false, workspace.getLanguage());
    }
}
