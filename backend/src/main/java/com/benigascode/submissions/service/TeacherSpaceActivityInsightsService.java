package com.benigascode.submissions.service;

import com.benigascode.activities.domain.Activity;
import com.benigascode.activities.domain.ActivityVersion;
import com.benigascode.activities.repository.ActivityRepository;
import com.benigascode.activities.repository.ActivityVersionRepository;
import com.benigascode.common.exception.AccessDeniedException;
import com.benigascode.common.exception.ResourceNotFoundException;
import com.benigascode.content.domain.Collection;
import com.benigascode.content.domain.CollectionVersion;
import com.benigascode.content.domain.Exercise;
import com.benigascode.content.repository.CollectionVersionRepository;
import com.benigascode.content.repository.ExerciseRepository;
import com.benigascode.evaluation.domain.Evaluation;
import com.benigascode.evaluation.repository.EvaluationRepository;
import com.benigascode.identity.domain.Role;
import com.benigascode.identity.domain.User;
import com.benigascode.learning.domain.StudentTag;
import com.benigascode.learning.domain.TeachingSpace;
import com.benigascode.learning.dto.TagDTO;
import com.benigascode.learning.repository.StudentTagRepository;
import com.benigascode.learning.repository.TeachingSpaceRepository;
import com.benigascode.learning.service.ContextService;
import com.benigascode.submissions.domain.PreviewRunEvent;
import com.benigascode.submissions.domain.Submission;
import com.benigascode.submissions.dto.TeacherSpaceActivityInsightsDTO;
import com.benigascode.submissions.repository.PreviewRunEventRepository;
import com.benigascode.submissions.repository.SubmissionRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.util.*;

@Service
public class TeacherSpaceActivityInsightsService {

    private static final Logger log = LoggerFactory.getLogger(TeacherSpaceActivityInsightsService.class);

    private final TeachingSpaceRepository teachingSpaceRepository;
    private final ContextService contextService;
    private final StudentTagRepository studentTagRepository;
    private final CollectionVersionRepository collectionVersionRepository;
    private final ActivityRepository activityRepository;
    private final ActivityVersionRepository activityVersionRepository;
    private final ExerciseRepository exerciseRepository;
    private final SubmissionRepository submissionRepository;
    private final EvaluationRepository evaluationRepository;
    private final PreviewRunEventRepository previewRunEventRepository;
    private final ObjectMapper objectMapper;

    public TeacherSpaceActivityInsightsService(TeachingSpaceRepository teachingSpaceRepository,
                                               ContextService contextService,
                                               StudentTagRepository studentTagRepository,
                                               CollectionVersionRepository collectionVersionRepository,
                                               ActivityRepository activityRepository,
                                               ActivityVersionRepository activityVersionRepository,
                                               ExerciseRepository exerciseRepository,
                                               SubmissionRepository submissionRepository,
                                               EvaluationRepository evaluationRepository,
                                               PreviewRunEventRepository previewRunEventRepository,
                                               ObjectMapper objectMapper) {
        this.teachingSpaceRepository = teachingSpaceRepository;
        this.contextService = contextService;
        this.studentTagRepository = studentTagRepository;
        this.collectionVersionRepository = collectionVersionRepository;
        this.activityRepository = activityRepository;
        this.activityVersionRepository = activityVersionRepository;
        this.exerciseRepository = exerciseRepository;
        this.submissionRepository = submissionRepository;
        this.evaluationRepository = evaluationRepository;
        this.previewRunEventRepository = previewRunEventRepository;
        this.objectMapper = objectMapper;
    }

