package com.benigascode.grading.service;

import com.benigascode.common.exception.AccessDeniedException;
import com.benigascode.common.exception.ResourceNotFoundException;
import com.benigascode.common.exception.ValidationException;
import com.benigascode.content.domain.Collection;
import com.benigascode.content.domain.CollectionVersion;
import com.benigascode.content.domain.Exercise;
import com.benigascode.content.domain.ExerciseVersion;
import com.benigascode.content.repository.CollectionRepository;
import com.benigascode.content.repository.CollectionVersionRepository;
import com.benigascode.content.repository.ExerciseRepository;
import com.benigascode.content.repository.ExerciseVersionRepository;
import com.benigascode.evaluation.domain.Evaluation;
import com.benigascode.evaluation.domain.TestResult;
import com.benigascode.evaluation.repository.EvaluationRepository;
import com.benigascode.evaluation.repository.TestResultRepository;
import com.benigascode.evaluation.service.EvaluationService;
import com.benigascode.grading.domain.CollectionGradeOverride;
import com.benigascode.grading.domain.CollectionGradingWeight;
import com.benigascode.grading.dto.BulkReevaluateResponse;
import com.benigascode.grading.dto.CollectionGradingMatrixDTO;
import com.benigascode.grading.dto.CollectionGradingMatrixDTO.GradingCellDTO;
import com.benigascode.grading.dto.CollectionGradingMatrixDTO.GradingExerciseColumnDTO;
import com.benigascode.grading.dto.CollectionGradingMatrixDTO.GradingStudentRowDTO;
import com.benigascode.grading.dto.StudentExerciseTimelineDTO;
import com.benigascode.grading.dto.StudentExerciseTimelineDTO.TimelineEventDTO;
import com.benigascode.grading.dto.StudentExerciseTimelineDTO.TimelineTestResultDTO;
import com.benigascode.grading.dto.UpdateGradingWeightsRequest;
import com.benigascode.grading.repository.CollectionGradeOverrideRepository;
import com.benigascode.grading.repository.CollectionGradingWeightRepository;
import com.benigascode.identity.domain.Role;
import com.benigascode.identity.domain.User;
import com.benigascode.identity.repository.UserRepository;
import com.benigascode.learning.domain.TeachingSpace;
import com.benigascode.learning.repository.TeachingSpaceRepository;
import com.benigascode.learning.service.ContextService;
import com.benigascode.submissions.domain.PreviewRunEvent;
import com.benigascode.submissions.domain.StudentWorkspace;
import com.benigascode.submissions.domain.Submission;
import com.benigascode.submissions.dto.PreviewRunResponse;
import com.benigascode.submissions.repository.PreviewRunEventRepository;
import com.benigascode.submissions.repository.StudentWorkspaceRepository;
import com.benigascode.submissions.repository.SubmissionRepository;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Duration;
import java.time.Instant;
import java.util.*;

@Service
public class CollectionGradingService {

    private final TeachingSpaceRepository teachingSpaceRepository;
    private final CollectionRepository collectionRepository;
    private final CollectionVersionRepository collectionVersionRepository;
    private final ExerciseRepository exerciseRepository;
    private final ExerciseVersionRepository exerciseVersionRepository;
    private final ContextService contextService;
    private final UserRepository userRepository;
    private final SubmissionRepository submissionRepository;
    private final EvaluationRepository evaluationRepository;
    private final TestResultRepository testResultRepository;
    private final PreviewRunEventRepository previewRunEventRepository;
    private final StudentWorkspaceRepository workspaceRepository;
    private final CollectionGradingWeightRepository weightRepository;
    private final CollectionGradeOverrideRepository overrideRepository;
    private final EvaluationService evaluationService;
    private final ObjectMapper objectMapper;

    public CollectionGradingService(TeachingSpaceRepository teachingSpaceRepository,
                                    CollectionRepository collectionRepository,
                                    CollectionVersionRepository collectionVersionRepository,
                                    ExerciseRepository exerciseRepository,
                                    ExerciseVersionRepository exerciseVersionRepository,
                                    ContextService contextService,
                                    UserRepository userRepository,
                                    SubmissionRepository submissionRepository,
                                    EvaluationRepository evaluationRepository,
                                    TestResultRepository testResultRepository,
                                    PreviewRunEventRepository previewRunEventRepository,
                                    StudentWorkspaceRepository workspaceRepository,
                                    CollectionGradingWeightRepository weightRepository,
                                    CollectionGradeOverrideRepository overrideRepository,
                                    EvaluationService evaluationService,
                                    ObjectMapper objectMapper) {
        this.teachingSpaceRepository = teachingSpaceRepository;
        this.collectionRepository = collectionRepository;
        this.collectionVersionRepository = collectionVersionRepository;
        this.exerciseRepository = exerciseRepository;
        this.exerciseVersionRepository = exerciseVersionRepository;
        this.contextService = contextService;
        this.userRepository = userRepository;
        this.submissionRepository = submissionRepository;
        this.evaluationRepository = evaluationRepository;
        this.testResultRepository = testResultRepository;
        this.previewRunEventRepository = previewRunEventRepository;
        this.workspaceRepository = workspaceRepository;
        this.weightRepository = weightRepository;
        this.overrideRepository = overrideRepository;
        this.evaluationService = evaluationService;
        this.objectMapper = objectMapper;
    }

