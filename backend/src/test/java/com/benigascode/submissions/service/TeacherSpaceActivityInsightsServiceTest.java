package com.benigascode.submissions.service;

import com.benigascode.activities.repository.ActivityRepository;
import com.benigascode.activities.repository.ActivityVersionRepository;
import com.benigascode.common.exception.AccessDeniedException;
import com.benigascode.content.domain.Collection;
import com.benigascode.content.domain.CollectionVersion;
import com.benigascode.content.domain.Exercise;
import com.benigascode.content.domain.ExerciseVersion;
import com.benigascode.content.repository.CollectionVersionRepository;
import com.benigascode.content.repository.ExerciseRepository;
import com.benigascode.evaluation.domain.Evaluation;
import com.benigascode.evaluation.repository.EvaluationRepository;
import com.benigascode.identity.domain.Role;
import com.benigascode.identity.domain.User;
import com.benigascode.learning.domain.TeachingSpace;
import com.benigascode.learning.repository.StudentTagRepository;
import com.benigascode.learning.repository.TeachingSpaceRepository;
import com.benigascode.learning.service.ContextService;
import com.benigascode.submissions.domain.PreviewRunEvent;
import com.benigascode.submissions.domain.Submission;
import com.benigascode.submissions.dto.TeacherSpaceActivityInsightsDTO;
import com.benigascode.submissions.repository.PreviewRunEventRepository;
import com.benigascode.submissions.repository.SubmissionRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

class TeacherSpaceActivityInsightsServiceTest {

    @Test
    void rejectsNonTeacherUsers() {
        var service = new TeacherSpaceActivityInsightsService(
                mock(TeachingSpaceRepository.class),
                mock(ContextService.class),
                mock(StudentTagRepository.class),
                mock(CollectionVersionRepository.class),
                mock(ActivityRepository.class),
                mock(ActivityVersionRepository.class),
                mock(ExerciseRepository.class),
                mock(SubmissionRepository.class),
                mock(EvaluationRepository.class),
                mock(PreviewRunEventRepository.class),
                new ObjectMapper()
        );

        User student = new User();
        student.setRole(Role.STUDENT);

        assertThrows(
                AccessDeniedException.class,
                () -> service.getSpaceActivityInsights(UUID.randomUUID(), null, null, student)
        );
    }

