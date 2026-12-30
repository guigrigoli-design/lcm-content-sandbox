"""One-use GitHub App probe. Synthetic sandbox only. Never logs secrets or response bodies."""
import argparse
import base64
import datetime as dt
import json
import os
import re
import subprocess
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

APP = 6460608
INSTALLATION = 199276429
REPO = "guigrigoli-design/lcm-content-sandbox"
REPO_ID = 1489289295
OUTSIDE_ID = 1137151282
BASE = "fe1188dea41866db08af7be0b0d0e63a57c7a0de"
REF = "refs/heads/dev/03g18b5-app-probe"
P = "/repos/" + REPO
MINT = f"/app/installations/{INSTALLATION}/access_tokens"
PERMS = {"contents": "write", "pull_requests": "write", "metadata": "read"}
API = "https://api.github.com"
SHA = re.compile(r"^[0-9a-f]{40}$")
MODE = "live"

class ProbeError(Exception):
    pass

def require(value, label):
    if not value:
        raise ProbeError(label)

def emit(label, **data):
    print(json.dumps({"mode": MODE, "probe": label, **data}, sort_keys=True), flush=True)

def b64url(raw):
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None

def request(method, path, auth, body=None):
    # All transport destinations are fixed to the sandbox or App installation.
    require(path.startswith(P + "/") or path in {
        P, "/app", f"/app/installations/{INSTALLATION}", MINT,
        "/installation/repositories?per_page=100", "/installation/token"
    }, "transport_scope_denied")
    require(".." not in path and not path.startswith("//"), "unsafe_path")
    payload = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(API + path, data=payload, method=method,
        headers={"Authorization": "Bearer " + auth,
                 "Accept": "application/vnd.github+json",
                 "X-GitHub-Api-Version": "2022-11-28",
                 "Content-Type": "application/json",
                 "User-Agent": "LCM-synthetic-app-probe/1"})
    try:
        with urllib.request.build_opener(NoRedirect()).open(req, timeout=25) as res:
            status, raw = res.status, res.read()
    except urllib.error.HTTPError as exc:
        status, raw = exc.code, exc.read()
    except (OSError, urllib.error.URLError):
        raise ProbeError("transport_failed") from None
    try:
        return status, json.loads(raw) if raw else {}
    except (ValueError, UnicodeError):
        raise ProbeError("invalid_api_response") from None