    private void assertTeacherOrAdmin(User user) {
        if (user == null || (user.getRole() != Role.TEACHER && user.getRole() != Role.ADMIN)) {
            throw new AccessDeniedException("Operación restringida a profesores");
        }
    }

    private record ResolvedExerciseInfo(
            UUID exerciseId,
            String slug,
            String title,
            int orderIndex,
            int configuredTotalTests
    ) {
    }

    private record TestCaseMeta(
            String id,
            String name,
            boolean isPublic,
            String input,
            String expectedOutput
    ) {
    }

    private record ComputedMetrics(
            int testsPassed,
            int totalTests,
            double autoGrade
    ) {
    }

    private record StudentExerciseKey(UUID studentId, UUID exerciseId) {
    }

    @Transactional(readOnly = true)
    public CollectionGradingMatrixDTO getGradingMatrix(UUID spaceId, UUID collectionId, User teacher) {
        assertTeacherOrAdmin(teacher);

        TeachingSpace space = teachingSpaceRepository.findById(spaceId)
                .orElseThrow(() -> new ResourceNotFoundException("Espacio docente no encontrado: " + spaceId));

        Collection collection = collectionRepository.findById(collectionId)
                .orElseThrow(() -> new ResourceNotFoundException("Colección no encontrada: " + collectionId));

        Optional<CollectionVersion> cvOpt = collectionVersionRepository.findLatestByCollectionId(collection.getId());
        String collectionTitle = cvOpt.map(CollectionVersion::getTitle)
                .filter(t -> !t.isBlank())
                .orElse(collection.getSlug());

        List<ResolvedExerciseInfo> resolvedExercises = resolveCollectionExercises(cvOpt.orElse(null));
        Set<UUID> colExerciseIds = new LinkedHashSet<>();
        Map<String, UUID> slugToExerciseId = new HashMap<>();
        for (ResolvedExerciseInfo ex : resolvedExercises) {
            colExerciseIds.add(ex.exerciseId());
            if (ex.slug() != null && !ex.slug().isBlank()) {
                slugToExerciseId.put(ex.slug().trim().toLowerCase(Locale.ROOT), ex.exerciseId());
            }
        }

        // Pesos persistidos (por defecto 1.0 para todos los ejercicios)
        Map<UUID, Double> weightsByEx = new HashMap<>();
        for (CollectionGradingWeight w : weightRepository.findByTeachingSpaceIdAndCollectionId(spaceId, collectionId)) {
            if (w.getWeight() != null) {
                weightsByEx.put(w.getExerciseId(), w.getWeight().doubleValue());
            }
        }

        // Notas manuales persistidas
        Map<StudentExerciseKey, Double> manualOverrides = new HashMap<>();
        for (CollectionGradeOverride ov : overrideRepository.findByTeachingSpaceIdAndCollectionId(spaceId, collectionId)) {
            if (ov.getManualGrade() != null) {
                manualOverrides.put(
                        new StudentExerciseKey(ov.getStudentId(), ov.getExerciseId()),
                        ov.getManualGrade().doubleValue()
                );
            }
        }

        // Alumnos del espacio ordenados alfabéticamente
        List<User> students = new ArrayList<>(contextService.resolveStudentsForSpace(space));
        students.sort(Comparator.comparing(
                u -> u.getFullName() != null ? u.getFullName().toLowerCase(Locale.ROOT) : (u.getUsername() != null ? u.getUsername().toLowerCase(Locale.ROOT) : ""),
                Comparator.naturalOrder()
        ));

        List<UUID> studentIds = students.stream().map(User::getId).toList();

        Map<StudentExerciseKey, Submission> latestSubByCell = new HashMap<>();
        Map<StudentExerciseKey, Integer> subCountByCell = new HashMap<>();
        Map<StudentExerciseKey, Integer> previewCountByCell = new HashMap<>();

        if (!studentIds.isEmpty() && !colExerciseIds.isEmpty()) {
            Instant farFuture = Instant.now().plus(Duration.ofDays(3650));
            List<Submission> submissions = submissionRepository.findForStudentsInWindow(studentIds, Instant.EPOCH, farFuture);
            for (Submission s : submissions) {
                UUID stId = s.getStudent().getId();
                UUID exId = resolveSubmissionExerciseId(s, colExerciseIds, slugToExerciseId);
                if (exId == null) continue;

                StudentExerciseKey key = new StudentExerciseKey(stId, exId);
                subCountByCell.merge(key, 1, Integer::sum);

                Submission prev = latestSubByCell.get(key);
                if (isNewerSubmission(s, prev)) {
                    latestSubByCell.put(key, s);
                }
            }

            List<PreviewRunEvent> previews = previewRunEventRepository.findForStudentsInWindow(studentIds, Instant.EPOCH, farFuture);
            for (PreviewRunEvent p : previews) {
                UUID stId = p.getStudent().getId();
                UUID exId = resolvePreviewExerciseId(p, colExerciseIds, slugToExerciseId);
                if (exId == null) continue;

                StudentExerciseKey key = new StudentExerciseKey(stId, exId);
                previewCountByCell.merge(key, 1, Integer::sum);
            }
        }

        // Cargar última evaluación y resultados de tests en bloque para los últimos envíos
        Map<UUID, Evaluation> latestEvalBySubId = new HashMap<>();
        Map<UUID, List<TestResult>> testResultsByEvalId = new HashMap<>();

        if (!latestSubByCell.isEmpty()) {
            List<UUID> latestSubIds = latestSubByCell.values().stream().map(Submission::getId).toList();
            List<Evaluation> evals = evaluationRepository.findBySubmissionIdInOrderByCreatedAtDesc(latestSubIds);
            for (Evaluation ev : evals) {
                latestEvalBySubId.putIfAbsent(ev.getSubmission().getId(), ev);
            }
            if (!latestEvalBySubId.isEmpty()) {
                List<UUID> evalIds = latestEvalBySubId.values().stream().map(Evaluation::getId).toList();
                for (TestResult tr : testResultRepository.findByEvaluationIdIn(evalIds)) {
                    testResultsByEvalId.computeIfAbsent(tr.getEvaluation().getId(), k -> new ArrayList<>()).add(tr);
                }
            }
        }

        // Calcular suma de pesos efectiva
        double rawWeightSum = 0.0;
        for (ResolvedExerciseInfo ex : resolvedExercises) {
            double w = weightsByEx.getOrDefault(ex.exerciseId(), 1.0);
            if (w > 0) rawWeightSum += w;
        }
        boolean useFallbackEqualWeights = rawWeightSum <= 0.0 && !resolvedExercises.isEmpty();
        double effectiveWeightSum = useFallbackEqualWeights ? resolvedExercises.size() : rawWeightSum;

        // Acumuladores para medias por ejercicio y media total
        Map<UUID, Double> sumGradeByExercise = new HashMap<>();
        for (ResolvedExerciseInfo ex : resolvedExercises) {
            sumGradeByExercise.put(ex.exerciseId(), 0.0);
        }

        double sumStudentWeightedGrades = 0.0;
        List<GradingStudentRowDTO> studentRows = new ArrayList<>(students.size());

        for (User st : students) {
            Map<UUID, GradingCellDTO> cells = new LinkedHashMap<>();
            double weightedSumForStudent = 0.0;

            for (ResolvedExerciseInfo ex : resolvedExercises) {
                StudentExerciseKey key = new StudentExerciseKey(st.getId(), ex.exerciseId());
                Submission latestSub = latestSubByCell.get(key);
                int subCount = subCountByCell.getOrDefault(key, 0);
                int prevCount = previewCountByCell.getOrDefault(key, 0);
                Double manualGrade = manualOverrides.get(key);

                GradingCellDTO cell;
                if (latestSub == null) {
                    double autoGrade = 0.0;
                    double effectiveGrade = manualGrade != null ? round2(manualGrade) : autoGrade;
                    cell = new GradingCellDTO(
                            ex.exerciseId(),
                            null,
                            null,
                            null,
                            null,
                            null,
                            null,
                            null,
                            0,
                            ex.configuredTotalTests(),
                            subCount,
                            prevCount,
                            autoGrade,
                            manualGrade != null ? round2(manualGrade) : null,
                            effectiveGrade
                    );
                } else {
                    Evaluation eval = latestEvalBySubId.get(latestSub.getId());
                    List<TestResult> trList = eval != null
                            ? testResultsByEvalId.getOrDefault(eval.getId(), List.of())
                            : List.of();
                    ComputedMetrics metrics = computeMetrics(eval, trList, ex.configuredTotalTests());
                    String evalStatus = eval != null ? eval.getStatus() : latestSub.getStatus();
                    Boolean compileSuccess = eval != null ? eval.getCompileSuccess() : null;
                    double effectiveGrade = manualGrade != null ? round2(manualGrade) : metrics.autoGrade();

                    cell = new GradingCellDTO(
                            ex.exerciseId(),
                            latestSub.getId(),
                            latestSub.getCreatedAt(),
                            latestSub.getAttemptNumber(),
                            latestSub.getLanguage(),
                            latestSub.getStatus(),
                            evalStatus,
                            compileSuccess,
                            metrics.testsPassed(),
                            metrics.totalTests(),
                            subCount,
                            prevCount,
                            metrics.autoGrade(),
                            manualGrade != null ? round2(manualGrade) : null,
                            effectiveGrade
                    );
                }

                cells.put(ex.exerciseId(), cell);
                sumGradeByExercise.merge(ex.exerciseId(), cell.effectiveGrade(), Double::sum);

                double w = useFallbackEqualWeights ? 1.0 : Math.max(0.0, weightsByEx.getOrDefault(ex.exerciseId(), 1.0));
                weightedSumForStudent += w * cell.effectiveGrade();
            }

            double studentUnroundedAvg = effectiveWeightSum > 0.0
                    ? (weightedSumForStudent / effectiveWeightSum)
                    : 0.0;
            sumStudentWeightedGrades += studentUnroundedAvg;

            studentRows.add(new GradingStudentRowDTO(
                    st.getId(),
                    st.getUsername(),
                    st.getFullName(),
                    st.getAvatarUrl(),
                    cells,
                    round2(studentUnroundedAvg)
            ));
        }

        int studentCount = students.size();
        List<GradingExerciseColumnDTO> exerciseCols = new ArrayList<>(resolvedExercises.size());
        for (ResolvedExerciseInfo ex : resolvedExercises) {
            double weight = weightsByEx.getOrDefault(ex.exerciseId(), 1.0);
            double exAvg = studentCount > 0
                    ? round2(sumGradeByExercise.getOrDefault(ex.exerciseId(), 0.0) / studentCount)
                    : 0.0;
            exerciseCols.add(new GradingExerciseColumnDTO(
                    ex.exerciseId(),
                    ex.slug(),
                    ex.title(),
                    ex.orderIndex(),
                    weight,
                    ex.configuredTotalTests(),
                    exAvg
            ));
        }

        double totalAverage = (studentCount > 0 && !resolvedExercises.isEmpty())
                ? round2(sumStudentWeightedGrades / studentCount)
                : 0.0;

        return new CollectionGradingMatrixDTO(
                space.getId(),
                space.getName(),
                collection.getId(),
                collectionTitle,
                collection.getSlug(),
                collection.isExamMode(),
                exerciseCols,
                studentRows,
                totalAverage
        );
    }

