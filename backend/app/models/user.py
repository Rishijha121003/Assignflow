from sqlalchemy import Boolean, CheckConstraint, Column, DateTime, Integer, String, func
from app.db.session import Base


class User(Base):
    """
    SQLAlchemy model representing a registered AssignFlow user (Admin, Teacher, or Student).
    Stored in PostgreSQL under the 'assignflow' schema.
    """
    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint(
            "account_status IN ('invited', 'pending_activation', 'active', 'suspended')",
            name="chk_users_account_status",
        ),
        {"schema": "assignflow"},
    )

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    email = Column(String(255), unique=True, index=True, nullable=False)
    full_name = Column(String(150), nullable=False)
    hashed_password = Column(String(255), nullable=False)
    role = Column(String(50), nullable=False, default="student")  # 'admin', 'teacher', or 'student'
    is_active = Column(Boolean, default=True, nullable=False)
    account_status = Column(
        String(30),
        nullable=False,
        default="active",
        server_default="active",
    )
    token_version = Column(Integer, nullable=False, default=0, server_default="0")
    password_changed_at = Column(DateTime(timezone=True), nullable=True)

    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    def __repr__(self) -> str:
        return f"<User(id={self.id}, email='{self.email}', role='{self.role}', status='{self.account_status}')>"
