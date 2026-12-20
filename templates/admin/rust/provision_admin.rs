use argon2::{
    password_hash::{rand_core::OsRng, PasswordHasher, SaltString},
    Argon2,
};
use sqlx::postgres::PgPoolOptions;
use std::{env, process};
use uuid::Uuid;

fn read_env(primary: &str, fallback: &str) -> String {
    env::var(primary)
        .ok()
        .filter(|value| !value.is_empty())
        .or_else(|| env::var(fallback).ok())
        .unwrap_or_default()
}

fn is_valid_email(email: &str) -> bool {
    if email.chars().any(char::is_whitespace) {
        return false;
    }
    let Some((local, domain)) = email.split_once('@') else {
        return false;
    };
    !local.is_empty() && domain.contains('.') && !domain.starts_with('.') && !domain.ends_with('.')
}

#[tokio::main]
async fn main() {
    dotenvy::dotenv().ok();
    let email = read_env("QWYKZ_ADMIN_EMAIL", "ADMIN_EMAIL")
        .trim()
        .to_lowercase();
    let password = read_env("QWYKZ_ADMIN_PASSWORD", "ADMIN_PASSWORD");

    if !is_valid_email(&email) {
        eprintln!("Set QWYKZ_ADMIN_EMAIL (or ADMIN_EMAIL) to a valid email address.");
        process::exit(2);
    }
    if password.chars().count() < 8 {
        eprintln!("Set QWYKZ_ADMIN_PASSWORD (or ADMIN_PASSWORD) to at least 8 characters.");
        process::exit(2);
    }

    let salt = SaltString::generate(&mut OsRng);
    let password_hash = Argon2::default()
        .hash_password(password.as_bytes(), &salt)
        .expect("Failed to hash admin password")
        .to_string();

    let database_url = env::var("DATABASE_URL").expect("DATABASE_URL must be set");
    let pool = PgPoolOptions::new()
        .max_connections(1)
        .connect(&database_url)
        .await
        .expect("Failed to connect to Postgres");

    sqlx::query(
        r#"
        INSERT INTO users (id, email, password, name, role, created_at, updated_at)
        VALUES ($1, $2, $3, 'Admin', 'ADMIN', NOW(), NOW())
        ON CONFLICT (email) DO UPDATE
        SET password = EXCLUDED.password, role = 'ADMIN', updated_at = NOW()
        "#,
    )
    .bind(Uuid::new_v4())
    .bind(&email)
    .bind(&password_hash)
    .execute(&pool)
    .await
    .expect("Failed to provision admin user");

    println!("Administrator account provisioned for {email}");
}
