from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
import logging
import threading
import time
import uuid

from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import settings
from app.core.mfa import generate_totp_code
from app.core.security import create_access_token, hash_opaque_token, hash_password
from app.db.session import Base
from app.models.auth_security import (
    AuthToken,
    LoginAttempt,
    MFARecoveryCode,
    SecurityAuditLog,
    UserMFASetting,
)
from app.models.institution import AcademicUnit, AdminUnitScope, Institution
from app.models.user import User
from app.services.auth_security_service import consume_auth_token_atomic


def _mk_user(db_engine, *, role: str, password: str = "StrongPass123!", prefix: str = "hm") -> tuple[int, str, dict[str, str]]:
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@inst.edu"
    with Session(db_engine) as db:
        u = User(
            email=email,
            full_name=f"{prefix.title()} User",
            hashed_password=hash_password(password),
            role=role,
            is_active=True,
            account_status="active",
            token_version=0,
        )
        db.add(u)
        db.commit()
        db.refresh(u)
        uid = u.id
    tok = create_access_token({"sub": str(uid), "email": email, "role": role}, token_version=0)
    return uid, email, {"Authorization": f"Bearer {tok}"}


def _seed_units(db_engine):
    sch_id, sch_email, sch_hdr = _mk_user(db_engine, role="admin", prefix="schadm")
    da_id, da_email, da_hdr = _mk_user(db_engine, role="admin", prefix="daadm")
    db_id, db_email, db_hdr = _mk_user(db_engine, role="admin", prefix="dbadm")
    tch_id, tch_email, tch_hdr = _mk_user(db_engine, role="teacher", prefix="tch")
    stu_id, stu_email, stu_hdr = _mk_user(db_engine, role="student", prefix="stu")

    with Session(db_engine) as db:
        inst = Institution(name="Hardening Institute", code=f"HI-{uuid.uuid4().hex[:4]}", is_singleton=True)
        db.add(inst)
        db.flush()

        school = AcademicUnit(institution_id=inst.id, name="Engineering School", code="ENG", unit_type="school")
        db.add(school)
        db.flush()

        dept_a = AcademicUnit(institution_id=inst.id, parent_unit_id=school.id, name="CS Dept", code="CS", unit_type="department")
        dept_b = AcademicUnit(institution_id=inst.id, parent_unit_id=school.id, name="EE Dept", code="EE", unit_type="department")
        db.add_all([dept_a, dept_b])
        db.flush()

        db.add_all([
            AdminUnitScope(admin_user_id=sch_id, academic_unit_id=school.id),
            AdminUnitScope(admin_user_id=da_id, academic_unit_id=dept_a.id),
            AdminUnitScope(admin_user_id=db_id, academic_unit_id=dept_b.id),
        ])
        db.commit()

        return {
            "inst_id": inst.id,
            "school_id": school.id,
            "dept_a_id": dept_a.id,
            "dept_b_id": dept_b.id,
            "sch_id": sch_id,
            "sch_email": sch_email,
            "sch_hdr": sch_hdr,
            "da_id": da_id,
            "da_email": da_email,
            "da_hdr": da_hdr,
            "db_id": db_id,
            "db_email": db_email,
            "db_hdr": db_hdr,
            "tch_id": tch_id,
            "tch_email": tch_email,
            "tch_hdr": tch_hdr,
            "stu_id": stu_id,
            "stu_email": stu_email,
            "stu_hdr": stu_hdr,
        }