    @Transactional
    public CollectionGradingMatrixDTO updateWeights(UUID spaceId, UUID collectionId, UpdateGradingWeightsRequest request, User teacher) {
        assertTeacherOrAdmin(teacher);

        if (!teachingSpaceRepository.existsById(spaceId)) {
            throw new ResourceNotFoundException("Espacio docente no encontrado: " + spaceId);
        }
        if (!collectionRepository.existsById(collectionId)) {
            throw new ResourceNotFoundException("Colección no encontrada: " + collectionId);
        }

        if (request == null || request.weights() == null || request.weights().isEmpty()) {
            weightRepository.deleteByTeachingSpaceIdAndCollectionId(spaceId, collectionId);
            return getGradingMatrix(spaceId, collectionId, teacher);
        }

        for (Map.Entry<UUID, Double> entry : request.weights().entrySet()) {
            UUID exerciseId = entry.getKey();
            Double val = entry.getValue();
            if (exerciseId == null || val == null) continue;
            if (Double.isNaN(val) || Double.isInfinite(val) || val < 0.0) {
                throw new ValidationException("La ponderación no puede ser negativa");
            }
            BigDecimal bd = BigDecimal.valueOf(val).setScale(4, RoundingMode.HALF_UP);
            CollectionGradingWeight entity = weightRepository
                    .findByTeachingSpaceIdAndCollectionIdAndExerciseId(spaceId, collectionId, exerciseId)
                    .orElseGet(() -> new CollectionGradingWeight(spaceId, collectionId, exerciseId, bd));
            entity.setWeight(bd);
            entity.setUpdatedAt(Instant.now());
            weightRepository.save(entity);
        }

        return getGradingMatrix(spaceId, collectionId, teacher);
    }

