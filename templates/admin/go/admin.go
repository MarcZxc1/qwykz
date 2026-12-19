package handlers

import (
	"github.com/gofiber/fiber/v2"
	"qwykz-app/internal/database"
	"qwykz-app/internal/models"
	"gorm.io/gorm"
)

type roleUpdate struct {
	Role models.Role `json:"role"`
}

func AdminStats(c *fiber.Ctx) error {
	var total, admins, users int64
	if err := database.DB.Model(&models.User{}).Count(&total).Error; err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "Failed to retrieve user statistics"})
	}
	if err := database.DB.Model(&models.User{}).Where("role = ?", models.RoleAdmin).Count(&admins).Error; err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "Failed to retrieve user statistics"})
	}
	if err := database.DB.Model(&models.User{}).Where("role = ?", models.RoleUser).Count(&users).Error; err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "Failed to retrieve user statistics"})
	}
	return c.JSON(fiber.Map{
		"users": fiber.Map{
			"total": total,
			"admin": admins,
			"user":  users,
		},
	})
}

func AdminListUsers(c *fiber.Ctx) error {
	var users []models.User
	if err := database.DB.Select("id, email, name, role, created_at, updated_at").
		Order("created_at DESC").Find(&users).Error; err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "Failed to retrieve users"})
	}
	return c.JSON(fiber.Map{"users": users})
}

func AdminUpdateUserRole(c *fiber.Ctx) error {
	var body roleUpdate
	if err := c.BodyParser(&body); err != nil || (body.Role != models.RoleUser && body.Role != models.RoleAdmin) {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "Invalid role. Must be USER or ADMIN."})
	}
	if c.Locals("userID") == c.Params("id") && body.Role != models.RoleAdmin {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "Cannot demote your own account"})
	}
	var user models.User
	if err := database.DB.First(&user, "id = ?", c.Params("id")).Error; err != nil {
		if err == gorm.ErrRecordNotFound {
			return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"error": "User not found"})
		}
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "Failed to retrieve user"})
	}
	if user.Role == models.RoleAdmin && body.Role != models.RoleAdmin {
		var count int64
		if err := database.DB.Model(&models.User{}).Where("role = ?", models.RoleAdmin).Count(&count).Error; err != nil {
			return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "Failed to verify administrator count"})
		}
		if count <= 1 {
			return c.Status(fiber.StatusConflict).JSON(fiber.Map{"error": "Cannot demote the last administrator"})
		}
	}
	if err := database.DB.Model(&user).Update("role", body.Role).Error; err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "Failed to update user role"})
	}
	user.Role = body.Role
	return c.JSON(fiber.Map{
		"user": fiber.Map{
			"id":    user.ID,
			"email": user.Email,
			"role":  user.Role,
		},
	})
}

func AdminDeleteUser(c *fiber.Ctx) error {
	if c.Locals("userID") == c.Params("id") {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "Cannot delete your own account"})
	}
	var user models.User
	if err := database.DB.First(&user, "id = ?", c.Params("id")).Error; err != nil {
		if err == gorm.ErrRecordNotFound {
			return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"error": "User not found"})
		}
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "Failed to retrieve user"})
	}
	if user.Role == models.RoleAdmin {
		var count int64
		if err := database.DB.Model(&models.User{}).Where("role = ?", models.RoleAdmin).Count(&count).Error; err != nil {
			return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "Failed to verify administrator count"})
		}
		if count <= 1 {
			return c.Status(fiber.StatusConflict).JSON(fiber.Map{"error": "Cannot delete the last administrator"})
		}
	}
	if err := database.DB.Delete(&user).Error; err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "Failed to delete user"})
	}
	return c.JSON(fiber.Map{"message": "User deleted successfully"})
}
