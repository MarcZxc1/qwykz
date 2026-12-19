import asyncio
import sys

from sqlmodel import select

from app.api.deps import get_db
from app.models.user import RoleEnum, User


async def main() -> int:
    email = sys.argv[1].strip().lower() if len(sys.argv) == 2 else ""
    if not email:
        print("Usage: python scripts/promote_admin.py <email>", file=sys.stderr)
        return 2
    async for session in get_db():
        result = await session.execute(select(User).where(User.email == email))
        user = result.scalar_one_or_none()
        if user is None:
            print("No user found with that email", file=sys.stderr)
            return 1
        user.role = RoleEnum.ADMIN
        await session.commit()
        print("Administrator access granted")
        return 0
    print("Could not open a database session", file=sys.stderr)
    return 1


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
