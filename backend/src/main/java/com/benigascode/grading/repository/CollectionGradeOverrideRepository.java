package com.benigascode.grading.repository;

import com.benigascode.grading.domain.CollectionGradeOverride;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface CollectionGradeOverrideRepository extends JpaRepository<CollectionGradeOverride, UUID> {

    List<CollectionGradeOverride> findByTeachingSpaceIdAndCollectionId(UUID teachingSpaceId, UUID collectionId);

    Optional<CollectionGradeOverride> findByTeachingSpaceIdAndCollectionIdAndStudentIdAndExerciseId(
            UUID teachingSpaceId, UUID collectionId, UUID studentId, UUID exerciseId);

    void deleteByTeachingSpaceIdAndCollectionIdAndStudentIdAndExerciseId(
            UUID teachingSpaceId, UUID collectionId, UUID studentId, UUID exerciseId);
}
