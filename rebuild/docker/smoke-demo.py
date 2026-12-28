"""Smoke the running local deployment without printing credentials or records."""

from http.cookiejar import CookieJar
import gzip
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

def request(path, body=None, *, accept_gzip=False):
    headers = {"Origin": origin, "Accept": "application/json"}
    if accept_gzip:
        headers["Accept-Encoding"] = "gzip"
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

def compressed_json(path):
    with request(path, accept_gzip=True) as response:
        assert response.headers.get("Content-Encoding") == "gzip", "Public taxonomy was not compressed"
        assert "accept-encoding" in ",".join(response.headers.get_all("Vary", [])).lower(), "Missing encoding variance"
        return json.loads(gzip.decompress(response.read()))


def private_json(path, body=None):
    with request(path, body, accept_gzip=True) as response:
        assert not response.headers.get("Content-Encoding"), "Private response must not be compressed"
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
plain_specialties = read_json("/api/v1/specialties")
assert plain_specialties.get("success"), "Proxy API failed"
compressed_specialties = compressed_json("/api/v1/specialties")
assert compressed_specialties == plain_specialties, "Compressed specialty taxonomy differed"
assert isinstance(compressed_specialties.get("data"), list)
assert all(set(item) == {"id", "name"} and isinstance(item["name"], str)
           for item in compressed_specialties["data"]), "Unexpected specialty taxonomy"
options_path = "/api/v1/demo-advanced-search/options"
options = compressed_json(options_path)
assert options == read_json(options_path), "Compressed options taxonomy differed"
assert options.get("success"), "Public options missing"
taxonomy = options["data"]
assert set(taxonomy) == {"cities", "categories", "specialties"}, "Unexpected options schema"
assert taxonomy["categories"] == [
    "doctor", "hospital", "pharmacy", "laboratory", "insurer", "medicine",
    "lab_test", "article",
]
assert all(set(item) == {"city"} and isinstance(item["city"], str)
           for item in taxonomy["cities"]), "Unexpected city taxonomy"
assert taxonomy["specialties"] == compressed_specialties["data"]
assert private_json("/health/ready")["data"]["status"] == "ready"

assert read_json("/api-docs").get("openapi"), "OpenAPI documentation route missing"

result = private_json("/api/v1/auth/login", {
    "email": "patient@demo.invalid",
    "password": values["DEMO_PASSWORD"],
})
assert result.get("success"), "Synthetic login failed"
who = private_json("/api/v1/auth/me")
assert who.get("success") and who.get("data", {}).get("isDemo"), "Demo session failed"
assert private_json("/api/v1/auth/logout", {}).get("success"), "Synthetic logout failed"
print("Demo deployment smoke passed (SPA, readiness, public taxonomy gzip, uncompressed synthetic login/session/logout, OpenAPI).")
