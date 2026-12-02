import logging
import re
from datetime import datetime, timezone
from flask import Blueprint, current_app, request, jsonify, g
import pymongo
from werkzeug.exceptions import HTTPException

from app.models.user import (
    CURRENT_TERMS_VERSION,
    change_user_password,
    find_user_by_email,
    increment_token_version,
    insert_user,
    serialize_user,
)
from app.services.auth_service import hash_password, verify_password, create_token
from app.utils.auth import login_required
from app.utils.rate_limit import (
    check_rate_limit,
    clear_rate_limit,
    consume_rate_limit,
    increment_rate_limit,
    rate_limit_response,
)

logger = logging.getLogger(__name__)

auth_bp = Blueprint("auth_bp", __name__, url_prefix="/api/auth")

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
PASSWORD_RE = re.compile(r"^(?=.*[A-Za-z])(?=.*\d).{8,}$")

# Dummy hash used when login email is unknown so verify_password still runs (constant-time defense)
_DUMMY_PASSWORD_HASH = hash_password("thunai-dummy-timing-check-never-used-123")


def _client_ip() -> str:
    return (request.remote_addr or "unknown").strip()


def _validate_signup(data: dict) -> list:
    errors = []
    name = (data.get("name") or "").strip() if isinstance(data.get("name"), str) else ""
    email = (data.get("email") or "").strip() if isinstance(data.get("email"), str) else ""
    password = data.get("password") if isinstance(data.get("password"), str) else ""

    if not name or len(name) < 2 or len(name) > 60:
        errors.append("Name must be between 2 and 60 characters.")
    if not email or not EMAIL_RE.match(email):
        errors.append("A valid email address is required.")
    if not password or not PASSWORD_RE.match(password):
        errors.append("Password must be at least 8 characters and contain at least one letter and one number.")
    if data.get("terms_accepted") is not True:
        errors.append("You must accept the Terms of Service and Privacy Policy.")
    return errors


@auth_bp.route("/signup", methods=["POST"])
def signup():
    try:
        cfg = current_app.config
        ip_limit = int(cfg.get("RATE_LIMIT_SIGNUP_IP_MAX", 5) or 5)
        ip_win = int(cfg.get("RATE_LIMIT_SIGNUP_IP_WINDOW_SECONDS", 3600) or 3600)
        allowed, _, retry_after = consume_rate_limit("signup_ip", _client_ip(), ip_limit, ip_win)
        if not allowed:
            return rate_limit_response("Too many signup attempts. Please try again later.", retry_after)

        data = request.get_json(silent=True) or {}
        if not isinstance(data, dict):
            return jsonify({
                "success": False,
                "error": {"code": "VALIDATION_ERROR", "message": "Request body must be a JSON object."}
            }), 400

        errors = _validate_signup(data)
        if errors:
            return jsonify({
                "success": False,
                "error": {"code": "VALIDATION_ERROR", "message": errors[0], "details": errors}
            }), 400

        email = data["email"].strip().lower()
        if find_user_by_email(email):
            return jsonify({
                "success": False,
                "error": {"code": "EMAIL_EXISTS", "message": "An account with this email already exists."}
            }), 409

        password_hash = hash_password(data["password"])
        user = insert_user(
            data["name"],
            email,
            password_hash,
            terms_accepted_at=datetime.now(timezone.utc),
            terms_version=CURRENT_TERMS_VERSION,
        )
        token = create_token(str(user["_id"]), user.get("token_version", 0))

        return jsonify({
            "success": True,
            "data": {"token": token, "user": serialize_user(user)},
            "message": "Account created successfully."
        }), 201

    except HTTPException:
        raise
    except pymongo.errors.DuplicateKeyError:
        return jsonify({
            "success": False,
            "error": {"code": "EMAIL_EXISTS", "message": "An account with this email already exists."}
        }), 409
    except pymongo.errors.ConnectionFailure as e:
        logger.error("DB connection error in signup: %s", e)
        return jsonify({
            "success": False,
            "error": {"code": "DB_UNAVAILABLE", "message": "Database unavailable. Please try again later."}
        }), 503
    except Exception as e:
        logger.exception("Unexpected error in signup: %s", e)
        return jsonify({
            "success": False,
            "error": {"code": "INTERNAL_ERROR", "message": "An unexpected error occurred."}
        }), 500


