import json
import os
import uuid
from abc import ABC, abstractmethod
from dataclasses import dataclass
from datetime import datetime
from io import BytesIO
from urllib.parse import urlparse

from flask import current_app
from minio import Minio
from minio.datatypes import Part as MinioPart

from app.responses import BusinessError

ALLOWED_EXTENSIONS = {"jpg", "jpeg", "png", "gif", "webp", "mp4"}


@dataclass(frozen=True)
class UploadedPart:
    part_number: int
    etag: str
    size: int


def sanitize_filename(filename: str | None) -> str:
    name = os.path.basename((filename or "").replace("\\", "/")).strip()
    return name[:100]


def validate_file_name(filename: str | None) -> str:
    if not isinstance(filename, str):
        raise BusinessError(400, "Failed to store empty file.")
    safe_name = sanitize_filename(filename)
    if not safe_name:
        raise BusinessError(400, "Failed to store empty file.")
    if "." not in safe_name:
        raise BusinessError(400, "不支持的文件类型")
    extension = safe_name.rsplit(".", 1)[1].lower()
    if extension not in ALLOWED_EXTENSIONS:
        raise BusinessError(400, "不支持的文件类型")
    return safe_name


def validate_upload(file_storage) -> None:
    validate_file_name(file_storage.filename)

    stream = file_storage.stream
    stream.seek(0, os.SEEK_END)
    size = stream.tell()
    stream.seek(0)
    if size == 0:
        raise BusinessError(400, "Failed to store empty file.")


def build_object_key(filename: str | None) -> str:
    safe_name = sanitize_filename(filename)
    date_path = datetime.now().strftime("%Y/%m/%d")
    return f"{date_path}/{uuid.uuid4().hex}{safe_name}"


def _extract_object_key(value: str, bucket: str) -> str | None:
    path = urlparse(value).path
    marker = f"/{bucket}/"
    index = path.find(marker)
    if index < 0:
        return None
    return path[index + len(marker):] or None


class Storage(ABC):
    bucket: str

    @abstractmethod
    def ensure_bucket(self) -> None:
        raise NotImplementedError

    @abstractmethod
    def public_url(self, key: str) -> str:
        raise NotImplementedError

    def object_key(self, value: str | None) -> str | None:
        if not value or not value.startswith(("http://", "https://")):
            return value
        key = _extract_object_key(value, self.bucket)
        return key if key is not None else value

    def asset_url(self, value: str | None) -> str | None:
        if not value:
            return value
        if not value.startswith(("http://", "https://")):
            return self.public_url(value)
        key = _extract_object_key(value, self.bucket)
        return self.public_url(key) if key is not None else value

    @abstractmethod
    def store(self, file_storage) -> str:
        raise NotImplementedError

    @abstractmethod
    def store_bytes(self, data: bytes, key: str, content_type: str) -> str:
        raise NotImplementedError

    @abstractmethod
    def create_multipart(self, key: str, content_type: str) -> str:
        raise NotImplementedError

    @abstractmethod
    def upload_part(
        self, key: str, upload_id: str, part_number: int, data: bytes
    ) -> str:
        raise NotImplementedError

    @abstractmethod
    def list_parts(self, key: str, upload_id: str) -> list[UploadedPart]:
        raise NotImplementedError

    @abstractmethod
    def complete_multipart(
        self, key: str, upload_id: str, parts: list[UploadedPart]
    ) -> str:
        raise NotImplementedError


class MinioStorage(Storage):
    def __init__(
        self,
        endpoint: str,
        access_key: str,
        secret_key: str,
        bucket: str,
        secure: bool,
        public_url: str,
    ):
        self.client = Minio(endpoint, access_key=access_key, secret_key=secret_key, secure=secure)
        self.bucket = bucket
        self.public_url_base = public_url.rstrip("/")

    def ensure_bucket(self) -> None:
        if not self.client.bucket_exists(self.bucket):
            self.client.make_bucket(self.bucket)
        policy = {
            "Version": "2012-10-17",
            "Statement": [
                {
                    "Effect": "Allow",
                    "Principal": {"AWS": ["*"]},
                    "Action": ["s3:GetObject"],
                    "Resource": [f"arn:aws:s3:::{self.bucket}/*"],
                }
            ],
        }
        self.client.set_bucket_policy(self.bucket, json.dumps(policy))

    def public_url(self, key: str) -> str:
        return f"{self.public_url_base}/{self.bucket}/{key}"

    def store(self, file_storage) -> str:
        validate_upload(file_storage)
        key = build_object_key(file_storage.filename)

        stream = file_storage.stream
        stream.seek(0, os.SEEK_END)
        size = stream.tell()
        stream.seek(0)

        self.client.put_object(
            self.bucket,
            key,
            stream,
            length=size,
            content_type=file_storage.mimetype or "application/octet-stream",
        )
        return key

    def store_bytes(self, data: bytes, key: str, content_type: str) -> str:
        self.client.put_object(
            self.bucket,
            key,
            BytesIO(data),
            length=len(data),
            content_type=content_type,
        )
        return key

    def create_multipart(self, key: str, content_type: str) -> str:
        return self.client._create_multipart_upload(
            self.bucket, key, {"Content-Type": content_type}
        )

    def upload_part(
        self, key: str, upload_id: str, part_number: int, data: bytes
    ) -> str:
        return self.client._upload_part(
            self.bucket, key, data, None, upload_id, part_number
        )

    def list_parts(self, key: str, upload_id: str) -> list[UploadedPart]:
        result = self.client._list_parts(
            self.bucket, key, upload_id, max_parts=10000
        )
        return [
            UploadedPart(part.part_number, part.etag, part.size or 0)
            for part in result.parts
        ]

    def complete_multipart(
        self, key: str, upload_id: str, parts: list[UploadedPart]
    ) -> str:
        self.client._complete_multipart_upload(
            self.bucket,
            key,
            upload_id,
            [MinioPart(part.part_number, part.etag) for part in parts],
        )
        return key


def init_storage(app) -> None:
    override = app.config.get("STORAGE_OVERRIDE")
    if override is not None:
        app.extensions["storage"] = override
        return
    app.extensions["storage"] = MinioStorage(
        endpoint=app.config["MINIO_ENDPOINT"],
        access_key=app.config["MINIO_ACCESS_KEY"],
        secret_key=app.config["MINIO_SECRET_KEY"],
        bucket=app.config["MINIO_BUCKET"],
        secure=app.config["MINIO_SECURE"],
        public_url=app.config["MINIO_PUBLIC_URL"],
    )


def get_storage() -> Storage:
    return current_app.extensions["storage"]
