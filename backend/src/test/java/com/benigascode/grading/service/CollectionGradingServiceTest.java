package com.benigascode.grading.service;

import com.benigascode.common.exception.AccessDeniedException;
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
import com.benigascode.grading.dto.StudentExerciseTimelineDTO;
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
import com.benigascode.submissions.domain.Submission;
import com.benigascode.submissions.repository.PreviewRunEventRepository;
import com.benigascode.submissions.repository.StudentWorkspaceRepository;
import com.benigascode.submissions.repository.SubmissionRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class CollectionGradingServiceTest {

    private TeachingSpaceRepository spaceRepo;
    private CollectionRepository collectionRepo;
    private CollectionVersionRepository colVersionRepo;
    private ExerciseRepository exerciseRepo;
    private ExerciseVersionRepository exerciseVersionRepo;
    private ContextService contextService;
    private UserRepository userRepo;
    private SubmissionRepository submissionRepo;
    private EvaluationRepository evaluationRepo;
    private TestResultRepository testResultRepo;
    private PreviewRunEventRepository previewRepo;
    private StudentWorkspaceRepository workspaceRepo;
    private CollectionGradingWeightRepository weightRepo;
    private CollectionGradeOverrideRepository overrideRepo;
    private EvaluationService evaluationService;
    private CollectionGradingService gradingService;

    private User teacher;

    @BeforeEach
    void setUp() {
        spaceRepo = mock(TeachingSpaceRepository.class);
        collectionRepo = mock(CollectionRepository.class);
        colVersionRepo = mock(CollectionVersionRepository.class);
        exerciseRepo = mock(ExerciseRepository.class);
        exerciseVersionRepo = mock(ExerciseVersionRepository.class);
        contextService = mock(ContextService.class);
        userRepo = mock(UserRepository.class);
        submissionRepo = mock(SubmissionRepository.class);
        evaluationRepo = mock(EvaluationRepository.class);
        testResultRepo = mock(TestResultRepository.class);
        previewRepo = mock(PreviewRunEventRepository.class);
        workspaceRepo = mock(StudentWorkspaceRepository.class);
        weightRepo = mock(CollectionGradingWeightRepository.class);
        overrideRepo = mock(CollectionGradeOverrideRepository.class);
        evaluationService = mock(EvaluationService.class);

        gradingService = new CollectionGradingService(
                spaceRepo,
                collectionRepo,
                colVersionRepo,
                exerciseRepo,
                exerciseVersionRepo,
                contextService,
                userRepo,
                submissionRepo,
                evaluationRepo,
                testResultRepo,
                previewRepo,
                workspaceRepo,
                weightRepo,
                overrideRepo,
                evaluationService,
                new ObjectMapper()
        );

        teacher = new User("prof@benigascode.local", "hash", "Profesor", Role.TEACHER);
        teacher.setId(UUID.randomUUID());
    }

    @Test
    void rejectsNonTeacherUsers() {
        User student = new User("alumno@benigascode.local", "hash", "Alumno", Role.STUDENT);
        student.setId(UUID.randomUUID());

        assertThrows(AccessDeniedException.class,
                () -> gradingService.getGradingMatrix(UUID.randomUUID(), UUID.randomUUID(), student));
        assertThrows(AccessDeniedException.class,
                () -> gradingService.getStudentExerciseTimeline(UUID.randomUUID(), UUID.randomUUID(), student));
    }

    @Test
    void computesMatrixWithLatestSubmissionWeightsOverridesAndZeroForUnsubmitted() {
        UUID spaceId = UUID.randomUUID();
        TeachingSpace space = new TeachingSpace("1 DAW");
        space.setId(spaceId);
        when(spaceRepo.findById(spaceId)).thenReturn(Optional.of(space));

        UUID colId = UUID.randomUUID();
        Collection col = new Collection("examen-t1", "PRIVATE");
        col.setId(colId);
        col.setExamMode(true);
        when(collectionRepo.findById(colId)).thenReturn(Optional.of(col));

        CollectionVersion cv = new CollectionVersion();
        cv.setCollection(col);
        cv.setTitle("Examen Tema 1");
        cv.setItems("[{\"type\":\"EXERCISE\",\"id\":\"ej-1\"},{\"type\":\"EXERCISE\",\"id\":\"ej-2\"}]");
        when(colVersionRepo.findLatestByCollectionId(colId)).thenReturn(Optional.of(cv));

        Exercise ex1 = new Exercise("ej-1");
        ex1.setId(UUID.randomUUID());
        Exercise ex2 = new Exercise("ej-2");
        ex2.setId(UUID.randomUUID());
        when(exerciseRepo.findBySlug("ej-1")).thenReturn(Optional.of(ex1));
        when(exerciseRepo.findBySlug("ej-2")).thenReturn(Optional.of(ex2));

        ExerciseVersion ev1 = new ExerciseVersion();
        ev1.setId(UUID.randomUUID());
        ev1.setExercise(ex1);
        ev1.setTitle("Ejercicio 1");
        ev1.setTestsConfig("{\"public\":[{\"id\":\"p1\"},{\"id\":\"p2\"}],\"private\":[{\"id\":\"h1\"},{\"id\":\"h2\"}]}");
        when(exerciseVersionRepo.findLatestByExerciseId(ex1.getId())).thenReturn(Optional.of(ev1));

        ExerciseVersion ev2 = new ExerciseVersion();
        ev2.setId(UUID.randomUUID());
        ev2.setExercise(ex2);
        ev2.setTitle("Ejercicio 2");
        ev2.setTestsConfig("{\"public\":[{\"id\":\"p1\"}],\"private\":[{\"id\":\"h1\"}]}");
        when(exerciseVersionRepo.findLatestByExerciseId(ex2.getId())).thenReturn(Optional.of(ev2));

        User ana = new User("ana", "hash", "Ana García", Role.STUDENT);
        ana.setId(UUID.randomUUID());
        User bruno = new User("bruno", "hash", "Bruno López", Role.STUDENT);
        bruno.setId(UUID.randomUUID());
        when(contextService.resolveStudentsForSpace(space)).thenReturn(List.of(bruno, ana));

        // Pesos: ej-1 peso 3, ej-2 peso 1
        when(weightRepo.findByTeachingSpaceIdAndCollectionId(spaceId, colId)).thenReturn(List.of(
                new CollectionGradingWeight(spaceId, colId, ex1.getId(), new BigDecimal("3.0000")),
                new CollectionGradingWeight(spaceId, colId, ex2.getId(), new BigDecimal("1.0000"))
        ));

        // Nota manual de Bruno en ej-1: 2.50
        when(overrideRepo.findByTeachingSpaceIdAndCollectionId(spaceId, colId)).thenReturn(List.of(
                new CollectionGradeOverride(spaceId, colId, bruno.getId(), ex1.getId(), new BigDecimal("2.50"), teacher.getId())
        ));

        // Envíos de Ana en ej-1 (2 envíos: el último supera 3/4 tests -> 7.50) y ej-2 (CORRECT -> 10.00)
        Submission anaEx1Old = buildSubmission(ana, ev1, "old", 1, Instant.parse("2026-12-01T09:10:00Z"));
        Submission anaEx1Latest = buildSubmission(ana, ev1, "new", 2, Instant.parse("2026-12-01T09:20:00Z"));
        Submission anaEx2Latest = buildSubmission(ana, ev2, "ok", 1, Instant.parse("2026-12-01T09:30:00Z"));
        Submission brunoEx1CompileErr = buildSubmission(bruno, ev1, "broken", 1, Instant.parse("2026-12-01T09:15:00Z"));

        when(submissionRepo.findForStudentsInWindow(any(), any(), any())).thenReturn(List.of(
                anaEx1Old, anaEx1Latest, anaEx2Latest, brunoEx1CompileErr
        ));
        when(previewRepo.findForStudentsInWindow(any(), any(), any())).thenReturn(List.of(
                new PreviewRunEvent(ana, ex1.getId(), "ej-1", true, 2, 2, "PASSED", Instant.parse("2026-12-01T09:05:00Z"))
        ));

        Evaluation evalAnaEx1 = new Evaluation();
        evalAnaEx1.setId(UUID.randomUUID());
        evalAnaEx1.setSubmission(anaEx1Latest);
        evalAnaEx1.setStatus("INCORRECT");
        evalAnaEx1.setCompileSuccess(true);

        Evaluation evalAnaEx2 = new Evaluation();
        evalAnaEx2.setId(UUID.randomUUID());
        evalAnaEx2.setSubmission(anaEx2Latest);
        evalAnaEx2.setStatus("CORRECT");
        evalAnaEx2.setCompileSuccess(true);

        Evaluation evalBrunoEx1 = new Evaluation();
        evalBrunoEx1.setId(UUID.randomUUID());
        evalBrunoEx1.setSubmission(brunoEx1CompileErr);
        evalBrunoEx1.setStatus("COMPILE_ERROR");
        evalBrunoEx1.setCompileSuccess(false);

        when(evaluationRepo.findBySubmissionIdInOrderByCreatedAtDesc(any())).thenReturn(List.of(
                evalAnaEx1, evalAnaEx2, evalBrunoEx1
        ));

        TestResult tr1 = buildTestResult(evalAnaEx1, "p1", true, "PASSED");
        TestResult tr2 = buildTestResult(evalAnaEx1, "p2", true, "PASSED");
        TestResult tr3 = buildTestResult(evalAnaEx1, "h1", false, "PASSED");
        TestResult tr4 = buildTestResult(evalAnaEx1, "h2", false, "FAILED");
        when(testResultRepo.findByEvaluationIdIn(any())).thenReturn(List.of(tr1, tr2, tr3, tr4));

        CollectionGradingMatrixDTO matrix = gradingService.getGradingMatrix(spaceId, colId, teacher);

        assertEquals(2, matrix.students().size());
        assertEquals("Ana García", matrix.students().get(0).fullName());
        assertEquals("Bruno López", matrix.students().get(1).fullName());

        // Ana: ej-1 = 7.50 (3/4), ej-2 = 10.00 -> media ponderada = (3*7.5 + 1*10)/4 = 8.13
        var anaRow = matrix.students().get(0);
        var anaCell1 = anaRow.cells().get(ex1.getId());
        assertEquals(anaEx1Latest.getId(), anaCell1.latestSubmissionId());
        assertEquals(2, anaCell1.submissionCount());
        assertEquals(1, anaCell1.previewCount());
        assertEquals(7.5, anaCell1.autoGrade());
        assertNull(anaCell1.manualGrade());
        assertEquals(7.5, anaCell1.effectiveGrade());
        assertEquals(10.0, anaRow.cells().get(ex2.getId()).effectiveGrade());
        assertEquals(8.13, anaRow.averageGrade());

        // Bruno: ej-1 auto=0.0, manual=2.50; ej-2 sin envío=0.0 -> media ponderada = (3*2.5 + 0)/4 = 1.88
        var brunoRow = matrix.students().get(1);
        var brunoCell1 = brunoRow.cells().get(ex1.getId());
        assertEquals(0.0, brunoCell1.autoGrade());
        assertEquals(2.5, brunoCell1.manualGrade());
        assertEquals(2.5, brunoCell1.effectiveGrade());
        assertNull(brunoRow.cells().get(ex2.getId()).latestSubmissionId());
        assertEquals(0.0, brunoRow.cells().get(ex2.getId()).effectiveGrade());
        assertEquals(1.88, brunoRow.averageGrade());

        // Medias por ejercicio: ej-1 = (7.5 + 2.5)/2 = 5.0; ej-2 = (10 + 0)/2 = 5.0; total = 5.0
        assertEquals(5.0, matrix.exercises().get(0).averageGrade());
        assertEquals(5.0, matrix.exercises().get(1).averageGrade());
        assertEquals(5.0, matrix.totalAverageGrade());
    }

    @Test
    void validatesManualGradeAndWeightsBounds() {
        UUID spaceId = UUID.randomUUID();
        UUID colId = UUID.randomUUID();
        UUID stId = UUID.randomUUID();
        UUID exId = UUID.randomUUID();

        when(spaceRepo.existsById(spaceId)).thenReturn(true);
        when(collectionRepo.existsById(colId)).thenReturn(true);
        when(userRepo.existsById(stId)).thenReturn(true);
        when(exerciseRepo.existsById(exId)).thenReturn(true);

        assertThrows(ValidationException.class,
                () -> gradingService.setManualGrade(spaceId, colId, stId, exId, -0.5, teacher));
        assertThrows(ValidationException.class,
                () -> gradingService.setManualGrade(spaceId, colId, stId, exId, 10.5, teacher));
        assertThrows(ValidationException.class,
                () -> gradingService.updateWeights(spaceId, colId, new UpdateGradingWeightsRequest(Map.of(exId, -1.0)), teacher));

        gradingService.setManualGrade(spaceId, colId, stId, exId, null, teacher);
        verify(overrideRepo).deleteByTeachingSpaceIdAndCollectionIdAndStudentIdAndExerciseId(spaceId, colId, stId, exId);
    }

    @Test
    void buildsTimelineCombiningSubmissionsAndPreviewsPointingAtLatestSubmission() {
        UUID studentId = UUID.randomUUID();
        User student = new User("ana", "hash", "Ana García", Role.STUDENT);
        student.setId(studentId);
        when(userRepo.findById(studentId)).thenReturn(Optional.of(student));

        Exercise ex = new Exercise("suma");
        ex.setId(UUID.randomUUID());
        when(exerciseRepo.findById(ex.getId())).thenReturn(Optional.of(ex));

        ExerciseVersion ev = new ExerciseVersion();
        ev.setId(UUID.randomUUID());
        ev.setExercise(ex);
        ev.setTitle("Suma");
        ev.setTestsConfig("{\"public\":[{\"id\":\"p1\",\"name\":\"Caso base\",\"input\":\"1 2\",\"expected\":\"3\"}],\"private\":[]}");
        when(exerciseVersionRepo.findLatestByExerciseId(ex.getId())).thenReturn(Optional.of(ev));

        PreviewRunEvent p1 = new PreviewRunEvent(
                student, ex.getId(), "suma", true, 0, 1, "FAILED",
                "print(0)", "python", "", "", null, Instant.parse("2026-12-01T10:00:00Z")
        );
        ReflectionTestUtils.setField(p1, "id", UUID.randomUUID());

        Submission sub1 = buildSubmission(student, ev, "print(1)", 1, Instant.parse("2026-12-01T10:05:00Z"));
        Submission sub2 = buildSubmission(student, ev, "print(3)", 2, Instant.parse("2026-12-01T10:10:00Z"));

        PreviewRunEvent p2 = new PreviewRunEvent(
                student, ex.getId(), "suma", true, 1, 1, "PASSED",
                "print(3) # cleanup", "python", "", "", null, Instant.parse("2026-12-01T10:15:00Z")
        );
        ReflectionTestUtils.setField(p2, "id", UUID.randomUUID());

        when(submissionRepo.findByStudentAndExercise(studentId, ex.getId())).thenReturn(List.of(sub2, sub1));
        when(previewRepo.findByStudentAndExerciseOrderByCreatedAtAsc(studentId, ex.getId(), "suma")).thenReturn(List.of(p1, p2));
        when(workspaceRepo.findByStudentIdAndExerciseId(studentId, ex.getId())).thenReturn(Optional.empty());

        Evaluation eval2 = new Evaluation();
        eval2.setId(UUID.randomUUID());
        eval2.setSubmission(sub2);
        eval2.setStatus("CORRECT");
        eval2.setCompileSuccess(true);
        when(evaluationRepo.findBySubmissionIdInOrderByCreatedAtDesc(any())).thenReturn(List.of(eval2));
        when(testResultRepo.findByEvaluationIdIn(any())).thenReturn(List.of(buildTestResult(eval2, "p1", true, "PASSED")));

        StudentExerciseTimelineDTO timeline = gradingService.getStudentExerciseTimeline(studentId, ex.getId(), teacher);

        assertEquals(4, timeline.events().size());
        assertEquals("PREVIEW", timeline.events().get(0).eventType());
        assertEquals("SUBMISSION", timeline.events().get(1).eventType());
        assertEquals("SUBMISSION", timeline.events().get(2).eventType());
        assertEquals("PREVIEW", timeline.events().get(3).eventType());
        // Debe abrirse posicionado en el último envío oficial (índice 2), permitiendo ir atrás y adelante
        assertEquals(2, timeline.latestSubmissionIndex());
        assertEquals(sub2.getId(), timeline.events().get(2).id());
        assertEquals(10.0, timeline.events().get(2).autoGrade());
    }

    @Test
    void bulkReevaluateQueuesOnlyLatestSubmissionPerStudentExercise() {
        UUID spaceId = UUID.randomUUID();
        TeachingSpace space = new TeachingSpace("1 DAW");
        space.setId(spaceId);
        when(spaceRepo.findById(spaceId)).thenReturn(Optional.of(space));

        UUID colId = UUID.randomUUID();
        Collection col = new Collection("examen-t1", "PRIVATE");
        col.setId(colId);
        when(collectionRepo.findById(colId)).thenReturn(Optional.of(col));

        CollectionVersion cv = new CollectionVersion();
        cv.setCollection(col);
        cv.setItems("[{\"type\":\"EXERCISE\",\"id\":\"ej-1\"}]");
        when(colVersionRepo.findLatestByCollectionId(colId)).thenReturn(Optional.of(cv));

        Exercise ex1 = new Exercise("ej-1");
        ex1.setId(UUID.randomUUID());
        when(exerciseRepo.findBySlug("ej-1")).thenReturn(Optional.of(ex1));

        ExerciseVersion ev1 = new ExerciseVersion();
        ev1.setId(UUID.randomUUID());
        ev1.setExercise(ex1);
        when(exerciseVersionRepo.findLatestByExerciseId(ex1.getId())).thenReturn(Optional.of(ev1));

        User ana = new User("ana", "hash", "Ana", Role.STUDENT);
        ana.setId(UUID.randomUUID());
        when(contextService.resolveStudentsForSpace(space)).thenReturn(List.of(ana));

        Submission oldSub = buildSubmission(ana, ev1, "v1", 1, Instant.parse("2026-12-01T09:00:00Z"));
        Submission latestSub = buildSubmission(ana, ev1, "v2", 2, Instant.parse("2026-12-01T09:30:00Z"));
        when(submissionRepo.findForStudentsInWindow(any(), any(), any())).thenReturn(List.of(oldSub, latestSub));

        BulkReevaluateResponse res = gradingService.bulkReevaluate(spaceId, colId, null, null, teacher);

        assertEquals(1, res.queuedCount());
        assertEquals(List.of(latestSub.getId()), res.submissionIds());
        verify(evaluationService, times(1)).reevaluate(latestSub.getId(), "COLLECTION_GRADING_REEVALUATE", teacher);
        verify(evaluationService, never()).reevaluate(eq(oldSub.getId()), any(), any());
    }

    private Submission buildSubmission(User student, ExerciseVersion ev, String code, int attempt, Instant createdAt) {
        Submission s = new Submission(student, null, ev, code, "python");
        s.setId(UUID.randomUUID());
        s.setAttemptNumber(attempt);
        s.setStatus("FINISHED");
        ReflectionTestUtils.setField(s, "createdAt", createdAt);
        return s;
    }

    private TestResult buildTestResult(Evaluation eval, String testId, boolean isPublic, String status) {
        TestResult tr = new TestResult();
        tr.setId(UUID.randomUUID());
        tr.setEvaluation(eval);
        tr.setTestId(testId);
        tr.setPublic(isPublic);
        tr.setStatus(status);
        tr.setDurationMs(10);
        return tr;
    }
}
