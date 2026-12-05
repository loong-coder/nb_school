from app.storage import Storage, build_object_key, validate_upload


class FakeStorage(Storage):
    def __init__(self, base_url: str = "http://minio.test/nb-school"):
        self.base_url = base_url.rstrip("/")
        self.ensured = False
        self.last_key: str | None = None
        self.keys: list[str] = []
        self.bytes_calls: list[tuple[str, str]] = []

    def ensure_bucket(self) -> None:
        self.ensured = True

    def store(self, file_storage) -> str:
        validate_upload(file_storage)
        key = build_object_key(file_storage.filename)
        self.last_key = key
        self.keys.append(key)
        return f"{self.base_url}/{key}"

    def store_bytes(self, data: bytes, key: str, content_type: str) -> str:
        self.bytes_calls.append((key, content_type))
        self.last_key = key
        self.keys.append(key)
        return f"{self.base_url}/{key}"
