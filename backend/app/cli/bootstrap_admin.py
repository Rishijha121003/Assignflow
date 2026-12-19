import argparse
import getpass
import os
import sys

from app.db.session import SessionLocal
from app.services.bootstrap_service import (
    BootstrapAlreadyCompletedError,
    bootstrap_institution_and_admin,
)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="One-time controlled bootstrap for AssignFlow Institution and initial Admin."
    )
    parser.add_argument("--institution-name", required=True, help="Institution display name")
    parser.add_argument("--institution-code", default=None, help="Optional institution code")
    parser.add_argument("--unit-name", required=True, help="Root School or Department name")
    parser.add_argument("--unit-code", default=None, help="Optional academic unit code")
    parser.add_argument(
        "--unit-type",
        default="school",
        choices=["school", "department"],
        help="Root academic unit type (default: school)",
    )
    parser.add_argument("--admin-email", required=True, help="Initial Admin email address")
    parser.add_argument("--admin-name", required=True, help="Initial Admin full name")
    parser.add_argument(
        "--password-env",
        default="ASSIGNFLOW_BOOTSTRAP_ADMIN_PASSWORD",
        help="Environment variable holding Admin password (prompts interactively if unset)",
    )

    args = parser.parse_args(argv)
    password = os.environ.get(args.password_env, "")
    if not password:
        password = getpass.getpass("Initial Admin password: ")

    db = SessionLocal()
    try:
        result = bootstrap_institution_and_admin(
            db,
            institution_name=args.institution_name,
            institution_code=args.institution_code,
            root_unit_name=args.unit_name,
            root_unit_code=args.unit_code,
            root_unit_type=args.unit_type,
            admin_email=args.admin_email,
            admin_full_name=args.admin_name,
            admin_password=password,
        )
        print(
            f"Bootstrap completed: institution_id={result.institution.id}, "
            f"root_unit_id={result.root_unit.id} ({result.root_unit.unit_type}), "
            f"admin_user_id={result.admin_user.id}"
        )
        return 0
    except BootstrapAlreadyCompletedError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 2
    except ValueError as exc:
        print(f"VALIDATION ERROR: {exc}", file=sys.stderr)
        return 1
    finally:
        db.close()


if __name__ == "__main__":
    raise SystemExit(main())
