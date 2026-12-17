"""Server-owned disassembly transitions inside the existing OS document."""

from datetime import datetime, timezone
from math import isfinite


DIMENSIONS = (
    "cylinderInternalDiameter", "cylinderExternalDiameter", "cylinderLength",
    "cylinderStroke", "cylinderRodDiameter",
)
TECHNICAL_FIELDS = ("component", "status", "diagnosis", "solution", "firstAssessedAt", "confirmedAt", "confirmedBy")


def normalize_disassembly_checklist(payload):
    """Move legacy component notes into diagnosis while preserving the saved text."""
    normalized = dict(payload or {})
    normalized.pop("disassemblyTimingVersion", None)
    if "disassemblyChecklist" not in normalized:
        return normalized

    checklist = []
    for item in normalized.get("disassemblyChecklist") or []:
        if not isinstance(item, dict):
            checklist.append(item)
            continue
        migrated = dict(item)
        legacy_notes = migrated.pop("notes", None)
        migrated.setdefault("diagnosis", legacy_notes or "")
        migrated.setdefault("solution", "")
        checklist.append(migrated)
    normalized["disassemblyChecklist"] = checklist
    return normalized


def is_cylinder(payload):
    return payload.get("orderType") in {"Cilindro", "Cilindro hidráulico", "Cilindro pneumático"}


def _valid_dimensions(payload):
    try:
        return all(isfinite(float(payload.get(field) or 0)) and float(payload.get(field) or 0) > 0 for field in DIMENSIONS)
    except (TypeError, ValueError):
        return False


def _technical_equal(existing_item, updated_item):
    return all(existing_item.get(key) == updated_item.get(key) for key in TECHNICAL_FIELDS)


def _evaluation_equal(existing_item, updated_item):
    return all(existing_item.get(key) == updated_item.get(key) for key in ("component", "status", "firstAssessedAt", "confirmedAt", "confirmedBy"))


def _evaluation_details_equal(existing_item, updated_item):
    return all(existing_item.get(key) == updated_item.get(key) for key in ("diagnosis", "solution"))


def _photo(payload, index):
    return (payload.get("photos") or {}).get(f"disassemblyChecklist-{index}", [])


def _is_confirmed_component_assessment_locked(
    previous_item,
    updated_item,
    position,
    action,
    index,
    allow_evaluation_edit,
    current_stage,
    existing_payload,
    incoming_payload,
):
    is_targeted_reassessment = (
        allow_evaluation_edit and action == "assess" and position == index
    )
    evaluation_changed = not is_targeted_reassessment and not _evaluation_equal(
        previous_item, updated_item
    )
    details_changed_after_disassembly = (
        not is_targeted_reassessment
        and current_stage != "desmontagem"
        and (
            not _evaluation_details_equal(previous_item, updated_item)
            or _photo(existing_payload, position) != _photo(incoming_payload, position)
        )
    )
    return evaluation_changed or details_changed_after_disassembly


def _validate_assessment(previous_item, updated_item, allow_evaluation_edit):
    is_reassessment = bool(previous_item.get("confirmedAt"))
    has_valid_status = updated_item.get("status") in {"Conforme", "Não conforme"}

    if is_reassessment and not allow_evaluation_edit:
        return "invalid_assessment"
    if not has_valid_status:
        return "invalid_assessment"

    status_changed_before_confirmation = (
        previous_item.get("firstAssessedAt")
        and previous_item.get("status") != updated_item.get("status")
    )
    status_changed_without_first_assessment = (
        previous_item.get("status")
        and not previous_item.get("firstAssessedAt")
        and previous_item.get("status") != updated_item.get("status")
    )
    if not is_reassessment and (
        status_changed_before_confirmation or status_changed_without_first_assessment
    ):
        return "invalid_assessment"
    return None


