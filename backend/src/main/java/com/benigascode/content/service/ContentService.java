package com.benigascode.content.service;

import com.benigascode.submissions.repository.StudentWorkspaceRepository;
import com.benigascode.common.exception.AccessDeniedException;
import com.benigascode.common.exception.ResourceNotFoundException;
import com.benigascode.common.exception.ValidationException;
import java.io.File;
import com.benigascode.content.domain.*;
import com.benigascode.content.domain.Collection;
import com.benigascode.content.dto.*;
import com.benigascode.content.repository.*;
import com.benigascode.identity.domain.Role;
import com.benigascode.identity.domain.User;
import com.benigascode.learning.domain.TeachingSpace;
import com.benigascode.learning.repository.TeachingSpaceRepository;
import com.benigascode.learning.service.ContextService;
import com.benigascode.learning.util.TagColorUtil;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import com.benigascode.submissions.domain.StudentCollectionPreference;
import com.benigascode.submissions.domain.StudentProgress;
import com.benigascode.submissions.domain.Submission;
import com.benigascode.submissions.repository.StudentCollectionPreferenceRepository;
import com.benigascode.submissions.repository.StudentProgressRepository;
import com.benigascode.submissions.repository.SubmissionRepository;
import com.benigascode.submissions.service.SubmissionService;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.*;
import java.util.stream.Collectors;

@Service
public class ContentService {

    private static final Logger log = LoggerFactory.getLogger(ContentService.class);

    private final CollectionRepository collectionRepository;
    private final CollectionVersionRepository collectionVersionRepository;
    private final ExerciseRepository exerciseRepository;
    private final ExerciseVersionRepository exerciseVersionRepository;
    private final ExerciseAssetRepository exerciseAssetRepository;
    private final ExerciseDraftRepository exerciseDraftRepository;
    private final ExerciseTagRepository exerciseTagRepository;
    private final AccessKeyRepository accessKeyRepository;
    private final AccessGrantRepository accessGrantRepository;
    private final StudentProgressRepository studentProgressRepository;
    private final StudentWorkspaceRepository workspaceRepository;
    private final SubmissionRepository submissionRepository;
    private final StudentCollectionPreferenceRepository studentCollectionPreferenceRepository;
    private final TeachingSpaceRepository teachingSpaceRepository;
    private final ContextService contextService;
    private final SubmissionService submissionService;
    private final ExamAccessService examAccessService;
    private final ObjectMapper objectMapper;

    public ContentService(CollectionRepository collectionRepository,
                          CollectionVersionRepository collectionVersionRepository,
                          ExerciseRepository exerciseRepository,
                          ExerciseVersionRepository exerciseVersionRepository,
                          ExerciseAssetRepository exerciseAssetRepository,
                          ExerciseDraftRepository exerciseDraftRepository,
                          ExerciseTagRepository exerciseTagRepository,
                          AccessKeyRepository accessKeyRepository,
                          AccessGrantRepository accessGrantRepository,
                          StudentProgressRepository studentProgressRepository,
                          StudentWorkspaceRepository workspaceRepository,
                          SubmissionRepository submissionRepository,
                          StudentCollectionPreferenceRepository studentCollectionPreferenceRepository,
                          TeachingSpaceRepository teachingSpaceRepository,
                          ContextService contextService,
                          SubmissionService submissionService,
                          ExamAccessService examAccessService,
                          ObjectMapper objectMapper) {
        this.collectionRepository = collectionRepository;
        this.collectionVersionRepository = collectionVersionRepository;
        this.exerciseRepository = exerciseRepository;
        this.exerciseVersionRepository = exerciseVersionRepository;
        this.exerciseAssetRepository = exerciseAssetRepository;
        this.exerciseDraftRepository = exerciseDraftRepository;
        this.exerciseTagRepository = exerciseTagRepository;
        this.accessKeyRepository = accessKeyRepository;
        this.accessGrantRepository = accessGrantRepository;
        this.studentProgressRepository = studentProgressRepository;
        this.workspaceRepository = workspaceRepository;
        this.submissionRepository = submissionRepository;
        this.studentCollectionPreferenceRepository = studentCollectionPreferenceRepository;
        this.teachingSpaceRepository = teachingSpaceRepository;
        this.contextService = contextService;
        this.submissionService = submissionService;
        this.examAccessService = examAccessService;
        this.objectMapper = objectMapper;
    }

    @Transactional(readOnly = true)
    public List<CollectionDTO> getMyCollections(User user) {
        if (user.getRole() == Role.TEACHER || user.getRole() == Role.ADMIN) {
            return collectionRepository.findAll().stream()
                    .map(c -> CollectionDTO.from(c, collectionVersionRepository.findLatestByCollectionId(c.getId()).orElse(null)))
                    .toList();
        }

        if (examAccessService != null) {
            List<Collection> examCols = examAccessService.getActiveExamCollectionsForStudent(user);
            if (!examCols.isEmpty()) {
                return examCols.stream()
                        .map(c -> CollectionDTO.from(c, collectionVersionRepository.findLatestByCollectionId(c.getId()).orElse(null)))
                        .toList();
            }
        }

        Set<Collection> myCollections = new LinkedHashSet<>();

        // 1. Colecciones en espacios docentes a los que el alumno pertenece
        List<TeachingSpace> studentSpaces = contextService.findSpacesForStudent(user);
        for (TeachingSpace ts : studentSpaces) {
            myCollections.addAll(ts.getCollections());
        }

        // 2. Colecciones en las que el alumno ha participado (al menos un intento de ejercicio)
        List<UUID> participatedColIds = submissionRepository.findParticipatedCollectionIdsByStudentId(user.getId());
        if (participatedColIds != null && !participatedColIds.isEmpty()) {
            myCollections.addAll(collectionRepository.findAllById(participatedColIds));
        }

        // Comprobar también entregas del alumno en ejercicios que pertenezcan a colecciones
        List<Submission> allSubs = submissionRepository.findByStudentIdOrderByCreatedAtDesc(user.getId());
        Set<String> attemptedExerciseSlugs = allSubs.stream()
                .filter(s -> s.getExerciseVersion() != null && s.getExerciseVersion().getExercise() != null)
                .map(s -> s.getExerciseVersion().getExercise().getSlug())
                .collect(Collectors.toSet());

        if (!attemptedExerciseSlugs.isEmpty()) {
            List<Collection> allCollections = collectionRepository.findAll();
            for (Collection col : allCollections) {
                if (myCollections.contains(col)) continue;
                collectionVersionRepository.findLatestByCollectionId(col.getId()).ifPresent(cv -> {
                    if (collectionVersionContainsAnyExercise(cv, attemptedExerciseSlugs)) {
                        myCollections.add(col);
                    }
                });
            }
        }

        // 3. Colecciones concedidas mediante clave directa (access_grants)
        myCollections.addAll(collectionRepository.findAccessibleCollectionsByUserId(user.getId()));

        return myCollections.stream()
                .filter(c -> c != null && !c.isExamMode())
                .map(c -> CollectionDTO.from(c, collectionVersionRepository.findLatestByCollectionId(c.getId()).orElse(null)))
                .toList();
    }

    private boolean collectionVersionContainsAnyExercise(CollectionVersion cv, Set<String> exerciseSlugs) {
        if (cv.getItems() == null || cv.getItems().isBlank()) return false;
        try {
            JsonNode items = objectMapper.readTree(cv.getItems());
            if (items.isArray()) {
                for (JsonNode it : items) {
                    if ("EXERCISE".equalsIgnoreCase(it.path("type").asText()) && exerciseSlugs.contains(it.path("id").asText())) {
                        return true;
                    }
                }
            }
        } catch (Exception ignored) {}
        return false;
    }

    @Transactional(readOnly = true)
    public List<CollectionDTO> getPublicCollections(User user) {
        if (user != null && user.getRole() == Role.STUDENT && examAccessService != null && examAccessService.isStudentInExamMode(user)) {
            return List.of();
        }
        return collectionRepository.findPublicCollections().stream()
                .filter(c -> c != null && !c.isExamMode())
                .map(c -> CollectionDTO.from(c, collectionVersionRepository.findLatestByCollectionId(c.getId()).orElse(null)))
                .toList();
    }

    @Transactional(readOnly = true)
    public List<CollectionDTO> getAccessibleCollections(User user) {
        if (user.getRole() == Role.TEACHER || user.getRole() == Role.ADMIN) {
            return collectionRepository.findAll().stream()
                    .map(c -> CollectionDTO.from(c, collectionVersionRepository.findLatestByCollectionId(c.getId()).orElse(null)))
                    .toList();
        }

        if (examAccessService != null) {
            List<Collection> examCols = examAccessService.getActiveExamCollectionsForStudent(user);
            if (!examCols.isEmpty()) {
                return examCols.stream()
                        .map(c -> CollectionDTO.from(c, collectionVersionRepository.findLatestByCollectionId(c.getId()).orElse(null)))
                        .toList();
            }
        }

        Set<Collection> accessible = new HashSet<>();
        // 1. Colecciones públicas
        accessible.addAll(collectionRepository.findPublicCollections());
        // 2. Colecciones en espacios docentes a los que el alumno pertenece según su contexto
        List<TeachingSpace> studentSpaces = contextService.findSpacesForStudent(user);
        for (TeachingSpace ts : studentSpaces) {
            accessible.addAll(ts.getCollections());
        }
        // 3. Colecciones concedidas mediante clave directa (access_grants)
        accessible.addAll(collectionRepository.findAccessibleCollectionsByUserId(user.getId()));

        return accessible.stream()
                .filter(c -> c != null && !c.isExamMode())
                .map(c -> CollectionDTO.from(c, collectionVersionRepository.findLatestByCollectionId(c.getId()).orElse(null)))
                .toList();
    }