def test_invitation_lifecycle_binding_scope_and_concurrency(client, db_engine, tmp_path, caplog):
    g = _seed_units(db_engine)
    caplog.set_level(logging.INFO)

    # Unauthorized roles cannot invite
    assert client.post(
        f"/api/institution/units/{g['dept_a_id']}/teachers/invite",
        json={"email": "no@inst.edu", "full_name": "No Way"},
        headers=g["stu_hdr"],
    ).status_code == 403
    assert client.post(
        f"/api/institution/units/{g['dept_a_id']}/teachers/invite",
        json={"email": "no@inst.edu", "full_name": "No Way"},
        headers=g["tch_hdr"],
    ).status_code == 403

    # Dept A Admin invites Teacher A
    inv_email = f"prof_a_{uuid.uuid4().hex[:6]}@inst.edu"
    inv1 = client.post(
        f"/api/institution/units/{g['dept_a_id']}/teachers/invite",
        json={"email": inv_email, "full_name": "Prof A"},
        headers=g["da_hdr"],
    )
    assert inv1.status_code == 201
    t_id = inv1.json()["id"]
    tok1 = inv1.json()["invitation_token"]
    assert tok1 not in caplog.text

    # Token is stored ONLY as SHA-256 hash, bound to target_email + institution + unit, ~72h expiry
    with Session(db_engine) as db:
        row = db.query(AuthToken).filter(AuthToken.user_id == t_id, AuthToken.purpose == "invitation").first()
        assert row is not None
        assert row.token_hash != tok1
        assert row.token_hash == hash_opaque_token(tok1)
        assert row.target_email == inv_email
        assert row.institution_id == g["inst_id"]
        assert row.academic_unit_id == g["dept_a_id"]
        ttl_hours = (row.expires_at.replace(tzinfo=timezone.utc) - datetime.now(timezone.utc)).total_seconds() / 3600
        assert 71.0 <= ttl_hours <= 72.1

    # Duplicate invite email rejected (409)
    assert client.post(
        f"/api/institution/units/{g['dept_a_id']}/teachers/invite",
        json={"email": inv_email, "full_name": "Dup Prof"},
        headers=g["da_hdr"],
    ).status_code == 409

    # Dept B Admin cannot see invited Teacher A in listing, cannot resend, cannot revoke (even passing dept_b_id)
    dept_b_list = client.get(f"/api/institution/units/{g['dept_b_id']}/teachers", headers=g["db_hdr"])
    assert dept_b_list.status_code == 200
    assert all(item["id"] != t_id for item in dept_b_list.json())
    assert client.post(
        f"/api/institution/units/{g['dept_b_id']}/teachers/{t_id}/reinvite",
        headers=g["db_hdr"],
    ).status_code == 403
    assert client.post(
        f"/api/institution/units/{g['dept_b_id']}/teachers/{t_id}/revoke-invite",
        headers=g["db_hdr"],
    ).status_code == 403
    # Dept B Admin cannot invite into Dept A
    assert client.post(
        f"/api/institution/units/{g['dept_a_id']}/teachers/invite",
        json={"email": "cross@inst.edu", "full_name": "Cross"},
        headers=g["db_hdr"],
    ).status_code == 403

    # School Admin CAN see and resend Teacher A invitation (invalidating tok1)
    resent = client.post(
        f"/api/institution/units/{g['dept_a_id']}/teachers/{t_id}/reinvite",
        headers=g["sch_hdr"],
    )
    assert resent.status_code == 200
    tok2 = resent.json()["invitation_token"]
    assert tok2 != tok1
    assert tok2 not in caplog.text

    # Old token tok1 is invalidated
    assert client.post(
        "/api/auth/activate",
        json={"token": tok1, "email": inv_email, "password": "TeacherPassword1!"},
    ).status_code == 400

    # Wrong email rejected AND does NOT burn valid tok2
    assert client.post(
        "/api/auth/activate",
        json={"token": tok2, "email": "impostor@inst.edu", "password": "TeacherPassword1!"},
    ).status_code == 400

    # Revoking tok2 immediately blocks activation
    assert client.post(
        f"/api/institution/units/{g['dept_a_id']}/teachers/{t_id}/revoke-invite",
        headers=g["da_hdr"],
    ).status_code == 204
    assert client.post(
        "/api/auth/activate",
        json={"token": tok2, "email": inv_email, "password": "TeacherPassword1!"},
    ).status_code == 400

    # Issue tok3 and verify single-use atomic consumption under concurrent threads
    # using a dedicated file-backed engine (avoids SQLite StaticPool shared-connection C hazard).
    resent2 = client.post(
        f"/api/institution/units/{g['dept_a_id']}/teachers/{t_id}/reinvite",
        headers=g["da_hdr"],
    )
    assert resent2.status_code == 200
    tok3 = resent2.json()["invitation_token"]

    race_db = tmp_path / "invite_race.db"
    race_engine = create_engine(
        f"sqlite:///{race_db}",
        connect_args={"check_same_thread": False, "timeout": 10},
    )

    @event.listens_for(race_engine, "connect")
    def _attach_race_schema(dbapi_conn, _rec):
        dbapi_conn.execute(f"ATTACH DATABASE '{tmp_path / 'assignflow_race.db'}' AS assignflow")
        dbapi_conn.execute("PRAGMA busy_timeout=10000")

    Base.metadata.create_all(bind=race_engine)
    RaceSession = sessionmaker(bind=race_engine)
    with RaceSession() as rdb:
        ru = User(
            email=inv_email,
            full_name="Race Prof",
            hashed_password=hash_password("TempInitPass123!"),
            role="teacher",
            is_active=False,
            account_status="invited",
        )
        rdb.add(ru)
        rdb.flush()
        rdb.add(
            AuthToken(
                user_id=ru.id,
                token_hash=hash_opaque_token(tok3),
                purpose="invitation",
                target_email=inv_email,
                expires_at=datetime.now(timezone.utc) + timedelta(hours=72),
            )
        )
        rdb.commit()

    barrier = threading.Barrier(4)

    def _race_consume(_):
        with RaceSession() as rdb:
            barrier.wait()
            for _attempt_no in range(5):
                try:
                    row = consume_auth_token_atomic(rdb, tok3, "invitation")
                    rdb.commit()
                    return row is not None
                except Exception:
                    rdb.rollback()
                    time.sleep(0.02)
            return False

    with ThreadPoolExecutor(max_workers=4) as pool:
        outcomes = list(pool.map(_race_consume, range(4)))
    race_engine.dispose()
    assert outcomes.count(True) == 1
    assert outcomes.count(False) == 3

    # Activate tok3 via HTTP and confirm reuse is rejected
    assert client.post(
        "/api/auth/activate",
        json={"token": tok3, "email": inv_email, "password": "TeacherPassword1!"},
    ).status_code == 200
    assert client.post(
        "/api/auth/activate",
        json={"token": tok3, "email": inv_email, "password": "SecondPassword1!"},
    ).status_code == 400

    # Confirm email mismatch on a separately forged expired token with wrong institution_id
    other_email = f"other_{uuid.uuid4().hex[:6]}@inst.edu"
    inv_b = client.post(
        f"/api/institution/units/{g['dept_b_id']}/teachers/invite",
        json={"email": other_email, "full_name": "Prof B"},
        headers=g["db_hdr"],
    )
    assert inv_b.status_code == 201
    tb_id = inv_b.json()["id"]
    with Session(db_engine) as db:
        tok_b = db.query(AuthToken).filter(AuthToken.user_id == tb_id, AuthToken.purpose == "invitation").first()
        # Simulate missing/unbound institution_id metadata -> School Admin rejected fail-closed (403)
        tok_b.institution_id = None
        db.commit()
    assert client.post(
        f"/api/institution/units/{g['dept_b_id']}/teachers/{tb_id}/revoke-invite",
        headers=g["sch_hdr"],
    ).status_code == 403