    @Transactional(readOnly = true)
    public TeacherSpaceActivityInsightsDTO getSpaceActivityInsights(UUID spaceId, Instant from, Instant to, User teacher) {
        if (teacher == null || (teacher.getRole() != Role.ADMIN && teacher.getRole() != Role.TEACHER)) {
            throw new AccessDeniedException("Operación restringida a profesores");
        }

        TeachingSpace space = teachingSpaceRepository.findById(spaceId)
                .orElseThrow(() -> new ResourceNotFoundException("Espacio docente no encontrado: " + spaceId));

        List<User> students = new ArrayList<>(contextService.resolveStudentsForSpace(space));
        students.sort(Comparator.comparing(
                u -> u.getFullName() != null ? u.getFullName().toLowerCase(Locale.ROOT) : "",
                Comparator.naturalOrder()
        ));

        if (students.isEmpty()) {
            return new TeacherSpaceActivityInsightsDTO(space.getId(), space.getName(), space.getCreatedAt(), List.of());
        }

        List<UUID> studentIds = students.stream().map(User::getId).toList();

        // Etiquetas activas de cada alumno
        Map<UUID, List<TagDTO>> tagsByStudent = new HashMap<>();
        List<StudentTag> activeStudentTags = studentTagRepository.findActiveByStudentIdIn(studentIds);
        for (StudentTag st : activeStudentTags) {
            tagsByStudent.computeIfAbsent(st.getStudent().getId(), k -> new ArrayList<>())
                    .add(TagDTO.fromEntity(st.getTag()));
        }

        // Diccionario de ejercicios para unificar slugs e IDs
        Map<UUID, String> slugByExerciseId = new HashMap<>();
        Map<String, UUID> exerciseIdBySlug = new HashMap<>();
        for (Exercise ex : exerciseRepository.findAll()) {
            if (ex.getSlug() != null && !ex.getSlug().isBlank()) {
                String normSlug = ex.getSlug().trim().toLowerCase(Locale.ROOT);
                slugByExerciseId.put(ex.getId(), normSlug);
                exerciseIdBySlug.put(normSlug, ex.getId());
            }
        }

        // Resolver ejercicios vinculados a colecciones y actividades del espacio
        Set<UUID> spaceCollectionIds = new HashSet<>();
        Set<String> allowedSlugs = new HashSet<>();
        Set<UUID> allowedExerciseIds = new HashSet<>();

        if (space.getCollections() != null) {
            for (Collection col : space.getCollections()) {
                if (col == null) continue;
                spaceCollectionIds.add(col.getId());
                Optional<CollectionVersion> cvOpt = collectionVersionRepository.findLatestByCollectionId(col.getId());
                if (cvOpt.isEmpty() || cvOpt.get().getItems() == null) continue;
                try {
                    JsonNode items = objectMapper.readTree(cvOpt.get().getItems());
                    if (items.isArray()) {
                        for (JsonNode item : items) {
                            if ("EXERCISE".equalsIgnoreCase(item.path("type").asText())) {
                                String slug = item.path("id").asText();
                                if (slug != null && !slug.isBlank()) {
                                    String normSlug = slug.trim().toLowerCase(Locale.ROOT);
                                    allowedSlugs.add(normSlug);
                                    UUID exId = exerciseIdBySlug.get(normSlug);
                                    if (exId != null) {
                                        allowedExerciseIds.add(exId);
                                    }
                                }
                            }
                        }
                    }
                } catch (Exception e) {
                    log.warn("No se pudieron leer los items de la coleccion {}", col.getId(), e);
                }
            }
        }

        List<Activity> spaceActivities = activityRepository.findByTeachingSpaceId(space.getId());
        for (Activity act : spaceActivities) {
            Optional<ActivityVersion> avOpt = activityVersionRepository.findLatestByActivityId(act.getId());
            if (avOpt.isPresent() && avOpt.get().getExerciseVersion() != null && avOpt.get().getExerciseVersion().getExercise() != null) {
                Exercise ex = avOpt.get().getExerciseVersion().getExercise();
                allowedExerciseIds.add(ex.getId());
                if (ex.getSlug() != null && !ex.getSlug().isBlank()) {
                    allowedSlugs.add(ex.getSlug().trim().toLowerCase(Locale.ROOT));
                }
            }
        }

        boolean restrictToSpaceExercises = !allowedSlugs.isEmpty() || !allowedExerciseIds.isEmpty() || !spaceCollectionIds.isEmpty();

        Instant effectiveFrom = from != null ? from : Instant.EPOCH;
        Instant effectiveTo = to != null ? to : Instant.now().plus(Duration.ofDays(3650));

        List<Submission> submissions = submissionRepository.findForStudentsInWindow(studentIds, effectiveFrom, effectiveTo);
        List<Evaluation> evaluations = evaluationRepository.findForStudentsInWindow(studentIds, effectiveFrom, effectiveTo);
        List<PreviewRunEvent> previews = previewRunEventRepository.findForStudentsInWindow(studentIds, effectiveFrom, effectiveTo);

        // Última evaluación por submission (findForStudentsInWindow viene ordenada ASC por fecha de entrega)
        Map<UUID, Evaluation> latestEvalBySubmission = new HashMap<>();
        for (Evaluation eval : evaluations) {
            Evaluation prev = latestEvalBySubmission.get(eval.getSubmission().getId());
            if (prev == null || (eval.getCreatedAt() != null && (prev.getCreatedAt() == null || !eval.getCreatedAt().isBefore(prev.getCreatedAt())))) {
                latestEvalBySubmission.put(eval.getSubmission().getId(), eval);
            }
        }

        Map<UUID, List<TeacherSpaceActivityInsightsDTO.ActivityEvent>> eventsByStudent = new HashMap<>();
        for (UUID stId : studentIds) {
            eventsByStudent.put(stId, new ArrayList<>());
        }

        // Procesar entregas (SUBMISSION)
        for (Submission s : submissions) {
            UUID stId = s.getStudent().getId();
            List<TeacherSpaceActivityInsightsDTO.ActivityEvent> list = eventsByStudent.get(stId);
            if (list == null || s.getCreatedAt() == null) continue;

            UUID exId = (s.getExerciseVersion() != null && s.getExerciseVersion().getExercise() != null)
                    ? s.getExerciseVersion().getExercise().getId()
                    : null;
            String rawSlug = (s.getExerciseVersion() != null && s.getExerciseVersion().getExercise() != null && s.getExerciseVersion().getExercise().getSlug() != null)
                    ? s.getExerciseVersion().getExercise().getSlug()
                    : s.getExerciseSlug();
            String normSlug = (rawSlug != null && !rawSlug.isBlank())
                    ? rawSlug.trim().toLowerCase(Locale.ROOT)
                    : (exId != null ? slugByExerciseId.get(exId) : null);

            if (restrictToSpaceExercises) {
                boolean matchesSpace = space.getId().equals(s.getTeachingSpaceId())
                        || (s.getCollectionId() != null && spaceCollectionIds.contains(s.getCollectionId()))
                        || (s.getActivityVersion() != null && s.getActivityVersion().getActivity() != null
                            && s.getActivityVersion().getActivity().getTeachingSpace() != null
                            && space.getId().equals(s.getActivityVersion().getActivity().getTeachingSpace().getId()))
                        || (exId != null && allowedExerciseIds.contains(exId))
                        || (normSlug != null && allowedSlugs.contains(normSlug));
                if (!matchesSpace) {
                    continue;
                }
            }

            String exerciseKey = normSlug != null ? normSlug : (exId != null ? exId.toString() : s.getId().toString());
            Evaluation eval = latestEvalBySubmission.get(s.getId());
            String status = resolveSubmissionStatus(eval);

            list.add(new TeacherSpaceActivityInsightsDTO.ActivityEvent(
                    exerciseKey,
                    "SUBMISSION",
                    status,
                    s.getCreatedAt().toEpochMilli()
            ));
        }

        // Procesar pruebas preliminares (PREVIEW)
        for (PreviewRunEvent p : previews) {
            UUID stId = p.getStudent().getId();
            List<TeacherSpaceActivityInsightsDTO.ActivityEvent> list = eventsByStudent.get(stId);
            if (list == null || p.getCreatedAt() == null) continue;

            UUID exId = p.getExerciseId();
            String normSlug = (p.getExerciseSlug() != null && !p.getExerciseSlug().isBlank())
                    ? p.getExerciseSlug().trim().toLowerCase(Locale.ROOT)
                    : (exId != null ? slugByExerciseId.get(exId) : null);

            if (restrictToSpaceExercises) {
                boolean matchesSpace = (exId != null && allowedExerciseIds.contains(exId))
                        || (normSlug != null && allowedSlugs.contains(normSlug));
                if (!matchesSpace) {
                    continue;
                }
            }

            String exerciseKey = normSlug != null ? normSlug : (exId != null ? exId.toString() : p.getId().toString());
            String status = p.getStatus() != null ? p.getStatus() : "UNKNOWN";

            list.add(new TeacherSpaceActivityInsightsDTO.ActivityEvent(
                    exerciseKey,
                    "PREVIEW",
                    status,
                    p.getCreatedAt().toEpochMilli()
            ));
        }

        // Ordenar eventos cronológicamente por alumno y construir respuesta
        List<TeacherSpaceActivityInsightsDTO.StudentSeries> seriesList = new ArrayList<>(students.size());
        for (User st : students) {
            List<TeacherSpaceActivityInsightsDTO.ActivityEvent> stEvents = eventsByStudent.getOrDefault(st.getId(), List.of());
            stEvents.sort(Comparator.comparingLong(TeacherSpaceActivityInsightsDTO.ActivityEvent::timestampMs));
            seriesList.add(new TeacherSpaceActivityInsightsDTO.StudentSeries(
                    st.getId(),
                    st.getFullName(),
                    st.getUsername(),
                    st.getCreatedAt(),
                    tagsByStudent.getOrDefault(st.getId(), List.of()),
                    stEvents
            ));
        }

        return new TeacherSpaceActivityInsightsDTO(
                space.getId(),
                space.getName(),
                space.getCreatedAt(),
                seriesList
        );
    }

    private static String resolveSubmissionStatus(Evaluation eval) {
        if (eval == null) {
            return "FAILED";
        }
        if ("CORRECT".equalsIgnoreCase(eval.getStatus())
                || (eval.getScore() != null && eval.getScore().compareTo(BigDecimal.valueOf(100)) >= 0)) {
            return "PASSED";
        }
        if (eval.getScore() != null && eval.getScore().compareTo(BigDecimal.ZERO) > 0) {
            return "PARTIAL";
        }
        return "FAILED";
    }
}