    @Transactional
    public void setManualGrade(UUID spaceId, UUID collectionId, UUID studentId, UUID exerciseId, Double manualGrade, User teacher) {
        assertTeacherOrAdmin(teacher);

        if (!teachingSpaceRepository.existsById(spaceId)) {
            throw new ResourceNotFoundException("Espacio docente no encontrado: " + spaceId);
        }
        if (!collectionRepository.existsById(collectionId)) {
            throw new ResourceNotFoundException("Colección no encontrada: " + collectionId);
        }
        if (!userRepository.existsById(studentId)) {
            throw new ResourceNotFoundException("Alumno no encontrado: " + studentId);
        }
        if (!exerciseRepository.existsById(exerciseId)) {
            throw new ResourceNotFoundException("Ejercicio no encontrado: " + exerciseId);
        }

        if (manualGrade == null) {
            overrideRepository.deleteByTeachingSpaceIdAndCollectionIdAndStudentIdAndExerciseId(
                    spaceId, collectionId, studentId, exerciseId
            );
            return;
        }

        if (Double.isNaN(manualGrade) || Double.isInfinite(manualGrade) || manualGrade < 0.0 || manualGrade > 10.0) {
            throw new ValidationException("La nota manual debe estar entre 0 y 10");
        }

        BigDecimal bd = BigDecimal.valueOf(manualGrade).setScale(2, RoundingMode.HALF_UP);
        CollectionGradeOverride entity = overrideRepository
                .findByTeachingSpaceIdAndCollectionIdAndStudentIdAndExerciseId(spaceId, collectionId, studentId, exerciseId)
                .orElseGet(() -> new CollectionGradeOverride(spaceId, collectionId, studentId, exerciseId, bd, teacher.getId()));
        entity.setManualGrade(bd);
        entity.setUpdatedBy(teacher.getId());
        entity.setUpdatedAt(Instant.now());
        overrideRepository.save(entity);
    }

