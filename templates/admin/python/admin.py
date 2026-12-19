from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict
from sqlalchemy import func
from sqlalchemy.ext.asyncio import AsyncSession
from sqlmodel import select

from app.api.deps import get_current_user, get_db, require_role
from app.models.user import RoleEnum, User, UserRead

router = APIRouter()


class RoleUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    role: RoleEnum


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


@router.patch("/users/{user_id}/role")
async def update_user_role(
    user_id: UUID,
    body: RoleUpdate,
    session: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(require_role(RoleEnum.ADMIN))],
) -> dict[str, UserRead]:
    if current_user.id == user_id and body.role != RoleEnum.ADMIN:
        raise HTTPException(status_code=400, detail="Cannot demote your own account")
    target = await session.get(User, user_id)
    if target is None:
        raise HTTPException(status_code=404, detail="User not found")
    if target.role == RoleEnum.ADMIN and body.role != RoleEnum.ADMIN:
        result = await session.execute(select(func.count()).select_from(User).where(User.role == RoleEnum.ADMIN))
        if result.scalar_one() <= 1:
            raise HTTPException(status_code=409, detail="Cannot demote the last administrator")
    target.role = body.role
    await session.commit()
    await session.refresh(target)
    return {"user": target}


@router.delete("/users/{user_id}")
async def delete_user(
    user_id: UUID,
    session: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(require_role(RoleEnum.ADMIN))],
) -> dict[str, str]:
    if current_user.id == user_id:
        raise HTTPException(status_code=400, detail="Cannot delete your own account")
    target = await session.get(User, user_id)
    if target is None:
        raise HTTPException(status_code=404, detail="User not found")
    if target.role == RoleEnum.ADMIN:
        result = await session.execute(select(func.count()).select_from(User).where(User.role == RoleEnum.ADMIN))
        if result.scalar_one() <= 1:
            raise HTTPException(status_code=409, detail="Cannot delete the last administrator")
    await session.delete(target)
    await session.commit()
    return {"message": "User deleted successfully"}
