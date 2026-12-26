from typing import Literal

from app.schemas.common import CamelModel, UserOut


class LoginRequest(CamelModel):
    email: str
    password: str


class LoginResponse(CamelModel):
    token: str
    user: UserOut


class CodeSentResponse(CamelModel):
    email: str
    resend_in_seconds: int


class ResendCodeRequest(CamelModel):
    email: str
    password: str


class VerifyEmailRequest(CamelModel):
    email: str
    password: str
    code: str


class SignupRequest(CamelModel):
    name: str
    email: str
    password: str
    role: Literal["student", "teacher"]