@auth_bp.route("/login", methods=["POST"])
def login():
    try:
        cfg = current_app.config
        ip_max = int(cfg.get("RATE_LIMIT_LOGIN_IP_MAX", 10) or 10)
        ip_win = int(cfg.get("RATE_LIMIT_LOGIN_IP_WINDOW_SECONDS", 900) or 900)
        email_max = int(cfg.get("RATE_LIMIT_LOGIN_EMAIL_MAX", 5) or 5)
        email_win = int(cfg.get("RATE_LIMIT_LOGIN_EMAIL_WINDOW_SECONDS", 900) or 900)

        allowed_ip, _, retry_ip = consume_rate_limit("login_ip", _client_ip(), ip_max, ip_win)
        if not allowed_ip:
            return rate_limit_response("Too many login attempts. Please try again later.", retry_ip)

        data = request.get_json(silent=True) or {}
        if not isinstance(data, dict):
            return jsonify({
                "success": False,
                "error": {"code": "VALIDATION_ERROR", "message": "Request body must be a JSON object."}
            }), 400

        email = (data.get("email") or "").strip().lower() if isinstance(data.get("email"), str) else ""
        password = data.get("password") if isinstance(data.get("password"), str) else ""

        if not email or not password:
            return jsonify({
                "success": False,
                "error": {"code": "VALIDATION_ERROR", "message": "Email and password are required."}
            }), 400

        # Check per-email failed-login lockout BEFORE touching credentials; never reveal email existence
        allowed_email, _, retry_email = check_rate_limit("login_email", email, email_max, email_win)
        if not allowed_email:
            return rate_limit_response("Too many login attempts. Please try again later.", retry_email)

        user = find_user_by_email(email)
        pw_hash = (user or {}).get("password_hash")
        if user is None or not pw_hash:
            # Always run verify_password so unknown-email timing matches known-email timing
            verify_password(password, _DUMMY_PASSWORD_HASH)
            increment_rate_limit("login_email", email, email_max, email_win)
            return jsonify({
                "success": False,
                "error": {"code": "INVALID_CREDENTIALS", "message": "Invalid email or password."}
            }), 401

        if not verify_password(password, pw_hash):
            increment_rate_limit("login_email", email, email_max, email_win)
            return jsonify({
                "success": False,
                "error": {"code": "INVALID_CREDENTIALS", "message": "Invalid email or password."}
            }), 401

        clear_rate_limit("login_email", email)
        token = create_token(str(user["_id"]), user.get("token_version", 0))
        return jsonify({
            "success": True,
            "data": {"token": token, "user": serialize_user(user)},
            "message": "Logged in successfully."
        }), 200

    except HTTPException:
        raise
    except pymongo.errors.ConnectionFailure as e:
        logger.error("DB connection error in login: %s", e)
        return jsonify({
            "success": False,
            "error": {"code": "DB_UNAVAILABLE", "message": "Database unavailable. Please try again later."}
        }), 503
    except Exception as e:
        logger.exception("Unexpected error in login: %s", e)
        return jsonify({
            "success": False,
            "error": {"code": "INTERNAL_ERROR", "message": "An unexpected error occurred."}
        }), 500


@auth_bp.route("/me", methods=["GET"])
@login_required
def me():
    return jsonify({
        "success": True,
        "data": {"user": serialize_user(g.current_user)},
        "message": "User retrieved successfully."
    }), 200


@auth_bp.route("/change-password", methods=["POST"])
@login_required
def change_password():
    uid = str(g.current_user["_id"])
    cfg = current_app.config
    limit = int(cfg.get("RATE_LIMIT_CHANGE_PASSWORD_MAX", 5) or 5)
    win = int(cfg.get("RATE_LIMIT_CHANGE_PASSWORD_WINDOW_SECONDS", 3600) or 3600)
    allowed, _, retry_after = consume_rate_limit("change_password", uid, limit, win)
    if not allowed:
        return rate_limit_response("Too many password change attempts. Please try again later.", retry_after)

    data = request.get_json(silent=True) or {}
    if not isinstance(data, dict):
        return jsonify({
            "success": False,
            "error": {"code": "VALIDATION_ERROR", "message": "Request body must be a JSON object."}
        }), 400

    current_pw = data.get("current_password") if isinstance(data.get("current_password"), str) else ""
    new_pw = data.get("new_password") if isinstance(data.get("new_password"), str) else ""

    if not current_pw or not new_pw:
        return jsonify({
            "success": False,
            "error": {"code": "VALIDATION_ERROR", "message": "Current password and new password are required."}
        }), 400

    existing_hash = g.current_user.get("password_hash")
    if not existing_hash or not verify_password(current_pw, existing_hash):
        return jsonify({
            "success": False,
            "error": {"code": "INVALID_PASSWORD", "message": "Current password is incorrect."}
        }), 401

    if not PASSWORD_RE.match(new_pw):
        return jsonify({
            "success": False,
            "error": {
                "code": "VALIDATION_ERROR",
                "message": "New password must be at least 8 characters and contain at least one letter and one number.",
            }
        }), 400

    updated_user = change_user_password(uid, hash_password(new_pw))
    new_token = create_token(uid, updated_user.get("token_version", 0))
    return jsonify({
        "success": True,
        "data": {"token": new_token, "user": serialize_user(updated_user)},
        "message": "Password changed successfully. Other devices have been signed out."
    }), 200


@auth_bp.route("/logout-all", methods=["POST"])
@login_required
def logout_all():
    uid = str(g.current_user["_id"])
    updated_user = increment_token_version(uid)
    new_token = create_token(uid, updated_user.get("token_version", 0))
    return jsonify({
        "success": True,
        "data": {"token": new_token, "user": serialize_user(updated_user)},
        "message": "Signed out of all other devices."
    }), 200
