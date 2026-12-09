"""Device identifier handling: a device may be addressed by an integer id or a UUID."""
import uuid
from typing import Union

# Canonical device id: str(int) for numeric ids ("12"), lowercase hyphenated UUID otherwise.
DeviceId = str


def normalize_device_id(value: Union[int, str, uuid.UUID]) -> DeviceId:
    """Return the canonical string form of a device id, or raise ValueError.

    Accepts ints ("12", 12, "0012" -> "12") and UUIDs in any standard form
    (with/without hyphens, braces, upper case). The result is safe to use as a
    dict key and as a storage folder name (no path separators possible).
    """
    if isinstance(value, bool):
        raise ValueError("Invalid device id")
    if isinstance(value, int):
        if value < 0:
            raise ValueError("Invalid device id")
        return str(value)
    if isinstance(value, uuid.UUID):
        return str(value)

    text = str(value).strip()
    if text.isdigit():
        return str(int(text))
    try:
        return str(uuid.UUID(text))
    except (ValueError, AttributeError, TypeError):
        raise ValueError(f"Invalid device id '{value}': must be an integer or a UUID")