    @Transactional(readOnly = true)
    public CollectionDTO getCollectionById(UUID collectionId, User user) {
        Collection collection = collectionRepository.findById(collectionId)
                .orElseThrow(() -> new ResourceNotFoundException("Colección no encontrada"));

        assertCanAccessCollection(user, collection);

        CollectionVersion version = collectionVersionRepository.findLatestByCollectionId(collectionId)
                .orElse(null);
        return CollectionDTO.from(collection, version);
    }

    @Transactional(readOnly = true)
    public List<ExerciseDTO> getExercisesForCollection(UUID collectionId, User user) {
        Collection collection = collectionRepository.findById(collectionId)
                .orElseThrow(() -> new ResourceNotFoundException("Colección no encontrada"));

        assertCanAccessCollection(user, collection);

        CollectionVersion version = collectionVersionRepository.findLatestByCollectionId(collectionId)
                .orElseThrow(() -> new ResourceNotFoundException("Versión de colección no disponible"));

        List<ExerciseDTO> exercises = new ArrayList<>();
        try {
            JsonNode itemsNode = objectMapper.readTree(version.getItems());
            if (itemsNode.isArray()) {
                for (JsonNode item : itemsNode) {
                    if ("EXERCISE".equalsIgnoreCase(item.path("type").asText())) {
                        String slug = item.path("id").asText();
                        exerciseRepository.findBySlug(slug)
                                .flatMap(e -> exerciseVersionRepository.findLatestByExerciseId(e.getId()))
                                .ifPresent(ev -> exercises.add(ExerciseDTO.fromVersion(ev)));
                    }
                }
            }
        } catch (Exception e) {
            // Silently fallback to empty list
        }
        return exercises;
    }

    @Transactional(readOnly = true)
    public CollectionProgressDTO getCollectionProgress(UUID collectionId, User user) {
        Collection collection = collectionRepository.findById(collectionId)
                .orElseThrow(() -> new ResourceNotFoundException("Colección no encontrada"));

        assertCanAccessCollection(user, collection);

        CollectionVersion colVersion = collectionVersionRepository.findLatestByCollectionId(collectionId)
                .orElseThrow(() -> new ResourceNotFoundException("Versión de colección no disponible"));

        List<CollectionProgressDTO.ExerciseProgressItemDTO> items = new ArrayList<>();
        int completedCount = 0;
        int attemptedCount = 0;
        double sumScore = 0.0;

        try {
            JsonNode itemsNode = objectMapper.readTree(colVersion.getItems());
            if (itemsNode.isArray()) {
                for (JsonNode item : itemsNode) {
                    if ("EXERCISE".equalsIgnoreCase(item.path("type").asText())) {
                        String slug = item.path("id").asText();
                        Optional<Exercise> exOpt = exerciseRepository.findBySlug(slug);
                        if (exOpt.isPresent()) {
                            Exercise ex = exOpt.get();
                            Optional<ExerciseVersion> evOpt = exerciseVersionRepository.findLatestByExerciseId(ex.getId());
                            if (evOpt.isPresent()) {
                                ExerciseVersion ev = evOpt.get();
                                Optional<StudentProgress> spOpt = studentProgressRepository
                                        .findByStudentIdAndExerciseId(user.getId(), ex.getId());

                                int totalTestsInConfig = 0;
                                try {
                                    JsonNode tcRoot = objectMapper.readTree(ev.getTestsConfig());
                                    int pub = tcRoot.has("public") && tcRoot.get("public").isArray() ? tcRoot.get("public").size() : 0;
                                    int priv = tcRoot.has("private") && tcRoot.get("private").isArray() ? tcRoot.get("private").size() : 0;
                                    totalTestsInConfig = pub + priv;
                                } catch (Exception ignored) {}

                                String status = "NOT_STARTED";
                                double bestScore = 0.0;
                                int testsPassed = 0;
                                int totalTests = totalTestsInConfig;
                                double passPercentage = 0.0;
                                int totalSubmissions = 0;

                                if (spOpt.isPresent()) {
                                    StudentProgress sp = spOpt.get();
                                    status = sp.getStatus();
                                    bestScore = sp.getBestScore() != null ? sp.getBestScore().doubleValue() : 0.0;
                                    testsPassed = sp.getTestsPassed();
                                    totalTests = sp.getTotalTests() > 0 ? sp.getTotalTests() : totalTestsInConfig;
                                    totalSubmissions = sp.getTotalSubmissions();

                                    if (bestScore >= 100.0 || "MASTERED".equalsIgnoreCase(status) || "PASSED".equalsIgnoreCase(status)) {
                                        if (totalTests > 0 && testsPassed < totalTests) {
                                            testsPassed = totalTests;
                                        }
                                        passPercentage = 100.0;
                                    } else if (totalTests > 0) {
                                        passPercentage = Math.round(((double) testsPassed * 100.0 / totalTests) * 10.0) / 10.0;
                                    } else {
                                        passPercentage = bestScore;
                                    }

                                    if (passPercentage >= 100.0 || "MASTERED".equalsIgnoreCase(status) || ("PASSED".equalsIgnoreCase(status) && bestScore >= 100.0)) {
                                        completedCount++;
                                    } else if (totalSubmissions > 0 || "ATTEMPTED".equalsIgnoreCase(status) || "IN_PROGRESS".equalsIgnoreCase(status) || bestScore > 0.0) {
                                        attemptedCount++;
                                    }
                                }

                                if ("NOT_STARTED".equalsIgnoreCase(status)
                                        && workspaceRepository.findByStudentIdAndExerciseId(user.getId(), ex.getId()).isPresent()) {
                                    status = "IN_PROGRESS";
                                    attemptedCount++;
                                }
                                sumScore += bestScore;
                                items.add(new CollectionProgressDTO.ExerciseProgressItemDTO(
                                        ex.getId(),
                                        ev.getId(),
                                        ex.getSlug(),
                                        ev.getTitle(),
                                        status,
                                        bestScore,
                                        testsPassed,
                                        totalTests,
                                        passPercentage,
                                        totalSubmissions
                                ));
                            }
                        }
                    }
                }
            }
        } catch (Exception e) {
            log.error("Error al calcular progreso de colección " + collectionId, e);
        }

        int totalExercises = items.size();
        int notStartedCount = Math.max(0, totalExercises - completedCount - attemptedCount);
        double completionPct = totalExercises > 0 ? Math.round(((double) completedCount * 100.0 / totalExercises) * 10.0) / 10.0 : 0.0;
        double avgScore = totalExercises > 0 ? Math.round((sumScore / totalExercises) * 10.0) / 10.0 : 0.0;

        List<String> usedLangs = new ArrayList<>(submissionRepository.findUsedLanguagesByStudentAndCollection(user.getId(), collectionId));
        Optional<StudentCollectionPreference> prefOpt = studentCollectionPreferenceRepository.findByStudentIdAndCollectionId(user.getId(), collectionId);
        String lastUsedLang = prefOpt.map(StudentCollectionPreference::getLastUsedLanguage).orElse(null);
        if (lastUsedLang != null && !usedLangs.contains(lastUsedLang)) {
            usedLangs.add(lastUsedLang);
        }

        return new CollectionProgressDTO(
                collection.getId(),
                colVersion.getTitle(),
                totalExercises,
                completedCount,
                attemptedCount,
                notStartedCount,
                completionPct,
                avgScore,
                items,
                usedLangs,
                lastUsedLang
        );
    }

    @Transactional(readOnly = true)
    public ExerciseDTO getExerciseVersion(UUID exerciseVersionId, User user) {
        return getExerciseVersion(exerciseVersionId, null, user);
    }

    @Transactional(readOnly = true)
    public ExerciseDTO getExerciseVersion(UUID exerciseVersionId, UUID collectionId, User user) {
        ExerciseVersion version = exerciseVersionRepository.findById(exerciseVersionId)
                .or(() -> exerciseRepository.findById(exerciseVersionId).flatMap(e -> exerciseVersionRepository.findLatestByExerciseId(e.getId())))
                .orElseThrow(() -> new ResourceNotFoundException("Ejercicio no encontrado"));

        if (examAccessService != null && user != null) {
            examAccessService.assertCanAccessExercise(user, version.getExercise(), collectionId);
        }

        Map<String, String> templates = resolveStarterTemplates(version, collectionId);
        String defaultLanguage = resolveDefaultLanguage(version, collectionId, user, templates);
        String starterCode = templates.getOrDefault(defaultLanguage, resolveStarterCode(version, collectionId));
        return ExerciseDTO.fromVersion(version, starterCode, templates, defaultLanguage, List.of(), version.getExercise() != null ? version.getExercise().getCreatedAt() : null);
    }

    public String normalizeLanguageKey(String rawKey) {
        if (rawKey == null) return null;
        String k = rawKey.trim().toLowerCase();
        if (k.startsWith("java")) return "java";
        if (k.startsWith("python") || k.equals("py")) return "python";
        return k;
    }

    public Map<String, String> resolveStarterTemplates(ExerciseVersion version, UUID collectionId) {
        Map<String, String> result = new LinkedHashMap<>();

        // Plantillas específicas a nivel de ejercicio
        Map<String, String> exTemplates = parseTemplatesMap(version.getTemplatesConfig());
        for (Map.Entry<String, String> entry : exTemplates.entrySet()) {
            String key = normalizeLanguageKey(entry.getKey());
            if (key != null && entry.getValue() != null && !entry.getValue().isBlank()) {
                result.putIfAbsent(key, entry.getValue());
            }
        }

        // Si no se definió ninguna plantilla en el ejercicio, devolvemos el mapa vacío (sin esqueletos inventados)
        return result;
    }

