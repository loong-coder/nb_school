import base64
import random
import uuid
from io import BytesIO

from flask import current_app
from PIL import Image, ImageDraw, ImageFont

CHARS = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ"


def _load_font(size: int = 28):
    candidates = [
        "/System/Library/Fonts/Supplemental/Arial.ttf",
        "/System/Library/Fonts/Helvetica.ttc",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "/usr/share/fonts/dejavu/DejaVuSans.ttf",
    ]
    for path in candidates:
        try:
            return ImageFont.truetype(path, size)
        except OSError:
            continue
    try:
        return ImageFont.load_default(size=size)
    except TypeError:
        return ImageFont.load_default()


def _render(code: str) -> Image.Image:
    image = Image.new("RGB", (120, 40), "white")
    draw = ImageDraw.Draw(image)
    font = _load_font()
    for index, char in enumerate(code):
        color = (
            random.randint(0, 150),
            random.randint(0, 150),
            random.randint(0, 150),
        )
        draw.text(
            (6 + index * 22, random.randint(1, 8)),
            char,
            font=font,
            fill=color,
        )
    for _ in range(4):
        draw.line(
            [
                (random.randint(0, 119), random.randint(0, 39)),
                (random.randint(0, 119), random.randint(0, 39)),
            ],
            fill=(random.randint(120, 220), random.randint(120, 220), random.randint(120, 220)),
            width=1,
        )
    for _ in range(80):
        draw.point(
            (random.randint(0, 119), random.randint(0, 39)),
            fill=(random.randint(120, 220), random.randint(120, 220), random.randint(120, 220)),
        )
    return image


def create_captcha() -> dict:
    code = "".join(random.choice(CHARS) for _ in range(5))
    random_code = uuid.uuid4().hex

    buffer = BytesIO()
    _render(code).save(buffer, format="JPEG", quality=85)
    data_url = "data:image/jpeg;base64," + base64.b64encode(buffer.getvalue()).decode()

    redis_client = current_app.extensions["redis"]
    redis_client.setex(
        f"captcha:{random_code}",
        current_app.config["CAPTCHA_TTL_SECONDS"],
        code,
    )
    return {"captchaImg": data_url, "randomCode": random_code}
