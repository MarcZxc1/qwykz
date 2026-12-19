use crate::api::middleware::RequireAdmin;
use crate::api::AppState;
use axum::{
    extract::{Path, State},
    http::StatusCode,
    Json,
};
use serde::{Deserialize, Serialize};
use sqlx::{FromRow, Postgres, Transaction};
use uuid::Uuid;

#[derive(Serialize, FromRow)]
pub struct AdminUser {
    pub id: Uuid,
    pub email: String,
    pub name: Option<String>,
    pub role: String,
    pub created_at: chrono::DateTime<chrono::Utc>,
}

#[derive(Deserialize)]
pub struct RoleUpdate {
    pub role: String,
}

#[derive(Serialize)]
pub struct AdminStats {
    pub users: UserCounts,
}

#[derive(Serialize)]
pub struct UserCounts {
    pub total: i64,
    pub admin: i64,
    pub user: i64,
}

pub async fn stats(
    RequireAdmin(_claims): RequireAdmin,
    State(state): State<AppState>,
) -> Result<Json<AdminStats>, (StatusCode, String)> {
    let rows =
        sqlx::query_as::<_, (String, i64)>("SELECT role::text, COUNT(*) FROM users GROUP BY role")
            .fetch_all(&state.db)
            .await
            .map_err(internal_error)?;
    let mut counts = UserCounts {
        total: 0,
        admin: 0,
        user: 0,
    };
    for (role, count) in rows {
        counts.total += count;
        if role == "ADMIN" {
            counts.admin = count;
        } else if role == "USER" {
            counts.user = count;
        }
    }
    Ok(Json(AdminStats { users: counts }))
}

pub async fn list_users(
    RequireAdmin(_claims): RequireAdmin,
    State(state): State<AppState>,
) -> Result<Json<serde_json::Value>, (StatusCode, String)> {
    let users = sqlx::query_as::<_, AdminUser>(
        "SELECT id, email, name, role::text as role, created_at FROM users ORDER BY created_at DESC",
    )
    .fetch_all(&state.db)
    .await
    .map_err(internal_error)?;
    Ok(Json(serde_json::json!({ "users": users })))
}

pub async fn update_user_role(
    RequireAdmin(claims): RequireAdmin,
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(body): Json<RoleUpdate>,
) -> Result<Json<serde_json::Value>, (StatusCode, String)> {
    if body.role != "USER" && body.role != "ADMIN" {
        return Err((
            StatusCode::BAD_REQUEST,
            "Invalid role. Must be USER or ADMIN.".into(),
        ));
    }
    let mut tx = state.db.begin().await.map_err(internal_error)?;
    lock_user_for_admin_change(&mut tx, &claims.sub, id, Some(&body.role)).await?;
    let user = sqlx::query_as::<_, AdminUser>(
        "UPDATE users SET role = $1::user_role, updated_at = NOW() WHERE id = $2 RETURNING id, email, name, role::text as role, created_at",
    )
    .bind(&body.role)
    .bind(id)
    .fetch_one(&mut *tx)
    .await
    .map_err(internal_error)?;
    tx.commit().await.map_err(internal_error)?;
    Ok(Json(serde_json::json!({ "user": user })))
}

pub async fn delete_user(
    RequireAdmin(claims): RequireAdmin,
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Json<serde_json::Value>, (StatusCode, String)> {
    let mut tx = state.db.begin().await.map_err(internal_error)?;
    lock_user_for_admin_change(&mut tx, &claims.sub, id, None).await?;
    sqlx::query("DELETE FROM users WHERE id = $1")
        .bind(id)
        .execute(&mut *tx)
        .await
        .map_err(internal_error)?;
    tx.commit().await.map_err(internal_error)?;
    Ok(Json(
        serde_json::json!({ "message": "User deleted successfully" }),
    ))
}

async fn lock_user_for_admin_change(
    tx: &mut Transaction<'_, Postgres>,
    subject: &str,
    id: Uuid,
    role: Option<&str>,
) -> Result<(), (StatusCode, String)> {
    sqlx::query("SET TRANSACTION ISOLATION LEVEL READ COMMITTED")
        .execute(&mut **tx)
        .await
        .map_err(internal_error)?;
    sqlx::query("LOCK TABLE users IN SHARE ROW EXCLUSIVE MODE")
        .execute(&mut **tx)
        .await
        .map_err(internal_error)?;
    let actor_id = Uuid::parse_str(subject).map_err(|_| {
        (
            StatusCode::FORBIDDEN,
            "Administrator access is required".into(),
        )
    })?;
    let actor_role: Option<String> =
        sqlx::query_scalar("SELECT role::text FROM users WHERE id = $1")
            .bind(actor_id)
            .fetch_optional(&mut **tx)
            .await
            .map_err(internal_error)?;
    if actor_role.as_deref() != Some("ADMIN") {
        return Err((
            StatusCode::FORBIDDEN,
            "Administrator access is required".into(),
        ));
    }
    if actor_id == id && role != Some("ADMIN") {
        return Err((
            StatusCode::BAD_REQUEST,
            "Cannot remove your own administrator access".into(),
        ));
    }
    let target_role: String = sqlx::query_scalar("SELECT role::text FROM users WHERE id = $1")
        .bind(id)
        .fetch_optional(&mut **tx)
        .await
        .map_err(internal_error)?
        .ok_or((StatusCode::NOT_FOUND, "User not found".into()))?;
    if target_role == "ADMIN" && role != Some("ADMIN") {
        let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM users WHERE role = 'ADMIN'")
            .fetch_one(&mut **tx)
            .await
            .map_err(internal_error)?;
        if count <= 1 {
            return Err((
                StatusCode::CONFLICT,
                "Cannot remove the last administrator".into(),
            ));
        }
    }
    Ok(())
}

fn internal_error(error: sqlx::Error) -> (StatusCode, String) {
    eprintln!("Admin database operation failed: {error}");
    (
        StatusCode::INTERNAL_SERVER_ERROR,
        "Admin operation failed".into(),
    )
}