    public String resolveDefaultLanguage(ExerciseVersion version, UUID collectionId, User user, Map<String, String> templates) {
        if (collectionId != null && user != null) {
            Optional<StudentCollectionPreference> prefOpt = studentCollectionPreferenceRepository.findByStudentIdAndCollectionId(user.getId(), collectionId);
            if (prefOpt.isPresent()) {
                String preferred = prefOpt.get().getLastUsedLanguage().toLowerCase();
                if (templates.containsKey(preferred)) {
                    return preferred;
                }
            }
        }
        if (templates.containsKey("java")) {
            return "java";
        }
        return templates.isEmpty() ? "java" : templates.keySet().iterator().next();
    }

    @Transactional
    public void setCollectionPreference(UUID collectionId, String language, User user) {
        if (collectionId == null || language == null || language.isBlank() || user == null) return;
        Collection collection = collectionRepository.findById(collectionId)
                .orElseThrow(() -> new ResourceNotFoundException("Colección no encontrada"));
        assertCanAccessCollection(user, collection);
        String cleanLang = normalizeLanguageKey(language);
        if (cleanLang == null) cleanLang = "java";

        StudentCollectionPreference pref = studentCollectionPreferenceRepository
                .findByStudentIdAndCollectionId(user.getId(), collection.getId())
                .orElseGet(() -> new StudentCollectionPreference(user, collection, "java"));

        pref.setLastUsedLanguage(cleanLang);
        pref.setUpdatedAt(Instant.now());
        studentCollectionPreferenceRepository.save(pref);
    }

    public String resolveStarterCode(ExerciseVersion version, UUID collectionId) {
        Map<String, String> templates = resolveStarterTemplates(version, collectionId);
        if (templates.containsKey("java")) {
            return templates.get("java");
        }
        return templates.isEmpty() ? "" : templates.values().iterator().next();
    }

    @Transactional(readOnly = true)
    public List<PublicTestDTO> getPublicTests(UUID exerciseVersionId, User user) {
        ExerciseVersion version = exerciseVersionRepository.findById(exerciseVersionId)
                .or(() -> exerciseRepository.findById(exerciseVersionId).flatMap(e -> exerciseVersionRepository.findLatestByExerciseId(e.getId())))
                .orElseThrow(() -> new ResourceNotFoundException("Ejercicio no encontrado"));

        if (examAccessService != null && user != null) {
            examAccessService.assertCanAccessExercise(user, version.getExercise(), null);
        }

        List<PublicTestDTO> publicTests = new ArrayList<>();
        try {
            JsonNode root = objectMapper.readTree(version.getTestsConfig());
            JsonNode pubArray = root.path("public");
            if (pubArray.isArray()) {
                for (JsonNode t : pubArray) {
                    publicTests.add(new PublicTestDTO(
                            t.path("id").asText(),
                            t.path("name").asText(),
                            t.path("input").asText(),
                            t.path("expected").asText(),
                            t.has("explanation") && !t.get("explanation").isNull() ? t.get("explanation").asText() : null
                    ));
                }
            }
        } catch (Exception e) {
            // Error de parsing de tests
        }
        return publicTests;
    }

    @Transactional
    public CollectionDTO claimAccessWithKey(String rawKey, User student) {
        if (examAccessService != null) {
            examAccessService.assertNotInExamMode(student);
        }
        String hash = sha256(rawKey.trim());
        AccessKey key = accessKeyRepository.findByKeyHash(hash)
                .orElseThrow(() -> new ResourceNotFoundException("Clave de acceso no válida o inexistente"));

        if (!key.isValid()) {
            throw new ValidationException("La clave de acceso ha caducado, ha sido revocada o ha alcanzado su límite de usos");
        }

        Collection collection = key.getCollection();
        if (collection != null && collection.isExamMode()) {
            throw new AccessDeniedException("Esta colección se encuentra actualmente en modo examen");
        }

        key.incrementUses();
        if (!accessGrantRepository.existsByUserIdAndCollectionId(student.getId(), collection.getId())) {
            AccessGrant grant = new AccessGrant(student, collection, "KEY");
            accessGrantRepository.save(grant);
        }

        CollectionVersion version = collectionVersionRepository.findLatestByCollectionId(collection.getId()).orElse(null);
        return CollectionDTO.from(collection, version);
    }

    @Transactional
    public CreateAccessKeyResponse generateAccessKey(UUID collectionId, Integer maxUses, Instant expiresAt, User teacher) {
        Collection collection = collectionRepository.findById(collectionId)
                .orElseThrow(() -> new ResourceNotFoundException("Colección no encontrada"));

        String rawKey = generateRandomKey();
        String hash = sha256(rawKey);

        AccessKey key = new AccessKey(collection, hash, teacher, maxUses, expiresAt);
        accessKeyRepository.save(key);

        return new CreateAccessKeyResponse(key.getId(), collection.getId(), rawKey, maxUses, expiresAt);
    }

    public Resource getExerciseAsset(UUID exerciseIdOrVersionId, String rawFilename) {
        if (rawFilename == null || rawFilename.isBlank()) {
            throw new ResourceNotFoundException("Nombre de archivo no especificado");
        }

        String filename;
        try {
            filename = URLDecoder.decode(rawFilename, StandardCharsets.UTF_8);
        } catch (Exception e) {
            filename = rawFilename;
        }
        filename = filename.replaceFirst("^/+", "");

        if (filename.contains("..")) {
            throw new ValidationException("Ruta de archivo no válida");
        }

        ExerciseVersion version = exerciseVersionRepository.findById(exerciseIdOrVersionId)
                .or(() -> exerciseRepository.findById(exerciseIdOrVersionId).flatMap(e -> exerciseVersionRepository.findLatestByExerciseId(e.getId())))
                .orElseThrow(() -> new ResourceNotFoundException("Ejercicio no encontrado"));

        UUID exerciseId = version.getExercise().getId();

        // 1. Buscar en la Base de Datos (PostgreSQL) primero
        final String finalFilename = filename;
        final String cleanFilename = finalFilename.startsWith("assets/") ? finalFilename.substring(7) : finalFilename;
        Optional<ExerciseAsset> dbAsset = exerciseAssetRepository.findByExerciseIdAndFilename(exerciseId, cleanFilename)
                .or(() -> exerciseAssetRepository.findByExerciseIdAndFilename(exerciseId, finalFilename))
                .or(() -> {
                    String baseName = new File(cleanFilename).getName();
                    return exerciseAssetRepository.findByExerciseIdAndFilename(exerciseId, baseName);
                });

        if (dbAsset.isPresent()) {
            return new ByteArrayResource(dbAsset.get().getData());
        }

        // 2. Fallback a disco (para assets en exercises/assets/)
        List<Path> candidateDirs = new ArrayList<>();
        candidateDirs.add(Path.of("/var/lib/benigascode/catalog/exercises/assets"));
        candidateDirs.add(Path.of("/var/lib/benigascode/content/exercises/assets"));
        candidateDirs.add(Path.of("catalog/exercises/assets"));
        candidateDirs.add(Path.of("content-example/exercises/assets"));

        for (Path dir : candidateDirs) {
            if (Files.isDirectory(dir)) {
                Path candidateFile = dir.resolve(cleanFilename).normalize();
                if (candidateFile.startsWith(dir) && Files.isRegularFile(candidateFile)) {
                    return new FileSystemResource(candidateFile);
                }
                Path candidateRaw = dir.resolve(filename).normalize();
                if (candidateRaw.startsWith(dir) && Files.isRegularFile(candidateRaw)) {
                    return new FileSystemResource(candidateRaw);
                }
            }
        }

        throw new ResourceNotFoundException("Asset no encontrado: " + filename);
    }

    // ==================== GESTIÓN DE ASSETS ====================

    @Transactional
    public AssetDTO saveAsset(UUID exerciseId, String filename, String contentType, byte[] data) {
        if (data == null || data.length == 0) {
            throw new ValidationException("El contenido del archivo no puede estar vacío");
        }
        if (data.length > 5 * 1024 * 1024) { // 5 MB
            throw new ValidationException("El archivo excede el tamaño máximo permitido de 5 MB");
        }

        Exercise exercise = exerciseRepository.findById(exerciseId)
                .or(() -> exerciseVersionRepository.findById(exerciseId).map(ExerciseVersion::getExercise))
                .orElseThrow(() -> new ResourceNotFoundException("Ejercicio no encontrado"));

        String cleanFilename = filename.replaceAll("[^a-zA-Z0-9._-]", "_");
        Optional<ExerciseAsset> existing = exerciseAssetRepository.findByExerciseIdAndFilename(exercise.getId(), cleanFilename);

        ExerciseAsset asset = existing.orElseGet(() -> new ExerciseAsset(exercise, cleanFilename, contentType, data));
        asset.setContentType(contentType);
        asset.setData(data);
        asset.setSizeBytes(data.length);
        asset = exerciseAssetRepository.save(asset);

        return new AssetDTO(asset.getId(), asset.getFilename(), asset.getContentType(), asset.getSizeBytes(),
                "/api/v1/exercises/" + exercise.getId() + "/assets/" + asset.getFilename());
    }

    @Transactional(readOnly = true)
    public List<AssetDTO> listAssets(UUID exerciseId) {
        Exercise exercise = exerciseRepository.findById(exerciseId)
                .or(() -> exerciseVersionRepository.findById(exerciseId).map(ExerciseVersion::getExercise))
                .orElseThrow(() -> new ResourceNotFoundException("Ejercicio no encontrado"));

        return exerciseAssetRepository.findByExerciseId(exercise.getId()).stream()
                .map(a -> new AssetDTO(a.getId(), a.getFilename(), a.getContentType(), a.getSizeBytes(),
                        "/api/v1/exercises/" + exercise.getId() + "/assets/" + a.getFilename()))
                .toList();
    }

