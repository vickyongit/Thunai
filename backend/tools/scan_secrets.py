"""
tools/scan_secrets.py — scan the working tree for likely leaked secrets and verify
that .env files in backend/ and frontend/ are ignored by git.

Usage (from backend/ folder):
    python tools/scan_secrets.py
"""
import os
import re
import sys
import subprocess

SKIP_DIRS = {
    ".git",
    "venv",
    ".venv",
    "node_modules",
    "dist",
    "build",
    "__pycache__",
    ".pytest_cache",
}

BINARY_EXTS = {
    ".png", ".jpg", ".jpeg", ".gif", ".ico", ".webp", ".svg",
    ".woff", ".woff2", ".ttf", ".eot", ".pdf", ".zip", ".gz",
    ".pyc", ".pyo", ".exe", ".dll", ".so", ".dylib",
}

PLACEHOLDER_WORDS = {
    "", "none", "null", "true", "false", "changeme", "change-me", "replace-me",
    "your_key_here", "example", "test", "dummy", "fake", "hashed", "secret",
    "test-secret", "test-jwt-secret", "password1", "wrongpassword1",
    "newpassword2", "somepassword1",
}

PATTERNS = [
    (
        "MongoDB URI with password",
        re.compile(r"mongodb(?:\+srv)?://([^:\s/<>]+):([^@\s<>]+)@[^\s\"']+"),
        2,
    ),
    (
        "Twilio Account/API SID",
        re.compile(r"\b((?:AC|SK)[0-9a-fA-F]{32})\b"),
        1,
    ),
    (
        "Google API Key",
        re.compile(r"\b(AIza[0-9A-Za-z_-]{20,})\b"),
        1,
    ),
    (
        "Hardcoded password/secret assignment",
        re.compile(r"(?i)\b(?:password|passwd|secret)\s*=\s*[\"']([^\"'\s]{8,})[\"']"),
        1,
    ),
    (
        "Long key/secret/token hex or base64 literal",
        re.compile(
            r"\b[A-Z0-9_]*(?:KEY|SECRET|TOKEN)\s*=\s*[\"']?([A-Fa-f0-9]{32,}|[A-Za-z0-9+/=_-]{28,})[\"']?"
        ),
        1,
    ),
]


def _mask(value: str) -> str:
    if len(value) <= 8:
        return "*" * len(value)
    return value[:4] + ("*" * (len(value) - 8)) + value[-4:]


def _is_binary(path: str) -> bool:
    _, ext = os.path.splitext(path.lower())
    if ext in BINARY_EXTS:
        return True
    try:
        with open(path, "rb") as f:
            chunk = f.read(1024)
        return b"\x00" in chunk
    except OSError:
        return True


def _is_gitignored(repo_root: str, rel_path: str) -> bool:
    try:
        proc = subprocess.run(
            ["git", "-C", repo_root, "check-ignore", "-q", rel_path],
            capture_output=True,
            check=False,
        )
        return proc.returncode == 0
    except OSError:
        return False


def _looks_like_placeholder(val: str) -> bool:
    low = val.strip().lower()
    if low in PLACEHOLDER_WORDS:
        return True
    if "<" in val and ">" in val:
        return True
    if low.startswith(("smoke", "test-", "fake-", "dummy-", "example")):
        return True
    if set(low) <= {"x", "*"}:
        return True
    return False


def check_env_gitignore(repo_root: str) -> list[str]:
    warnings = []
    for rel in ("backend/.env", "frontend/.env"):
        gitignore_rel = os.path.join(os.path.dirname(rel), ".gitignore")
        gitignore_path = os.path.join(repo_root, gitignore_rel)
        ignored_by_git = _is_gitignored(repo_root, rel)
        listed_in_file = False
        if os.path.isfile(gitignore_path):
            try:
                with open(gitignore_path, "r", encoding="utf-8") as f:
                    lines = [ln.strip() for ln in f]
                listed_in_file = ".env" in lines
            except OSError:
                pass
        if not ignored_by_git and not listed_in_file:
            warnings.append(f"WARNING: {rel} is NOT ignored by git!")
    return warnings


def scan_tree(repo_root: str) -> list[tuple[str, int, str, str]]:
    findings = []
    for root, dirs, files in os.walk(repo_root):
        dirs[:] = [d for d in dirs if d not in SKIP_DIRS]
        for fname in files:
            full_path = os.path.join(root, fname)
            rel_path = os.path.relpath(full_path, repo_root).replace("\\", "/")

            # Allow gitignored local .env files (where real secrets belong)
            if fname in (".env", ".env.local") and _is_gitignored(repo_root, rel_path):
                continue

            if fname == "scan_secrets.py":
                continue

            if _is_binary(full_path):
                continue

            try:
                with open(full_path, "r", encoding="utf-8", errors="ignore") as f:
                    for lineno, line in enumerate(f, start=1):
                        if "scan_secrets:ignore" in line:
                            continue
                        for label, regex, group_idx in PATTERNS:
                            for match in regex.finditer(line):
                                val = match.group(group_idx)
                                if _looks_like_placeholder(val):
                                    continue
                                findings.append((rel_path, lineno, label, _mask(val)))
            except OSError:
                continue
    return findings


def main() -> int:
    repo_root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
    warnings = check_env_gitignore(repo_root)
    for w in warnings:
        print(w, file=sys.stderr)

    findings = scan_tree(repo_root)
    if findings:
        print(f"Found {len(findings)} potential secret(s):")
        for rel_path, lineno, label, masked in findings:
            print(f"  {rel_path}:{lineno} [{label}] -> {masked}")
        return 1

    print("Secret scan clean: no likely secrets found in working tree.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
