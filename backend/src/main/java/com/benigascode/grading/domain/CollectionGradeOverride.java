package com.benigascode.grading.domain;

import jakarta.persistence.*;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(
        name = "collection_grade_overrides",
        uniqueConstraints = @UniqueConstraint(
                name = "uq_collection_grade_overrides",
                columnNames = {"teaching_space_id", "collection_id", "student_id", "exercise_id"}
        )
)
public class CollectionGradeOverride {

    @Id
    @GeneratedValue(strategy = GenerationType.AUTO)
    private UUID id;

    @Column(name = "teaching_space_id", nullable = false)
    private UUID teachingSpaceId;

    @Column(name = "collection_id", nullable = false)
    private UUID collectionId;

    @Column(name = "student_id", nullable = false)
    private UUID studentId;

    @Column(name = "exercise_id", nullable = false)
    private UUID exerciseId;

    @Column(name = "manual_grade", nullable = false, precision = 5, scale = 2)
    private BigDecimal manualGrade;

    @Column(name = "updated_by")
    private UUID updatedBy;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    public CollectionGradeOverride() {
    }

    public CollectionGradeOverride(UUID teachingSpaceId, UUID collectionId, UUID studentId, UUID exerciseId, BigDecimal manualGrade, UUID updatedBy) {
        this.teachingSpaceId = teachingSpaceId;
        this.collectionId = collectionId;
        this.studentId = studentId;
        this.exerciseId = exerciseId;
        this.manualGrade = manualGrade;
        this.updatedBy = updatedBy;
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

    public UUID getStudentId() {
        return studentId;
    }

    public void setStudentId(UUID studentId) {
        this.studentId = studentId;
    }

    public UUID getExerciseId() {
        return exerciseId;
    }

    public void setExerciseId(UUID exerciseId) {
        this.exerciseId = exerciseId;
    }

    public BigDecimal getManualGrade() {
        return manualGrade;
    }

    public void setManualGrade(BigDecimal manualGrade) {
        this.manualGrade = manualGrade;
    }

    public UUID getUpdatedBy() {
        return updatedBy;
    }

    public void setUpdatedBy(UUID updatedBy) {
        this.updatedBy = updatedBy;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }

    public void setUpdatedAt(Instant updatedAt) {
        this.updatedAt = updatedAt;
    }
}