def apply_disassembly_transition(
    existing_payload,
    incoming_payload,
    user,
    current_stage,
    requested_stage,
    allow_preparation_edit=False,
    allow_evaluation_edit=False,
):
    """Return an error code or normalize a single, atomic technical transition."""
    action = incoming_payload.pop("disassemblyAction", None)
    index = incoming_payload.pop("disassemblyIndex", None)
    existing_payload = existing_payload or {}
    disassembly_has_started = bool(existing_payload.get("disassemblyStartedAt"))
    for position, previous_item in enumerate(existing_payload.get("disassemblyChecklist") or []):
        if previous_item.get("confirmedAt"):
            incoming_items = incoming_payload.get("disassemblyChecklist") or []
            if position >= len(incoming_items) or _is_confirmed_component_assessment_locked(
                previous_item,
                incoming_items[position],
                position,
                action,
                index,
                allow_evaluation_edit,
                current_stage,
                existing_payload,
                incoming_payload,
            ):
                return "confirmed_evaluation_locked"
    if disassembly_has_started and incoming_payload.get("orderType") != existing_payload.get("orderType"):
        return "disassembly_preparation_locked"
    if not is_cylinder(incoming_payload):
        if action:
            return "disassembly_not_cylinder"
        return None

    if action == "start":
        if current_stage != "desmontagem" or requested_stage != "desmontagem":
            return "disassembly_stage_required"
        if disassembly_has_started:
            return "disassembly_already_started"
        incoming_items = incoming_payload.get("disassemblyChecklist") or []
        selected = incoming_payload.get("cylinderOptionalItems") or []
        if (not incoming_payload.get("disassemblyOperator") or not _valid_dimensions(incoming_payload)
                or not selected or [item.get("component") for item in incoming_items] != selected
                or len(set(selected)) != len(selected)):
            return "disassembly_preparation_incomplete"
        if existing_payload.get("cylinderOptionalItems") and selected != existing_payload["cylinderOptionalItems"]:
            return "disassembly_checklist_locked"
        existing_items = existing_payload.get("disassemblyChecklist") or []
        has_any_component_inspection_record = any(
            item.get("firstAssessedAt") or item.get("confirmedAt") or item.get("confirmedBy")
            for item in incoming_items
        )
        existing_checklist_changed = bool(existing_items) and (
            len(existing_items) != len(incoming_items)
            or any(
                not _technical_equal(previous_item, updated_item)
                for previous_item, updated_item in zip(existing_items, incoming_items)
            )
        )
        has_status_without_existing_checklist = not existing_items and any(
            item.get("status") for item in incoming_items
        )
        if (
            has_any_component_inspection_record
            or existing_checklist_changed
            or has_status_without_existing_checklist
        ):
            return "evaluation_before_start"
        incoming_payload["disassemblyStartedAt"] = datetime.now(timezone.utc).isoformat()
        incoming_payload["disassemblyEndedAt"] = ""
        incoming_payload["disassemblyComplete"] = False
        return None

    if not disassembly_has_started:
        if current_stage == "desmontagem" and requested_stage != "desmontagem":
            return "disassembly_incomplete"
        if ((incoming_payload.get("disassemblyStartedAt") or "") != (existing_payload.get("disassemblyStartedAt") or "")
                or (incoming_payload.get("disassemblyEndedAt") or "") != (existing_payload.get("disassemblyEndedAt") or "")
                or bool(incoming_payload.get("disassemblyComplete")) != bool(existing_payload.get("disassemblyComplete"))):
            return "disassembly_completion_locked"
        if action:
            return "evaluation_before_start"
        existing_items = existing_payload.get("disassemblyChecklist") or []
        incoming_items = incoming_payload.get("disassemblyChecklist") or []
        if current_stage in {"recebimento", "identificacao"} and not any(
            item.get("status") or item.get("firstAssessedAt") or item.get("confirmedAt")
            for item in [*existing_items, *incoming_items]
        ):
            return None
        checklist_length_changed_with_status = (
            len(existing_items) != len(incoming_items)
            and any(item.get("status") for item in incoming_items)
        )
        checklist_items_changed = (
            len(existing_items) == len(incoming_items)
            and any(
                not _technical_equal(previous_item, updated_item)
                for previous_item, updated_item in zip(existing_items, incoming_items)
            )
        )
        checklist_photos_changed = any(
            _photo(existing_payload, index) != _photo(incoming_payload, index)
            for index in range(max(len(existing_items), len(incoming_items)))
        )
        if (
            checklist_length_changed_with_status
            or checklist_items_changed
            or checklist_photos_changed
        ):
            return "evaluation_before_start"
        return None

    components_changed = (
        incoming_payload.get("cylinderOptionalItems")
        != existing_payload.get("cylinderOptionalItems")
    )
    dimensions_changed_without_permission = not allow_preparation_edit and any(
        incoming_payload.get(field) != existing_payload.get(field)
        for field in DIMENSIONS
    )
    operator_changed = (
        incoming_payload.get("disassemblyOperator")
        != existing_payload.get("disassemblyOperator")
    )
    start_time_changed = (
        incoming_payload.get("disassemblyStartedAt")
        != existing_payload.get("disassemblyStartedAt")
    )
    if (
        components_changed
        or dimensions_changed_without_permission
        or operator_changed
        or start_time_changed
    ):
        return "disassembly_preparation_locked"
    previous = existing_payload.get("disassemblyChecklist") or []
    items = incoming_payload.get("disassemblyChecklist") or []
    if len(previous) != len(items) or [item.get("component") for item in items] != [item.get("component") for item in previous]:
        return "disassembly_checklist_locked"
    if (incoming_payload.get("disassemblyEndedAt") != existing_payload.get("disassemblyEndedAt")
            or incoming_payload.get("disassemblyComplete") != existing_payload.get("disassemblyComplete")):
        return "disassembly_completion_locked"
    if action not in {None, "assess"}:
        return "invalid_disassembly_action"
    if action is not None and (not isinstance(index, int) or isinstance(index, bool) or index < 0 or index >= len(items)):
        return "invalid_disassembly_index"

    for position, (previous_item, updated_item) in enumerate(zip(previous, items)):
        if previous_item.get("confirmedAt"):
            if _is_confirmed_component_assessment_locked(
                previous_item,
                updated_item,
                position,
                action,
                index,
                allow_evaluation_edit,
                current_stage,
                existing_payload,
                incoming_payload,
            ):
                return "confirmed_evaluation_locked"
        elif position != index or action is None:
            if previous_item.get("firstAssessedAt") and not previous_item.get("confirmedAt"):
                if (updated_item.get("firstAssessedAt") != previous_item.get("firstAssessedAt")
                        or updated_item.get("confirmedAt") or updated_item.get("confirmedBy")):
                    return "evaluation_requires_action"
            elif (not _technical_equal(previous_item, updated_item)
                    or _photo(existing_payload, position) != _photo(incoming_payload, position)):
                return "evaluation_requires_action"

    if action == "assess":
        previous_item, updated_item = previous[index], items[index]
        error = _validate_assessment(
            previous_item, updated_item, allow_evaluation_edit
        )
        if error:
            return error

        now = datetime.now(timezone.utc).isoformat()
        updated_item["firstAssessedAt"] = previous_item.get("firstAssessedAt") or now
        updated_item["confirmedAt"] = now
        updated_item["confirmedBy"] = {"id": user.id, "name": user.name}
        if all(item.get("confirmedAt") for item in items) and not existing_payload.get("disassemblyComplete"):
            incoming_payload["disassemblyEndedAt"] = now
            incoming_payload["disassemblyComplete"] = True

    if requested_stage != "desmontagem" and current_stage == "desmontagem":
        if not incoming_payload.get("disassemblyComplete"):
            return "disassembly_incomplete"
        if any(item.get("status") == "Não conforme" and (
            not str(item.get("diagnosis") or "").strip() or not str(item.get("solution") or "").strip()
        ) for item in items):
            return "diagnosis_and_solution_required"
    return None
