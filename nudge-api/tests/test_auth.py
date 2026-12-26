import json
from datetime import UTC, datetime, timedelta

import httpx
import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.domain import User
from app.integrations.auth import JWTAuthProvider
from app.integrations.email import Email, EmailError, ResendEmailSender
from app.main import create_app
from tests.conftest import PROF_H, emailed_code


def test_login_returns_role(client):
    response = client.post("/auth/login", json={"email": PROF_H, "password": "x"})
    assert response.status_code == 200
    assert response.json()["user"]["role"] == "teacher"


def test_unknown_email_is_rejected(client):
    response = client.post("/auth/login", json={"email": "nobody@cmu.edu", "password": "x"})
    assert response.status_code == 401
    assert response.json()["error"] == "invalid_login"


def test_missing_token_is_401(client):
    response = client.get("/student/me")
    assert response.status_code == 401
    assert set(response.json()) == {"error", "message"}


def test_bad_token_is_401(client):
    response = client.get("/student/me", headers={"Authorization": "Bearer nope"})
    assert response.status_code == 401


def test_student_token_on_teacher_endpoint_is_403(client, sam):
    assert client.get("/teacher/courses", headers=sam).status_code == 403


def test_teacher_token_on_student_endpoint_is_403(client, prof_h):
    assert client.get("/student/courses", headers=prof_h).status_code == 403


def test_validation_errors_use_error_shape(client, sam):
    response = client.post("/student/courses/join", headers=sam, json={})
    assert response.status_code == 422
    assert response.json()["error"] == "invalid_request"


# ---- sign-up and real login (NUDGE_AUTH=jwt) ----

SECRET = "test-secret-that-is-at-least-32-characters"
NEW_STUDENT = {
    "name": "Jordan Rivera",
    "email": "JRivera@andrew.cmu.edu",
    "password": "correct horse",
    "role": "student",
}


@pytest.fixture
def jwt_client() -> TestClient:
    return TestClient(create_app(Settings(_env_file=None, auth="jwt", jwt_secret=SECRET)))


def verify(client, code: str | None = None, **changes):
    body = {"email": NEW_STUDENT["email"], "password": NEW_STUDENT["password"], **changes}
    return client.post("/auth/verify", json={**body, "code": code or emailed_code(client)})


def resend(client, **changes):
    body = {"email": NEW_STUDENT["email"], "password": NEW_STUDENT["password"], **changes}
    return client.post("/auth/resend", json=body)


def wrong_code(client) -> str:
    return "000000" if emailed_code(client) != "000000" else "111111"


def age_code(client, **ago) -> None:
    client.app.state.container.repo.set_code_sent_at("jrivera@andrew.cmu.edu", datetime.now(UTC) - timedelta(**ago))


def error_of(response) -> tuple[int, str]:
    return response.status_code, response.json()["error"]


