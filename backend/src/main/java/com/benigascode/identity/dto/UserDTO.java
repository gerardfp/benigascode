package com.benigascode.identity.dto;

import com.benigascode.identity.domain.Role;
import com.benigascode.identity.domain.User;

import java.util.UUID;

public record UserDTO(
    UUID id,
    String username,
    String fullName,
    Role role,
    String githubUsername,
    String avatarUrl,
    boolean examMode
) {
    public UserDTO(UUID id, String username, String fullName, Role role, String githubUsername, String avatarUrl) {
        this(id, username, fullName, role, githubUsername, avatarUrl, false);
    }

    public static UserDTO fromEntity(User user) {
        return fromEntity(user, false);
    }

    public static UserDTO fromEntity(User user, boolean examMode) {
        return new UserDTO(
            user.getId(),
            user.getUsername(),
            user.getFullName(),
            user.getRole(),
            user.getGithubUsername(),
            user.getAvatarUrl(),
            examMode
        );
    }
}

