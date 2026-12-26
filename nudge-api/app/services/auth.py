"""Signing up and signing in.

Signing up doesn't create an account. It saves a pending sign-up and emails a 6-digit
code; the account is created when the code comes back (verify_email). Verifying and
resending also need the password from the sign-up, so a code only ever opens the
account its own sign-up asked for.
"""

import logging
import math
import re
import secrets
from dataclasses import replace
from datetime import UTC, datetime, timedelta

from app.domain import PendingSignup, Role, User
from app.errors import ApiError, bad_request
from app.integrations.auth import AuthProvider, scrypt_hash, scrypt_matches
from app.integrations.email import Email, EmailError, EmailSender
from app.repositories.base import Repository
from app.schemas.auth import CodeSentResponse, LoginResponse
from app.schemas.common import UserOut
from app.services.common import new_id

logger = logging.getLogger(__name__)

EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
# No dots or plus signs, so jrivera+2@andrew.cmu.edu can't be a second account for the same inbox.
ANDREW_EMAIL = re.compile(r"^[a-z0-9_-]+@andrew\.cmu\.edu$")
MIN_PASSWORD = 8
CODE_LIFETIME = timedelta(minutes=10)
MAX_CODE_ATTEMPTS = 5
RESEND_WAIT = timedelta(minutes=1)
DEFAULT_NOTIFICATIONS = {
    "student": {"deadlineReminders": True, "studyNudges": True},
    "teacher": {"flaggedAnswers": True, "weeklyDigest": True},
}


def user_out(user: User) -> UserOut:
    return UserOut(id=user.id, name=user.name, email=user.email, role=user.role)


