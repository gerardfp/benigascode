package com.benigascode.grading.repository;

import com.benigascode.grading.domain.CollectionGradingWeight;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface CollectionGradingWeightRepository extends JpaRepository<CollectionGradingWeight, UUID> {

    List<CollectionGradingWeight> findByTeachingSpaceIdAndCollectionId(UUID teachingSpaceId, UUID collectionId);

    Optional<CollectionGradingWeight> findByTeachingSpaceIdAndCollectionIdAndExerciseId(
            UUID teachingSpaceId, UUID collectionId, UUID exerciseId);

    void deleteByTeachingSpaceIdAndCollectionId(UUID teachingSpaceId, UUID collectionId);
}
