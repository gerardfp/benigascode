package com.benigascode.submissions.service;

import com.benigascode.common.exception.AccessDeniedException;
import com.benigascode.content.domain.Exercise;
import com.benigascode.content.repository.ExerciseRepository;
import com.benigascode.content.repository.ExerciseVersionRepository;
import com.benigascode.content.service.ContentService;
import com.benigascode.content.service.ExamAccessService;
import com.benigascode.identity.domain.User;
import com.benigascode.submissions.domain.PreviewRunEvent;
import com.benigascode.submissions.domain.StudentWorkspace;
import com.benigascode.submissions.dto.PreviewRunRequest;
import com.benigascode.submissions.dto.PreviewRunResponse;
import com.benigascode.submissions.repository.PreviewRunEventRepository;
import com.benigascode.submissions.repository.StudentWorkspaceRepository;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class StudentWorkspaceServiceTest {
    @Test
    void recordsPreviewEventWithStatusAndMetrics() {
        var workspaceRepo = mock(StudentWorkspaceRepository.class);
        var previewEventRepo = mock(PreviewRunEventRepository.class);
        var exercises = mock(ExerciseRepository.class);
        var student = mock(User.class);
        UUID studentId = UUID.randomUUID();
        when(student.getId()).thenReturn(studentId);
        var exercise = new Exercise("suma-dos-numeros");
        exercise.setId(UUID.randomUUID());
        when(exercises.findById(exercise.getId())).thenReturn(Optional.of(exercise));
        when(workspaceRepo.findByStudentIdAndExerciseId(studentId, exercise.getId())).thenReturn(Optional.empty());

        var service = new StudentWorkspaceService(
                workspaceRepo,
                previewEventRepo,
                exercises,
                mock(ExerciseVersionRepository.class),
                mock(ContentService.class),
                mock(ExamAccessService.class)
        );

        var runRes = new PreviewRunResponse(
                true,
                "",
                "",
                List.of(
                        new PreviewRunResponse.PreviewTestResult("t1", "Test 1", "PASSED", 12, "3", "", "3", true),
                        new PreviewRunResponse.PreviewTestResult("t2", "Test 2", "FAILED", 15, "0", "", "5", false)
                )
        );

        service.recordPreview(exercise.getId(), new PreviewRunRequest("code", "java"), runRes, student);

        var eventCaptor = ArgumentCaptor.forClass(PreviewRunEvent.class);
        verify(previewEventRepo).save(eventCaptor.capture());
        PreviewRunEvent saved = eventCaptor.getValue();
        assertEquals(exercise.getId(), saved.getExerciseId());
        assertEquals("suma-dos-numeros", saved.getExerciseSlug());
        assertTrue(saved.isCompileSuccess());
        assertEquals(1, saved.getTestsPassed());
        assertEquals(2, saved.getTotalTests());
        assertEquals("PARTIAL", saved.getStatus());
        assertNotNull(saved.getCreatedAt());
    }
    @Test
    void recordsPreviewWithoutOverwritingSavedDraft() {
        var repository = mock(StudentWorkspaceRepository.class);
        var exercises = mock(ExerciseRepository.class);
        var student = mock(User.class);
        UUID studentId = UUID.randomUUID();
        when(student.getId()).thenReturn(studentId);
        var exercise = new Exercise("example");
        exercise.setId(UUID.randomUUID());
        var workspace = new StudentWorkspace(student, exercise, "saved draft", "python");
        when(exercises.findById(exercise.getId())).thenReturn(Optional.of(exercise));
        when(repository.findByStudentIdAndExerciseId(studentId, exercise.getId())).thenReturn(Optional.of(workspace));
        var service = new StudentWorkspaceService(repository, exercises, mock(ExerciseVersionRepository.class), mock(ContentService.class), mock(ExamAccessService.class));
        service.recordPreview(exercise.getId(), new PreviewRunRequest("temporary code", "java"), student);
        assertNotNull(workspace.getLastPreviewAt());
        assertEquals("saved draft", workspace.getSourceCode());
        assertEquals("python", workspace.getLanguage());
        verify(repository).save(workspace);
    }

    @Test
    void recordsFirstPreviewWithoutAnySubmissionOrDraft() {
        var repository = mock(StudentWorkspaceRepository.class);
        var exercises = mock(ExerciseRepository.class);
        var student = mock(User.class);
        when(student.getId()).thenReturn(UUID.randomUUID());
        var exercise = new Exercise("example");
        exercise.setId(UUID.randomUUID());
        when(exercises.findById(exercise.getId())).thenReturn(Optional.of(exercise));
        when(repository.findByStudentIdAndExerciseId(student.getId(), exercise.getId())).thenReturn(Optional.empty());
        var service = new StudentWorkspaceService(repository, exercises, mock(ExerciseVersionRepository.class), mock(ContentService.class), mock(ExamAccessService.class));
        service.recordPreview(exercise.getId(), new PreviewRunRequest("print(1)", "python"), student);
        var captured = ArgumentCaptor.forClass(StudentWorkspace.class);
        verify(repository).save(captured.capture());
        assertNotNull(captured.getValue().getLastPreviewAt());
        assertEquals("print(1)", captured.getValue().getSourceCode());
    }

    @Test
    void blocksWorkspaceAccessForNonExamExerciseDuringExamMode() {
        var repository = mock(StudentWorkspaceRepository.class);
        var exercises = mock(ExerciseRepository.class);
        var examAccess = mock(ExamAccessService.class);
        var student = mock(User.class);
        var exercise = new Exercise("outside-exam");
        exercise.setId(UUID.randomUUID());
        when(exercises.findById(exercise.getId())).thenReturn(Optional.of(exercise));
        doThrow(new AccessDeniedException("Modo examen activo"))
                .when(examAccess).assertCanAccessExercise(student, exercise, null);

        var service = new StudentWorkspaceService(repository, exercises, mock(ExerciseVersionRepository.class), mock(ContentService.class), examAccess);
        assertThrows(AccessDeniedException.class, () -> service.getWorkspace(exercise.getId(), student));
    }
}
