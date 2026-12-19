package main

import (
	"fmt"
	"os"
	"strings"

	"github.com/joho/godotenv"
	"qwykz-app/internal/database"
	"qwykz-app/internal/models"
)

func main() {
	if len(os.Args) != 2 || strings.TrimSpace(os.Args[1]) == "" {
		fmt.Fprintln(os.Stderr, "Usage: go run ./cmd/promote-admin <email>")
		os.Exit(2)
	}
	_ = godotenv.Load()
	database.Connect()
	result := database.DB.Model(&models.User{}).
		Where("email = ?", strings.ToLower(strings.TrimSpace(os.Args[1]))).
		Update("role", models.RoleAdmin)
	if result.Error != nil {
		fmt.Fprintln(os.Stderr, "Failed to promote user:", result.Error)
		os.Exit(1)
	}
	if result.RowsAffected == 0 {
		fmt.Fprintln(os.Stderr, "No user found with that email")
		os.Exit(1)
	}
	fmt.Println("Administrator access granted")
}
