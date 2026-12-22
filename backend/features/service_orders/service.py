"""Service order creation workflows."""

from __future__ import annotations

import re
from copy import deepcopy
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .disassembly import DIMENSIONS
from .model import ArrivalMethod, ServiceOrder
from .repository import save_service_order
from .stages import STAGE_STATUSES, parse_stage


_ORDER_NUMBER_PATTERN = re.compile(r"^OS-LD\.TC-(\d{4})-(\d+)$", re.IGNORECASE)
_WARRANTY_RETRY_LIMIT = 5
_WARRANTY_COPY_FIELDS = (
    "orderType", "clientReference", "equipment", "hydraulic", "pneumatic",
    "fluidApplication", "equipmentLocation", *DIMENSIONS, "cylinderOptionalItems", "cylinderOptionalItemsOther",
    "invoiceNumber", "expectedDeliveryDate", "urgent", "requester", "openingDate",
    "receivedBy", "seller", "deliveredBy", "receivedAccessories", "shippingNotes",
)


# Written only by confirm_delivery; client payloads can never set or change them.
DELIVERY_FIELDS = ("deliveryConfirmedAt", "deliveryConfirmedBy", "warrantyDays")
# Single source for the warranty periods; the stage catalog sends them to the frontend.
WARRANTY_OPTIONS = (
    {"days": 90, "label": "3 meses"},
    {"days": 180, "label": "6 meses"},
    {"days": 365, "label": "1 ano"},
)
# Orders delivered before the period could be chosen have no warrantyDays.
DEFAULT_WARRANTY_DAYS = 90


class DeliveryError(Exception):
    """The delivery could not be confirmed under the current order state."""

    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


class WarrantyOrderError(Exception):
    """A warranty clone could not be created under the current order state."""

    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


def create_service_order(
    database: Session,
    *,
    order_number: str,
    client_id: int,
    invoice_file_id: str | None,
    created_by: str,
    status: str,
    stage: str,
    arrival_method: ArrivalMethod | None,
    payload: dict,
    now: datetime,
) -> ServiceOrder:
    """Build and add a service order inside the caller's transaction."""
    order = ServiceOrder(
        id=order_number,
        order_number=order_number,
        client_id=client_id,
        invoice_file_id=invoice_file_id,
        created_by=created_by,
        status=status,
        stage=stage,
        arrival_method=arrival_method,
        payload=payload,
        created_at=now,
        updated_at=now,
    )
    return save_service_order(database, order)


def _next_service_order_number(database: Session) -> str:
    latest = None
    for value in database.scalars(select(ServiceOrder.order_number)).all():
        match = _ORDER_NUMBER_PATTERN.fullmatch(value or "")
        if not match:
            continue
        candidate = (int(match.group(1)), int(match.group(2)))
        if latest is None or candidate > latest:
            latest = candidate
    year = latest[0] if latest else datetime.now().year
    sequence = latest[1] + 1 if latest else 1
    return f"OS-LD.TC-{year}-{sequence:03d}"


def _empty_disassembly_item(component: str) -> dict:
    return {
        "component": component,
        "status": "",
        "diagnosis": "",
        "solution": "",
        "confirmedAt": None,
        "confirmedBy": None,
        "budgetItem": "",
        "budgetItemId": None,
        "budgetUnit": "",
        "budgetUnitPriceCents": 0,
        "budgetQuantity": "",
        "stockReceived": False,
        "budgetItems": [],
    }


