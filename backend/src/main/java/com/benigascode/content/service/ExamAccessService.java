package com.benigascode.content.service;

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
import com.benigascode.identity.domain.Role;
import com.benigascode.identity.domain.User;
import com.benigascode.learning.domain.TeachingSpace;
import com.benigascode.learning.service.ContextService;
import com.benigascode.submissions.domain.Submission;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

@Service
public class ExamAccessService {

    public record ResolvedExercises(Set<UUID> exerciseIds, Set<String> slugs) {
        public boolean matches(Exercise exercise) {
            if (exercise == null) return false;
            if (exercise.getId() != null && exerciseIds.contains(exercise.getId())) {
                return true;
            }
            return exercise.getSlug() != null && slugs.contains(exercise.getSlug().toLowerCase());
        }

        public boolean matches(UUID exerciseId, String slug) {
            if (exerciseId != null && exerciseIds.contains(exerciseId)) {
                return true;
            }
            return slug != null && !slug.isBlank() && slugs.contains(slug.toLowerCase());
        }
    }

    private final ContextService contextService;
    private final CollectionRepository collectionRepository;
    private final CollectionVersionRepository collectionVersionRepository;
    private final ExerciseRepository exerciseRepository;
    private final ExerciseVersionRepository exerciseVersionRepository;
    private final AccessGrantRepository accessGrantRepository;
    private final ObjectMapper objectMapper;

    public ExamAccessService(ContextService contextService,
                             CollectionRepository collectionRepository,
                             CollectionVersionRepository collectionVersionRepository,
                             ExerciseRepository exerciseRepository,
                             ExerciseVersionRepository exerciseVersionRepository,
                             AccessGrantRepository accessGrantRepository,
                             ObjectMapper objectMapper) {
        this.contextService = contextService;
        this.collectionRepository = collectionRepository;
        this.collectionVersionRepository = collectionVersionRepository;
        this.exerciseRepository = exerciseRepository;
        this.exerciseVersionRepository = exerciseVersionRepository;
        this.accessGrantRepository = accessGrantRepository;
        this.objectMapper = objectMapper;
    }

    @Transactional(readOnly = true)
    public List<Collection> getActiveExamCollectionsForStudent(User user) {
        if (user == null || user.getRole() != Role.STUDENT) {
            return List.of();
        }
        List<TeachingSpace> studentSpaces = contextService.findSpacesForStudent(user);
        if (studentSpaces == null || studentSpaces.isEmpty()) {
            return List.of();
        }

        Map<UUID, Collection> examMap = new LinkedHashMap<>();
        List<Collection> withoutId = new ArrayList<>();
        for (TeachingSpace space : studentSpaces) {
            if (space.getCollections() == null) continue;
            for (Collection col : space.getCollections()) {
                if (col != null && col.isExamMode()) {
                    if (col.getId() != null) {
                        examMap.putIfAbsent(col.getId(), col);
                    } else if (!withoutId.contains(col)) {
                        withoutId.add(col);
                    }
                }
            }
        }
        List<Collection> result = new ArrayList<>(examMap.values());
        result.addAll(withoutId);
        return result;
    }

    @Transactional(readOnly = true)
    public boolean isStudentInExamMode(User user) {
        return !getActiveExamCollectionsForStudent(user).isEmpty();
    }

    @Transactional(readOnly = true)
    public ResolvedExercises getAllowedExamExercisesForStudent(User user) {
        List<Collection> examCollections = getActiveExamCollectionsForStudent(user);
        return resolveExercisesForCollections(examCollections);
    }

    @Transactional(readOnly = true)
    public ResolvedExercises resolveExercisesForCollection(UUID collectionId) {
        if (collectionId == null) {
            return new ResolvedExercises(Set.of(), Set.of());
        }
        Optional<CollectionVersion> cvOpt = collectionVersionRepository.findLatestByCollectionId(collectionId);
        if (cvOpt.isEmpty()) {
            return new ResolvedExercises(Set.of(), Set.of());
        }
        Set<UUID> exIds = new LinkedHashSet<>();
        Set<String> slugs = new LinkedHashSet<>();
        collectExercisesFromVersion(cvOpt.get(), exIds, slugs);
        return new ResolvedExercises(exIds, slugs);
    }

    private ResolvedExercises resolveExercisesForCollections(java.util.Collection<Collection> collections) {
        Set<UUID> exIds = new LinkedHashSet<>();
        Set<String> slugs = new LinkedHashSet<>();
        if (collections != null) {
            for (Collection col : collections) {
                if (col == null || col.getId() == null) continue;
                collectionVersionRepository.findLatestByCollectionId(col.getId())
                        .ifPresent(cv -> collectExercisesFromVersion(cv, exIds, slugs));
            }
        }
        return new ResolvedExercises(exIds, slugs);
    }

