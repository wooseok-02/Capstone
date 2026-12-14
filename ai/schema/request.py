from pydantic import AnyHttpUrl, BaseModel, ConfigDict, PositiveInt
from uuid import UUID

class EmbeddingRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    document_version_id: str
    file_name: str
    mime_type: str
    download_url: AnyHttpUrl
    expires_in: PositiveInt



class UploadRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    user_id: int
    document_version_id: UUID
    file_url: AnyHttpUrl