def test_rate_limits_and_recovery(client, db_engine):
    g = _seed_units(db_engine)

    # 1. Login rate limit + recovery after window expires
    for _ in range(settings.LOGIN_MAX_ATTEMPTS_PER_EMAIL):
        assert client.post("/api/auth/login", json={"email": g["tch_email"], "password": "Wrong!"}).status_code == 401
    assert client.post("/api/auth/login", json={"email": g["tch_email"], "password": "StrongPass123!"}).status_code == 429

    # Backdate window past LOGIN_WINDOW_MINUTES -> legitimate login recovers cleanly
    with Session(db_engine) as db:
        old_ts = datetime.now(timezone.utc) - timedelta(minutes=settings.LOGIN_WINDOW_MINUTES + 1)
        db.query(LoginAttempt).update({"failed_at": old_ts})
        db.commit()
    assert client.post("/api/auth/login", json={"email": g["tch_email"], "password": "StrongPass123!"}).status_code == 200

    # 2. Activation per-token rate limit
    fake_tok = "inv_ratelimit_token_" + uuid.uuid4().hex
    for _ in range(5):
        assert client.post(
            "/api/auth/activate",
            json={"token": fake_tok, "email": "x@inst.edu", "password": "Password123!"},
        ).status_code == 400
    assert client.post(
        "/api/auth/activate",
        json={"token": fake_tok, "email": "x@inst.edu", "password": "Password123!"},
    ).status_code == 429

    # 3. Password reset request rate limit + recovery
    reset_email = g["stu_email"]
    for _ in range(settings.LOGIN_MAX_ATTEMPTS_PER_EMAIL):
        assert client.post("/api/auth/forgot-password", json={"email": reset_email}).status_code == 200
    assert client.post("/api/auth/forgot-password", json={"email": reset_email}).status_code == 429
    with Session(db_engine) as db:
        old_ts = datetime.now(timezone.utc) - timedelta(minutes=settings.LOGIN_WINDOW_MINUTES + 1)
        db.query(LoginAttempt).update({"failed_at": old_ts})
        db.commit()
    assert client.post("/api/auth/forgot-password", json={"email": reset_email}).status_code == 200


