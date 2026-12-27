"""Smoke the running local deployment without printing credentials or records."""

from http.cookiejar import CookieJar
import json
from pathlib import Path
import time
from urllib.error import URLError
from urllib.request import HTTPCookieProcessor, Request, build_opener

env_path = Path(__file__).with_name(".env.demo")
values = dict(
    line.split("=", 1)
    for line in env_path.read_text().splitlines()
    if line and not line.startswith("#")
)
port = int(values.get("DEMO_WEB_PORT", "5173"))
if not 1024 <= port <= 65535:
    raise SystemExit("Invalid local port")
origin = f"http://localhost:{port}"
opener = build_opener(HTTPCookieProcessor(CookieJar()))

def request(path, body=None):
    headers = {"Origin": origin, "Accept": "application/json"}
    if body is not None:
        headers["Content-Type"] = "application/json"
    return opener.open(
        Request(origin + path, headers=headers, data=(
            json.dumps(body).encode() if body is not None else None
        )),
        timeout=10,
    )

def read_json(path, body=None):
    with request(path, body) as response:
        return json.load(response)

for attempt in range(45):
    try:
        result = read_json("/health/ready")
        if result.get("success") and result.get("data", {}).get("status") == "ready":
            break
    except (URLError, TimeoutError, ValueError):
        if attempt == 44:
            raise SystemExit("Local deployment did not become ready")
    time.sleep(2)
else:
    raise SystemExit("Local deployment did not become ready")

with request("/") as response:
    assert "MediSync" in response.read().decode(), "SPA shell missing"
assert read_json("/api/v1/specialties").get("success"), "Proxy API failed"
assert read_json("/api-docs").get("openapi"), "OpenAPI documentation route missing"

result = read_json("/api/v1/auth/login", {
    "email": "patient@demo.invalid",
    "password": values["DEMO_PASSWORD"],
})
assert result.get("success"), "Synthetic login failed"
who = read_json("/api/v1/auth/me")
assert who.get("success") and who.get("data", {}).get("isDemo"), "Demo session failed"
assert read_json("/api/v1/auth/logout", {}).get("success"), "Synthetic logout failed"
print("Demo deployment smoke passed (SPA, readiness, API, OpenAPI, synthetic login/logout).")
