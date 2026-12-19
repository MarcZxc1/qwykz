from typing import Annotated, Any

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from sqlmodel import select

from app.api.deps import get_db, require_role
from app.models.user import RoleEnum, User, UserRead

router = APIRouter()

@router.get("/", response_model=list[UserRead])
async def list_users(
    session: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(require_role(RoleEnum.ADMIN))],
) -> Any:
    """
    Get a list of users.
    Requires authentication.
    """
    result = await session.execute(select(User).order_by(User.created_at.desc()))
    users = result.scalars().all()
    return users
