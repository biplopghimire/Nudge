from fastapi import APIRouter, Depends

from app.deps import get_auth_service
from app.schemas.auth import (
    CodeSentResponse,
    LoginRequest,
    LoginResponse,
    ResendCodeRequest,
    SignupRequest,
    VerifyEmailRequest,
)
from app.services.auth import AuthService

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/login", response_model=LoginResponse)
def login(body: LoginRequest, auth: AuthService = Depends(get_auth_service)):
    """Sign in as a student or teacher. `user.role` says which endpoints to use."""
    return auth.login(body.email, body.password)


@router.post("/signup", response_model=CodeSentResponse, status_code=202)
def signup(body: SignupRequest, auth: AuthService = Depends(get_auth_service)):
    """Start a student or teacher sign-up by emailing a 6-digit code. Students need an @andrew.cmu.edu address."""
    return auth.signup(body.name, body.email, body.password, body.role)


@router.post("/verify", response_model=LoginResponse, status_code=201)
def verify_email(body: VerifyEmailRequest, auth: AuthService = Depends(get_auth_service)):
    """Finish a sign-up with the emailed code: creates the account and signs in."""
    return auth.verify_email(body.email, body.password, body.code)


@router.post("/resend", response_model=CodeSentResponse, status_code=202)
def resend_code(body: ResendCodeRequest, auth: AuthService = Depends(get_auth_service)):
    """Email a new code, at most once a minute. The old one stops working."""
    return auth.resend_code(body.email, body.password)
