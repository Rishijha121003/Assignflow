import argparse
import getpass
import os
import sys

import app.db.session as db_session
from app.services.bootstrap_service import (
    InstitutionNotBootstrappedError,
    provision_admin_account,
)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Controlled provisioning for additional AssignFlow Admin accounts."
    )
    parser.add_argument("--email", required=True, help="Admin email address")
    parser.add_argument("--name", required=True, help="Admin full name")
    parser.add_argument(
        "--unit-id",
        dest="unit_ids",
        action="append",
        type=int,
        required=True,
        help="Authorized academic unit ID (pass multiple times for multiple units)",
    )
    parser.add_argument(
        "--password-env",
        default="ASSIGNFLOW_PROVISION_ADMIN_PASSWORD",
        help="Environment variable holding Admin password (prompts interactively if unset)",
    )

    args = parser.parse_args(argv)
    password = os.environ.get(args.password_env, "")
    if not password:
        password = getpass.getpass("Admin password: ")

    db = db_session.SessionLocal()
    try:
        result = provision_admin_account(
            db,
            email=args.email,
            full_name=args.name,
            password=password,
            academic_unit_ids=args.unit_ids,
        )
        granted_units = [s.academic_unit_id for s in result.admin_scopes]
        print(
            f"Admin provisioned: admin_user_id={result.admin_user.id}, "
            f"academic_unit_ids={granted_units}"
        )
        return 0
    except InstitutionNotBootstrappedError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 2
    except ValueError as exc:
        print(f"VALIDATION ERROR: {exc}", file=sys.stderr)
        return 1
    finally:
        db.close()


if __name__ == "__main__":
    raise SystemExit(main())
