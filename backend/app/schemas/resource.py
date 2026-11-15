from datetime import datetime
from typing import Optional
from pydantic import BaseModel, ConfigDict, Field


class ClassResourceBase(BaseModel):
    """Base schema for course materials in the Resources Hub."""
    title: str = Field(..., min_length=1, max_length=200, description="Title or name of resource")
    description: Optional[str] = Field(None, description="Optional description or instructions")
    category: str = Field(
        default="General",
        max_length=50,
        description="Category: General, Syllabus, Lab Manual, Lecture Notes, Reference"
    )
    subject_id: Optional[int] = Field(None, description="Optional subject classification")
    external_url: Optional[str] = Field(None, max_length=500, description="Optional external web or drive link")


class ClassResourceCreate(ClassResourceBase):
    """Payload to create a resource item."""
    pass


class ClassResourceUpdate(BaseModel):
    """Payload to update an existing resource item."""
    title: Optional[str] = Field(None, min_length=1, max_length=200)
    description: Optional[str] = None
    category: Optional[str] = Field(None, max_length=50)
    subject_id: Optional[int] = None
    external_url: Optional[str] = Field(None, max_length=500)


class ClassResourceResponse(ClassResourceBase):
    """Representation of course material returned to users."""
    id: int
    class_id: int
    file_name: Optional[str] = None
    file_size: Optional[int] = None
    uploaded_by_id: Optional[int] = None
    uploader_name: Optional[str] = None
    created_at: datetime
    updated_at: datetime
    download_url: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)

