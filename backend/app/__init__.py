import logging
import os
import re
from flask import Flask, jsonify, request
from flask_cors import CORS
from pymongo.errors import (
    ConnectionFailure,
    DuplicateKeyError,
    ServerSelectionTimeoutError,
)
from werkzeug.exceptions import HTTPException, RequestEntityTooLarge
from werkzeug.middleware.proxy_fix import ProxyFix

from .config import Config, _AUTO_GENERATED_SECRETS, _RAW_MONGO_URI, parse_origins_list
from .extensions import DatabaseUnavailable, mongo

logger = logging.getLogger(__name__)

_URI_CREDS_RE = re.compile(r"(mongodb(?:\+srv)?://[^:/\s]+:)[^@\s]+(@)", re.IGNORECASE)
_BEARER_RE = re.compile(r"(Bearer\s+)[A-Za-z0-9\-._~+/]+=*", re.IGNORECASE)
_QUERY_KEY_RE = re.compile(r"([?&](?:key|api_key|token)=)[^&\s]+", re.IGNORECASE)


def _redact_sensitive(text: str) -> str:
    text = _URI_CREDS_RE.sub(r"\1[REDACTED]\2", text)
    text = _BEARER_RE.sub(r"\1[REDACTED]", text)
    text = _QUERY_KEY_RE.sub(r"\1[REDACTED]", text)
    return text


class _SecretRedactionFilter(logging.Filter):
    """Ensure credentials, bearer tokens, and API query keys never reach logs."""

    def filter(self, record: logging.LogRecord) -> bool:
        try:
            rendered = record.getMessage()
            clean = _redact_sensitive(rendered)
            if clean != rendered:
                record.msg = clean
                record.args = ()
        except Exception:
            pass
        return True


def _configure_logging(app_config: dict) -> None:
    raw_level = str(app_config.get("LOG_LEVEL") or "INFO").strip().upper()
    valid_levels = ("DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL")
    if raw_level not in valid_levels:
        raw_level = "INFO"
    level_int = getattr(logging, raw_level, logging.INFO)

    logging.basicConfig(
        level=level_int,
        format="%(asctime)s %(levelname)s %(name)s: %(message)s",
    )
    root = logging.getLogger()
    root.setLevel(level_int)
    if not any(isinstance(f, _SecretRedactionFilter) for f in root.filters):
        root.addFilter(_SecretRedactionFilter())


def _error(code, message, status):
    return jsonify({"success": False, "error": {"code": code, "message": message}}), status


def _validate_production_config(app_config: dict, explicit_overrides: dict | None) -> None:
    overrides = explicit_overrides or {}
    env_val = str(app_config.get("APP_ENV", "development") or "development").strip().lower()
    if env_val not in ("development", "production"):
        logger.warning("Invalid APP_ENV (%r); falling back to 'development'.", env_val)
        env_val = "development"
    app_config["APP_ENV"] = env_val

    if env_val != "production":
        return

    # Force DEBUG off in production
    app_config["DEBUG"] = False

    missing = []
    for key in ("SECRET_KEY", "JWT_SECRET_KEY"):
        val = (app_config.get(key) or "").strip()
        was_auto = key in _AUTO_GENERATED_SECRETS and key not in overrides and not (os.environ.get(key) or "").strip()
        if not val or was_auto:
            missing.append(key)

    mongo_val = (app_config.get("MONGO_URI") or "").strip()
    has_explicit_mongo = "MONGO_URI" in overrides or bool(_RAW_MONGO_URI)
    if not mongo_val or not has_explicit_mongo:
        missing.append("MONGO_URI")

    client_urls = parse_origins_list(app_config.get("CLIENT_URLS"))
    env_client_urls = parse_origins_list(os.environ.get("CLIENT_URLS", ""))
    has_client_urls = bool(client_urls) and ("CLIENT_URLS" in overrides or bool(env_client_urls))
    if not has_client_urls:
        missing.append("CLIENT_URLS")

    if missing:
        raise RuntimeError(
            "Cannot start in production mode. Missing required configuration: "
            + ", ".join(missing)
        )