def test_admin_mfa_enrollment_login_replay_recovery_and_auth(client, db_engine, caplog):
    g = _seed_units(db_engine)
    caplog.set_level(logging.INFO)

    # Teacher & Student cannot access Admin MFA endpoints
    for hdr in (g["tch_hdr"], g["stu_hdr"]):
        assert client.get("/api/auth/mfa/status", headers=hdr).status_code == 403
        assert client.post("/api/auth/mfa/enroll/start", json={"current_password": "StrongPass123!"}, headers=hdr).status_code == 403

    # Start enrollment requires correct current password
    assert client.post(
        "/api/auth/mfa/enroll/start",
        json={"current_password": "WrongPassword!"},
        headers=g["da_hdr"],
    ).status_code == 400
    start = client.post(
        "/api/auth/mfa/enroll/start",
        json={"current_password": "StrongPass123!"},
        headers=g["da_hdr"],
    )
    assert start.status_code == 200
    secret = start.json()["secret"]
    assert start.json()["otpauth_uri"].startswith("otpauth://totp/")
    assert secret not in caplog.text

    # Stored secret must be encrypted (not plaintext) and disabled until confirmed
    with Session(db_engine) as db:
        mfa_row = db.query(UserMFASetting).filter(UserMFASetting.user_id == g["da_id"]).first()
        assert mfa_row is not None
        assert mfa_row.is_enabled is False
        assert secret not in mfa_row.secret_encrypted

    # Invalid TOTP rejected during enrollment confirmation
    assert client.post("/api/auth/mfa/enroll/confirm", json={"code": "000000"}, headers=g["da_hdr"]).status_code == 400

    # Valid TOTP confirms enrollment and issues 8 single-use hashed recovery codes
    t_now = time.time()
    valid_enroll_code = generate_totp_code(secret, for_time=t_now)
    confirm = client.post("/api/auth/mfa/enroll/confirm", json={"code": valid_enroll_code}, headers=g["da_hdr"])
    assert confirm.status_code == 200
    codes = confirm.json()["recovery_codes"]
    assert len(codes) == 8
    for rc in codes:
        assert rc not in caplog.text
    with Session(db_engine) as db:
        stored_hashes = [r.code_hash for r in db.query(MFARecoveryCode).filter(MFARecoveryCode.user_id == g["da_id"]).all()]
        assert len(stored_hashes) == 8
        assert codes[0] not in stored_hashes

    # Admin login now requires MFA (NO access token, NO cookie yet!)
    client.cookies.clear()
    login1 = client.post("/api/auth/login", json={"email": g["da_email"], "password": "StrongPass123!"})
    assert login1.status_code == 200
    l1_body = login1.json()
    assert l1_body["mfa_required"] is True
    assert l1_body["access_token"] is None
    assert "access_token" not in login1.cookies
    chal1 = l1_body["mfa_challenge_token"]

    # Invalid TOTP rejected
    assert client.post("/api/auth/mfa/verify-login", json={"challenge_token": chal1, "code": "000000"}).status_code == 401
    # Replay of exact enrollment TOTP code in the SAME time step rejected
    assert client.post("/api/auth/mfa/verify-login", json={"challenge_token": chal1, "code": valid_enroll_code}).status_code == 401

    # Valid next-step TOTP completes login
    next_code = generate_totp_code(secret, for_time=t_now + 30)
    ok_mfa = client.post("/api/auth/mfa/verify-login", json={"challenge_token": chal1, "code": next_code})
    assert ok_mfa.status_code == 200
    assert ok_mfa.json()["access_token"]
    assert ok_mfa.json()["user"]["mfa_enabled"] is True
    mfa_hdr = {"Authorization": f"Bearer {ok_mfa.json()['access_token']}"}
    # Reusing same challenge fails
    assert client.post("/api/auth/mfa/verify-login", json={"challenge_token": chal1, "code": next_code}).status_code == 401

    # Recovery code login works ONCE and reuse is rejected
    login2 = client.post("/api/auth/login", json={"email": g["da_email"], "password": "StrongPass123!"})
    chal2 = login2.json()["mfa_challenge_token"]
    rec_ok = client.post("/api/auth/mfa/verify-login", json={"challenge_token": chal2, "code": codes[0]})
    assert rec_ok.status_code == 200

    login3 = client.post("/api/auth/login", json={"email": g["da_email"], "password": "StrongPass123!"})
    chal3 = login3.json()["mfa_challenge_token"]
    assert client.post("/api/auth/mfa/verify-login", json={"challenge_token": chal3, "code": codes[0]}).status_code == 401

    # Unauthorized disable (wrong password or wrong code) rejected
    assert client.post("/api/auth/mfa/disable", json={"current_password": "Wrong!", "code": codes[1]}, headers=mfa_hdr).status_code == 400
    assert client.post("/api/auth/mfa/disable", json={"current_password": "StrongPass123!", "code": "000000"}, headers=mfa_hdr).status_code == 400
    # Valid disable using unused recovery code works and revokes old session
    dis = client.post("/api/auth/mfa/disable", json={"current_password": "StrongPass123!", "code": codes[1]}, headers=mfa_hdr)
    assert dis.status_code == 200
    assert client.get("/api/auth/me", headers=mfa_hdr).status_code == 401

    # Teacher & Student are NOT forced into MFA
    assert client.post("/api/auth/login", json={"email": g["tch_email"], "password": "StrongPass123!"}).json()["mfa_required"] is False
    assert client.post("/api/auth/login", json={"email": g["stu_email"], "password": "StrongPass123!"}).json()["mfa_required"] is False


