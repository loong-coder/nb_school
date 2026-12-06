import hashlib

from app.storage import (
    Storage,
    UploadedPart,
    build_object_key,
    validate_upload,
)


class FakeStorage(Storage):
    bucket = "nb-school"

    def __init__(self, base_url: str = "http://minio.test"):
        self.base_url = base_url.rstrip("/")
        self.ensured = False
        self.last_key: str | None = None
        self.keys: list[str] = []
        self.bytes_calls: list[tuple[str, str]] = []
        self.multipart_uploads: dict[str, dict] = {}
        self.stored_bytes: dict[str, bytes] = {}
        self._upload_seq = 0

    def ensure_bucket(self) -> None:
        self.ensured = True

    def public_url(self, key: str) -> str:
        return f"{self.base_url}/{self.bucket}/{key}"

    def store(self, file_storage) -> str:
        validate_upload(file_storage)
        key = build_object_key(file_storage.filename)
        self.last_key = key
        self.keys.append(key)
        return key

    def store_bytes(self, data: bytes, key: str, content_type: str) -> str:
        self.bytes_calls.append((key, content_type))
        self.last_key = key
        self.keys.append(key)
        return key

    def create_multipart(self, key: str, content_type: str) -> str:
        self._upload_seq += 1
        upload_id = f"upload-{self._upload_seq}"
        self.multipart_uploads[upload_id] = {
            "key": key,
            "content_type": content_type,
            "parts": {},
        }
        return upload_id

    def upload_part(
        self, key: str, upload_id: str, part_number: int, data: bytes
    ) -> str:
        etag = hashlib.md5(data).hexdigest()
        self.multipart_uploads[upload_id]["parts"][part_number] = (data, etag)
        return etag

    def list_parts(self, key: str, upload_id: str) -> list[UploadedPart]:
        parts = self.multipart_uploads[upload_id]["parts"]
        return [
            UploadedPart(number, etag, len(data))
            for number, (data, etag) in sorted(parts.items())
        ]

    def complete_multipart(
        self, key: str, upload_id: str, parts: list[UploadedPart]
    ) -> str:
        upload = self.multipart_uploads[upload_id]
        data = b"".join(
            upload["parts"][part.part_number][0] for part in parts
        )
        del self.multipart_uploads[upload_id]
        self.last_key = key
        self.keys.append(key)
        self.stored_bytes[key] = data
        return key