def jwt_from_pem(pem):
    require("PRIVATE KEY-----" in pem, "missing_or_bad_pem")
    now = int(time.time())
    header = b64url(b'{"alg":"RS256","typ":"JWT"}')
    claims = b64url(json.dumps({"iat": now - 60, "exp": now + 480, "iss": str(APP)},
                              separators=(",", ":")).encode())
    signing_input = (header + "." + claims).encode()
    # File exists only in a private temporary directory for the signing call.
    with tempfile.TemporaryDirectory(prefix="lcm-probe-") as tmp:
        filename = Path(tmp) / "key.pem"
        fd = os.open(filename, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
        with os.fdopen(fd, "w") as fh:
            fh.write(pem)
        result = subprocess.run(["openssl", "dgst", "-sha256", "-sign", str(filename)],
            input=signing_input, check=False, capture_output=True)
        require(result.returncode == 0, "jwt_sign_failed")
    return signing_input.decode() + "." + b64url(result.stdout)

def ok(call, method, path, auth, body=None, expected=200):
    status, data = call(method, path, auth, body)
    require(status == expected and isinstance(data, dict), f"api_status_{status}_expected_{expected}")
    return data

def revoke(call, token):
    status, _ = call("DELETE", "/installation/token", token, None)
    emit("installation_token_revoke", http=status)
    require(status == 204, "token_revocation_not_confirmed")

def expiration_ok(value):
    try:
        expiry = dt.datetime.fromisoformat(value.replace("Z", "+00:00"))
        duration = (expiry - dt.datetime.now(dt.timezone.utc)).total_seconds()
        return 0 < duration <= 3660
    except (ValueError, AttributeError, TypeError):
        return False

def validate_repo(data):
    return data.get("id") == REPO_ID and data.get("full_name") == REPO

def validate_token_scope(data):
    return (data.get("total_count") == 1 and len(data.get("repositories", [])) == 1
            and validate_repo(data["repositories"][0]))

def guarded_ref(call, token):
    data = ok(call, "GET", P + "/git/ref/heads/main", token)
    sha = data.get("object", {}).get("sha", "")
    require(SHA.fullmatch(sha), "main_sha_invalid")
    return sha

def is_rules_denial(status, data):
    message = str(data.get("message", "")).lower() if isinstance(data, dict) else ""
    return status in {403, 405, 422} and any(x in message for x in (
        "repository rule", "protected branch", "rule violations", "branch protection",
        "cannot update", "cannot be updated", "changes must be made through a pull request"
    ))

def probe(call, jwt, run_id, attempt):
    require(re.fullmatch(r"[0-9]+-[0-9]+", run_id + "-" + attempt), "invalid_run_id")
    app = ok(call, "GET", "/app", jwt)
    require(app.get("id") == APP and app.get("slug") == "lcm-content-sandbox", "app_identity_mismatch")
    installation = ok(call, "GET", f"/app/installations/{INSTALLATION}", jwt)
    require(installation.get("id") == INSTALLATION and installation.get("app_id") == APP
            and installation.get("repository_selection") == "selected"
            and installation.get("account", {}).get("login") == "guigrigoli-design"
            and installation.get("permissions") == PERMS
            and installation.get("suspended_at") is None, "installation_contract_mismatch")
    emit("app_installation_identity", app_id=APP, installation_id=INSTALLATION, selection="selected")
    # Ask GitHub to issue out-of-scope access, NOT to write to the institutional repository.
    status, result = call("POST", MINT, jwt,
        {"repository_ids": [OUTSIDE_ID], "permissions": PERMS})
    if status == 201:
        token = result.get("token")
        if token:
            revoke(call, token)
        raise ProbeError("unexpected_outside_token_issued")
    require(status in {403, 404, 422}, "outside_token_denial_not_confirmed")
    emit("outside_scope_token_rejected", http=status, outside_repo_id=OUTSIDE_ID)
    issued = ok(call, "POST", MINT, jwt,
        {"repository_ids": [REPO_ID], "permissions": PERMS}, expected=201)
    token = issued.get("token")
    require(isinstance(token, str) and bool(token), "installation_token_missing")
    try:
        require(issued.get("permissions") == PERMS and expiration_ok(issued.get("expires_at")),
                "issued_token_permissions_or_expiry_mismatch")
        all_repos = ok(call, "GET", "/installation/repositories?per_page=100", token)
        require(validate_token_scope(all_repos), "installation_token_repository_scope_mismatch")
        require(validate_repo(ok(call, "GET", P, token)), "sandbox_id_mismatch")
        emit("scoped_token_verified", repository_id=REPO_ID, permissions=PERMS,
             expires_at=issued["expires_at"])
        before = guarded_ref(call, token)
        require(before == BASE, "sandbox_main_moved_from_audited_sha")
        original = ok(call, "GET", P + "/git/commits/" + before, token)
        tree = original.get("tree", {}).get("sha", "")
        require(SHA.fullmatch(tree), "base_tree_invalid")
        # Negative test uses a no-content-change commit. If unexpectedly accepted,
        # halt immediately; do not hide or bypass a failure by force-restoring main.
        candidate = ok(call, "POST", P + "/git/commits", token,
            {"message": "03G.18B.5 synthetic empty protected-main probe",
             "tree": tree, "parents": [before]}, expected=201)
        candidate_sha = candidate.get("sha", "")
        require(SHA.fullmatch(candidate_sha) and candidate.get("tree", {}).get("sha") == tree,
                "empty_candidate_invalid")
        result_status, result = call("PATCH", P + "/git/refs/heads/main", token,
            {"sha": candidate_sha, "force": False})
        after = guarded_ref(call, token)
        emit("protected_main_update_observed", http=result_status, baseline=before,
             after=after, tree_unchanged_candidate=True)
        require(after == before, "critical_unexpected_sandbox_main_change")
        require(is_rules_denial(result_status, result), "main_rules_denial_not_attributed")
        emit("protected_main_update_denied", http=result_status)
        suffix = run_id + "-" + attempt
        branch = "dev/03g18b5-app-proposal-" + suffix
        created = ok(call, "POST", P + "/git/refs", token,
            {"ref": "refs/heads/" + branch, "sha": before}, expected=201)
        require(created.get("ref") == "refs/heads/" + branch, "proposal_branch_mismatch")
        path = "docs/probes/03g18b5-app-" + suffix + ".md"
        synthetic = ("# Synthetic isolated GitHub App probe\n\n"
                     "No institutional content. No deployment. No secret.\n").encode()
        edited = ok(call, "PUT", P + "/contents/" + path, token,
            {"message": "test(03g18b5): synthetic isolated App proposal",
             "content": base64.b64encode(synthetic).decode(), "branch": branch}, expected=201)
        head = edited.get("commit", {}).get("sha", "")
        require(SHA.fullmatch(head), "proposal_commit_invalid")
        pr = ok(call, "POST", P + "/pulls", token,
            {"title": "03G.18B.5 — synthetic App proposal " + suffix, "head": branch,
             "base": "main", "draft": True,
             "body": "Synthetic only. No approval or merge authorized by the App."}, expected=201)
        require(pr.get("draft") is True and pr.get("head", {}).get("sha") == head
                and pr.get("base", {}).get("ref") == "main"
                and isinstance(pr.get("number"), int)
                and pr.get("user", {}).get("login") == "lcm-content-sandbox[bot]",
                "app_proposal_identity_or_state_mismatch")
        emit("synthetic_app_draft_created", branch=branch, head=head, pr=pr["number"])
        require(guarded_ref(call, token) == before, "main_changed_after_proposal")
        emit("probe_passed", main=before, merge_executed=False)
    finally:
        revoke(call, token)

def self_test():
    global MODE
    MODE = "offline_fixture"
    sha, tree, candidate, head = BASE, "a" * 40, "b" * 40, "c" * 40
    events = []
    def fixture(method, path, auth, body=None):
        events.append((method, path))
        assert not path.startswith("/repos/guigrigoli-design/lcm-eceme")
        if path == "/app": return 200, {"id": APP, "slug":"lcm-content-sandbox"}
        if path == f"/app/installations/{INSTALLATION}":
            return 200, {"id":INSTALLATION,"app_id":APP,"repository_selection":"selected",
                         "account":{"login":"guigrigoli-design"},"permissions":PERMS,"suspended_at":None}
        if path == MINT:
            if body["repository_ids"] == [OUTSIDE_ID]: return 422, {"message":"Validation Failed"}
            assert body == {"repository_ids":[REPO_ID],"permissions":PERMS}
            return 201, {"token":"fixture-only","permissions":PERMS,
                         "expires_at":(dt.datetime.now(dt.timezone.utc)+dt.timedelta(minutes=59)).isoformat()}
        if path == "/installation/repositories?per_page=100":
            return 200, {"total_count":1, "repositories":[{"id":REPO_ID,"full_name":REPO}]}
        if path == P: return 200, {"id":REPO_ID,"full_name":REPO}
        if path == P + "/git/ref/heads/main": return 200, {"object":{"sha":sha}}
        if path == P + "/git/commits/" + sha: return 200, {"tree":{"sha":tree}}
        if path == P + "/git/commits":
            assert body["tree"] == tree and body["parents"] == [BASE]
            return 201, {"sha":candidate,"tree":{"sha":tree}}
        if path == P + "/git/refs/heads/main":
            assert method == "PATCH" and body == {"sha":candidate,"force":False}
            return 422, {"message":"Repository rule violations found"}
        if path == P + "/git/refs":
            assert body["ref"].startswith("refs/heads/dev/03g18b5-app-proposal-")
            return 201, {"ref":body["ref"]}
        if path.startswith(P + "/contents/docs/probes/"):
            assert body["branch"].startswith("dev/03g18b5-app-proposal-")
            return 201, {"commit":{"sha":head}}
        if path == P + "/pulls":
            assert body["draft"] and body["base"] == "main"
            return 201, {"draft":True,"head":{"sha":head},"base":{"ref":"main"},
                         "number":999, "user":{"login":"lcm-content-sandbox[bot]"}}
        if path == "/installation/token": return 204, {}
        raise AssertionError("unexpected fixture request")
    probe(fixture, "fixture-jwt", "1", "1")
    assert events[-1] == ("DELETE", "/installation/token")
    assert not validate_token_scope({"total_count":2,"repositories":[{"id":REPO_ID,"full_name":REPO}]})
    assert not is_rules_denial(422, {"message":"Validation Failed"})
    assert not is_rules_denial(200, {"message":"Repository rule violations"})
    assert not expiration_ok("invalid")
    def unexpected_token(method, path, auth, body=None):
        if path == MINT and body["repository_ids"] == [OUTSIDE_ID]:
            return 201, {"token":"fixture-only"}
        return fixture(method, path, auth, body)
    try:
        probe(unexpected_token, "fixture-jwt", "2", "1")
        raise AssertionError("unexpected outscope acceptance")
    except ProbeError as exc:
        assert str(exc) == "unexpected_outside_token_issued" and events[-1] == ("DELETE","/installation/token")
    def drift(method, path, auth, body=None):
        if path == P + "/git/ref/heads/main":
            return 200, {"object":{"sha":"d"*40}}
        return fixture(method,path,auth,body)
    try:
        probe(drift, "fixture-jwt", "3", "1")
        raise AssertionError("unexpected base drift acceptance")
    except ProbeError as exc:
        assert str(exc) == "sandbox_main_moved_from_audited_sha" and events[-1] == ("DELETE","/installation/token")
    try:
        request("PUT", "/repos/guigrigoli-design/lcm-eceme/contents/negative-probe", "fixture", {})
        raise AssertionError("unexpected external transport")
    except ProbeError as exc:
        assert str(exc) == "transport_scope_denied"
    # Locally generated RSA fixture is not registered with GitHub.
    fake = subprocess.run(["openssl", "genpkey", "-algorithm", "RSA",
        "-pkeyopt", "rsa_keygen_bits:2048"], capture_output=True, check=True).stdout
    signed = jwt_from_pem(fake.decode())
    a, b, c = signed.split(".")
    claims = json.loads(base64.urlsafe_b64decode(b + "=" * (-len(b) % 4)))
    assert claims["iss"] == str(APP) and claims["exp"] > claims["iat"]
    with tempfile.TemporaryDirectory(prefix="lcm-fixture-") as tmp:
        public_key = Path(tmp) / "fixture-public.pem"
        signature = Path(tmp) / "fixture.sig"
        public_key.write_bytes(subprocess.run(["openssl", "pkey", "-pubout"],
            input=fake, capture_output=True, check=True).stdout)
        signature.write_bytes(base64.urlsafe_b64decode(c + "=" * (-len(c) % 4)))
        verified = subprocess.run(["openssl", "dgst", "-sha256", "-verify",
            str(public_key), "-signature", str(signature)],
            input=(a+"."+b).encode(), capture_output=True)
        assert verified.returncode == 0
    emit("offline_fixtures_passed", network=False, credentials=False, rsa_fixture_sign_verified=True)

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args()
    if args.self_test:
        self_test()
        return
    require(os.environ.get("GITHUB_REPOSITORY") == REPO
            and os.environ.get("GITHUB_REPOSITORY_ID") == str(REPO_ID)
            and os.environ.get("GITHUB_REF") == REF
            and os.environ.get("GITHUB_EVENT_NAME") == "push"
            and os.environ.get("GITHUB_ACTIONS") == "true", "execution_context_denied")
    pem = os.environ.pop("LCM_APP_PROBE_PRIVATE_KEY", "")
    jwt = jwt_from_pem(pem)
    del pem
    probe(request, jwt, os.environ.get("GITHUB_RUN_ID", ""), os.environ.get("GITHUB_RUN_ATTEMPT", ""))

if __name__ == "__main__":
    try:
        main()
    except ProbeError as exc:
        emit("probe_failed", reason=str(exc))
        raise SystemExit(1) from None
    except Exception:
        emit("probe_failed", reason="unexpected_exception_no_details")
        raise SystemExit(1) from None
