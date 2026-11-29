package com.benigascode.content;

import com.benigascode.common.exception.AccessDeniedException;
import com.benigascode.content.domain.Collection;
import com.benigascode.content.domain.CollectionVersion;
import com.benigascode.content.domain.Exercise;
import com.benigascode.content.domain.ExerciseVersion;
import com.benigascode.content.repository.AccessGrantRepository;
import com.benigascode.content.repository.CollectionRepository;
import com.benigascode.content.repository.CollectionVersionRepository;
import com.benigascode.content.repository.ExerciseRepository;
import com.benigascode.content.repository.ExerciseVersionRepository;
import com.benigascode.content.service.ExamAccessService;
import com.benigascode.identity.domain.Role;
import com.benigascode.identity.domain.User;
import com.benigascode.learning.domain.TeachingSpace;
import com.benigascode.learning.service.ContextService;
import com.benigascode.submissions.domain.Submission;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class ExamAccessServiceTest {

    @Mock
    private ContextService contextService;
    @Mock
    private CollectionRepository collectionRepository;
    @Mock
    private CollectionVersionRepository collectionVersionRepository;
    @Mock
    private ExerciseRepository exerciseRepository;
    @Mock
    private ExerciseVersionRepository exerciseVersionRepository;
    @Mock
    private AccessGrantRepository accessGrantRepository;

    private final ObjectMapper objectMapper = new ObjectMapper();
    private ExamAccessService examAccessService;

    private User studentGroupA;
    private User studentGroupB;
    private User teacher;

    private TeachingSpace spaceA;
    private TeachingSpace spaceSupport;
    private TeachingSpace spaceB;

    private Collection examColA;
    private Collection normalColA;
    private Collection normalColSupport;
    private Collection publicCol;

    private Exercise examExercise;
    private Exercise normalExercise;

    @BeforeEach
    void setUp() {
        examAccessService = new ExamAccessService(
                contextService,
                collectionRepository,
                collectionVersionRepository,
                exerciseRepository,
                exerciseVersionRepository,
                accessGrantRepository,
                objectMapper
        );

        studentGroupA = new User("alumnoA@benigascode.local", "hash", "Alumno A", Role.STUDENT);
        studentGroupA.setId(UUID.randomUUID());

        studentGroupB = new User("alumnoB@benigascode.local", "hash", "Alumno B", Role.STUDENT);
        studentGroupB.setId(UUID.randomUUID());

        teacher = new User("profesor@benigascode.local", "hash", "Profesor", Role.TEACHER);
        teacher.setId(UUID.randomUUID());

        examColA = new Collection("examen-parcial-1", "PUBLIC");
        examColA.setId(UUID.randomUUID());
        examColA.setExamMode(true);

        normalColA = new Collection("tema-1-java", "PRIVATE");
        normalColA.setId(UUID.randomUUID());
        normalColA.setExamMode(false);

        normalColSupport = new Collection("refuerzo-bucles", "PRIVATE");
        normalColSupport.setId(UUID.randomUUID());
        normalColSupport.setExamMode(false);

        publicCol = new Collection("catalogo-general", "PUBLIC");
        publicCol.setId(UUID.randomUUID());
        publicCol.setExamMode(false);

        spaceA = new TeachingSpace("1º DAM Grupo A", null);
        spaceA.setId(UUID.randomUUID());
        spaceA.getCollections().add(examColA);
        spaceA.getCollections().add(normalColA);

        spaceSupport = new TeachingSpace("Refuerzo DAM", null);
        spaceSupport.setId(UUID.randomUUID());
        spaceSupport.getCollections().add(normalColSupport);

        spaceB = new TeachingSpace("1º DAM Grupo B", null);
        spaceB.setId(UUID.randomUUID());
        spaceB.getCollections().add(normalColA);

        examExercise = new Exercise("ej-examen-1");
        examExercise.setId(UUID.randomUUID());

        normalExercise = new Exercise("ej-normal-1");
        normalExercise.setId(UUID.randomUUID());
    }

    @Test
    void studentInMultiSpacesWithActiveExam_SeesOnlyExamCollectionsAndExercises() {
        when(contextService.findSpacesForStudent(studentGroupA)).thenReturn(List.of(spaceA, spaceSupport));

        CollectionVersion examCv = new CollectionVersion();
        examCv.setCollection(examColA);
        examCv.setVersionNumber(1);
        examCv.setItems("[{\"type\":\"EXERCISE\",\"id\":\"ej-examen-1\",\"exerciseId\":\"" + examExercise.getId() + "\"}]");
        when(collectionVersionRepository.findLatestByCollectionId(examColA.getId())).thenReturn(Optional.of(examCv));
        when(exerciseRepository.findById(examExercise.getId())).thenReturn(Optional.of(examExercise));

        assertTrue(examAccessService.isStudentInExamMode(studentGroupA));
        List<Collection> activeCols = examAccessService.getActiveExamCollectionsForStudent(studentGroupA);
        assertEquals(1, activeCols.size());
        assertEquals(examColA.getId(), activeCols.get(0).getId());

        // Puede acceder a la colección de examen y a su ejercicio
        assertDoesNotThrow(() -> examAccessService.assertCanAccessCollection(studentGroupA, examColA));
        assertDoesNotThrow(() -> examAccessService.assertCanAccessExercise(studentGroupA, examExercise, examColA.getId()));
        assertDoesNotThrow(() -> examAccessService.assertCanAccessExercise(studentGroupA, examExercise, null));

        // No puede acceder a colecciones normales de su espacio, de otro espacio suyo ni públicas
        assertThrows(AccessDeniedException.class, () -> examAccessService.assertCanAccessCollection(studentGroupA, normalColA));
        assertThrows(AccessDeniedException.class, () -> examAccessService.assertCanAccessCollection(studentGroupA, normalColSupport));
        assertThrows(AccessDeniedException.class, () -> examAccessService.assertCanAccessCollection(studentGroupA, publicCol));

        // No puede acceder a ejercicios fuera del examen
        assertThrows(AccessDeniedException.class, () -> examAccessService.assertCanAccessExercise(studentGroupA, normalExercise, null));
        assertThrows(AccessDeniedException.class, () -> examAccessService.assertCanAccessExercise(studentGroupA, normalExercise, examColA.getId()));

        // Acciones globales restringidas durante el examen
        assertThrows(AccessDeniedException.class, () -> examAccessService.assertNotInExamMode(studentGroupA));
    }

    @Test
    void studentInOtherSpaceWithoutExam_NotRestrictedButCannotAccessOtherGroupExam() {
        when(contextService.findSpacesForStudent(studentGroupB)).thenReturn(List.of(spaceB));

        CollectionVersion examCv = new CollectionVersion();
        examCv.setCollection(examColA);
        examCv.setVersionNumber(1);
        examCv.setItems("[{\"type\":\"EXERCISE\",\"id\":\"ej-examen-1\",\"exerciseId\":\"" + examExercise.getId() + "\"}]");

        assertFalse(examAccessService.isStudentInExamMode(studentGroupB));
        assertDoesNotThrow(() -> examAccessService.assertNotInExamMode(studentGroupB));

        // Puede acceder a sus colecciones normales y públicas
        assertDoesNotThrow(() -> examAccessService.assertCanAccessCollection(studentGroupB, normalColA));
        assertDoesNotThrow(() -> examAccessService.assertCanAccessCollection(studentGroupB, publicCol));

        // NO puede acceder a la colección en modo examen aunque tenga visibilidad PUBLIC
        assertThrows(AccessDeniedException.class, () -> examAccessService.assertCanAccessCollection(studentGroupB, examColA));

        // NO puede acceder por URL directa a un ejercicio exclusivo del examen en curso
        when(collectionRepository.findByExamModeTrue()).thenReturn(List.of(examColA));
        when(collectionVersionRepository.findLatestByCollectionId(examColA.getId())).thenReturn(Optional.of(examCv));
        when(exerciseRepository.findById(examExercise.getId())).thenReturn(Optional.of(examExercise));
        when(collectionRepository.findPublicCollections()).thenReturn(List.of(publicCol));
        when(collectionVersionRepository.findLatestByCollectionId(publicCol.getId())).thenReturn(Optional.empty());
        when(collectionVersionRepository.findLatestByCollectionId(normalColA.getId())).thenReturn(Optional.empty());
        when(collectionRepository.findAccessibleCollectionsByUserId(studentGroupB.getId())).thenReturn(List.of());

        assertThrows(AccessDeniedException.class, () -> examAccessService.assertCanAccessExercise(studentGroupB, examExercise, null));
    }

    @Test
    void disablingExamMode_ImmediatelyRestoresFullAccessForStudent() {
        when(contextService.findSpacesForStudent(studentGroupA)).thenReturn(List.of(spaceA, spaceSupport));

        // Profesor quita el modo examen
        examColA.setExamMode(false);
        when(collectionRepository.findByExamModeTrue()).thenReturn(List.of());

        assertFalse(examAccessService.isStudentInExamMode(studentGroupA));
        assertDoesNotThrow(() -> examAccessService.assertCanAccessCollection(studentGroupA, normalColA));
        assertDoesNotThrow(() -> examAccessService.assertCanAccessCollection(studentGroupA, normalColSupport));
        assertDoesNotThrow(() -> examAccessService.assertCanAccessCollection(studentGroupA, publicCol));
        assertDoesNotThrow(() -> examAccessService.assertCanAccessExercise(studentGroupA, normalExercise, null));
        assertDoesNotThrow(() -> examAccessService.assertNotInExamMode(studentGroupA));
    }

    @Test
    void submissionFiltering_AllowsOnlyExamExercisesDuringExamMode() {
        when(contextService.findSpacesForStudent(studentGroupA)).thenReturn(List.of(spaceA));

        CollectionVersion examCv = new CollectionVersion();
        examCv.setCollection(examColA);
        examCv.setVersionNumber(1);
        examCv.setItems("[{\"type\":\"EXERCISE\",\"id\":\"ej-examen-1\",\"exerciseId\":\"" + examExercise.getId() + "\"}]");
        when(collectionVersionRepository.findLatestByCollectionId(examColA.getId())).thenReturn(Optional.of(examCv));
        when(exerciseRepository.findById(examExercise.getId())).thenReturn(Optional.of(examExercise));

        ExerciseVersion examEv = new ExerciseVersion();
        examEv.setExercise(examExercise);
        Submission examSub = new Submission(studentGroupA, null, examEv, "code1", "java");

        ExerciseVersion normalEv = new ExerciseVersion();
        normalEv.setExercise(normalExercise);
        Submission normalSub = new Submission(studentGroupA, null, normalEv, "code2", "java");

        assertTrue(examAccessService.isSubmissionAllowedForStudent(studentGroupA, examSub));
        assertFalse(examAccessService.isSubmissionAllowedForStudent(studentGroupA, normalSub));
    }

    @Test
    void teacherRole_NeverRestrictedByExamMode() {
        assertFalse(examAccessService.isStudentInExamMode(teacher));
        assertDoesNotThrow(() -> examAccessService.assertCanAccessCollection(teacher, examColA));
        assertDoesNotThrow(() -> examAccessService.assertCanAccessCollection(teacher, normalColA));
        assertDoesNotThrow(() -> examAccessService.assertCanAccessExercise(teacher, normalExercise, null));
        assertDoesNotThrow(() -> examAccessService.assertNotInExamMode(teacher));
    }
}