    @Transactional
    public BulkReevaluateResponse bulkReevaluate(UUID spaceId, UUID collectionId, UUID studentId, UUID exerciseId, User teacher) {
        assertTeacherOrAdmin(teacher);

        TeachingSpace space = teachingSpaceRepository.findById(spaceId)
                .orElseThrow(() -> new ResourceNotFoundException("Espacio docente no encontrado: " + spaceId));
        Collection collection = collectionRepository.findById(collectionId)
                .orElseThrow(() -> new ResourceNotFoundException("Colección no encontrada: " + collectionId));

        CollectionVersion cv = collectionVersionRepository.findLatestByCollectionId(collection.getId()).orElse(null);
        List<ResolvedExerciseInfo> resolvedExercises = resolveCollectionExercises(cv);

        Set<UUID> targetExerciseIds = new LinkedHashSet<>();
        Map<String, UUID> slugToExerciseId = new HashMap<>();
        for (ResolvedExerciseInfo ex : resolvedExercises) {
            if (exerciseId == null || exerciseId.equals(ex.exerciseId())) {
                targetExerciseIds.add(ex.exerciseId());
                if (ex.slug() != null && !ex.slug().isBlank()) {
                    slugToExerciseId.put(ex.slug().trim().toLowerCase(Locale.ROOT), ex.exerciseId());
                }
            }
        }

        List<UUID> targetStudentIds;
        if (studentId != null) {
            targetStudentIds = List.of(studentId);
        } else {
            targetStudentIds = contextService.resolveStudentsForSpace(space).stream()
                    .map(User::getId)
                    .toList();
        }

        if (targetStudentIds.isEmpty() || targetExerciseIds.isEmpty()) {
            return new BulkReevaluateResponse(0, List.of());
        }

        Instant farFuture = Instant.now().plus(Duration.ofDays(3650));
        List<Submission> subs = submissionRepository.findForStudentsInWindow(targetStudentIds, Instant.EPOCH, farFuture);
        Map<StudentExerciseKey, Submission> latestByCell = new HashMap<>();

        for (Submission s : subs) {
            UUID exId = resolveSubmissionExerciseId(s, targetExerciseIds, slugToExerciseId);
            if (exId == null) continue;
            StudentExerciseKey key = new StudentExerciseKey(s.getStudent().getId(), exId);
            if (isNewerSubmission(s, latestByCell.get(key))) {
                latestByCell.put(key, s);
            }
        }

        List<UUID> queuedIds = new ArrayList<>();
        for (Submission latest : latestByCell.values()) {
            evaluationService.reevaluate(latest.getId(), "COLLECTION_GRADING_REEVALUATE", teacher);
            queuedIds.add(latest.getId());
        }

        return new BulkReevaluateResponse(queuedIds.size(), queuedIds);
    }