def code_email(to: str, code: str) -> Email:
    minutes = int(CODE_LIFETIME.total_seconds() // 60)
    ignore = "If you didn't sign up for Nudge, you can ignore this email."
    return Email(
        to=to,
        subject=f"{code} is your Nudge code",
        text=f"Your Nudge code is {code}\n\nEnter it in the app within {minutes} minutes. {ignore}\n",
        html=(
            f"<p>Your Nudge code is</p><p style=\"font-size:32px;font-weight:bold;letter-spacing:6px\">{code}</p>"
            f"<p>Enter it in the app within {minutes} minutes. {ignore}</p>"
        ),
    )


def _email_taken() -> ApiError:
    return ApiError(409, "email_taken", "An account with that email already exists. Try signing in.")


def _too_many_attempts() -> ApiError:
    return ApiError(429, "too_many_attempts", "Too many wrong codes. Tap Resend to get a new one.")


class AuthService:
    def __init__(self, repo: Repository, provider: AuthProvider, email: EmailSender):
        self.repo = repo
        self.provider = provider
        self.email = email

    def login(self, email: str, password: str) -> LoginResponse:
        user = self.repo.get_user_by_email(email)
        if not user and self._pending(email, password):
            raise ApiError(403, "email_not_verified", "Enter the code we emailed you to finish signing up.")
        password_hash = self.repo.get_password_hash(user.id) if user else None
        if not user or not self.provider.verify_password(password, password_hash):
            raise ApiError(401, "invalid_login", "That email and password don't match.")
        return self._signed_in(user)

    def signup(self, name: str, email: str, password: str, role: Role) -> CodeSentResponse:
        name, email = name.strip(), email.strip().lower()
        if not name:
            raise bad_request("missing_name", "Enter your name.")
        if len(name) > 100:
            raise bad_request("name_too_long", "Names can be up to 100 characters.")
        if not EMAIL.match(email):
            raise bad_request("invalid_email", "Enter a valid email address.")
        if role == "student" and not ANDREW_EMAIL.match(email):
            raise bad_request(
                "andrew_email_required", "Students sign up with their Andrew email, like you@andrew.cmu.edu."
            )
        if len(password) < MIN_PASSWORD:
            raise bad_request("weak_password", f"Passwords need at least {MIN_PASSWORD} characters.")
        if self.repo.get_user_by_email(email):
            raise _email_taken()

        # Going back to fix a name or role right after signing up keeps the code that was just sent.
        pending = self._pending(email, password)
        if pending and self._resend_wait(pending) > 0:
            self.repo.update_pending_signup(email, name, role)
            return CodeSentResponse(email=email, resend_in_seconds=self._resend_wait(pending))
        return self._send_code(
            PendingSignup(
                email=email,
                name=name,
                role=role,
                password_hash=self.provider.hash_password(password),
                code_hash="",
                sent_at=datetime.now(UTC),
            )
        )

    def resend_code(self, email: str, password: str) -> CodeSentResponse:
        return self._send_code(self._require_pending(email, password))

    def verify_email(self, email: str, password: str, code: str) -> LoginResponse:
        email = self._require_pending(email, password).email
        # Counted before checking, so guesses sent at the same time can't get past the limit.
        pending = self.repo.claim_code_attempt(email, MAX_CODE_ATTEMPTS)
        if not pending:
            raise _too_many_attempts()
        if datetime.now(UTC) >= pending.sent_at + CODE_LIFETIME:
            raise bad_request("code_expired", "That code has expired. Tap Resend to get a new one.")
        if not scrypt_matches(code.strip(), pending.code_hash):
            left = MAX_CODE_ATTEMPTS - pending.attempts
            if left <= 0:
                raise _too_many_attempts()
            tries = "1 try" if left == 1 else f"{left} tries"
            raise bad_request("wrong_code", f"That code isn't right. You have {tries} left.")
        # Only one request gets to use the code. It must still be the sign-up that was just checked.
        if not self.repo.delete_pending_signup(email, pending.code_hash):
            raise bad_request("code_expired", "That code has already been used. Try signing in.")
        if self.repo.get_user_by_email(email):
            raise _email_taken()
        user = self.repo.create_user(
            User(
                id=new_id(),
                name=pending.name,
                email=email,
                role=pending.role,
                notifications=dict(DEFAULT_NOTIFICATIONS[pending.role]),
            ),
            pending.password_hash,
        )
        return self._signed_in(user)

    def user_for_token(self, token: str | None) -> User:
        user_id = self.provider.user_id_from_token(token) if token else None
        user = self.repo.get_user(user_id) if user_id else None
        if not user:
            raise ApiError(401, "unauthorized", "Please sign in again.")
        return user

    # ---- helpers ----

    def _signed_in(self, user: User) -> LoginResponse:
        return LoginResponse(token=self.provider.issue_token(user), user=user_out(user))

    def _pending(self, email: str, password: str) -> PendingSignup | None:
        pending = self.repo.get_pending_signup(email.strip().lower())
        return pending if pending and self.provider.verify_password(password, pending.password_hash) else None

    def _require_pending(self, email: str, password: str) -> PendingSignup:
        pending = self._pending(email, password)
        if not pending:
            raise bad_request("signup_not_found", "We couldn't find that sign-up. Go back and sign up again.")
        return pending

    def _resend_wait(self, pending: PendingSignup) -> int:
        """Seconds until another code may be sent."""
        return max(0, math.ceil((pending.sent_at + RESEND_WAIT - datetime.now(UTC)).total_seconds()))

    def _send_code(self, pending: PendingSignup) -> CodeSentResponse:
        """Replace the email's pending sign-up with this one and a new code, at most once a minute."""
        code = f"{secrets.randbelow(1_000_000):06d}"
        now = datetime.now(UTC)
        pending = replace(pending, code_hash=scrypt_hash(code), sent_at=now, attempts=0)
        if not self.repo.save_pending_signup(pending, last_sent_before=now - RESEND_WAIT):
            current = self.repo.get_pending_signup(pending.email)
            wait = max(1, self._resend_wait(current)) if current else 1
            raise ApiError(429, "code_just_sent", f"We just sent a code to that email. Try again in {wait}s.")
        try:
            self.email.send(code_email(pending.email, code))
        except EmailError as error:
            logger.error("Couldn't send a sign-up code: %s", error)
            # Let them try again right away.
            self.repo.set_code_sent_at(pending.email, now - RESEND_WAIT)
            raise ApiError(503, "email_failed", "We couldn't send your code. Try again in a moment.")
        return CodeSentResponse(email=pending.email, resend_in_seconds=self._resend_wait(pending))
