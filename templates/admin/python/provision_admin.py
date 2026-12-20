import asyncio
import os
import re
import sys

from sqlmodel import select

from app.api.deps import get_db
from app.core.db import init_db
from app.core.security import get_password_hash
from app.models.user import RoleEnum, User


async def main() -> int:
    email = (os.environ.get("QWYKZ_ADMIN_EMAIL") or os.environ.get("ADMIN_EMAIL") or "").strip().lower()
    password = os.environ.get("QWYKZ_ADMIN_PASSWORD") or os.environ.get("ADMIN_PASSWORD") or ""
    if not email or not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        print("Set QWYKZ_ADMIN_EMAIL (or ADMIN_EMAIL) to a valid email address.", file=sys.stderr)
        return 2
    if len(password) < 8:
        print("Set QWYKZ_ADMIN_PASSWORD (or ADMIN_PASSWORD) to at least 8 characters.", file=sys.stderr)
        return 2

    await init_db()
    hashed = get_password_hash(password)
    async for session in get_db():
        result = await session.execute(select(User).where(User.email == email))
        user = result.scalar_one_or_none()
        if user is None:
            session.add(User(email=email, name="Admin", password=hashed, role=RoleEnum.ADMIN))
        else:
            user.password = hashed
            user.role = RoleEnum.ADMIN
        await session.commit()
        print(f"Administrator account provisioned for {email}")
        return 0
    print("Could not open a database session", file=sys.stderr)
    return 1


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