def _build_warranty_payload(
    source: ServiceOrder,
    order_number: str,
    customer_report: str,
    user,
    now: datetime,
) -> dict:
    original = source.payload or {}
    payload = {
        key: deepcopy(original[key])
        for key in _WARRANTY_COPY_FIELDS
        if key in original
    }
    equipment = str(original.get("equipment") or "").strip()
    payload.update(
        {
            "orderNumber": order_number,
            "previousOrderNumber": source.order_number,
            "equipment": equipment if equipment.startswith("[GARANTIA]") else f"[GARANTIA] {equipment}".strip(),
            "claimedDefect": customer_report,
            "stage": "desmontagem",
            "stageLabel": "Desmontagem",
            "status": STAGE_STATUSES[parse_stage("desmontagem")],
            "createdAt": now.isoformat(),
            "createdBy": {"id": user.id, "name": user.name},
            "updatedAt": now.isoformat(),
            "photos": deepcopy(original.get("photos") or {}),
            "disassemblyStartedAt": "",
            "disassemblyEndedAt": "",
            "disassemblyControlled": False,
            "disassemblyOperator": "",
            "disassemblyNotes": "",
            "partsDisposition": "",
            "partsSeparated": False,
            "oilCollected": False,
            "disassemblyChecklist": [
                _empty_disassembly_item(str(component))
                for component in original.get("cylinderOptionalItems") or []
            ],
            "repairMechanic": "",
            "repairMechanicAssignedAt": "",
            "repairMechanicAssignedBy": None,
            "repairStartedAt": "",
            "repairTimingVersion": 0,
            "repairCompletedAt": "",
            "workPerformed": "",
            "testResult": "",
            "qualityApproved": False,
            "diagnosis": "",
            "measurements": "",
            "repairRecommendation": "",
            "approvalRequired": False,
            "approvalStatus": "Pendente",
            "approvalDecisionAt": "",
            "materialStatus": "A verificar",
            "approvalReference": "",
            "awaitingCustomerApproval": False,
            "awaitingDisassembly": True,
            "awaitingRepair": False,
        }
    )
    return payload


def confirm_delivery(order: ServiceOrder, user, warranty_days) -> None:
    """Record the customer delivery once; the chosen warranty period starts here."""
    if order.stage != "entrega":
        raise DeliveryError("delivery_stage_required")
    if (order.payload or {}).get("deliveryConfirmedAt"):
        raise DeliveryError("delivery_already_confirmed")
    if warranty_days not in [option["days"] for option in WARRANTY_OPTIONS]:
        raise DeliveryError("warranty_period_required")
    now = datetime.now(timezone.utc)
    order.updated_at = now
    order.payload = {
        **(order.payload or {}),
        "deliveryConfirmedAt": now.isoformat(),
        "deliveryConfirmedBy": {"id": user.id, "name": user.name},
        "warrantyDays": warranty_days,
        "updatedAt": now.isoformat(),
    }


def create_warranty_service_order(
    database: Session,
    source: ServiceOrder,
    customer_report: str,
    user,
) -> ServiceOrder:
    """Clone the receiving and identification data into an open warranty OS."""
    if not customer_report.strip():
        raise WarrantyOrderError("warranty_report_required")
    if source.stage != "entrega":
        raise WarrantyOrderError("warranty_stage_required")

    delivered_at = (source.payload or {}).get("deliveryConfirmedAt")
    if not delivered_at:
        raise WarrantyOrderError("delivery_confirmation_required")
    now = datetime.now(timezone.utc)
    warranty_days = source.payload.get("warrantyDays", DEFAULT_WARRANTY_DAYS)
    if now >= datetime.fromisoformat(delivered_at) + timedelta(days=warranty_days):
        raise WarrantyOrderError("warranty_period_ended")

    for _ in range(_WARRANTY_RETRY_LIMIT):
        order_number = _next_service_order_number(database)
        payload = _build_warranty_payload(source, order_number, customer_report.strip(), user, now)
        try:
            order = create_service_order(
                database,
                order_number=order_number,
                client_id=source.client_id,
                invoice_file_id=source.invoice_file_id,
                created_by=user.id,
                status=STAGE_STATUSES[parse_stage("desmontagem")],
                stage="desmontagem",
                arrival_method=source.arrival_method,
                payload=payload,
                now=now,
            )
            database.commit()
            return order
        except IntegrityError:
            database.rollback()
            if database.get(ServiceOrder, order_number):
                continue
            raise

    raise WarrantyOrderError("service_order_number_conflict")
