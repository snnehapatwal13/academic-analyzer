"""Outgoing email. SMTP when SMTP_HOST is set (Mailpit locally, a real provider in production); otherwise messages are
kept in an in-memory outbox and logged, which is what the tests read."""
from __future__ import annotations

import logging
import os
import smtplib
from dataclasses import dataclass
from email.message import EmailMessage
from typing import List

log = logging.getLogger("mailer")


@dataclass
class Mail:
    to: str
    subject: str
    body: str


OUTBOX: List[Mail] = []


def send(to: str, subject: str, body: str) -> None:
    host = os.environ.get("SMTP_HOST")
    if not host:
        OUTBOX.append(Mail(to, subject, body))
        log.info("email (no SMTP configured) to=%s subject=%s", to, subject)
        return
    msg = EmailMessage()
    msg["From"] = os.environ.get("MAIL_FROM", "Academic Intelligence <no-reply@academic.local>")
    msg["To"], msg["Subject"] = to, subject
    msg.set_content(body)
    try:
        with smtplib.SMTP(host, int(os.environ.get("SMTP_PORT", "1025")), timeout=10) as s:
            if os.environ.get("SMTP_USER"):
                s.starttls()
                s.login(os.environ["SMTP_USER"], os.environ.get("SMTP_PASSWORD", ""))
            s.send_message(msg)
    except OSError:
        log.exception("could not send email to %s", to)      # never fail the request because mail is down


def web_url() -> str:
    return os.environ.get("WEB_URL", "http://localhost:3000").rstrip("/")
