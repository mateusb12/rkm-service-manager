"""Cylinder disassembly: prepare, start, assess every component, advance."""

from datetime import datetime, timezone
from math import inf

from .stages import ServiceOrderStage


DIMENSIONS = (
    "cylinderInternalDiameter", "cylinderExternalDiameter", "cylinderLength",
    "cylinderRodDiameter", "cylinderRodLength", "cylinderStroke",
)
CYLINDER_ORDER_TYPES = {"Cilindro", "Cilindro hidráulico", "Cilindro pneumático"}
ASSESSMENT_RESULTS = {"Conforme", "Não conforme"}
RETIRED_FIELDS = ("disassemblyTimingVersion", "disassemblyComplete")


def normalize_disassembly_checklist(payload):
    """Drop retired fields and read the single note of older orders as the diagnosis."""
    normalized = {key: value for key, value in (payload or {}).items() if key not in RETIRED_FIELDS}
    if "disassemblyChecklist" in normalized:
        normalized["disassemblyChecklist"] = [
            {
                "diagnosis": item.get("notes") or "",
                "solution": "",
                **{key: value for key, value in item.items() if key != "notes"},
            }
            for item in normalized["disassemblyChecklist"] or []
        ]
    return normalized


def is_cylinder(payload):
    return payload.get("orderType") in CYLINDER_ORDER_TYPES


def is_confirmed_evidence(payload, file_id, file_key):
    """Return whether the file documents a component whose assessment is confirmed."""
    return any(
        item.get("confirmedAt")
        and any(photo.get("id") == file_id or photo.get("key") == file_key for photo in _photos(payload, position))
        for position, item in enumerate(_checklist(payload))
    )


def apply_disassembly_transition(existing, incoming, user, current_stage, requested_stage, can_correct):
    """Apply one save to the disassembly, returning an error code when it is not allowed.

    Preparation and assessments stay editable until the order leaves the disassembly stage.
    ``can_correct`` lets the user fix them, and the components, at any stage.
    """
    action = incoming.pop("disassemblyAction", None)
    index = incoming.pop("disassemblyIndex", None)
    _restore_server_records(existing, incoming)

    started = bool(existing.get("disassemblyStartedAt"))
    if started and _differs(existing, incoming, "orderType"):
        return "disassembly_locked"
    if not is_cylinder(incoming):
        return "invalid_disassembly_action" if action else None

    if not started:
        if _has_new_assessment(existing, incoming):
            return "evaluation_before_start"
    elif _changes_locked_data(
        existing, incoming, index if action == "assess" else None, current_stage, can_correct
    ):
        return "disassembly_locked"
    elif current_stage == ServiceOrderStage.DESMONTAGEM and _components(existing) != _components(incoming):
        confirmations = [item["confirmedAt"] for item in _checklist(incoming) if item["confirmedAt"]]
        incoming["disassemblyEndedAt"] = max(confirmations) if _is_complete(incoming) else ""

    if action == "start":
        error = _start(incoming, started, current_stage)
    elif action == "assess":
        error = _assess(existing, incoming, index, user, current_stage, can_correct)
    else:
        error = "invalid_disassembly_action" if action else None
    if error:
        return error

    if current_stage == ServiceOrderStage.DESMONTAGEM and requested_stage != current_stage:
        return _advance_blocker(incoming)
    if (
        started
        and current_stage == ServiceOrderStage.ORCAMENTO
        and requested_stage != current_stage
        and not all(item.get("status") for item in _checklist(incoming))
    ):
        return "disassembly_incomplete"
    return None


def _start(incoming, started, current_stage):
    if started:
        return "disassembly_locked"
    if current_stage != ServiceOrderStage.DESMONTAGEM:
        return "invalid_disassembly_action"
    selected = incoming.get("cylinderOptionalItems") or []
    if (
        not incoming.get("disassemblyOperator")
        or not all(_is_positive_number(incoming.get(field)) for field in DIMENSIONS)
        or not selected
        or len(set(selected)) != len(selected)
        or _components(incoming) != selected
    ):
        return "disassembly_preparation_incomplete"
    incoming["disassemblyStartedAt"] = _now()
    incoming["disassemblyEndedAt"] = ""
    return None


