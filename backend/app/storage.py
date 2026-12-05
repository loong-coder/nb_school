import json
import os
import uuid
from abc import ABC, abstractmethod
from datetime import datetime
from io import BytesIO

from flask import current_app
from minio import Minio

from app.responses import BusinessError

ALLOWED_EXTENSIONS = {"jpg", "jpeg", "png", "gif", "webp", "mp4"}


def sanitize_filename(filename: str | None) -> str:
    name = os.path.basename((filename or "").replace("\\", "/")).strip()
    return name[:100]


def validate_upload(file_storage) -> None:
    safe_name = sanitize_filename(file_storage.filename)
    if not safe_name:
        raise BusinessError(400, "Failed to store empty file.")
    if "." not in safe_name:
        raise BusinessError(400, "不支持的文件类型")
    extension = safe_name.rsplit(".", 1)[1].lower()
    if extension not in ALLOWED_EXTENSIONS:
        raise BusinessError(400, "不支持的文件类型")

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


class Storage(ABC):
    @abstractmethod
    def ensure_bucket(self) -> None:
        raise NotImplementedError

    @abstractmethod
    def store(self, file_storage) -> str:
        raise NotImplementedError

    @abstractmethod
    def store_bytes(self, data: bytes, key: str, content_type: str) -> str:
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
        self.public_url = public_url.rstrip("/")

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

    def _url(self, key: str) -> str:
        return f"{self.public_url}/{self.bucket}/{key}"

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
        return self._url(key)

    def store_bytes(self, data: bytes, key: str, content_type: str) -> str:
        self.client.put_object(
            self.bucket,
            key,
            BytesIO(data),
            length=len(data),
            content_type=content_type,
        )
        return self._url(key)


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
