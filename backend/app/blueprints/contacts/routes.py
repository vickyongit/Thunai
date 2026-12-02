import logging
from datetime import datetime, timedelta, timezone
from bson import ObjectId
from bson.errors import InvalidId
from flask import Blueprint, g, jsonify, request
from pymongo.errors import DuplicateKeyError

from app.utils.auth import login_required
from app.models.contact import (
    MAX_CONTACTS, count_user_contacts, delete_contact, find_contact_by_id,
    get_user_contacts, insert_contact, priority_taken, serialize_contact,
    update_contact,
)
from app.models.alert_log import (
    count_recent_test_alerts,
    insert_alert_log,
    serialize_alert,
    update_alert_result,
)
from app.services.contact_service import build_contact_update, validate_contact
from app.services.notification_service import (
    TEST_ALERT_MESSAGE,
    get_alert_provider,
    get_configured_channels,
    mask_phone,
    to_e164,
)

logger = logging.getLogger(__name__)

contacts_bp = Blueprint("contacts_bp", __name__, url_prefix="/api/contacts")


def _ok(data, message, status=200):
    return jsonify({"success": True, "data": data, "message": message}), status


def _err(code, message, status, details=None):
    error = {"code": code, "message": message}
    if details:
        error["details"] = details
    return jsonify({"success": False, "error": error}), status


def _user_id() -> str:
    return str(g.current_user["_id"])


def _valid_object_id(value: str) -> bool:
    try:
        ObjectId(value)
        return True
    except (InvalidId, TypeError):
        return False


def _priority_conflict(priority: int):
    label = "primary" if priority == 1 else "secondary"
    return _err(
        "PRIORITY_CONFLICT",
        f"You already have a {label} contact. Update or remove it first.",
        409,
    )


# Database-down and unexpected errors are handled by the global handlers in app/__init__.py


@contacts_bp.route("/", methods=["GET"])
@login_required
def list_contacts():
    contacts = get_user_contacts(_user_id())
    return _ok({"contacts": contacts}, f"{len(contacts)} contact(s) retrieved.")


@contacts_bp.route("/", methods=["POST"])
@login_required
def create_contact():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return _err("VALIDATION_ERROR", "Request body must be a JSON object.", 400)

    errors = validate_contact(data, is_update=False)
    if errors:
        return _err("VALIDATION_ERROR", errors[0], 400, errors)

    uid = _user_id()
    if count_user_contacts(uid) >= MAX_CONTACTS:
        return _err("CONTACT_LIMIT", f"Maximum of {MAX_CONTACTS} contacts allowed.", 400)

    priority = int(data.get("priority", 3))
    if priority_taken(uid, priority):
        return _priority_conflict(priority)

    try:
        contact = insert_contact(
            user_id=uid,
            name=data["name"],
            phone=str(data["phone"]).strip(),
            relationship=data["relationship"],
            priority=priority,
            notify_on_missed=bool(data.get("notify_on_missed", True)),
            consent_confirmed=bool(data.get("consent_confirmed", False)),
        )
    except DuplicateKeyError:  # two requests raced for the same priority slot
        return _priority_conflict(priority)

    return _ok({"contact": serialize_contact(contact)}, "Contact created successfully.", 201)


@contacts_bp.route("/<contact_id>", methods=["PUT"])
@login_required
def update_contact_route(contact_id):
    if not _valid_object_id(contact_id):
        return _err("INVALID_ID", "Invalid contact ID.", 400)

    uid = _user_id()
    if find_contact_by_id(contact_id, uid) is None:
        return _err("NOT_FOUND", "Contact not found.", 404)

    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return _err("VALIDATION_ERROR", "Request body must be a JSON object.", 400)

    errors = validate_contact(data, is_update=True)
    if errors:
        return _err("VALIDATION_ERROR", errors[0], 400, errors)

    fields = build_contact_update(data)
    if not fields:
        return _err("NO_FIELDS", "No valid fields to update.", 400)

    new_priority = fields.get("priority")
    if new_priority is not None and priority_taken(uid, new_priority, exclude_id=contact_id):
        return _priority_conflict(new_priority)

    try:
        updated = update_contact(contact_id, uid, fields)
    except DuplicateKeyError:
        return _priority_conflict(new_priority or 1)

    return _ok({"contact": serialize_contact(updated)}, "Contact updated successfully.")


