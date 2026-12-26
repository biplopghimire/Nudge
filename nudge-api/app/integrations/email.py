"""Sending email. The interface the services use, a mock that prints to the
server's console, and the real version (Resend, https://resend.com/docs/api-reference/emails).
"""

from abc import ABC, abstractmethod
from dataclasses import dataclass

import httpx

RESEND_URL = "https://api.resend.com/emails"


@dataclass
class Email:
    to: str
    subject: str
    text: str
    html: str


class EmailError(Exception):
    """The email service didn't accept the email."""


class EmailSender(ABC):
    @abstractmethod
    def send(self, email: Email) -> None:
        """Raises EmailError if it couldn't be sent."""


class MockEmailSender(EmailSender):
    """Sends nothing: prints the email, so the code is in the server's console, and keeps it for tests."""

    def __init__(self):
        self.sent: list[Email] = []

    def send(self, email: Email) -> None:
        self.sent.append(email)
        print(f"[mock email] To: {email.to}\n{email.text}", flush=True)


class ResendEmailSender(EmailSender):
    def __init__(
        self,
        api_key: str,
        sender: str,
        timeout_seconds: float = 10.0,
        transport: httpx.BaseTransport | None = None,  # tests pass a fake
    ):
        self.sender = sender
        self.http = httpx.Client(
            # Resend rejects requests that have no User-Agent.
            headers={"Authorization": f"Bearer {api_key}", "User-Agent": "nudge-api"},
            timeout=timeout_seconds,
            transport=transport,
        )

    def send(self, email: Email) -> None:
        body = {
            "from": self.sender,
            "to": [email.to],
            "subject": email.subject,
            "text": email.text,
            "html": email.html,
        }
        try:
            response = self.http.post(RESEND_URL, json=body)
        except httpx.HTTPError as error:
            raise EmailError(f"Resend request failed: {error}")
        if response.status_code >= 300:
            raise EmailError(f"Resend {response.status_code}: {response.text[:200]}")
