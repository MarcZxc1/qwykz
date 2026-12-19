use sqlx::postgres::PgPoolOptions;
use std::{env, process};

#[tokio::main]
async fn main() {
    dotenvy::dotenv().ok();
    let email = match env::args().nth(1) {
        Some(value) if !value.trim().is_empty() => value.trim().to_owned(),
        _ => {
            eprintln!("Usage: cargo run --bin promote_admin -- <email>");
            process::exit(2);
        }
    };
    let database_url = env::var("DATABASE_URL").expect("DATABASE_URL must be set");
    let pool = PgPoolOptions::new()
        .max_connections(1)
        .connect(&database_url)
        .await
        .expect("Failed to connect to Postgres");
    let result =
        sqlx::query("UPDATE users SET role = 'ADMIN', updated_at = NOW() WHERE email = $1")
            .bind(email)
            .execute(&pool)
            .await
            .expect("Failed to promote user");
    if result.rows_affected() == 0 {
        eprintln!("No user found with that email");
        process::exit(1);
    }
    println!("Administrator access granted");
}