    @Transactional
    public void deleteAsset(UUID exerciseId, String assetIdentifier) {
        Exercise exercise = exerciseRepository.findById(exerciseId)
                .or(() -> exerciseVersionRepository.findById(exerciseId).map(ExerciseVersion::getExercise))
                .orElseThrow(() -> new ResourceNotFoundException("Ejercicio no encontrado"));

        Optional<ExerciseAsset> byFilename = exerciseAssetRepository.findByExerciseIdAndFilename(exercise.getId(), assetIdentifier);
        if (byFilename.isPresent()) {
            exerciseAssetRepository.delete(byFilename.get());
            return;
        }
        try {
            UUID assetId = UUID.fromString(assetIdentifier);
            ExerciseAsset asset = exerciseAssetRepository.findById(assetId)
                    .orElseThrow(() -> new ResourceNotFoundException("Asset no encontrado"));
            if (!asset.getExercise().getId().equals(exercise.getId())) {
                throw new ValidationException("El asset no pertenece al ejercicio indicado");
            }
            exerciseAssetRepository.delete(asset);
        } catch (IllegalArgumentException e) {
            throw new ResourceNotFoundException("Asset no encontrado: " + assetIdentifier);
        }
    }

    // ==================== GESTIÓN DOCENTE DE EJERCICIOS ====================

    @Transactional(readOnly = true)
    public List<ExerciseDTO> listTeacherExercises(String search) {
        return listTeacherExercises(search, null);
    }

    @Transactional(readOnly = true)
    public List<ExerciseDTO> listTeacherExercises(String search, UUID collectionId) {
        List<Exercise> all = exerciseRepository.findAll();
        List<ExerciseDTO> result = new ArrayList<>();

        Map<UUID, Set<String>> exerciseIdToCollections = new HashMap<>();
        Map<String, Set<String>> exerciseSlugToCollections = new HashMap<>();
        Map<UUID, Set<UUID>> exerciseIdToCollectionIds = new HashMap<>();
        Map<String, Set<UUID>> exerciseSlugToCollectionIds = new HashMap<>();

        List<Collection> allCollections = collectionRepository.findAll();
        for (Collection c : allCollections) {
            Optional<CollectionVersion> latestCv = collectionVersionRepository.findLatestByCollectionId(c.getId());
            if (latestCv.isPresent()) {
                CollectionVersion cv = latestCv.get();
                String colTitle = (cv.getTitle() != null && !cv.getTitle().isBlank()) ? cv.getTitle() : c.getSlug();
                if (cv.getItems() != null && !cv.getItems().isBlank()) {
                    try {
                        JsonNode arr = objectMapper.readTree(cv.getItems());
                        if (arr.isArray()) {
                            for (JsonNode it : arr) {
                                if (it.hasNonNull("exerciseId")) {
                                    try {
                                        UUID itemExId = UUID.fromString(it.path("exerciseId").asText());
                                        exerciseIdToCollections.computeIfAbsent(itemExId, k -> new LinkedHashSet<>()).add(colTitle);
                                        exerciseIdToCollectionIds.computeIfAbsent(itemExId, k -> new HashSet<>()).add(c.getId());
                                    } catch (Exception ignored) {}
                                }
                                String exSlug = it.path("id").asText();
                                if (exSlug != null && !exSlug.isBlank()) {
                                    String normSlug = exSlug.toLowerCase();
                                    exerciseSlugToCollections.computeIfAbsent(normSlug, k -> new LinkedHashSet<>()).add(colTitle);
                                    exerciseSlugToCollectionIds.computeIfAbsent(normSlug, k -> new HashSet<>()).add(c.getId());
                                }
                                if (it.hasNonNull("exerciseSlug")) {
                                    String extraSlug = it.path("exerciseSlug").asText();
                                    if (extraSlug != null && !extraSlug.isBlank()) {
                                        String normExtra = extraSlug.toLowerCase();
                                        exerciseSlugToCollections.computeIfAbsent(normExtra, k -> new LinkedHashSet<>()).add(colTitle);
                                        exerciseSlugToCollectionIds.computeIfAbsent(normExtra, k -> new HashSet<>()).add(c.getId());
                                    }
                                }
                            }
                        }
                    } catch (Exception ignored) {}
                }
            }
        }

        Set<UUID> draftExerciseIds = new HashSet<>(exerciseDraftRepository.findAllExerciseIdsWithDraft());

        for (Exercise ex : all) {
            String normExSlug = ex.getSlug() != null ? ex.getSlug().toLowerCase() : "";
            if (collectionId != null) {
                boolean inById = exerciseIdToCollectionIds.getOrDefault(ex.getId(), Set.of()).contains(collectionId);
                boolean inBySlug = exerciseSlugToCollectionIds.getOrDefault(normExSlug, Set.of()).contains(collectionId);
                if (!inById && !inBySlug) {
                    continue;
                }
            }

            Optional<ExerciseVersion> latest = exerciseVersionRepository.findLatestByExerciseId(ex.getId());
            if (latest.isPresent()) {
                ExerciseVersion ev = latest.get();
                if (search == null || search.isBlank()
                        || ev.getTitle().toLowerCase().contains(search.toLowerCase())
                        || normExSlug.contains(search.toLowerCase())) {
                    List<String> tagsList = List.of();
                    if (ev.getTags() != null && !ev.getTags().isBlank()) {
                        try {
                            tagsList = objectMapper.readValue(ev.getTags(), new TypeReference<List<String>>() {});
                        } catch (Exception ignored) {}
                    }
                    Set<String> mergedCols = new LinkedHashSet<>();
                    mergedCols.addAll(exerciseIdToCollections.getOrDefault(ex.getId(), Set.of()));
                    mergedCols.addAll(exerciseSlugToCollections.getOrDefault(normExSlug, Set.of()));
                    List<String> collections = new ArrayList<>(mergedCols);
                    collections.sort(String.CASE_INSENSITIVE_ORDER);

                    boolean hasDraft = draftExerciseIds.contains(ex.getId());

                    result.add(new ExerciseDTO(
                            ex.getId(),
                            ex.getId(),
                            ex.getSlug(),
                            ev.getTitle(),
                            ev.getStatement(),
                            ev.getDifficulty(),
                            ev.getLanguage(),
                            ev.getRuntimeId(),
                            ev.getVersionNumber(),
                            null,
                            tagsList,
                            collections,
                            ex.getCreatedAt(),
                            hasDraft
                    ));
                }
            }
        }
        result.sort(Comparator.comparing(ExerciseDTO::title));
        return result;
    }

