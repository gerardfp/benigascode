package com.benigascode.submissions.repository;

import com.benigascode.submissions.domain.PreviewRunEvent;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.UUID;

@Repository
public interface PreviewRunEventRepository extends JpaRepository<PreviewRunEvent, UUID> {

    @Query("SELECT p FROM PreviewRunEvent p WHERE p.student.id IN :studentIds " +
           "AND p.createdAt >= :from " +
           "AND p.createdAt <= :to " +
           "ORDER BY p.createdAt ASC")
    List<PreviewRunEvent> findForStudentsInWindow(
            @Param("studentIds") Collection<UUID> studentIds,
            @Param("from") Instant from,
            @Param("to") Instant to
    );

    @Query("SELECT p FROM PreviewRunEvent p WHERE p.student.id = :studentId " +
           "AND (p.exerciseId = :exerciseId OR (:slug IS NOT NULL AND LOWER(p.exerciseSlug) = LOWER(:slug))) " +
           "ORDER BY p.createdAt ASC")
    List<PreviewRunEvent> findByStudentAndExerciseOrderByCreatedAtAsc(
            @Param("studentId") UUID studentId,
            @Param("exerciseId") UUID exerciseId,
            @Param("slug") String slug
    );

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("UPDATE PreviewRunEvent p SET p.exerciseSlug = :slug, p.exerciseId = NULL WHERE p.exerciseId = :exerciseId")
    int detachExerciseBeforeDelete(@Param("exerciseId") UUID exerciseId, @Param("slug") String slug);
}