def test_signup_then_login_with_real_passwords(jwt_client):
    assert jwt_client.post("/auth/signup", json=NEW_STUDENT).status_code == 202
    created = verify(jwt_client)
    assert created.status_code == 201
    token = created.json()["token"]
    assert created.json()["user"]["email"] == "jrivera@andrew.cmu.edu"
    me = jwt_client.get("/student/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    assert me.json()["user"]["name"] == "Jordan Rivera"

    good = jwt_client.post("/auth/login", json={"email": "jrivera@andrew.cmu.edu", "password": "correct horse"})
    assert good.status_code == 200
    bad = jwt_client.post("/auth/login", json={"email": "jrivera@andrew.cmu.edu", "password": "wrong horse"})
    assert bad.status_code == 401


def test_example_accounts_have_no_password_under_real_login(jwt_client):
    assert jwt_client.post("/auth/login", json={"email": PROF_H, "password": "anything"}).status_code == 401


def test_mock_tokens_are_rejected_under_real_login(jwt_client):
    fake = "mock-a0000000-0000-4000-8000-000000000001"
    assert jwt_client.get("/student/me", headers={"Authorization": f"Bearer {fake}"}).status_code == 401


def test_tampered_and_expired_tokens_are_rejected():
    provider = JWTAuthProvider(SECRET, token_days=-1)
    expired = provider.issue_token(User("u1", "A", "a@b.co", "student"))
    assert provider.user_id_from_token(expired) is None
    other = JWTAuthProvider("another-secret-that-is-also-32-characters!")
    fresh = other.issue_token(User("u1", "A", "a@b.co", "student"))
    assert JWTAuthProvider(SECRET).user_id_from_token(fresh) is None


def test_password_hashes_are_salted():
    provider = JWTAuthProvider(SECRET)
    first, second = provider.hash_password("same password"), provider.hash_password("same password")
    assert first != second
    assert provider.verify_password("same password", first)
    assert not provider.verify_password("same password", None)


@pytest.mark.parametrize(
    "change, error",
    [
        ({"name": " "}, "missing_name"),
        ({"email": "not-an-email"}, "invalid_email"),
        ({"password": "short"}, "weak_password"),
        ({"email": "jrivera@gmail.com"}, "andrew_email_required"),
        ({"email": "jrivera@cmu.edu"}, "andrew_email_required"),
        ({"email": "jrivera@andrew.cmu.edu.evil.com"}, "andrew_email_required"),
        ({"email": "jrivera+2@andrew.cmu.edu"}, "andrew_email_required"),
    ],
)
def test_signup_validation(client, change, error):
    response = client.post("/auth/signup", json={**NEW_STUDENT, **change})
    assert response.status_code == 400
    assert response.json()["error"] == error


def test_signup_with_taken_email(client):
    response = client.post("/auth/signup", json={**NEW_STUDENT, "email": "SamLee@andrew.cmu.edu"})
    assert response.status_code == 409
    assert response.json()["error"] == "email_taken"


def test_new_teacher_can_create_a_course(client):
    signup = client.post("/auth/signup", json={**NEW_STUDENT, "email": "t@cmu.edu", "role": "teacher"})
    assert signup.status_code == 202
    token = verify(client, email="t@cmu.edu").json()["token"]
    course = client.post(
        "/teacher/courses",
        headers={"Authorization": f"Bearer {token}"},
        json={"name": "Mobile", "code": "67-443", "section": "A", "semester": "Fall 2026"},
    )
    assert course.status_code == 201


# ---- the emailed code ----


def test_signup_emails_a_code_and_creates_no_account_yet(client):
    response = client.post("/auth/signup", json=NEW_STUDENT)
    assert response.json() == {"email": "jrivera@andrew.cmu.edu", "resendInSeconds": 60}
    container = client.app.state.container
    assert container.email.sent[-1].to == "jrivera@andrew.cmu.edu"
    assert container.repo.get_user_by_email("jrivera@andrew.cmu.edu") is None
    assert emailed_code(client) not in container.repo.get_pending_signup("jrivera@andrew.cmu.edu").code_hash


def test_unverified_signup_cannot_sign_in(jwt_client):
    jwt_client.post("/auth/signup", json=NEW_STUDENT)
    login = {"email": NEW_STUDENT["email"], "password": NEW_STUDENT["password"]}
    assert error_of(jwt_client.post("/auth/login", json=login)) == (403, "email_not_verified")
    # Only the person who knows the password hears about the sign-up.
    assert error_of(jwt_client.post("/auth/login", json={**login, "password": "wrong"})) == (401, "invalid_login")


def test_code_works_once(client):
    client.post("/auth/signup", json=NEW_STUDENT)
    code = emailed_code(client)
    assert verify(client, code).status_code == 201
    assert error_of(verify(client, code)) == (400, "signup_not_found")
    assert error_of(client.post("/auth/signup", json=NEW_STUDENT)) == (409, "email_taken")


def test_code_expires_after_ten_minutes(client):
    client.post("/auth/signup", json=NEW_STUDENT)
    age_code(client, minutes=10)
    assert error_of(verify(client)) == (400, "code_expired")
    age_code(client, minutes=9)
    assert verify(client).status_code == 201


def test_five_wrong_codes_lock_the_code_until_a_new_one(client):
    client.post("/auth/signup", json=NEW_STUDENT)
    wrong = wrong_code(client)
    for left in ("4 tries", "3 tries", "2 tries", "1 try"):
        response = verify(client, wrong)
        assert error_of(response) == (400, "wrong_code")
        assert left in response.json()["message"]
    assert error_of(verify(client, wrong)) == (429, "too_many_attempts")
    assert error_of(verify(client)) == (429, "too_many_attempts")  # even the right one

    age_code(client, minutes=1)
    assert resend(client).status_code == 202
    assert verify(client).status_code == 201


def test_the_fifth_try_can_still_be_right(client):
    client.post("/auth/signup", json=NEW_STUDENT)
    for _ in range(4):
        verify(client, wrong_code(client))
    assert verify(client).status_code == 201


def test_resend_once_a_minute_replaces_the_code(client):
    client.post("/auth/signup", json=NEW_STUDENT)
    first = emailed_code(client)
    assert error_of(resend(client)) == (429, "code_just_sent")
    assert len(client.app.state.container.email.sent) == 1

    age_code(client, seconds=61)
    assert resend(client).json()["resendInSeconds"] == 60
    second = emailed_code(client)
    if first != second:
        assert error_of(verify(client, first)) == (400, "wrong_code")
    assert verify(client, second).status_code == 201


def test_signing_up_again_within_a_minute_keeps_the_code_and_fixes_the_details(client):
    client.post("/auth/signup", json=NEW_STUDENT)
    again = client.post("/auth/signup", json={**NEW_STUDENT, "name": "Jordan R", "role": "teacher"})
    assert again.status_code == 202
    assert len(client.app.state.container.email.sent) == 1
    user = verify(client).json()["user"]
    assert (user["name"], user["role"]) == ("Jordan R", "teacher")


def test_code_only_works_with_its_own_signups_password(jwt_client):
    """Someone else signing up with your email can't have you verify an account with their password."""
    jwt_client.post("/auth/signup", json={**NEW_STUDENT, "password": "someone else's"})
    assert error_of(jwt_client.post("/auth/signup", json=NEW_STUDENT)) == (429, "code_just_sent")
    assert error_of(verify(jwt_client)) == (400, "signup_not_found")
    assert error_of(resend(jwt_client)) == (400, "signup_not_found")

    age_code(jwt_client, minutes=1)
    assert jwt_client.post("/auth/signup", json=NEW_STUDENT).status_code == 202
    assert verify(jwt_client).status_code == 201


def test_account_made_while_waiting_for_the_code(client):
    client.post("/auth/signup", json=NEW_STUDENT)
    client.app.state.container.repo.create_user(
        User("b0000000-0000-4000-8000-0000000000ff", "Jordan", "jrivera@andrew.cmu.edu", "student"), "hash"
    )
    assert error_of(verify(client)) == (409, "email_taken")


def test_abandoned_signups_are_dropped_after_a_day(client):
    client.post("/auth/signup", json=NEW_STUDENT)
    age_code(client, days=2)
    client.post("/auth/signup", json={**NEW_STUDENT, "email": "other@andrew.cmu.edu"})
    assert client.app.state.container.repo.get_pending_signup("jrivera@andrew.cmu.edu") is None


def test_failed_email_can_be_retried_right_away(client, monkeypatch):
    sender = client.app.state.container.email

    def fail(email):
        raise EmailError("down")

    with monkeypatch.context() as patch:
        patch.setattr(sender, "send", fail)
        assert error_of(client.post("/auth/signup", json=NEW_STUDENT)) == (503, "email_failed")
    assert client.post("/auth/signup", json=NEW_STUDENT).status_code == 202
    assert verify(client).status_code == 201


# ---- Resend ----

EMAIL = Email(to="a@andrew.cmu.edu", subject="Hi", text="Hello", html="<p>Hello</p>")


def test_resend_request():
    seen = []

    def handle(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(200, json={"id": "1"})

    ResendEmailSender("key", "Nudge <codes@x.org>", transport=httpx.MockTransport(handle)).send(EMAIL)
    assert str(seen[0].url) == "https://api.resend.com/emails"
    assert seen[0].headers["Authorization"] == "Bearer key"
    assert json.loads(seen[0].content) == {
        "from": "Nudge <codes@x.org>", "to": ["a@andrew.cmu.edu"], "subject": "Hi", "text": "Hello",
        "html": "<p>Hello</p>",
    }


def test_resend_failures_raise_email_error():
    def refuse(request):
        return httpx.Response(403, json={"message": "domain not verified"})

    def offline(request):
        raise httpx.ConnectError("offline")

    for handler in (refuse, offline):
        with pytest.raises(EmailError):
            ResendEmailSender("key", "x@x.org", transport=httpx.MockTransport(handler)).send(EMAIL)


def test_resend_needs_a_key_and_sender():
    with pytest.raises(RuntimeError, match="NUDGE_EMAIL_FROM"):
        create_app(Settings(_env_file=None, email="resend", resend_api_key="key"))
    app = create_app(Settings(_env_file=None, email="resend", resend_api_key="key", email_from="x@x.org"))
    assert isinstance(app.state.container.email, ResendEmailSender)