    private void collectExercisesFromVersion(CollectionVersion cv, Set<UUID> exIds, Set<String> slugs) {
        if (cv == null || cv.getItems() == null || cv.getItems().isBlank()) return;
        try {
            JsonNode itemsNode = objectMapper.readTree(cv.getItems());
            if (!itemsNode.isArray()) return;
            for (JsonNode it : itemsNode) {
                String type = it.path("type").asText("EXERCISE");
                if (!type.isBlank() && !"EXERCISE".equalsIgnoreCase(type)) {
                    continue;
                }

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

                String rawSlug = it.path("id").asText("");
                if (resolved == null && !rawSlug.isBlank()) {
                    resolved = exerciseRepository.findBySlug(rawSlug).orElse(null);
                    if (resolved == null) {
                        try {
                            UUID parsedId = UUID.fromString(rawSlug);
                            resolved = exerciseRepository.findById(parsedId)
                                    .or(() -> exerciseVersionRepository.findById(parsedId).map(ExerciseVersion::getExercise))
                                    .orElse(null);
                        } catch (Exception ignored) {
                        }
                    }
                    if (resolved == null && it.hasNonNull("exerciseSlug")) {
                        resolved = exerciseRepository.findBySlug(it.path("exerciseSlug").asText()).orElse(null);
                    }
                    if (resolved == null && rawSlug.contains("-")) {
                        String suffix = rawSlug.replaceFirst("^[a-zA-Z0-9]+-[a-zA-Z0-9]+-[a-zA-Z0-9]+-", "");
                        if (!suffix.equals(rawSlug)) {
                            resolved = exerciseRepository.findBySlug(suffix).orElse(null);
                        }
                    }
                }

                if (resolved != null) {
                    if (resolved.getId() != null) {
                        exIds.add(resolved.getId());
                    }
                    if (resolved.getSlug() != null && !resolved.getSlug().isBlank()) {
                        slugs.add(resolved.getSlug().toLowerCase());
                    }
                }
                if (!rawSlug.isBlank()) {
                    slugs.add(rawSlug.toLowerCase());
                }
                if (it.hasNonNull("exerciseSlug") && !it.path("exerciseSlug").asText().isBlank()) {
                    slugs.add(it.path("exerciseSlug").asText().toLowerCase());
                }
            }
        } catch (Exception ignored) {
        }
    }

    @Transactional(readOnly = true)
    public void assertCanAccessCollection(User user, Collection collection) {
        if (user == null) {
            throw new AccessDeniedException("Acceso no autorizado a esta colección");
        }
        if (user.getRole() == Role.TEACHER || user.getRole() == Role.ADMIN) {
            return;
        }

        List<Collection> examCols = getActiveExamCollectionsForStudent(user);
        if (!examCols.isEmpty()) {
            boolean allowedInExam = examCols.stream().anyMatch(c -> sameCollection(c, collection));
            if (!allowedInExam) {
                throw new AccessDeniedException("Modo examen activo: solo tienes acceso a las colecciones del examen");
            }
            return;
        }

        if (collection.isExamMode()) {
            throw new AccessDeniedException("Esta colección se encuentra actualmente en modo examen");
        }

        if ("PUBLIC".equalsIgnoreCase(collection.getVisibility())) {
            return;
        }

        List<TeachingSpace> studentSpaces = contextService.findSpacesForStudent(user);
        boolean inSpace = studentSpaces != null && studentSpaces.stream()
                .anyMatch(ts -> ts.getCollections() != null && ts.getCollections().stream().anyMatch(c -> sameCollection(c, collection)));
        if (inSpace) {
            return;
        }

        if (collection.getId() != null && accessGrantRepository.existsByUserIdAndCollectionId(user.getId(), collection.getId())) {
            return;
        }

        throw new AccessDeniedException("Acceso no autorizado a esta colección");
    }

    @Transactional(readOnly = true)
    public void assertCanAccessExercise(User user, UUID exerciseIdOrVersionId) {
        assertCanAccessExercise(user, exerciseIdOrVersionId, null);
    }

    @Transactional(readOnly = true)
    public void assertCanAccessExercise(User user, UUID exerciseIdOrVersionId, UUID collectionId) {
        if (user == null) {
            throw new AccessDeniedException("Acceso no autorizado al ejercicio");
        }
        if (user.getRole() == Role.TEACHER || user.getRole() == Role.ADMIN) {
            return;
        }
        if (exerciseIdOrVersionId == null) {
            return;
        }

        Optional<Exercise> exOpt = exerciseRepository.findById(exerciseIdOrVersionId)
                .or(() -> exerciseVersionRepository.findById(exerciseIdOrVersionId).map(ExerciseVersion::getExercise));

        if (exOpt.isEmpty()) {
            // Dejar que el servicio llamante lance ResourceNotFoundException si el ejercicio no existe
            return;
        }

        assertCanAccessExercise(user, exOpt.get(), collectionId);
    }