    @Transactional(readOnly = true)
    public StudentExerciseTimelineDTO getStudentExerciseTimeline(UUID studentId, UUID exerciseId, User teacher) {
        assertTeacherOrAdmin(teacher);

        User student = userRepository.findById(studentId)
                .orElseThrow(() -> new ResourceNotFoundException("Alumno no encontrado: " + studentId));

        Exercise exercise = exerciseRepository.findById(exerciseId)
                .or(() -> exerciseVersionRepository.findById(exerciseId).map(ExerciseVersion::getExercise))
                .orElseThrow(() -> new ResourceNotFoundException("Ejercicio no encontrado: " + exerciseId));

        Optional<ExerciseVersion> evOpt = exerciseVersionRepository.findLatestByExerciseId(exercise.getId());
        String exerciseTitle = evOpt.map(ExerciseVersion::getTitle)
                .filter(t -> !t.isBlank())
                .orElse(exercise.getSlug());

        Map<String, TestCaseMeta> testMetaById = new LinkedHashMap<>();
        int configuredTotalTests = 0;
        if (evOpt.isPresent()) {
            testMetaById.putAll(parseTestsMeta(evOpt.get().getTestsConfig()));
            configuredTotalTests = testMetaById.size();
        }

        // 1. Cargar todos los envíos oficiales del alumno en este ejercicio
        List<Submission> submissions = new ArrayList<>(submissionRepository.findByStudentAndExercise(studentId, exercise.getId()));
        submissions.sort(Comparator.comparing(Submission::getCreatedAt, Comparator.nullsFirst(Comparator.naturalOrder()))
                .thenComparingInt(Submission::getAttemptNumber));

        Map<UUID, Evaluation> latestEvalBySubId = new HashMap<>();
        Map<UUID, List<TestResult>> testResultsByEvalId = new HashMap<>();
        if (!submissions.isEmpty()) {
            List<UUID> subIds = submissions.stream().map(Submission::getId).toList();
            for (Evaluation ev : evaluationRepository.findBySubmissionIdInOrderByCreatedAtDesc(subIds)) {
                latestEvalBySubId.putIfAbsent(ev.getSubmission().getId(), ev);
            }
            if (!latestEvalBySubId.isEmpty()) {
                List<UUID> evalIds = latestEvalBySubId.values().stream().map(Evaluation::getId).toList();
                for (TestResult tr : testResultRepository.findByEvaluationIdIn(evalIds)) {
                    testResultsByEvalId.computeIfAbsent(tr.getEvaluation().getId(), k -> new ArrayList<>()).add(tr);
                }
            }
        }

        // 2. Cargar todas las pruebas (preview runs) del alumno en este ejercicio
        List<PreviewRunEvent> previews = previewRunEventRepository.findByStudentAndExerciseOrderByCreatedAtAsc(
                studentId, exercise.getId(), exercise.getSlug()
        );

        List<TimelineEventDTO> events = new ArrayList<>(submissions.size() + previews.size());

        for (Submission s : submissions) {
            Evaluation eval = latestEvalBySubId.get(s.getId());
            List<TestResult> trList = eval != null
                    ? testResultsByEvalId.getOrDefault(eval.getId(), List.of())
                    : List.of();
            ComputedMetrics metrics = computeMetrics(eval, trList, configuredTotalTests);

            List<TimelineTestResultDTO> testDtos = new ArrayList<>(trList.size());
            int pubIdx = 1;
            int privIdx = 1;
            for (TestResult tr : trList) {
                TestCaseMeta meta = testMetaById.get(tr.getTestId());
                String defaultName = tr.isPublic() ? ("Test Público #" + pubIdx++) : ("Test Privado #" + privIdx++);
                String testName = (meta != null && meta.name() != null && !meta.name().isBlank()) ? meta.name() : defaultName;
                String input = meta != null ? meta.input() : null;
                String expected = tr.getExpectedOutput() != null ? tr.getExpectedOutput() : (meta != null ? meta.expectedOutput() : null);
                String actual = tr.getActualOutput() != null ? tr.getActualOutput() : tr.getStdout();

                testDtos.add(new TimelineTestResultDTO(
                        tr.getTestId(),
                        testName,
                        tr.isPublic(),
                        tr.getStatus(),
                        tr.getDurationMs(),
                        input,
                        expected,
                        actual,
                        tr.getStderr()
                ));
            }

            events.add(new TimelineEventDTO(
                    s.getId(),
                    "SUBMISSION",
                    s.getCreatedAt(),
                    s.getAttemptNumber(),
                    s.getLanguage(),
                    s.getSourceCode(),
                    s.getStatus(),
                    eval != null ? eval.getStatus() : s.getStatus(),
                    eval != null ? eval.getCompileSuccess() : null,
                    eval != null ? eval.getCompileStdout() : null,
                    eval != null ? eval.getCompileStderr() : null,
                    metrics.testsPassed(),
                    metrics.totalTests(),
                    metrics.autoGrade(),
                    testDtos
            ));
        }

        int previewSeq = 1;
        for (PreviewRunEvent p : previews) {
            List<TimelineTestResultDTO> previewTests = parsePreviewTestResults(p.getTestResultsJson(), testMetaById);
            events.add(new TimelineEventDTO(
                    p.getId(),
                    "PREVIEW",
                    p.getCreatedAt(),
                    previewSeq++,
                    p.getLanguage(),
                    p.getSourceCode(),
                    "FINISHED",
                    p.getStatus(),
                    p.isCompileSuccess(),
                    p.getCompileStdout(),
                    p.getCompileStderr(),
                    p.getTestsPassed(),
                    p.getTotalTests(),
                    null,
                    previewTests
            ));
        }

        // Ordenar cronológicamente ascendente; ante empate de milisegundos, PREVIEW antes de SUBMISSION
        events.sort((a, b) -> {
            Instant ta = a.createdAt() != null ? a.createdAt() : Instant.EPOCH;
            Instant tb = b.createdAt() != null ? b.createdAt() : Instant.EPOCH;
            int cmp = ta.compareTo(tb);
            if (cmp != 0) return cmp;
            if (!Objects.equals(a.eventType(), b.eventType())) {
                return "PREVIEW".equals(a.eventType()) ? -1 : 1;
            }
            return Integer.compare(
                    a.sequenceNumber() != null ? a.sequenceNumber() : 0,
                    b.sequenceNumber() != null ? b.sequenceNumber() : 0
            );
        });

        int latestSubmissionIndex = -1;
        for (int i = events.size() - 1; i >= 0; i--) {
            if ("SUBMISSION".equals(events.get(i).eventType())) {
                latestSubmissionIndex = i;
                break;
            }
        }
        if (latestSubmissionIndex == -1 && !events.isEmpty()) {
            latestSubmissionIndex = events.size() - 1;
        }

        Optional<StudentWorkspace> wsOpt = workspaceRepository.findByStudentIdAndExerciseId(studentId, exercise.getId());

        return new StudentExerciseTimelineDTO(
                student.getId(),
                student.getFullName(),
                student.getUsername(),
                exercise.getId(),
                exerciseTitle,
                exercise.getSlug(),
                wsOpt.map(StudentWorkspace::getSourceCode).orElse(null),
                wsOpt.map(StudentWorkspace::getLanguage).orElse(null),
                wsOpt.map(StudentWorkspace::getUpdatedAt).orElse(null),
                events,
                latestSubmissionIndex
        );
    }