    @Transactional(readOnly = true)
    public TeacherExerciseDetailDTO getTeacherExerciseDetail(UUID exerciseId) {
        Exercise exercise = exerciseRepository.findById(exerciseId)
                .or(() -> exerciseVersionRepository.findById(exerciseId).map(ExerciseVersion::getExercise))
                .orElseThrow(() -> new ResourceNotFoundException("Ejercicio no encontrado"));

        ExerciseVersion ev = exerciseVersionRepository.findLatestByExerciseId(exercise.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Versión no encontrada para el ejercicio"));

        Map<String, Object> compileConfig = parseMap(ev.getCompileConfig());
        Map<String, Object> runConfig = parseMap(ev.getRunConfig());
        Map<String, Object> scoringConfig = parseMap(ev.getScoringConfig());
        Map<String, Object> comparatorConfig = parseMap(ev.getComparatorConfig());
        Map<String, String> templates = parseTemplatesMap(ev.getTemplatesConfig());
        Map<String, String> solutions = parseTemplatesMap(ev.getSolutionsConfig());

        List<TestCaseDTO> tests = new ArrayList<>();
        if (ev.getTestsConfig() != null && !ev.getTestsConfig().isBlank()) {
            try {
                JsonNode root = objectMapper.readTree(ev.getTestsConfig());
                int idx = 0;
                for (JsonNode t : root.path("public")) {
                    tests.add(new TestCaseDTO(
                            t.path("id").asText(),
                            t.path("name").asText(),
                            true,
                            idx++,
                            t.path("weight").asDouble(10.0),
                            t.path("input").asText(),
                            t.path("expected").asText(),
                            t.has("explanation") && !t.get("explanation").isNull() ? t.get("explanation").asText() : null
                    ));
                }
                for (JsonNode t : root.path("private")) {
                    tests.add(new TestCaseDTO(
                            t.path("id").asText(),
                            t.path("name").asText(),
                            false,
                            idx++,
                            t.path("weight").asDouble(10.0),
                            t.path("input").asText(),
                            t.path("expected").asText(),
                            t.has("explanation") && !t.get("explanation").isNull() ? t.get("explanation").asText() : null
                    ));
                }
            } catch (Exception ignored) {}
        }

        List<AssetDTO> assets = listAssets(exercise.getId());
        String starterCode = null;
        if (templates != null && !templates.isEmpty()) {
            String runtimeId = ev.getRuntimeId();
            String lang = ev.getLanguage();
            if (runtimeId != null) {
                starterCode = templates.get(runtimeId);
                if (starterCode == null) starterCode = templates.get(runtimeId + ".java");
            }
            if (starterCode == null && lang != null) {
                starterCode = templates.get(lang);
                if (starterCode == null) starterCode = templates.get(lang + ".java");
            }
            if (starterCode == null) starterCode = templates.get("java");
            if (starterCode == null) starterCode = templates.get("default");
            if (starterCode == null) {
                for (Map.Entry<String, String> entry : templates.entrySet()) {
                    if (lang != null && entry.getKey().toLowerCase().startsWith(lang.toLowerCase())) {
                        starterCode = entry.getValue();
                        break;
                    }
                }
            }
            if (starterCode == null && !templates.isEmpty()) {
                starterCode = templates.values().iterator().next();
            }
        }
        List<String> tagsList = List.of();
        try {
            if (ev.getTags() != null && !ev.getTags().isBlank()) {
                tagsList = objectMapper.readValue(ev.getTags(), new TypeReference<List<String>>() {});
            }
        } catch (Exception ignored) {}

        Optional<ExerciseDraft> draftOpt = exerciseDraftRepository.findByExerciseId(exercise.getId());
        boolean hasDraft = draftOpt.isPresent();
        String draftMarkdown = draftOpt.map(ExerciseDraft::getMarkdown).orElse(null);
        Instant draftUpdatedAt = draftOpt.map(ExerciseDraft::getUpdatedAt).orElse(null);

        return new TeacherExerciseDetailDTO(
                exercise.getId(),
                exercise.getSlug(),
                ev.getTitle(),
                ev.getStatement(),
                ev.getDifficulty(),
                ev.getLanguage(),
                ev.getRuntimeId(),
                ev.getVersionNumber(),
                starterCode,
                compileConfig,
                runConfig,
                scoringConfig,
                comparatorConfig,
                templates,
                solutions,
                tagsList,
                tests,
                tests,
                assets,
                ev.getCreatedAt(),
                hasDraft,
                draftMarkdown,
                draftUpdatedAt
        );
    }

    @Transactional
    public TeacherExerciseDetailDTO createExercise(SaveExerciseRequest req, User teacher) {
        String cleanSlug = req.slug().trim().toLowerCase().replaceAll("[^a-z0-9-]", "-").replaceAll("-+", "-");
        if (exerciseRepository.findBySlug(cleanSlug).isPresent()) {
            throw new ValidationException("Ya existe un ejercicio con el slug: " + cleanSlug);
        }

        Exercise exercise = exerciseRepository.save(new Exercise(cleanSlug));
        ExerciseVersion version = buildExerciseVersion(exercise, 1, req);
        version = exerciseVersionRepository.save(version);
        submissionService.reassociateOrphanedSubmissions(exercise, version);

        return getTeacherExerciseDetail(exercise.getId());
    }

    @Transactional
    public TeacherExerciseDetailDTO updateExercise(UUID exerciseId, SaveExerciseRequest req, User teacher) {
        Exercise exercise = exerciseRepository.findById(exerciseId)
                .or(() -> exerciseVersionRepository.findById(exerciseId).map(ExerciseVersion::getExercise))
                .orElseThrow(() -> new ResourceNotFoundException("Ejercicio no encontrado"));

        String cleanSlug = req.slug().trim().toLowerCase().replaceAll("[^a-z0-9-]", "-").replaceAll("-+", "-");
        if (!exercise.getSlug().equalsIgnoreCase(cleanSlug)) {
            if (exerciseRepository.findBySlug(cleanSlug).isPresent()) {
                throw new ValidationException("Ya existe otro ejercicio con el slug: " + cleanSlug);
            }
            exercise.setSlug(cleanSlug);
            exerciseRepository.save(exercise);
        }

        Optional<ExerciseVersion> latest = exerciseVersionRepository.findLatestByExerciseId(exercise.getId());
        int nextVersion = latest.map(v -> v.getVersionNumber() + 1).orElse(1);

        ExerciseVersion version = buildExerciseVersion(exercise, nextVersion, req);
        version = exerciseVersionRepository.save(version);
        submissionService.reassociateOrphanedSubmissions(exercise, version);

        // Cuando se publique el ejercicio el draft desaparece
        exerciseDraftRepository.deleteByExerciseId(exercise.getId());

        return getTeacherExerciseDetail(exercise.getId());
    }

    @Transactional
    public ExerciseDraftDTO saveExerciseDraft(UUID exerciseId, String markdown, User teacher) {
        Exercise exercise = exerciseRepository.findById(exerciseId)
                .or(() -> exerciseVersionRepository.findById(exerciseId).map(ExerciseVersion::getExercise))
                .orElseThrow(() -> new ResourceNotFoundException("Ejercicio no encontrado"));

        ExerciseDraft draft = exerciseDraftRepository.findByExerciseId(exercise.getId())
                .orElseGet(() -> new ExerciseDraft(exercise, markdown, teacher));

        draft.setMarkdown(markdown);
        draft.setUpdatedBy(teacher);
        draft.setUpdatedAt(Instant.now());
        draft = exerciseDraftRepository.save(draft);

        return new ExerciseDraftDTO(draft.getId(), exercise.getId(), draft.getMarkdown(), draft.getUpdatedAt());
    }

    @Transactional
    public void deleteExerciseDraft(UUID exerciseId, User teacher) {
        Exercise exercise = exerciseRepository.findById(exerciseId)
                .or(() -> exerciseVersionRepository.findById(exerciseId).map(ExerciseVersion::getExercise))
                .orElseThrow(() -> new ResourceNotFoundException("Ejercicio no encontrado"));
        exerciseDraftRepository.deleteByExerciseId(exercise.getId());
    }

    @Transactional
    public void deleteExercise(UUID exerciseId, User teacher) {
        Exercise exercise = exerciseRepository.findById(exerciseId)
                .or(() -> exerciseVersionRepository.findById(exerciseId).map(ExerciseVersion::getExercise))
                .orElseThrow(() -> new ResourceNotFoundException("Ejercicio no encontrado"));
        submissionRepository.updateExerciseSlugForExercise(exercise.getId(), exercise.getSlug());
        exerciseRepository.delete(exercise);
    }

    @Transactional
    public void deleteExercisesBulk(List<UUID> exerciseIds, User teacher) {
        if (exerciseIds == null || exerciseIds.isEmpty()) return;
        for (UUID exerciseId : exerciseIds) {
            Exercise exercise = exerciseRepository.findById(exerciseId)
                    .or(() -> exerciseVersionRepository.findById(exerciseId).map(ExerciseVersion::getExercise))
                    .orElse(null);
            if (exercise != null) {
                submissionRepository.updateExerciseSlugForExercise(exercise.getId(), exercise.getSlug());
                exerciseRepository.delete(exercise);
            }
        }
    }

    @Transactional
    public void batchAssignTag(List<UUID> exerciseIds, String tagStr, User teacher) {
        if (exerciseIds == null || exerciseIds.isEmpty() || tagStr == null || tagStr.isBlank()) return;
        final String finalTag = tagStr.trim();

        for (UUID exerciseId : exerciseIds) {
            Exercise exercise = exerciseRepository.findById(exerciseId)
                    .or(() -> exerciseVersionRepository.findById(exerciseId).map(ExerciseVersion::getExercise))
                    .orElse(null);
            if (exercise == null) continue;

            Optional<ExerciseVersion> latestOpt = exerciseVersionRepository.findLatestByExerciseId(exercise.getId());
            if (latestOpt.isPresent()) {
                ExerciseVersion ev = latestOpt.get();
                List<String> tagsList = new ArrayList<>();
                if (ev.getTags() != null && !ev.getTags().isBlank()) {
                    try {
                        tagsList = new ArrayList<>(objectMapper.readValue(ev.getTags(), new TypeReference<List<String>>() {}));
                    } catch (Exception ignored) {}
                }

                boolean exists = tagsList.stream().anyMatch(t -> t.equalsIgnoreCase(finalTag));
                if (!exists) {
                    tagsList.add(finalTag);
                    try {
                        ev.setTags(objectMapper.writeValueAsString(tagsList));
                        exerciseVersionRepository.save(ev);
                    } catch (Exception ignored) {}
                }
            }
        }
    }

    @Transactional
    public void batchRevokeTag(List<UUID> exerciseIds, String tagStr, User teacher) {
        if (exerciseIds == null || exerciseIds.isEmpty() || tagStr == null || tagStr.isBlank()) return;
        final String finalTag = tagStr.trim();

        for (UUID exerciseId : exerciseIds) {
            Exercise exercise = exerciseRepository.findById(exerciseId)
                    .or(() -> exerciseVersionRepository.findById(exerciseId).map(ExerciseVersion::getExercise))
                    .orElse(null);
            if (exercise == null) continue;

            Optional<ExerciseVersion> latestOpt = exerciseVersionRepository.findLatestByExerciseId(exercise.getId());
            if (latestOpt.isPresent()) {
                ExerciseVersion ev = latestOpt.get();
                if (ev.getTags() == null || ev.getTags().isBlank()) continue;

                List<String> tagsList;
                try {
                    tagsList = new ArrayList<>(objectMapper.readValue(ev.getTags(), new TypeReference<List<String>>() {}));
                } catch (Exception e) {
                    continue;
                }

                boolean removed = tagsList.removeIf(t -> t.equalsIgnoreCase(finalTag));
                if (removed) {
                    try {
                        ev.setTags(objectMapper.writeValueAsString(tagsList));
                        exerciseVersionRepository.save(ev);
                    } catch (Exception ignored) {}
                }
            }
        }
    }

    private ExerciseVersion buildExerciseVersion(Exercise exercise, int versionNumber, SaveExerciseRequest req) {
        Map<String, Object> testSuite = new HashMap<>();
        List<Map<String, Object>> pubTests = new ArrayList<>();
        List<Map<String, Object>> privTests = new ArrayList<>();

        List<TestCaseDTO> testsList = req.effectiveTests();
        if (testsList != null) {
            int pubIdx = 1;
            int privIdx = 1;
            for (TestCaseDTO tc : testsList) {
                Map<String, Object> t = new HashMap<>();
                t.put("id", tc.id() != null && !tc.id().isBlank() ? tc.id() : (tc.isPublic() ? "pub-" + pubIdx : "priv-" + privIdx));
                t.put("name", tc.name() != null && !tc.name().isBlank() ? tc.name() : (tc.isPublic() ? "Test Publico #" + pubIdx : "Test Privado #" + privIdx));
                t.put("input", tc.input() != null ? tc.input() : "");
                t.put("expected", tc.effectiveExpected());
                t.put("weight", tc.weight() > 0 ? tc.weight() : 10.0);
                t.put("is_public", tc.isPublic());
                if (tc.explanation() != null && !tc.explanation().isBlank()) {
                    t.put("explanation", tc.explanation());
                }

                if (tc.isPublic()) {
                    pubTests.add(t);
                    pubIdx++;
                } else {
                    privTests.add(t);
                    privIdx++;
                }
            }
        }
        testSuite.put("public", pubTests);
        testSuite.put("private", privTests);

        Map<String, String> templatesMap = new LinkedHashMap<>();
        if (req.templates() != null) {
            for (Map.Entry<String, String> entry : req.templates().entrySet()) {
                if (entry.getValue() != null && !entry.getValue().isBlank()) {
                    String normKey = normalizeLanguageKey(entry.getKey());
                    if (normKey != null) {
                        templatesMap.put(normKey, entry.getValue());
                    }
                }
            }
        } else if (exercise != null && exercise.getId() != null) {
            exerciseVersionRepository.findLatestByExerciseId(exercise.getId()).ifPresent(prev -> {
                Map<String, String> prevTpls = parseTemplatesMap(prev.getTemplatesConfig());
                if (prevTpls != null) {
                    templatesMap.putAll(prevTpls);
                }
            });
        }

        Map<String, String> solutionsMap = new LinkedHashMap<>();
        if (req.solutions() != null) {
            for (Map.Entry<String, String> entry : req.solutions().entrySet()) {
                if (entry.getValue() != null && !entry.getValue().isBlank()) {
                    String normKey = normalizeLanguageKey(entry.getKey());
                    if (normKey != null) {
                        solutionsMap.put(normKey, entry.getValue());
                    }
                }
            }
        } else if (exercise != null && exercise.getId() != null) {
            exerciseVersionRepository.findLatestByExerciseId(exercise.getId()).ifPresent(prev -> {
                Map<String, String> prevSols = parseTemplatesMap(prev.getSolutionsConfig());
                if (prevSols != null) {
                    solutionsMap.putAll(prevSols);
                }
            });
        }

        // Only use legacy starterCode fallback if req.templates() was null
        if (req.templates() == null && req.starterCode() != null) {
            if (!req.starterCode().isBlank()) {
                String rawLang = req.language() != null && !req.language().isBlank() ? normalizeLanguageKey(req.language()) : "java";
                if (rawLang == null) rawLang = "java";
                templatesMap.put(rawLang, req.starterCode());
            }
        }

        String lang = req.language();
        if (lang == null || lang.isBlank() || "multi".equalsIgnoreCase(lang)) {
            if (templatesMap.containsKey("java") && !templatesMap.containsKey("python")) {
                lang = "java";
            } else if (templatesMap.containsKey("python") && !templatesMap.containsKey("java")) {
                lang = "python";
            } else {
                lang = "multi";
            }
        }

        String runtimeId = req.runtimeId();
        if (runtimeId == null || runtimeId.isBlank() || "multi".equalsIgnoreCase(runtimeId)) {
            if ("python".equalsIgnoreCase(lang)) {
                runtimeId = "python-314";
            } else if ("java".equalsIgnoreCase(lang)) {
                runtimeId = "java-26";
            } else {
                runtimeId = "multi";
            }
        }

        try {
            String testsJson = objectMapper.writeValueAsString(testSuite);
            String compileJson = objectMapper.writeValueAsString(req.compileConfig() != null ? req.compileConfig() : Map.of("command", "javac Main.java", "timeout_seconds", 15));
            String runJson = objectMapper.writeValueAsString(req.runConfig() != null ? req.runConfig() : Map.of("command", "java Main", "timeout_seconds", 3, "memory_limit_mb", 256));
            String scoringJson = objectMapper.writeValueAsString(req.scoringConfig() != null ? req.scoringConfig() : Map.of("mode", "weighted", "total_score", 100));
            String comparatorJson = objectMapper.writeValueAsString(req.comparatorConfig() != null ? req.comparatorConfig() : Map.of("type", "exact_line_by_line", "ignore_trailing_whitespace", true));
            String templatesJson = objectMapper.writeValueAsString(templatesMap);
            String solutionsJson = objectMapper.writeValueAsString(solutionsMap);

            String contentHash = sha256(req.statement() + testsJson + compileJson + runJson + templatesJson + solutionsJson);

            ExerciseVersion version = new ExerciseVersion();
            version.setExercise(exercise);
            version.setVersionNumber(versionNumber);
            version.setTitle(req.title().trim());
            version.setStatement(req.statement());
            version.setDifficulty(req.difficulty());
            version.setLanguage(lang);
            version.setRuntimeId(runtimeId);
            version.setCompileConfig(compileJson);
            version.setRunConfig(runJson);
            version.setScoringConfig(scoringJson);
            version.setComparatorConfig(comparatorJson);
            version.setTestsConfig(testsJson);
            version.setTemplatesConfig(templatesJson);
            version.setSolutionsConfig(solutionsJson);
            if (req.tags() != null) {
                version.setTags(objectMapper.writeValueAsString(req.tags()));
            } else {
                version.setTags("[]");
            }
            version.setContentHash(contentHash);
            version.setGitCommit("web_edit_" + System.currentTimeMillis());
            version.setStatus("PUBLISHED");
            return version;

        } catch (Exception e) {
            throw new RuntimeException("Error al serializar configuración del ejercicio", e);
        }
    }

    // ==================== GESTIÓN DOCENTE DE COLECCIONES ====================

    @Transactional(readOnly = true)
    public List<TeacherCollectionDetailDTO> listTeacherCollections(String search) {
        List<Collection> all = collectionRepository.findAll();
        List<TeacherCollectionDetailDTO> result = new ArrayList<>();

        for (Collection c : all) {
            Optional<CollectionVersion> latest = collectionVersionRepository.findLatestByCollectionId(c.getId());
            if (latest.isPresent()) {
                CollectionVersion cv = latest.get();
                if (search == null || search.isBlank()
                        || cv.getTitle().toLowerCase().contains(search.toLowerCase())
                        || c.getSlug().toLowerCase().contains(search.toLowerCase())) {
                    result.add(getTeacherCollectionDetail(c.getId()));
                }
            }
        }
        result.sort(Comparator.comparing(TeacherCollectionDetailDTO::title));
        return result;
    }

    @Transactional(readOnly = true)
    public TeacherCollectionDetailDTO getTeacherCollectionDetail(UUID collectionId) {
        Collection col = collectionRepository.findById(collectionId)
                .or(() -> collectionVersionRepository.findById(collectionId).map(CollectionVersion::getCollection))
                .orElseThrow(() -> new ResourceNotFoundException("Colección no encontrada"));

        CollectionVersion cv = collectionVersionRepository.findLatestByCollectionId(col.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Versión no encontrada para la colección"));

        List<CollectionItemDTO> items = new ArrayList<>();
        if (cv.getItems() != null && !cv.getItems().isBlank()) {
            try {
                JsonNode arr = objectMapper.readTree(cv.getItems());
                if (arr.isArray()) {
                    for (JsonNode it : arr) {
                        String type = it.path("type").asText("EXERCISE");
                        String slug = it.path("id").asText();
                        int pos = it.path("position").asInt(1);
                        boolean req = it.path("required").asBoolean(true);
                        double wt = it.path("weight").asDouble(1.0);

                        UUID exId = null;
                        String title = slug;

                        // 1. Intentar resolver por exerciseId si está presente en el JSON
                        if (it.hasNonNull("exerciseId")) {
                            try {
                                UUID parsedId = UUID.fromString(it.path("exerciseId").asText());
                                Optional<Exercise> exById = exerciseRepository.findById(parsedId)
                                        .or(() -> exerciseVersionRepository.findById(parsedId).map(ExerciseVersion::getExercise));
                                if (exById.isPresent()) {
                                    exId = exById.get().getId();
                                    slug = exById.get().getSlug();
                                }
                            } catch (Exception ignored) {}
                        }

                        // 2. Si no se resolvió por UUID, buscar por slug
                        if (exId == null && slug != null && !slug.isBlank()) {
                            Optional<Exercise> exOpt = exerciseRepository.findBySlug(slug);
                            if (exOpt.isEmpty()) {
                                try {
                                    UUID parsedId = UUID.fromString(slug);
                                    exOpt = exerciseRepository.findById(parsedId)
                                            .or(() -> exerciseVersionRepository.findById(parsedId).map(ExerciseVersion::getExercise));
                                } catch (Exception ignored) {}
                            }
                            if (exOpt.isEmpty() && it.hasNonNull("exerciseSlug")) {
                                exOpt = exerciseRepository.findBySlug(it.path("exerciseSlug").asText());
                            }
                            if (exOpt.isEmpty() && slug.contains("-")) {
                                String suffix = slug.replaceFirst("^[a-zA-Z0-9]+-[a-zA-Z0-9]+-[a-zA-Z0-9]+-", "");
                                if (!suffix.equals(slug)) {
                                    exOpt = exerciseRepository.findBySlug(suffix);
                                }
                            }
                            if (exOpt.isPresent()) {
                                exId = exOpt.get().getId();
                                slug = exOpt.get().getSlug();
                            }
                        }

                        // 3. Resolver título del ejercicio
                        if (exId != null) {
                            Optional<ExerciseVersion> evOpt = exerciseVersionRepository.findLatestByExerciseId(exId);
                            if (evOpt.isPresent() && evOpt.get().getTitle() != null && !evOpt.get().getTitle().isBlank()) {
                                title = evOpt.get().getTitle();
                            }
                        } else if (it.hasNonNull("title") && !it.path("title").asText().isBlank()) {
                            title = it.path("title").asText();
                        } else if (it.hasNonNull("exerciseTitle") && !it.path("exerciseTitle").asText().isBlank()) {
                            title = it.path("exerciseTitle").asText();
                        }

                        items.add(new CollectionItemDTO(type, slug, exId, title, pos, req, wt));
                    }
                }
            } catch (Exception ignored) {}
        }

        Map<String, String> templates = Map.of();

        return new TeacherCollectionDetailDTO(
                col.getId(),
                col.getSlug(),
                cv.getTitle(),
                cv.getDescription(),
                col.getVisibility(),
                col.isExamMode(),
                cv.getVersionNumber(),
                "java",
                "java-21",
                Map.of("command", "javac Main.java", "timeout_seconds", 15),
                Map.of("command", "java Main", "timeout_seconds", 3, "memory_limit_mb", 256),
                Map.of("mode", "weighted", "total_score", 100),
                Map.of("type", "exact_line_by_line", "ignore_trailing_whitespace", true),
                templates,
                items,
                cv.getCreatedAt()
        );
    }

    @Transactional
    public TeacherCollectionDetailDTO createCollection(SaveCollectionRequest req, User teacher) {
        String cleanSlug = req.slug().trim().toLowerCase().replaceAll("[^a-z0-9-]", "-").replaceAll("-+", "-");
        if (collectionRepository.findBySlug(cleanSlug).isPresent()) {
            throw new ValidationException("Ya existe una colección con el slug: " + cleanSlug);
        }

        String visibility = req.visibility() != null ? req.visibility().toUpperCase() : "PUBLIC";
        Collection toSave = new Collection(cleanSlug, visibility);
        if (req.examMode() != null) {
            toSave.setExamMode(req.examMode());
        }
        Collection collection = collectionRepository.save(toSave);

        CollectionVersion version = buildCollectionVersion(collection, 1, req);
        collectionVersionRepository.save(version);

        return getTeacherCollectionDetail(collection.getId());
    }

    @Transactional
    public TeacherCollectionDetailDTO updateCollection(UUID collectionId, SaveCollectionRequest req, User teacher) {
        Collection collection = collectionRepository.findById(collectionId)
                .or(() -> collectionVersionRepository.findById(collectionId).map(CollectionVersion::getCollection))
                .orElseThrow(() -> new ResourceNotFoundException("Colección no encontrada"));

        String cleanSlug = req.slug().trim().toLowerCase().replaceAll("[^a-z0-9-]", "-").replaceAll("-+", "-");
        if (!collection.getSlug().equalsIgnoreCase(cleanSlug)) {
            if (collectionRepository.findBySlug(cleanSlug).isPresent()) {
                throw new ValidationException("Ya existe otra colección con el slug: " + cleanSlug);
            }
            collection.setSlug(cleanSlug);
        }
        if (req.visibility() != null) {
            collection.setVisibility(req.visibility().toUpperCase());
        }
        if (req.examMode() != null) {
            collection.setExamMode(req.examMode());
        }
        collectionRepository.save(collection);

        Optional<CollectionVersion> latest = collectionVersionRepository.findLatestByCollectionId(collection.getId());
        int nextVersion = latest.map(v -> v.getVersionNumber() + 1).orElse(1);

        CollectionVersion version = buildCollectionVersion(collection, nextVersion, req);
        collectionVersionRepository.save(version);

        return getTeacherCollectionDetail(collection.getId());
    }

    @Transactional
    public TeacherCollectionDetailDTO setCollectionExamMode(UUID collectionId, boolean examMode, User teacher) {
        Collection collection = collectionRepository.findById(collectionId)
                .or(() -> collectionVersionRepository.findById(collectionId).map(CollectionVersion::getCollection))
                .orElseThrow(() -> new ResourceNotFoundException("Colección no encontrada"));

        collection.setExamMode(examMode);
        collectionRepository.save(collection);
        return getTeacherCollectionDetail(collection.getId());
    }

    @Transactional
    public void deleteCollection(UUID collectionId, User teacher) {
        Collection collection = collectionRepository.findById(collectionId)
                .or(() -> collectionVersionRepository.findById(collectionId).map(CollectionVersion::getCollection))
                .orElseThrow(() -> new ResourceNotFoundException("Colección no encontrada"));
        collectionRepository.delete(collection);
    }

    private CollectionVersion buildCollectionVersion(Collection col, int versionNumber, SaveCollectionRequest req) {
        try {
            List<CollectionItemDTO> itemsToSave = new ArrayList<>();
            if (req.items() != null && !req.items().isEmpty()) {
                itemsToSave.addAll(req.items());
            } else if (req.exerciseIds() != null) {
                int pos = 1;
                for (UUID exId : req.exerciseIds()) {
                    if (exId == null) {
                        continue;
                    }
                    Optional<Exercise> exOpt = exerciseRepository.findById(exId)
                            .or(() -> exerciseVersionRepository.findById(exId).map(ExerciseVersion::getExercise));
                    if (exOpt.isPresent()) {
                        Exercise ex = exOpt.get();
                        String exTitle = ex.getSlug();
                        Optional<ExerciseVersion> evOpt = exerciseVersionRepository.findLatestByExerciseId(ex.getId());
                        if (evOpt.isPresent()) exTitle = evOpt.get().getTitle();
                        itemsToSave.add(new CollectionItemDTO("EXERCISE", ex.getSlug(), ex.getId(), exTitle, pos, true, 1.0));
                        pos++;
                    }
                }
            } else if (col != null && col.getId() != null) {
                // Si no se proporcionaron items ni exerciseIds al actualizar parámetros, mantener los existentes
                Optional<CollectionVersion> latest = collectionVersionRepository.findLatestByCollectionId(col.getId());
                if (latest.isPresent() && latest.get().getItems() != null && !latest.get().getItems().isBlank()) {
                    try {
                        List<CollectionItemDTO> existingItems = objectMapper.readValue(
                                latest.get().getItems(),
                                new TypeReference<List<CollectionItemDTO>>() {}
                        );
                        if (existingItems != null) {
                            itemsToSave.addAll(existingItems);
                        }
                    } catch (Exception ignored) {}
                }
            }

            String itemsJson = objectMapper.writeValueAsString(itemsToSave);
            String templatesJson = objectMapper.writeValueAsString(req.templates() != null ? req.templates() : Map.of());

            CollectionVersion cv = new CollectionVersion();
            cv.setCollection(col);
            cv.setVersionNumber(versionNumber);
            cv.setTitle(req.title().trim());
            cv.setDescription(req.description() != null ? req.description().trim() : "");
            cv.setItems(itemsJson);
            cv.setTemplatesConfig(templatesJson);
            return cv;
        } catch (Exception e) {
            throw new RuntimeException("Error al serializar colección", e);
        }
    }

    // ==================== HELPERS ====================

    private Map<String, Object> parseMap(String json) {
        if (json == null || json.isBlank()) return Map.of();
        try {
            return objectMapper.readValue(json, new TypeReference<>() {});
        } catch (Exception e) {
            return Map.of();
        }
    }

    private Map<String, String> parseTemplatesMap(String json) {
        if (json == null || json.isBlank()) return Map.of();
        try {
            return objectMapper.readValue(json, new TypeReference<>() {});
        } catch (Exception e) {
            return Map.of();
        }
    }

    public void assertCanAccessCollection(User user, Collection collection) {
        if (examAccessService != null) {
            examAccessService.assertCanAccessCollection(user, collection);
            return;
        }
        if (user.getRole() == Role.TEACHER || user.getRole() == Role.ADMIN) {
            return;
        }
        if (collection.isExamMode()) {
            throw new AccessDeniedException("Esta colección se encuentra actualmente en modo examen");
        }
        if ("PUBLIC".equalsIgnoreCase(collection.getVisibility())) {
            return;
        }
        List<TeachingSpace> studentSpaces = contextService.findSpacesForStudent(user);
        boolean inSpace = studentSpaces.stream().anyMatch(ts -> ts.getCollections().contains(collection));
        if (inSpace) {
            return;
        }
        if (accessGrantRepository.existsByUserIdAndCollectionId(user.getId(), collection.getId())) {
            return;
        }
        throw new AccessDeniedException("Acceso no autorizado a esta colección");
    }

    public static String sha256(String data) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] hash = md.digest(data.getBytes(StandardCharsets.UTF_8));
            StringBuilder hexString = new StringBuilder();
            for (byte b : hash) {
                String hex = Integer.toHexString(0xff & b);
                if (hex.length() == 1) hexString.append('0');
                hexString.append(hex);
            }
            return hexString.toString();
        } catch (NoSuchAlgorithmException e) {
            throw new RuntimeException("SHA-256 no disponible", e);
        }
    }

    private String generateRandomKey() {
        String chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        SecureRandom random = new SecureRandom();
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < 9; i++) {
            if (i == 3 || i == 6) sb.append('-');
            sb.append(chars.charAt(random.nextInt(chars.length())));
        }
        return sb.toString();
    }

    // ==================== GESTIÓN DE ETIQUETAS DE EJERCICIOS ====================

    @Transactional
    public List<ExerciseTagDTO> listExerciseTags() {
        List<Exercise> allExercises = exerciseRepository.findAll();
        Map<String, List<UUID>> tagToExerciseIds = new HashMap<>();

        for (Exercise ex : allExercises) {
            Optional<ExerciseVersion> latestOpt = exerciseVersionRepository.findLatestByExerciseId(ex.getId());
            if (latestOpt.isPresent()) {
                ExerciseVersion ev = latestOpt.get();
                if (ev.getTags() != null && !ev.getTags().isBlank()) {
                    try {
                        List<String> tags = objectMapper.readValue(ev.getTags(), new TypeReference<List<String>>() {});
                        for (String t : tags) {
                            if (t != null && !t.trim().isBlank()) {
                                String clean = t.trim();
                                tagToExerciseIds.computeIfAbsent(clean, k -> new ArrayList<>()).add(ex.getId());
                            }
                        }
                    } catch (Exception ignored) {}
                }
            }
        }

        List<ExerciseTag> tagEntities = exerciseTagRepository.findAll();
        Map<String, ExerciseTag> entityMap = new HashMap<>();
        for (ExerciseTag et : tagEntities) {
            entityMap.put(et.getName().toLowerCase(), et);
        }

        for (String tagName : tagToExerciseIds.keySet()) {
            if (!entityMap.containsKey(tagName.toLowerCase())) {
                String color = TagColorUtil.getDeterministicColor("exercise", tagName);
                ExerciseTag newTag = exerciseTagRepository.save(new ExerciseTag(tagName, color));
                entityMap.put(tagName.toLowerCase(), newTag);
            }
        }

        List<ExerciseTagDTO> result = new ArrayList<>();
        for (ExerciseTag et : entityMap.values()) {
            List<UUID> exIds = tagToExerciseIds.entrySet().stream()
                .filter(e -> e.getKey().equalsIgnoreCase(et.getName()))
                .findFirst()
                .map(Map.Entry::getValue)
                .orElse(Collections.emptyList());

            result.add(new ExerciseTagDTO(et.getName(), et.getColor(), exIds.size(), exIds));
        }

        result.sort(Comparator.comparing(ExerciseTagDTO::name, String.CASE_INSENSITIVE_ORDER));
        return result;
    }

    @Transactional
    public ExerciseTagDTO createExerciseTag(CreateExerciseTagRequest request) {
        String name = request.name().trim();
        if (exerciseTagRepository.existsByNameIgnoreCase(name)) {
            throw new ValidationException("Ya existe una etiqueta de ejercicio con el nombre '" + name + "'");
        }
        String color = TagColorUtil.sanitizeColor(request.color(), "exercise", name);
        ExerciseTag entity = exerciseTagRepository.save(new ExerciseTag(name, color));
        return new ExerciseTagDTO(entity.getName(), entity.getColor(), 0, List.of());
    }

    @Transactional
    public ExerciseTagDTO updateExerciseTag(String currentName, UpdateExerciseTagRequest request, User teacher) {
        String cleanCurrent = currentName.trim();
        ExerciseTag entity = exerciseTagRepository.findByNameIgnoreCase(cleanCurrent)
            .orElseGet(() -> {
                String col = TagColorUtil.getDeterministicColor("exercise", cleanCurrent);
                return exerciseTagRepository.save(new ExerciseTag(cleanCurrent, col));
            });

        String finalName = entity.getName();

        if (request.newName() != null && !request.newName().trim().isBlank()) {
            String cleanNew = request.newName().trim();
            if (!cleanNew.equalsIgnoreCase(cleanCurrent)) {
                if (exerciseTagRepository.existsByNameIgnoreCase(cleanNew)) {
                    throw new ValidationException("Ya existe una etiqueta de ejercicio con el nombre '" + cleanNew + "'");
                }

                List<Exercise> allExercises = exerciseRepository.findAll();
                for (Exercise ex : allExercises) {
                    Optional<ExerciseVersion> latestOpt = exerciseVersionRepository.findLatestByExerciseId(ex.getId());
                    if (latestOpt.isPresent()) {
                        ExerciseVersion ev = latestOpt.get();
                        if (ev.getTags() != null && !ev.getTags().isBlank()) {
                            try {
                                List<String> tags = new ArrayList<>(objectMapper.readValue(ev.getTags(), new TypeReference<List<String>>() {}));
                                boolean changed = false;
                                for (int i = 0; i < tags.size(); i++) {
                                    if (tags.get(i).equalsIgnoreCase(cleanCurrent)) {
                                        tags.set(i, cleanNew);
                                        changed = true;
                                    }
                                }
                                if (changed) {
                                    List<String> distinctTags = new ArrayList<>(new LinkedHashSet<>(tags));
                                    ev.setTags(objectMapper.writeValueAsString(distinctTags));
                                    exerciseVersionRepository.save(ev);
                                }
                            } catch (Exception ignored) {}
                        }
                    }
                }

                exerciseTagRepository.delete(entity);
                entity = new ExerciseTag(cleanNew, entity.getColor());
                finalName = cleanNew;
            }
        }

        if (request.color() != null && !request.color().trim().isBlank()) {
            String sanitized = TagColorUtil.sanitizeColor(request.color(), "exercise", finalName);
            entity.setColor(sanitized);
        }

        entity = exerciseTagRepository.save(entity);
        long count = countExercisesWithTag(finalName);
        return new ExerciseTagDTO(entity.getName(), entity.getColor(), count);
    }

    @Transactional
    public void mergeExerciseTags(String sourceTag, String targetTag, User teacher) {
        String cleanSource = sourceTag.trim();
        String cleanTarget = targetTag.trim();

        if (cleanSource.equalsIgnoreCase(cleanTarget)) {
            throw new ValidationException("No se puede combinar una etiqueta consigo misma");
        }

        ExerciseTag targetEntity = exerciseTagRepository.findByNameIgnoreCase(cleanTarget)
            .orElseGet(() -> {
                String col = TagColorUtil.getDeterministicColor("exercise", cleanTarget);
                return exerciseTagRepository.save(new ExerciseTag(cleanTarget, col));
            });

        List<Exercise> allExercises = exerciseRepository.findAll();
        for (Exercise ex : allExercises) {
            Optional<ExerciseVersion> latestOpt = exerciseVersionRepository.findLatestByExerciseId(ex.getId());
            if (latestOpt.isPresent()) {
                ExerciseVersion ev = latestOpt.get();
                if (ev.getTags() != null && !ev.getTags().isBlank()) {
                    try {
                        List<String> tags = new ArrayList<>(objectMapper.readValue(ev.getTags(), new TypeReference<List<String>>() {}));
                        boolean hadSource = tags.removeIf(t -> t.equalsIgnoreCase(cleanSource));
                        if (hadSource) {
                            boolean hasTarget = tags.stream().anyMatch(t -> t.equalsIgnoreCase(cleanTarget));
                            if (!hasTarget) {
                                tags.add(targetEntity.getName());
                            }
                            ev.setTags(objectMapper.writeValueAsString(tags));
                            exerciseVersionRepository.save(ev);
                        }
                    } catch (Exception ignored) {}
                }
            }
        }

        exerciseTagRepository.findByNameIgnoreCase(cleanSource).ifPresent(exerciseTagRepository::delete);
    }

    @Transactional
    public void deleteExerciseTag(String tagName, boolean removeFromExercises, User teacher) {
        String cleanName = tagName.trim();
        long count = countExercisesWithTag(cleanName);

        if (!removeFromExercises && count > 0) {
            throw new ValidationException("No se puede eliminar la etiqueta porque está asignada a " + count + " ejercicios");
        }

        if (removeFromExercises && count > 0) {
            List<Exercise> allExercises = exerciseRepository.findAll();
            for (Exercise ex : allExercises) {
                Optional<ExerciseVersion> latestOpt = exerciseVersionRepository.findLatestByExerciseId(ex.getId());
                if (latestOpt.isPresent()) {
                    ExerciseVersion ev = latestOpt.get();
                    if (ev.getTags() != null && !ev.getTags().isBlank()) {
                        try {
                            List<String> tags = new ArrayList<>(objectMapper.readValue(ev.getTags(), new TypeReference<List<String>>() {}));
                            boolean removed = tags.removeIf(t -> t.equalsIgnoreCase(cleanName));
                            if (removed) {
                                ev.setTags(objectMapper.writeValueAsString(tags));
                                exerciseVersionRepository.save(ev);
                            }
                        } catch (Exception ignored) {}
                    }
                }
            }
        }

        exerciseTagRepository.findByNameIgnoreCase(cleanName).ifPresent(exerciseTagRepository::delete);
    }

    @Transactional
    public int cleanUnusedExerciseTags() {
        Set<String> usedTags = new HashSet<>();
        for (Exercise ex : exerciseRepository.findAll()) {
            Optional<ExerciseVersion> latestOpt = exerciseVersionRepository.findLatestByExerciseId(ex.getId());
            if (latestOpt.isPresent()) {
                ExerciseVersion ev = latestOpt.get();
                if (ev.getTags() != null && !ev.getTags().isBlank()) {
                    try {
                        List<String> tags = objectMapper.readValue(ev.getTags(), new TypeReference<List<String>>() {});
                        for (String t : tags) {
                            if (t != null && !t.trim().isBlank()) {
                                usedTags.add(t.trim().toLowerCase());
                            }
                        }
                    } catch (Exception ignored) {}
                }
            }
        }

        List<ExerciseTag> allTags = exerciseTagRepository.findAll();
        int deleted = 0;
        for (ExerciseTag et : allTags) {
            if (!usedTags.contains(et.getName().toLowerCase())) {
                exerciseTagRepository.delete(et);
                deleted++;
            }
        }
        return deleted;
    }

    private long countExercisesWithTag(String tagName) {
        String clean = tagName.trim().toLowerCase();
        long count = 0;
        for (Exercise ex : exerciseRepository.findAll()) {
            Optional<ExerciseVersion> latestOpt = exerciseVersionRepository.findLatestByExerciseId(ex.getId());
            if (latestOpt.isPresent()) {
                ExerciseVersion ev = latestOpt.get();
                if (ev.getTags() != null && !ev.getTags().isBlank()) {
                    try {
                        List<String> tags = objectMapper.readValue(ev.getTags(), new TypeReference<List<String>>() {});
                        if (tags.stream().anyMatch(t -> t.trim().equalsIgnoreCase(clean))) {
                            count++;
                        }
                    } catch (Exception ignored) {}
                }
            }
        }
        return count;
    }
}