@contacts_bp.route("/<contact_id>", methods=["DELETE"])
@login_required
def delete_contact_route(contact_id):
    if not _valid_object_id(contact_id):
        return _err("INVALID_ID", "Invalid contact ID.", 400)

    uid = _user_id()
    if find_contact_by_id(contact_id, uid) is None:
        return _err("NOT_FOUND", "Contact not found.", 404)

    delete_contact(contact_id, uid)
    return _ok({}, "Contact deleted successfully.")


@contacts_bp.route("/<contact_id>/test-alert", methods=["POST"])
@login_required
def send_test_alert(contact_id):
    if not _valid_object_id(contact_id):
        return _err("INVALID_ID", "Invalid contact ID.", 400)

    uid = _user_id()
    contact = find_contact_by_id(contact_id, uid)
    if contact is None:
        return _err("NOT_FOUND", "Contact not found.", 404)

    if not bool(contact.get("consent_confirmed", False)):
        return _err(
            "CONSENT_REQUIRED",
            "Permission not confirmed for this contact. Confirm their consent before sending alerts.",
            400,
        )

    now = datetime.now(timezone.utc)
    one_hour_ago = now - timedelta(hours=1)
    if count_recent_test_alerts(uid, one_hour_ago) >= 3:
        return _err(
            "RATE_LIMIT",
            "Rate limit exceeded: you can send at most 3 test alerts per hour.",
            429,
        )

    channel = get_configured_channels()[0]
    provider = get_alert_provider()
    raw_phone = contact.get("phone", "")
    e164_phone = to_e164(raw_phone)
    phone_masked = mask_phone(e164_phone or str(raw_phone))
    level = int(contact.get("priority", 1) or 1)

    if e164_phone is None:
        insert_alert_log(
            user_id=uid,
            dose_log_id=None,
            contact_id=str(contact["_id"]),
            contact_name=contact.get("name", ""),
            contact_relationship=contact.get("relationship", ""),
            phone_masked=phone_masked,
            channel=channel,
            level=level,
            kind="test",
            status="skipped",
            provider=provider.name,
            error="invalid phone",
            now_utc=now,
            attempt=1,
        )
        return _err(
            "INVALID_PHONE",
            "This contact's phone number is invalid and cannot receive alerts.",
            400,
        )

    alert_doc = insert_alert_log(
        user_id=uid,
        dose_log_id=None,
        contact_id=str(contact["_id"]),
        contact_name=contact.get("name", ""),
        contact_relationship=contact.get("relationship", ""),
        phone_masked=phone_masked,
        channel=channel,
        level=level,
        kind="test",
        status="queued",
        provider=provider.name,
        now_utc=now,
        attempt=1,
    )

    if channel == "voice":
        send_res = provider.send_voice(e164_phone, TEST_ALERT_MESSAGE)
    else:
        send_res = provider.send_sms(e164_phone, TEST_ALERT_MESSAGE)

    done_at = datetime.now(timezone.utc)
    if send_res.get("ok"):
        updated = update_alert_result(
            alert_doc["_id"],
            status="sent",
            provider_sid=send_res.get("sid"),
            error=None,
            provider=provider.name,
            now_utc=done_at,
        )
        return _ok(
            {"alert": serialize_alert(updated), "provider": provider.name},
            f"Test alert sent via {channel} ({provider.name}).",
        )

    err_msg = send_res.get("error") or "Failed to send test alert."
    update_alert_result(
        alert_doc["_id"],
        status="failed",
        provider_sid=send_res.get("sid"),
        error=err_msg,
        provider=provider.name,
        now_utc=done_at,
    )
    return _err("ALERT_SEND_FAILED", f"Could not send test alert: {err_msg}", 502)