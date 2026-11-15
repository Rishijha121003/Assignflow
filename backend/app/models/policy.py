from sqlalchemy import (
    Column,
    Integer,
    Boolean,
    Numeric,
    String,
    DateTime,
    ForeignKey,
    CheckConstraint,
    func,
)
from sqlalchemy.orm import relationship
from app.db.session import Base


class ClassPolicy(Base):
    """
    SQLAlchemy model representing class-level default academic policies.
    Stored in PostgreSQL under the 'assignflow' schema.
    """
    __tablename__ = "class_policies"
    __table_args__ = (
        CheckConstraint("late_penalty_percent >= 0.00 AND late_penalty_percent <= 100.00", name="chk_cp_late_penalty"),
        CheckConstraint("grace_period_minutes >= 0", name="chk_cp_grace_period"),
        CheckConstraint("leaderboard_top_n > 0 AND leaderboard_top_n <= 100", name="chk_cp_top_n"),
        {"schema": "assignflow"},
    )

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    class_id = Column(
        Integer,
        ForeignKey("assignflow.classes.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
        index=True,
    )

    require_physical_sign = Column(Boolean, nullable=False, default=False)
    block_grading_until_verified = Column(Boolean, nullable=False, default=False)
    allow_late = Column(Boolean, nullable=False, default=True)
    grace_period_minutes = Column(Integer, nullable=False, default=0)
    late_penalty_percent = Column(Numeric(5, 2), nullable=False, default=0.00)
    resubmission_policy = Column(String(50), nullable=False, default="approval_only")
    show_public_leaderboard = Column(Boolean, nullable=False, default=False)
    leaderboard_top_n = Column(Integer, nullable=False, default=10)

    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    # Relationships
    classroom = relationship("Class", back_populates="policy")

    def __repr__(self) -> str:
        return f"<ClassPolicy(id={self.id}, class_id={self.class_id}, require_physical_sign={self.require_physical_sign})>"