def create_app(config=None):
    app = Flask(__name__)
    app.config.from_object(Config)
    if config:
        app.config.update(config)

    _validate_production_config(app.config, config)

    # /api/contacts and /api/contacts/ both work (no 308 redirect that breaks CORS)
    app.url_map.strict_slashes = False

    if app.config.get("TRUST_PROXY", False):
        app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1, x_host=1)

    _configure_logging(app.config)

    # CORS: allow configured CLIENT_URLS; localhost dev origins ONLY in development
    app_env = app.config.get("APP_ENV", "development")
    allowed_origins = parse_origins_list(app.config.get("CLIENT_URLS"))
    if app_env != "production":
        if not allowed_origins:
            fallback_origin = (app.config.get("CLIENT_URL") or "").strip().rstrip("/")
            if fallback_origin:
                allowed_origins.append(fallback_origin)
        for dev_origin in ("http://localhost:5173", "http://127.0.0.1:5173", ):
            if dev_origin not in allowed_origins:
                allowed_origins.append(dev_origin)
    CORS(app, resources={r"/api/*": {"origins": allowed_origins}})

    mongo.init_app(app)

    # ---------- Blueprints ----------
    from .blueprints.health.routes import health_bp
    from .blueprints.auth.routes import auth_bp
    from .blueprints.profile.routes import profile_bp
    from .blueprints.contacts.routes import contacts_bp
    from .blueprints.medicines.routes import medicines_bp
    from .blueprints.doses.routes import doses_bp
    from .blueprints.reports.routes import reports_bp
    from .blueprints.alerts.routes import alerts_bp
    from .blueprints.coach.routes import coach_bp
    from .blueprints.account.routes import account_bp

    app.register_blueprint(health_bp)
    app.register_blueprint(auth_bp)
    app.register_blueprint(profile_bp)
    app.register_blueprint(contacts_bp)
    app.register_blueprint(medicines_bp)
    app.register_blueprint(doses_bp)
    app.register_blueprint(reports_bp)
    app.register_blueprint(alerts_bp)
    app.register_blueprint(coach_bp)
    app.register_blueprint(account_bp)

    # ---------- Scheduler ----------
    from .schedulers.reminder_scheduler import start_scheduler
    start_scheduler(app)

    # ---------- DB indexes (non-fatal if Mongo is down at startup) ----------
    with app.app_context():
        try:
            if mongo.is_connected():
                from .models.user import create_indexes
                from .models.contact import create_contact_indexes
                from .models.medicine import create_medicine_indexes
                from .models.dose_log import create_dose_log_indexes
                from .models.alert_log import create_alert_log_indexes
                from .models.coach_tip import create_coach_tip_indexes
                from .utils.rate_limit import create_rate_limit_indexes
                create_indexes()
                create_contact_indexes()
                create_medicine_indexes()
                create_dose_log_indexes()
                create_alert_log_indexes()
                create_coach_tip_indexes()
                create_rate_limit_indexes()
            else:
                logger.warning("MongoDB unreachable at startup; skipping index creation.")
        except Exception as e:
            logger.warning("Could not create DB indexes at startup: %s", e)

    # ---------- Security headers ----------
    @app.after_request
    def add_security_headers(response):
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["Permissions-Policy"] = "camera=(), microphone=()"
        if request.path.startswith("/api/"):
            response.headers["Cache-Control"] = "no-store"
        if request.is_secure:
            response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
        return response

    # ---------- Error handlers ----------
    @app.errorhandler(RequestEntityTooLarge)
    @app.errorhandler(413)
    def payload_too_large(e):
        return _error("PAYLOAD_TOO_LARGE", "Request body is too large (maximum 100 KB).", 413)

    @app.errorhandler(DatabaseUnavailable)
    @app.errorhandler(ServerSelectionTimeoutError)
    @app.errorhandler(ConnectionFailure)
    def database_unavailable(e):
        logger.error("Database unavailable: %s", e)
        return _error("DB_UNAVAILABLE", "Database unavailable", 503)

    @app.errorhandler(DuplicateKeyError)
    def duplicate_key(e):
        return _error("DUPLICATE", "This record already exists", 409)

    codes = {
        400: "BAD_REQUEST",
        401: "UNAUTHORIZED",
        403: "FORBIDDEN",
        404: "NOT_FOUND",
        405: "METHOD_NOT_ALLOWED",
        415: "UNSUPPORTED_MEDIA_TYPE",
        429: "TOO_MANY_REQUESTS",
    }

    @app.errorhandler(HTTPException)
    def http_error(e):
        status = e.code or 500
        if status >= 500:
            return _error("INTERNAL_SERVER_ERROR", "An unexpected error occurred.", status)
        return _error(codes.get(status, "HTTP_ERROR"), e.description, status)

    @app.errorhandler(Exception)
    def handle_exception(e):
        logger.exception("Unhandled exception: %s", e)
        return _error("INTERNAL_SERVER_ERROR", "An unexpected error occurred.", 500)

    return app