    @Transactional(readOnly = true)
    public void assertCanAccessExercise(User user, Exercise exercise, UUID collectionId) {
        if (user == null) {
            throw new AccessDeniedException("Acceso no autorizado al ejercicio");
        }
        if (user.getRole() == Role.TEACHER || user.getRole() == Role.ADMIN || exercise == null) {
            return;
        }

        List<Collection> examCols = getActiveExamCollectionsForStudent(user);
        if (!examCols.isEmpty()) {
            if (collectionId != null) {
                boolean colAllowed = examCols.stream().anyMatch(c -> Objects.equals(c.getId(), collectionId));
                if (!colAllowed) {
                    throw new AccessDeniedException("Modo examen activo: solo tienes acceso a las colecciones del examen");
                }
                ResolvedExercises inCol = resolveExercisesForCollection(collectionId);
                if (!inCol.matches(exercise)) {
                    throw new AccessDeniedException("Modo examen activo: este ejercicio no pertenece a la colección del examen");
                }
                return;
            }

            ResolvedExercises allowed = resolveExercisesForCollections(examCols);
            if (!allowed.matches(exercise)) {
                throw new AccessDeniedException("Modo examen activo: solo tienes acceso a los ejercicios del examen");
            }
            return;
        }

        // Alumno fuera de Modo Examen
        if (collectionId != null) {
            collectionRepository.findById(collectionId).ifPresent(col -> assertCanAccessCollection(user, col));
        }

        List<Collection> globalExamCols = collectionRepository.findByExamModeTrue();
        if (globalExamCols != null && !globalExamCols.isEmpty()) {
            ResolvedExercises globalExamExercises = resolveExercisesForCollections(globalExamCols);
            if (globalExamExercises.matches(exercise)) {
                // Permitir solo si el ejercicio también forma parte de alguna colección accesible que NO esté en modo examen
                Set<Collection> nonExamAccessible = getNonExamAccessibleCollections(user);
                ResolvedExercises normalAllowed = resolveExercisesForCollections(nonExamAccessible);
                if (!normalAllowed.matches(exercise)) {
                    throw new AccessDeniedException("Este ejercicio pertenece a un examen en curso");
                }
            }
        }
    }

    private Set<Collection> getNonExamAccessibleCollections(User user) {
        Set<Collection> accessible = new LinkedHashSet<>();
        List<Collection> pub = collectionRepository.findPublicCollections();
        if (pub != null) {
            pub.stream().filter(c -> !c.isExamMode()).forEach(accessible::add);
        }
        List<TeachingSpace> spaces = contextService.findSpacesForStudent(user);
        if (spaces != null) {
            for (TeachingSpace ts : spaces) {
                if (ts.getCollections() != null) {
                    ts.getCollections().stream().filter(c -> c != null && !c.isExamMode()).forEach(accessible::add);
                }
            }
        }
        if (user.getId() != null) {
            List<Collection> granted = collectionRepository.findAccessibleCollectionsByUserId(user.getId());
            if (granted != null) {
                granted.stream().filter(c -> !c.isExamMode()).forEach(accessible::add);
            }
        }
        return accessible;
    }

    @Transactional(readOnly = true)
    public boolean isSubmissionAllowedForStudent(User student, Submission submission) {
        if (student == null || student.getRole() != Role.STUDENT || submission == null) {
            return true;
        }
        List<Collection> examCols = getActiveExamCollectionsForStudent(student);
        if (examCols.isEmpty()) {
            return true;
        }
        ResolvedExercises allowed = resolveExercisesForCollections(examCols);
        UUID exId = submission.getExerciseVersion() != null && submission.getExerciseVersion().getExercise() != null
                ? submission.getExerciseVersion().getExercise().getId()
                : null;
        String slug = submission.getExerciseVersion() != null && submission.getExerciseVersion().getExercise() != null
                ? submission.getExerciseVersion().getExercise().getSlug()
                : submission.getExerciseSlug();
        return allowed.matches(exId, slug);
    }

    @Transactional(readOnly = true)
    public void assertNotInExamMode(User user) {
        if (user != null && user.getRole() == Role.STUDENT && isStudentInExamMode(user)) {
            throw new AccessDeniedException("Esta acción no está disponible mientras el modo examen está activo");
        }
    }

    public static boolean sameCollection(Collection a, Collection b) {
        if (a == b) return true;
        if (a == null || b == null) return false;
        if (a.getId() != null && b.getId() != null) {
            return a.getId().equals(b.getId());
        }
        return a.getSlug() != null && a.getSlug().equalsIgnoreCase(b.getSlug());
    }
}