def _assess(existing, incoming, index, user, current_stage, can_correct):
    if not existing.get("disassemblyStartedAt"):
        return "evaluation_before_start"
    checklist = _checklist(incoming)
    if not isinstance(index, int) or not 0 <= index < len(checklist):
        return "invalid_disassembly_action"
    item = checklist[index]
    if item.get("status") not in ASSESSMENT_RESULTS:
        return "invalid_disassembly_action"
    if not can_correct and current_stage != ServiceOrderStage.DESMONTAGEM:
        return "disassembly_locked"

    item["confirmedAt"] = _now()
    item["confirmedBy"] = {"id": user.id, "name": user.name}
    if _is_complete(incoming):
        incoming["disassemblyEndedAt"] = incoming["disassemblyEndedAt"] or item["confirmedAt"]
    return None


def _advance_blocker(payload):
    if not _is_complete(payload):
        return "disassembly_incomplete"
    for item in _checklist(payload):
        if item.get("status") == "Não conforme" and not all(
            str(item.get(field) or "").strip() for field in ("diagnosis", "solution")
        ):
            return "diagnosis_and_solution_required"
    return None


def _restore_server_records(existing, incoming):
    """Only this module writes times and confirmations, so whatever the client sent is discarded."""
    for field in ("disassemblyStartedAt", "disassemblyEndedAt"):
        incoming[field] = existing.get(field) or ""
    recorded = {item.get("component"): item for item in _checklist(existing)}
    for item in _checklist(incoming):
        for field in ("confirmedAt", "confirmedBy"):
            item[field] = recorded.get(item.get("component"), {}).get(field)


def _has_new_assessment(existing, incoming):
    def assessments(payload):
        return {
            (item.get("component"), field, item[field])
            for item in _checklist(payload)
            for field in ("status", "diagnosis", "solution")
            if item.get(field)
        }

    positions = range(max(len(_checklist(existing)), len(_checklist(incoming))))
    return bool(assessments(incoming) - assessments(existing)) or any(
        _photos(existing, position) != _photos(incoming, position) for position in positions
    )


def _changes_locked_data(existing, incoming, assessed_index, current_stage, can_correct):
    details_locked = not can_correct and current_stage != ServiceOrderStage.DESMONTAGEM
    if details_locked and any(
        _differs(existing, incoming, field) for field in ("disassemblyOperator", *DIMENSIONS)
    ):
        return True
    components = _components(incoming)
    selection = incoming.get("cylinderOptionalItems") or []
    if components != _components(existing):
        if not can_correct or selection != components or not _can_replace_components(existing, components):
            return True
    # Older orders may lack the selection; the screen then sends the checklist components instead.
    elif selection not in (existing.get("cylinderOptionalItems") or [], components):
        return True

    saved_items = {item.get("component"): item for item in _checklist(existing)}
    return any(
        _differs(before, after, "status")
        or details_locked
        and (
            _differs(before, after, "diagnosis")
            or _differs(before, after, "solution")
            or _photos(existing, position) != _photos(incoming, position)
        )
        for position, after in enumerate(_checklist(incoming))
        for before in [saved_items.get(after.get("component"), {})]
        if position != assessed_index
    )


def _can_replace_components(existing, components):
    """A component already budgeted stays, so what was quoted to the client is never lost."""
    return bool(components) and len(set(components)) == len(components) and all(
        item.get("component") in components or not _has_budget(item) for item in _checklist(existing)
    )


def _has_budget(item):
    return any(line.get("budgetItem") for line in [item, *(item.get("budgetItems") or [])])


def _checklist(payload):
    return payload.get("disassemblyChecklist") or []


def _components(payload):
    return [item.get("component") for item in _checklist(payload)]


def _photos(payload, position):
    return (payload.get("photos") or {}).get(f"disassemblyChecklist-{position}") or []


def _is_complete(payload):
    checklist = _checklist(payload)
    return bool(checklist) and all(item.get("confirmedAt") for item in checklist)


def _differs(before, after, field):
    return (before.get(field) or "") != (after.get(field) or "")


def _is_positive_number(value):
    try:
        return 0 < float(value) < inf
    except (TypeError, ValueError):
        return False


def _now():
    return datetime.now(timezone.utc).isoformat()
