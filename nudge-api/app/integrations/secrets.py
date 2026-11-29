"""Encrypts secrets the API stores for users, like Canvas access tokens.

The key comes from NUDGE_CANVAS_SECRET, or NUDGE_JWT_SECRET when that isn't set.
Changing it means every teacher has to connect Canvas again.
"""

import base64
import hashlib

from cryptography.fernet import Fernet, InvalidToken

DEV_SECRET = "nudge-local-development-only"


class SecretBox:
    def __init__(self, secret: str | None):
        key = hashlib.sha256((secret or DEV_SECRET).encode()).digest()
        self._fernet = Fernet(base64.urlsafe_b64encode(key))

    def encrypt(self, value: str) -> str:
        return self._fernet.encrypt(value.encode()).decode()

    def decrypt(self, ciphertext: str, ttl: int | None = None) -> str | None:
        """None when it can't be read (the key changed) or is older than `ttl` seconds."""
        try:
            return self._fernet.decrypt(ciphertext.encode(), ttl=ttl).decode()
        except InvalidToken:
            return None
