package handlers

import (
	"database/sql"
	"errors"
	"net/mail"
	"strings"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	"golang.org/x/crypto/bcrypt"
	"gorm.io/gorm"

	"qwykz-app/internal/database"
	"qwykz-app/internal/models"
)

type roleUpdate struct {
	Role models.Role `json:"role"`
}

type adminCreateUserInput struct {
	Name     string      `json:"name"`
	Email    string      `json:"email"`
	Password string      `json:"password"`
	Role     models.Role `json:"role"`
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

func AdminCreateUser(c *fiber.Ctx) error {
	var body adminCreateUserInput
	if err := c.BodyParser(&body); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "Invalid request body"})
	}
	name := strings.TrimSpace(body.Name)
	email := strings.ToLower(strings.TrimSpace(body.Email))
	parsedEmail, emailErr := mail.ParseAddress(email)
	role := body.Role
	if role == "" {
		role = models.RoleUser
	}
	if len([]rune(name)) < 2 || len([]rune(name)) > 100 || emailErr != nil || parsedEmail.Address != email || len(body.Password) < 8 || len(body.Password) > 128 {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "Invalid name, email, or password"})
	}
	if role != models.RoleUser && role != models.RoleAdmin {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "Invalid role. Must be USER or ADMIN."})
	}
	subject, _ := c.Locals("userID").(string)
	actorID, err := uuid.Parse(subject)
	if err != nil {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"error": "Administrator access is required"})
	}
	var actor models.User
	if err := database.DB.Select("role").First(&actor, "id = ?", actorID).Error; err != nil || actor.Role != models.RoleAdmin {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"error": "Administrator access is required"})
	}
	var count int64
	database.DB.Model(&models.User{}).Where("email = ?", email).Count(&count)
	if count > 0 {
		return c.Status(fiber.StatusConflict).JSON(fiber.Map{"error": "A user with this email already exists"})
	}
	hashedPassword, err := bcrypt.GenerateFromPassword([]byte(body.Password), bcrypt.DefaultCost)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "Failed to hash password"})
	}
	user := models.User{
		Name:     name,
		Email:    email,
		Password: string(hashedPassword),
		Role:     role,
	}
	if err := database.DB.Create(&user).Error; err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "Failed to create user"})
	}
	return c.Status(fiber.StatusCreated).JSON(fiber.Map{"user": user})
}

func AdminUpdateUserRole(c *fiber.Ctx) error {
	var body roleUpdate
	if err := c.BodyParser(&body); err != nil || (body.Role != models.RoleUser && body.Role != models.RoleAdmin) {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "Invalid role. Must be USER or ADMIN."})
	}
	user, err := changeAdminUser(c, body.Role)
	if err != nil {
		return adminChangeError(c, err)
	}
	return c.JSON(fiber.Map{
		"user": fiber.Map{"id": user.ID, "email": user.Email, "role": user.Role},
	})
}

func AdminDeleteUser(c *fiber.Ctx) error {
	if _, err := changeAdminUser(c, ""); err != nil {
		return adminChangeError(c, err)
	}
	return c.JSON(fiber.Map{"message": "User deleted successfully"})
}

// An empty role means deletion.
func changeAdminUser(c *fiber.Ctx, role models.Role) (models.User, error) {
	var target models.User
	id, err := uuid.Parse(c.Params("id"))
	if err != nil {
		return target, fiber.NewError(fiber.StatusBadRequest, "Invalid user ID")
	}
	subject, _ := c.Locals("userID").(string)
	actorID, err := uuid.Parse(subject)
	if err != nil {
		return target, fiber.NewError(fiber.StatusForbidden, "Administrator access is required")
	}

	err = database.DB.WithContext(c.UserContext()).Transaction(func(tx *gorm.DB) error {
		if err := tx.Exec("LOCK TABLE users IN SHARE ROW EXCLUSIVE MODE").Error; err != nil {
			return err
		}
		var actor models.User
		err := tx.Select("role").First(&actor, "id = ?", actorID).Error
		if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
			return err
		}
		if actor.Role != models.RoleAdmin {
			return fiber.NewError(fiber.StatusForbidden, "Administrator access is required")
		}
		if actorID == id && role != models.RoleAdmin {
			return fiber.NewError(fiber.StatusBadRequest, "Cannot remove your own administrator access")
		}
		if err := tx.First(&target, "id = ?", id).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return fiber.NewError(fiber.StatusNotFound, "User not found")
			}
			return err
		}
		if target.Role == models.RoleAdmin && role != models.RoleAdmin {
			var count int64
			if err := tx.Model(&models.User{}).Where("role = ?", models.RoleAdmin).Count(&count).Error; err != nil {
				return err
			}
			if count <= 1 {
				return fiber.NewError(fiber.StatusConflict, "Cannot remove the last administrator")
			}
		}
		if role == "" {
			return tx.Delete(&target).Error
		}
		return tx.Model(&target).Update("role", role).Error
	}, &sql.TxOptions{Isolation: sql.LevelReadCommitted})
	return target, err
}

func adminChangeError(c *fiber.Ctx, err error) error {
	var httpError *fiber.Error
	if errors.As(err, &httpError) {
		return c.Status(httpError.Code).JSON(fiber.Map{"error": httpError.Message})
	}
	return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "Admin operation failed"})
}
