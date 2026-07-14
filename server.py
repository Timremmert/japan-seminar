#!/usr/bin/env python3
"""Server for Gemini Live API with Ephemeral Tokens
Provides an endpoint to generate ephemeral tokens and serves static files.
"""

import asyncio
import hashlib
import hmac
import json
import mimetypes
import os
import secrets
import time
import datetime

from aiohttp import web
from google import genai
from google.genai import types
from dotenv import load_dotenv

load_dotenv()

HTTP_PORT = int(os.environ.get("PORT", "8000"))
GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY")
SITE_PASSWORD = os.environ.get("SITE_PASSWORD", "")
SESSION_SECRET = os.environ.get("SESSION_SECRET", secrets.token_hex(32))
SESSION_MAX_AGE = 86400  # 24 hours

if not GEMINI_API_KEY:
    print("Warning: GEMINI_API_KEY not found")
    client = genai.Client(http_options={"api_version": "v1alpha"})
else:
    current_api_key = os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY")
    if current_api_key:
        client = genai.Client(api_key=current_api_key, http_options={"api_version": "v1alpha"})


def _sign_session(session_id):
    return hmac.new(SESSION_SECRET.encode(), session_id.encode(), hashlib.sha256).hexdigest()


def _create_session_cookie():
    session_id = secrets.token_hex(32)
    sig = _sign_session(session_id)
    return f"{session_id}:{sig}"


def _validate_session(cookie_value):
    if not cookie_value or ":" not in cookie_value:
        return False
    session_id, sig = cookie_value.rsplit(":", 1)
    expected = _sign_session(session_id)
    if not hmac.compare_digest(sig, expected):
        return False
    return True


def require_auth(handler):
    async def wrapper(request):
        if not SITE_PASSWORD:
            return await handler(request)
        cookie = request.cookies.get("session")
        if not _validate_session(cookie):
            return web.json_response({"error": "unauthorized"}, status=401)
        return await handler(request)
    return wrapper


async def handle_login(request):
    if not SITE_PASSWORD:
        return web.json_response({"error": "no password configured"}, status=400)

    try:
        data = await request.json()
    except Exception:
        return web.json_response({"error": "invalid request"}, status=400)

    password = data.get("password", "")
    if not hmac.compare_digest(password, SITE_PASSWORD):
        return web.json_response({"error": "wrong password"}, status=403)

    cookie_value = _create_session_cookie()
    response = web.json_response({"ok": True})
    response.set_cookie(
        "session", cookie_value,
        max_age=SESSION_MAX_AGE,
        httponly=True,
        samesite="Lax",
        path="/",
    )
    return response


@require_auth
async def get_ephemeral_token(request):
    try:
        now = datetime.datetime.now(tz=datetime.timezone.utc)
        expire_time = now + datetime.timedelta(minutes=30)

        token = client.auth_tokens.create(
            config={
                "uses": 1,
                "expire_time": expire_time.isoformat(),
                "new_session_expire_time": (now + datetime.timedelta(minutes=1)).isoformat(),
                "http_options": {"api_version": "v1alpha"},
            }
        )

        return web.json_response({
            "token": token.name,
            "expires_at": expire_time.isoformat()
        })
    except Exception as e:
        print(f"Error generating ephemeral token: {e}")
        return web.json_response({"error": str(e)}, status=500)


async def serve_static_file(request):
    path = request.match_info.get("path", "index.html")
    path = path.lstrip("/")

    if SITE_PASSWORD:
        cookie = request.cookies.get("session")
        if not _validate_session(cookie):
            if path not in ("login.html", ""):
                return web.Response(
                    text="",
                    status=302,
                    headers={"Location": "/login.html"},
                )

    if ".." in path:
        return web.Response(text="Invalid path", status=400)

    if not path or path == "/":
        path = "index.html"

    frontend_dir = os.path.join(os.path.dirname(__file__), "frontend")
    file_path = os.path.join(frontend_dir, path)

    if not os.path.exists(file_path) or not os.path.isfile(file_path):
        return web.Response(text="File not found", status=404)

    content_type, _ = mimetypes.guess_type(file_path)
    if content_type is None:
        content_type = "application/octet-stream"

    try:
        with open(file_path, "rb") as f:
            content = f.read()
        return web.Response(body=content, content_type=content_type)
    except Exception as e:
        print(f"Error serving file {path}: {e}")
        return web.Response(text="Internal server error", status=500)


async def main():
    app = web.Application()

    app.router.add_post("/api/login", handle_login)
    app.router.add_post("/api/token", get_ephemeral_token)
    app.router.add_get("/", serve_static_file)
    app.router.add_get("/{path:.*}", serve_static_file)

    runner = web.AppRunner(app)
    await runner.setup()
    site = web.TCPSite(runner, "0.0.0.0", HTTP_PORT)
    await site.start()

    auth_status = "enabled" if SITE_PASSWORD else "DISABLED (no SITE_PASSWORD set)"
    print(f"""
Server started on http://localhost:{HTTP_PORT}
Auth: {auth_status}
""")

    while True:
        await asyncio.sleep(3600)


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        print("\nServer stopped")