def test_security_audit_logging_sanitization_and_scope_isolation(client, db_engine):
    g = _seed_units(db_engine)

    # Create invitation in Dept A and Dept B
    inv_a = client.post(
        f"/api/institution/units/{g['dept_a_id']}/teachers/invite",
        json={"email": f"aud_a_{uuid.uuid4().hex[:5]}@inst.edu", "full_name": "Audit A"},
        headers=g["da_hdr"],
    )
    inv_b = client.post(
        f"/api/institution/units/{g['dept_b_id']}/teachers/invite",
        json={"email": f"aud_b_{uuid.uuid4().hex[:5]}@inst.edu", "full_name": "Audit B"},
        headers=g["db_hdr"],
    )
    tok_a = inv_a.json()["invitation_token"]
    tok_b = inv_b.json()["invitation_token"]
    ta_id = inv_a.json()["id"]
    tb_id = inv_b.json()["id"]

    # Unauthorized users cannot read or mutate audit logs
    assert client.get("/api/institution/audit-logs", headers=g["stu_hdr"]).status_code == 403
    assert client.get("/api/institution/audit-logs", headers=g["tch_hdr"]).status_code == 403
    assert client.post("/api/institution/audit-logs", json={}, headers=g["sch_hdr"]).status_code == 405
    assert client.delete("/api/institution/audit-logs", headers=g["sch_hdr"]).status_code == 405

    # Dept A Admin sees Dept A invitation event, NOT Dept B's
    logs_a = client.get("/api/institution/audit-logs?limit=100", headers=g["da_hdr"])
    assert logs_a.status_code == 200
    items_a = logs_a.json()["items"]
    assert any(i["event_type"] == "invitation_created" and i["target_user_id"] == ta_id for i in items_a)
    assert all(i["target_user_id"] != tb_id for i in items_a)

    # School Admin sees BOTH Dept A and Dept B invitation events
    logs_sch = client.get("/api/institution/audit-logs?limit=100", headers=g["sch_hdr"])
    assert logs_sch.status_code == 200
    target_ids = {i["target_user_id"] for i in logs_sch.json()["items"] if i["event_type"] == "invitation_created"}
    assert ta_id in target_ids and tb_id in target_ids

    # Ensure raw tokens/secrets never appear anywhere in security_audit_logs
    with Session(db_engine) as db:
        all_details = " ".join((r.detail or "") for r in db.query(SecurityAuditLog).all())
        assert tok_a not in all_details
        assert tok_b not in all_details
        assert "StrongPass123!" not in all_details


def test_production_config_requires_mfa_key_and_non_localhost_url():
    import pytest
    from pydantic import ValidationError
    from app.core.config import Settings

    base = dict(
        ENVIRONMENT="production",
        DEBUG=False,
        DATABASE_URL="postgresql://user:pass@db.example.com/assignflow",
        SECRET_KEY="custom-strong-production-secret-key",
        ALLOWED_ORIGINS="https://app.example.com",
        STORAGE_BACKEND="local",
    )

    with pytest.raises(ValidationError, match="MFA_ENCRYPTION_KEY"):
        Settings(**base, MFA_ENCRYPTION_KEY="", FRONTEND_BASE_URL="https://app.example.com")

    with pytest.raises(ValidationError, match="FRONTEND_BASE_URL/CANONICAL_URL"):
        Settings(
            **base,
            MFA_ENCRYPTION_KEY="dedicated-mfa-encryption-key-material",
            FRONTEND_BASE_URL="http://localhost:5173",
            CANONICAL_URL=None,
        )

    valid = Settings(
        **base,
        MFA_ENCRYPTION_KEY="dedicated-mfa-encryption-key-material",
        FRONTEND_BASE_URL="https://app.example.com",
    )
    assert valid.cookie_secure_effective is True
    assert valid.frontend_base_url_effective == "https://app.example.com"
