package com.benigascode.grading.domain;

import jakarta.persistence.*;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(
        name = "collection_grading_weights",
        uniqueConstraints = @UniqueConstraint(
                name = "uq_collection_grading_weights",
                columnNames = {"teaching_space_id", "collection_id", "exercise_id"}
        )
)
public class CollectionGradingWeight {

    @Id
    @GeneratedValue(strategy = GenerationType.AUTO)
    private UUID id;

    @Column(name = "teaching_space_id", nullable = false)
    private UUID teachingSpaceId;

    @Column(name = "collection_id", nullable = false)
    private UUID collectionId;

    @Column(name = "exercise_id", nullable = false)
    private UUID exerciseId;

    @Column(name = "weight", nullable = false, precision = 8, scale = 4)
    private BigDecimal weight = BigDecimal.ONE;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    public CollectionGradingWeight() {
    }

    public CollectionGradingWeight(UUID teachingSpaceId, UUID collectionId, UUID exerciseId, BigDecimal weight) {
        this.teachingSpaceId = teachingSpaceId;
        this.collectionId = collectionId;
        this.exerciseId = exerciseId;
        this.weight = weight != null ? weight : BigDecimal.ONE;
        this.updatedAt = Instant.now();
    }

    public UUID getId() {
        return id;
    }

    public void setId(UUID id) {
        this.id = id;
    }

    public UUID getTeachingSpaceId() {
        return teachingSpaceId;
    }

    public void setTeachingSpaceId(UUID teachingSpaceId) {
        this.teachingSpaceId = teachingSpaceId;
    }

    public UUID getCollectionId() {
        return collectionId;
    }

    public void setCollectionId(UUID collectionId) {
        this.collectionId = collectionId;
    }

    public UUID getExerciseId() {
        return exerciseId;
    }

    public void setExerciseId(UUID exerciseId) {
        this.exerciseId = exerciseId;
    }

    public BigDecimal getWeight() {
        return weight;
    }

    public void setWeight(BigDecimal weight) {
        this.weight = weight;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }

    public void setUpdatedAt(Instant updatedAt) {
        this.updatedAt = updatedAt;
    }
}
