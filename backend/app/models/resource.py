from sqlalchemy import (
    Column,
    Integer,
    String,
    Text,
    DateTime,
    ForeignKey,
    Enum,
    func,
)
from sqlalchemy.orm import relationship
from app.db.session import Base


class ClassResource(Base):
    """
    SQLAlchemy model representing shared course materials (lecture notes, lab manuals, syllabus, reference).
    Stored in PostgreSQL under the 'assignflow' schema.
    """
    __tablename__ = "class_resources"
    __table_args__ = {"schema": "assignflow"}

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    class_id = Column(
        Integer,
        ForeignKey("assignflow.classes.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    subject_id = Column(
        Integer,
        ForeignKey("assignflow.subjects.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )

    title = Column(String(200), nullable=False)
    description = Column(Text, nullable=True)
    category = Column(String(50), nullable=False, default="General")  # General, Syllabus, Lab Manual, Lecture Notes, Reference
    file_path = Column(String(500), nullable=True)
    file_name = Column(String(255), nullable=True)
    file_size = Column(Integer, nullable=True)
    storage_backend = Column(Enum("local", "s3", name="storage_backend_enum"), nullable=True, default="local")
    external_url = Column(String(500), nullable=True)

    uploaded_by_id = Column(
        Integer,
        ForeignKey("assignflow.users.id", ondelete="SET NULL"),
        nullable=True,
    )

    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    # Relationships
    classroom = relationship("Class", back_populates="resources")
    subject = relationship("Subject")
    uploader = relationship("User", foreign_keys=[uploaded_by_id])

    def __repr__(self) -> str:
        return f"<ClassResource(id={self.id}, title='{self.title}', category='{self.category}')>"