    // ==================== HELPERS ====================

    private List<ResolvedExerciseInfo> resolveCollectionExercises(CollectionVersion cv) {
        if (cv == null || cv.getItems() == null || cv.getItems().isBlank()) {
            return List.of();
        }
        List<ResolvedExerciseInfo> result = new ArrayList<>();
        Set<UUID> seenIds = new HashSet<>();

        try {
            JsonNode arr = objectMapper.readTree(cv.getItems());
            if (!arr.isArray()) return List.of();

            int orderIdx = 1;
            for (JsonNode it : arr) {
                String type = it.hasNonNull("type") ? it.path("type").asText() : "EXERCISE";
                if (!"EXERCISE".equalsIgnoreCase(type)) continue;

                Exercise resolved = null;
                if (it.hasNonNull("exerciseId")) {
                    try {
                        UUID parsedId = UUID.fromString(it.path("exerciseId").asText());
                        resolved = exerciseRepository.findById(parsedId)
                                .or(() -> exerciseVersionRepository.findById(parsedId).map(ExerciseVersion::getExercise))
                                .orElse(null);
                    } catch (Exception ignored) {
                    }
                }

                String slug = it.hasNonNull("id") ? it.path("id").asText() : null;
                if (resolved == null && slug != null && !slug.isBlank()) {
                    resolved = exerciseRepository.findBySlug(slug).orElse(null);
                    if (resolved == null) {
                        try {
                            UUID parsedId = UUID.fromString(slug);
                            resolved = exerciseRepository.findById(parsedId)
                                    .or(() -> exerciseVersionRepository.findById(parsedId).map(ExerciseVersion::getExercise))
                                    .orElse(null);
                        } catch (Exception ignored) {
                        }
                    }
                    if (resolved == null && it.hasNonNull("exerciseSlug")) {
                        resolved = exerciseRepository.findBySlug(it.path("exerciseSlug").asText()).orElse(null);
                    }
                    if (resolved == null && slug.contains("-")) {
                        String suffix = slug.replaceFirst("^[a-zA-Z0-9]+-[a-zA-Z0-9]+-[a-zA-Z0-9]+-", "");
                        if (!suffix.equals(slug)) {
                            resolved = exerciseRepository.findBySlug(suffix).orElse(null);
                        }
                    }
                }

                if (resolved == null || !seenIds.add(resolved.getId())) {
                    continue;
                }

                Optional<ExerciseVersion> evOpt = exerciseVersionRepository.findLatestByExerciseId(resolved.getId());
                String title = evOpt.map(ExerciseVersion::getTitle)
                        .filter(t -> !t.isBlank())
                        .orElse(resolved.getSlug());
                int configuredTotalTests = evOpt.map(ev -> countConfiguredTests(ev.getTestsConfig())).orElse(0);

                result.add(new ResolvedExerciseInfo(
                        resolved.getId(),
                        resolved.getSlug(),
                        title,
                        orderIdx++,
                        configuredTotalTests
                ));
            }
        } catch (Exception ignored) {
        }

        return result;
    }

    private int countConfiguredTests(String testsConfigJson) {
        if (testsConfigJson == null || testsConfigJson.isBlank()) return 0;
        try {
            JsonNode root = objectMapper.readTree(testsConfigJson);
            int pub = root.has("public") && root.get("public").isArray() ? root.get("public").size() : 0;
            int priv = root.has("private") && root.get("private").isArray() ? root.get("private").size() : 0;
            return pub + priv;
        } catch (Exception e) {
            return 0;
        }
    }

    private Map<String, TestCaseMeta> parseTestsMeta(String testsConfigJson) {
        Map<String, TestCaseMeta> map = new LinkedHashMap<>();
        if (testsConfigJson == null || testsConfigJson.isBlank()) return map;
        try {
            JsonNode root = objectMapper.readTree(testsConfigJson);
            if (root.has("public") && root.get("public").isArray()) {
                for (JsonNode t : root.get("public")) {
                    String id = t.path("id").asText();
                    if (id != null && !id.isBlank()) {
                        map.put(id, new TestCaseMeta(
                                id,
                                t.path("name").asText(null),
                                true,
                                t.path("input").asText(null),
                                t.has("expected") ? t.path("expected").asText(null) : t.path("expectedOutput").asText(null)
                        ));
                    }
                }
            }
            if (root.has("private") && root.get("private").isArray()) {
                for (JsonNode t : root.get("private")) {
                    String id = t.path("id").asText();
                    if (id != null && !id.isBlank()) {
                        map.put(id, new TestCaseMeta(
                                id,
                                t.path("name").asText(null),
                                false,
                                t.path("input").asText(null),
                                t.has("expected") ? t.path("expected").asText(null) : t.path("expectedOutput").asText(null)
                        ));
                    }
                }
            }
        } catch (Exception ignored) {
        }
        return map;
    }