    @Test
    void aggregatesScopedSubmissionsAndPreviewsSortedByStudentAndTimestamp() {
        var spaceRepo = mock(TeachingSpaceRepository.class);
        var contextService = mock(ContextService.class);
        var studentTagRepo = mock(StudentTagRepository.class);
        var colVersionRepo = mock(CollectionVersionRepository.class);
        var activityRepo = mock(ActivityRepository.class);
        var activityVersionRepo = mock(ActivityVersionRepository.class);
        var exerciseRepo = mock(ExerciseRepository.class);
        var submissionRepo = mock(SubmissionRepository.class);
        var evaluationRepo = mock(EvaluationRepository.class);
        var previewRepo = mock(PreviewRunEventRepository.class);

        UUID spaceId = UUID.randomUUID();
        TeachingSpace space = new TeachingSpace("1 DAW Programación");
        space.setId(spaceId);

        Collection col = new Collection("ud1", "PRIVATE");
        col.setId(UUID.randomUUID());
        space.setCollections(Set.of(col));

        CollectionVersion cv = mock(CollectionVersion.class);
        when(cv.getItems()).thenReturn("[{\"type\":\"EXERCISE\",\"id\":\"ex-allowed\"}]");
        when(colVersionRepo.findLatestByCollectionId(col.getId())).thenReturn(Optional.of(cv));

        Exercise exAllowed = new Exercise("ex-allowed");
        exAllowed.setId(UUID.randomUUID());
        Exercise exOutside = new Exercise("ex-outside");
        exOutside.setId(UUID.randomUUID());
        when(exerciseRepo.findAll()).thenReturn(List.of(exAllowed, exOutside));

        ExerciseVersion evAllowed = mock(ExerciseVersion.class);
        when(evAllowed.getExercise()).thenReturn(exAllowed);
        ExerciseVersion evOutside = mock(ExerciseVersion.class);
        when(evOutside.getExercise()).thenReturn(exOutside);

        User ana = new User();
        ana.setId(UUID.randomUUID());
        ana.setFullName("Ana Pérez");
        ana.setUsername("ana");

        when(spaceRepo.findById(spaceId)).thenReturn(Optional.of(space));
        when(contextService.resolveStudentsForSpace(space)).thenReturn(List.of(ana));
        when(studentTagRepo.findActiveByStudentIdIn(any())).thenReturn(List.of());
        when(activityRepo.findByTeachingSpaceId(spaceId)).thenReturn(List.of());

        Instant t1 = Instant.parse("2026-11-10T10:00:00Z");
        Instant t2 = Instant.parse("2026-11-10T10:05:00Z");
        Instant t3 = Instant.parse("2026-11-10T10:10:00Z");

        PreviewRunEvent previewAllowed = new PreviewRunEvent(ana, exAllowed.getId(), "ex-allowed", true, 2, 2, "PASSED", t1);
        PreviewRunEvent previewOutside = new PreviewRunEvent(ana, exOutside.getId(), "ex-outside", true, 1, 1, "PASSED", t2);

        Submission subAllowed = new Submission(ana, null, evAllowed, "class Main {}", "java");
        subAllowed.setId(UUID.randomUUID());
        // Force createdAt via reflection or verify relative order
        try {
            var f = Submission.class.getDeclaredField("createdAt");
            f.setAccessible(true);
            f.set(subAllowed, t3);
        } catch (Exception e) {
            throw new RuntimeException(e);
        }

        Submission subOutside = new Submission(ana, null, evOutside, "class Out {}", "java");
        subOutside.setId(UUID.randomUUID());

        Evaluation evalAllowed = new Evaluation();
        evalAllowed.setSubmission(subAllowed);
        evalAllowed.setStatus("CORRECT");
        evalAllowed.setScore(BigDecimal.valueOf(100));

        when(previewRepo.findForStudentsInWindow(eq(List.of(ana.getId())), any(), any()))
                .thenReturn(List.of(previewAllowed, previewOutside));
        when(submissionRepo.findForStudentsInWindow(eq(List.of(ana.getId())), any(), any()))
                .thenReturn(List.of(subAllowed, subOutside));
        when(evaluationRepo.findForStudentsInWindow(eq(List.of(ana.getId())), any(), any()))
                .thenReturn(List.of(evalAllowed));

        var service = new TeacherSpaceActivityInsightsService(
                spaceRepo,
                contextService,
                studentTagRepo,
                colVersionRepo,
                activityRepo,
                activityVersionRepo,
                exerciseRepo,
                submissionRepo,
                evaluationRepo,
                previewRepo,
                new ObjectMapper()
        );

        TeacherSpaceActivityInsightsDTO dto = service.getSpaceActivityInsights(spaceId, null, null, createTeacher());

        assertEquals(spaceId, dto.spaceId());
        assertEquals(1, dto.students().size());

        var anaSeries = dto.students().get(0);
        assertEquals("Ana Pérez", anaSeries.fullName());
        assertEquals(2, anaSeries.events().size(), "Debe incluir solo eventos de ejercicios del espacio");

        assertEquals("PREVIEW", anaSeries.events().get(0).type());
        assertEquals("ex-allowed", anaSeries.events().get(0).exerciseKey());
        assertEquals("PASSED", anaSeries.events().get(0).status());
        assertEquals(t1.toEpochMilli(), anaSeries.events().get(0).timestampMs());

        assertEquals("SUBMISSION", anaSeries.events().get(1).type());
        assertEquals("ex-allowed", anaSeries.events().get(1).exerciseKey());
        assertEquals("PASSED", anaSeries.events().get(1).status());
        assertEquals(t3.toEpochMilli(), anaSeries.events().get(1).timestampMs());
    }

    private static User createTeacher() {
        User t = new User();
        t.setId(UUID.randomUUID());
        t.setRole(Role.TEACHER);
        return t;
    }
}
