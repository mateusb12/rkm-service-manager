"""Miniaturas de imagens: geradas sob demanda e guardadas no próprio storage."""

from __future__ import annotations

from io import BytesIO

from PIL import Image, ImageOps

from .storage import ObjectStorage

THUMBNAIL_SIZE = (320, 320)


class ThumbnailUnavailableError(Exception):
    """O original não pôde ser lido ou não é uma imagem que o Pillow abre (ex.: HEIC)."""


def thumbnail_key(key: str) -> str:
    return f"thumbs/{key}.webp"


def build_thumbnail(source) -> bytes:
    with Image.open(source) as image:
        image = ImageOps.exif_transpose(image)
        image.thumbnail(THUMBNAIL_SIZE)
        if image.mode not in ("RGB", "RGBA"):
            image = image.convert("RGBA")
        output = BytesIO()
        image.save(output, "WEBP", quality=75)
        return output.getvalue()


def get_or_create_thumbnail(storage: ObjectStorage, key: str) -> bytes:
    """Retorna a miniatura guardada; na falta, gera a partir do original e guarda."""
    thumb_key = thumbnail_key(key)
    try:
        return storage.get(thumb_key).read()
    except Exception:
        pass
    # ponytail: gerada sob demanda no 1º acesso (cobre arquivos antigos sem backfill); mover para o upload se o 1º acesso pesar
    try:
        data = build_thumbnail(BytesIO(storage.get(key).read()))
    except Exception as error:
        raise ThumbnailUnavailableError(key) from error
    try:
        storage.put(thumb_key, BytesIO(data), content_type="image/webp", size=len(data), metadata={})
    except Exception:
        pass  # sem cache dessa vez; a próxima chamada tenta guardar de novo
    return data


def delete_thumbnail(storage: ObjectStorage, key: str) -> None:
    try:
        storage.delete(thumbnail_key(key))
    except Exception:
        pass