    private List<TimelineTestResultDTO> parsePreviewTestResults(String json, Map<String, TestCaseMeta> testMetaById) {
        if (json == null || json.isBlank()) return List.of();
        try {
            List<PreviewRunResponse.PreviewTestResult> list = objectMapper.readValue(
                    json,
                    new TypeReference<List<PreviewRunResponse.PreviewTestResult>>() {}
            );
            if (list == null) return List.of();
            List<TimelineTestResultDTO> dtos = new ArrayList<>(list.size());
            for (PreviewRunResponse.PreviewTestResult ptr : list) {
                TestCaseMeta meta = ptr.testId() != null ? testMetaById.get(ptr.testId()) : null;
                dtos.add(new TimelineTestResultDTO(
                        ptr.testId(),
                        ptr.testName() != null && !ptr.testName().isBlank()
                                ? ptr.testName()
                                : (meta != null ? meta.name() : ptr.testId()),
                        true,
                        ptr.status(),
                        ptr.durationMs(),
                        meta != null ? meta.input() : null,
                        ptr.expectedOutput(),
                        ptr.stdout(),
                        ptr.stderr()
                ));
            }
            return dtos;
        } catch (Exception e) {
            return List.of();
        }
    }

    private UUID resolveSubmissionExerciseId(Submission s, Set<UUID> colExerciseIds, Map<String, UUID> slugToExerciseId) {
        if (s.getExerciseVersion() != null && s.getExerciseVersion().getExercise() != null) {
            UUID exId = s.getExerciseVersion().getExercise().getId();
            if (colExerciseIds.contains(exId)) {
                return exId;
            }
            String slug = s.getExerciseVersion().getExercise().getSlug();
            if (slug != null) {
                UUID mapped = slugToExerciseId.get(slug.trim().toLowerCase(Locale.ROOT));
                if (mapped != null) return mapped;
            }
        }
        if (s.getExerciseSlug() != null && !s.getExerciseSlug().isBlank()) {
            return slugToExerciseId.get(s.getExerciseSlug().trim().toLowerCase(Locale.ROOT));
        }
        return null;
    }

    private UUID resolvePreviewExerciseId(PreviewRunEvent p, Set<UUID> colExerciseIds, Map<String, UUID> slugToExerciseId) {
        if (p.getExerciseId() != null && colExerciseIds.contains(p.getExerciseId())) {
            return p.getExerciseId();
        }
        if (p.getExerciseSlug() != null && !p.getExerciseSlug().isBlank()) {
            return slugToExerciseId.get(p.getExerciseSlug().trim().toLowerCase(Locale.ROOT));
        }
        return null;
    }

    private boolean isNewerSubmission(Submission candidate, Submission current) {
        if (current == null) return true;
        Instant ca = candidate.getCreatedAt() != null ? candidate.getCreatedAt() : Instant.EPOCH;
        Instant cu = current.getCreatedAt() != null ? current.getCreatedAt() : Instant.EPOCH;
        int cmp = ca.compareTo(cu);
        if (cmp != 0) return cmp > 0;
        return candidate.getAttemptNumber() >= current.getAttemptNumber();
    }

    private ComputedMetrics computeMetrics(Evaluation eval, List<TestResult> trList, int configuredTotalTests) {
        if (eval == null) {
            return new ComputedMetrics(0, configuredTotalTests, 0.0);
        }

        int evalTotal = trList != null ? trList.size() : 0;
        int passed = trList != null
                ? (int) trList.stream().filter(tr -> "PASSED".equalsIgnoreCase(tr.getStatus())).count()
                : 0;

        if ("CORRECT".equalsIgnoreCase(eval.getStatus())) {
            int total = evalTotal > 0 ? evalTotal : configuredTotalTests;
            return new ComputedMetrics(total, total, 10.0);
        }

        if (Boolean.FALSE.equals(eval.getCompileSuccess()) || "COMPILE_ERROR".equalsIgnoreCase(eval.getStatus())) {
            int total = evalTotal > 0 ? evalTotal : configuredTotalTests;
            return new ComputedMetrics(0, total, 0.0);
        }

        if (evalTotal > 0) {
            double grade = round2((10.0 * passed) / evalTotal);
            return new ComputedMetrics(passed, evalTotal, grade);
        }

        if (configuredTotalTests > 0) {
            return new ComputedMetrics(0, configuredTotalTests, 0.0);
        }

        if (eval.getScore() != null && eval.getScore().doubleValue() > 0) {
            double grade = round2(Math.min(10.0, Math.max(0.0, eval.getScore().doubleValue() / 10.0)));
            return new ComputedMetrics(0, 0, grade);
        }

        return new ComputedMetrics(0, 0, 0.0);
    }

    private static double round2(double value) {
        if (Double.isNaN(value) || Double.isInfinite(value)) return 0.0;
        return Math.round(value * 100.0) / 100.0;
    }
}
