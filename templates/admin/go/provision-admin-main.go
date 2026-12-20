package main

import (
	"errors"
	"fmt"
	"net/mail"
	"os"
	"strings"

	"github.com/joho/godotenv"
	"golang.org/x/crypto/bcrypt"
	"gorm.io/gorm"
	"qwykz-app/internal/database"
	"qwykz-app/internal/models"
)

func firstNonEmpty(values ...string) string {
	for _, value := range values {
		if value != "" {
			return value
		}
	}
	return ""
}

func main() {
	_ = godotenv.Load()
	email := strings.ToLower(strings.TrimSpace(firstNonEmpty(os.Getenv("QWYKZ_ADMIN_EMAIL"), os.Getenv("ADMIN_EMAIL"))))
	password := firstNonEmpty(os.Getenv("QWYKZ_ADMIN_PASSWORD"), os.Getenv("ADMIN_PASSWORD"))

	parsedEmail, emailErr := mail.ParseAddress(email)
	if email == "" || emailErr != nil || parsedEmail.Address != email {
		fmt.Fprintln(os.Stderr, "Set QWYKZ_ADMIN_EMAIL (or ADMIN_EMAIL) to a valid email address.")
		os.Exit(2)
	}
	if len(password) < 8 {
		fmt.Fprintln(os.Stderr, "Set QWYKZ_ADMIN_PASSWORD (or ADMIN_PASSWORD) to at least 8 characters.")
		os.Exit(2)
	}

	hashedPassword, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
	if err != nil {
		fmt.Fprintln(os.Stderr, "Failed to hash password:", err)
		os.Exit(1)
	}

	database.Connect()
	var user models.User
	err = database.DB.Where("email = ?", email).First(&user).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		user = models.User{
			Email:    email,
			Name:     "Admin",
			Password: string(hashedPassword),
			Role:     models.RoleAdmin,
		}
		if createErr := database.DB.Create(&user).Error; createErr != nil {
			fmt.Fprintln(os.Stderr, "Failed to provision admin user:", createErr)
			os.Exit(1)
		}
	} else if err != nil {
		fmt.Fprintln(os.Stderr, "Failed to query user:", err)
		os.Exit(1)
	} else {
		if updateErr := database.DB.Model(&user).Updates(map[string]any{
			"password": string(hashedPassword),
			"role":     models.RoleAdmin,
		}).Error; updateErr != nil {
			fmt.Fprintln(os.Stderr, "Failed to update admin user:", updateErr)
			os.Exit(1)
		}
	}

	fmt.Printf("Administrator account provisioned for %s\n", email)
}
