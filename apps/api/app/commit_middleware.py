"""Save a request's database changes BEFORE the client is told it worked.

Recent FastAPI versions run the clean-up of a `yield` dependency (our `get_session`, which commits) AFTER the response has been sent. The client then
receives "200 OK" for a change that is not saved yet: a refresh a few milliseconds later reads the old data, and if the final commit ever failed the user
would already have been told it succeeded. This wrapper commits the request's session just before a successful response starts (status below 400).

Error responses are left alone on purpose: they keep exactly the behaviour they had (the dependency rolls back on an exception; the few endpoints that
return an error response themselves, such as a refused token refresh, still have their changes committed by the dependency). If the commit fails the
response has not started, so the client gets a 500 instead of a false success.
"""
from __future__ import annotations

from starlette.concurrency import run_in_threadpool
from starlette.types import ASGIApp, Message, Receive, Scope, Send

SESSIONS_KEY = "db_sessions"


class CommitBeforeResponse:
    def __init__(self, app: ASGIApp):
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        sessions: list = []
        scope[SESSIONS_KEY] = sessions                       # get_session adds the request's session here

        async def send_after_commit(message: Message) -> None:
            if message["type"] == "http.response.start" and message["status"] < 400:
                for session in sessions:
                    await run_in_threadpool(session.commit)
            await send(message)

        await self.app(scope, receive, send_after_commit)
