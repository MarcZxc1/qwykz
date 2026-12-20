import re
from collections.abc import AsyncIterator
from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import func, text
from sqlalchemy.ext.asyncio import AsyncSession
from sqlmodel import select

from app.api.deps import get_current_user, get_db, oauth2_scheme, require_role
from app.core.db import engine
from app.core.security import get_password_hash
from app.models.user import RoleEnum, User, UserRead

router = APIRouter()


class RoleUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    role: RoleEnum


class AdminUserCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str = Field(min_length=2, max_length=100)
    email: str
    password: str = Field(min_length=8, max_length=128)
    role: RoleEnum = RoleEnum.USER

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        normalized = value.strip().lower()
        if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", normalized):
            raise ValueError("Invalid email address")
        return normalized

    @field_validator("role")
    @classmethod
    def validate_role(cls, value: RoleEnum) -> RoleEnum:
        if value not in (RoleEnum.USER, RoleEnum.ADMIN):
            raise ValueError("Invalid role. Must be USER or ADMIN.")
        return value


async def get_admin_write_session() -> AsyncIterator[AsyncSession]:
    async with AsyncSession(engine, expire_on_commit=False) as session:
        await session.connection(execution_options={"isolation_level": "READ COMMITTED"})
        yield session


async def get_admin_writer(
    token: Annotated[str, Depends(oauth2_scheme)],
    session: Annotated[AsyncSession, Depends(get_admin_write_session)],
) -> User:
    return await get_current_user(token, session)


async def lock_user_for_admin_change(
    session: AsyncSession, actor_id: UUID, user_id: UUID, role: RoleEnum | None
) -> User:
    await session.execute(text("LOCK TABLE users IN SHARE ROW EXCLUSIVE MODE"))
    actor_role = await session.scalar(select(User.role).where(User.id == actor_id))
    if actor_role != RoleEnum.ADMIN:
        raise HTTPException(status_code=403, detail="Administrator access is required")
    if actor_id == user_id and role != RoleEnum.ADMIN:
        message = "Cannot delete your own account" if role is None else "Cannot demote your own account"
        raise HTTPException(status_code=400, detail=message)
    target = await session.get(User, user_id, populate_existing=True)
    if target is None:
        raise HTTPException(status_code=404, detail="User not found")
    if target.role == RoleEnum.ADMIN and role != RoleEnum.ADMIN:
        count = await session.scalar(select(func.count()).select_from(User).where(User.role == RoleEnum.ADMIN))
        if count <= 1:
            message = "Cannot delete the last administrator" if role is None else "Cannot demote the last administrator"
            raise HTTPException(status_code=409, detail=message)
    return target


@router.get("/stats")
async def get_stats(
    session: Annotated[AsyncSession, Depends(get_db)],
    _: Annotated[User, Depends(require_role(RoleEnum.ADMIN))],
) -> dict[str, Any]:
    result = await session.execute(select(User.role, func.count()).group_by(User.role))
    counts = {role.value: count for role, count in result.all()}
    return {
        "users": {
            "total": sum(counts.values()),
            "admin": counts.get(RoleEnum.ADMIN.value, 0),
            "user": counts.get(RoleEnum.USER.value, 0),
        }
    }


@router.get("/users")
async def list_users(
    session: Annotated[AsyncSession, Depends(get_db)],
    _: Annotated[User, Depends(require_role(RoleEnum.ADMIN))],
) -> dict[str, list[UserRead]]:
    result = await session.execute(select(User).order_by(User.created_at.desc()))
    return {"users": result.scalars().all()}


@router.post("/users", status_code=status.HTTP_201_CREATED)
async def create_user(
    body: AdminUserCreate,
    session: Annotated[AsyncSession, Depends(get_admin_write_session)],
    current_user: Annotated[User, Depends(get_admin_writer)],
) -> dict[str, UserRead]:
    actor_role = await session.scalar(select(User.role).where(User.id == current_user.id))
    if actor_role != RoleEnum.ADMIN:
        raise HTTPException(status_code=403, detail="Administrator access is required")
    existing = await session.scalar(select(User.id).where(User.email == body.email))
    if existing is not None:
        raise HTTPException(status_code=409, detail="A user with this email already exists")
    user = User(
        name=body.name.strip(),
        email=body.email,
        password=get_password_hash(body.password),
        role=body.role,
    )
    session.add(user)
    await session.commit()
    await session.refresh(user)
    return {"user": user}


@router.patch("/users/{user_id}/role")
async def update_user_role(
    user_id: UUID,
    body: RoleUpdate,
    session: Annotated[AsyncSession, Depends(get_admin_write_session)],
    current_user: Annotated[User, Depends(get_admin_writer)],
) -> dict[str, UserRead]:
    target = await lock_user_for_admin_change(session, current_user.id, user_id, body.role)
    target.role = body.role
    await session.commit()
    return {"user": target}


@router.delete("/users/{user_id}")
async def delete_user(
    user_id: UUID,
    session: Annotated[AsyncSession, Depends(get_admin_write_session)],
    current_user: Annotated[User, Depends(get_admin_writer)],
) -> dict[str, str]:
    target = await lock_user_for_admin_change(session, current_user.id, user_id, None)
    await session.delete(target)
    await session.commit()
    return {"message": "User deleted successfully"}
