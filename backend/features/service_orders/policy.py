"""Visibility policy for service order representations."""

from __future__ import annotations

from enum import StrEnum

from .stages import ServiceOrderStage


class ServiceOrderSection(StrEnum):
    RECEBIMENTO = "receiving"
    IDENTIFICACAO = "identification"
    DESMONTAGEM = "disassembly"
    ORCAMENTO = "budget"
    REPARO = "repair"
    ENTREGA = "delivery"


INITIAL_STAGES = {
    ServiceOrderStage.RECEBIMENTO,
    ServiceOrderStage.IDENTIFICACAO,
}

MECHANIC_EDITABLE_STAGE = ServiceOrderStage.DESMONTAGEM
MECHANIC_REPAIR_STAGE = ServiceOrderStage.REPARO
MECHANIC_ROLES = {"mechanic", "workshop_supervisor"}
STAGE_SECTIONS = {
    ServiceOrderStage.RECEBIMENTO: ServiceOrderSection.RECEBIMENTO,
    ServiceOrderStage.IDENTIFICACAO: ServiceOrderSection.IDENTIFICACAO,
    ServiceOrderStage.DESMONTAGEM: ServiceOrderSection.DESMONTAGEM,
    ServiceOrderStage.ORCAMENTO: ServiceOrderSection.ORCAMENTO,
    ServiceOrderStage.REPARO: ServiceOrderSection.REPARO,
    ServiceOrderStage.ENTREGA: ServiceOrderSection.ENTREGA,
}


def can_view_service_order_stage(role: str, stage: ServiceOrderStage) -> bool:
    if role == "admin":
        return True
    if role == "commercial":
        return stage == ServiceOrderStage.ORCAMENTO
    if role in MECHANIC_ROLES:
        return stage not in INITIAL_STAGES and stage != ServiceOrderStage.ORCAMENTO
    return role == "pcp" and stage in INITIAL_STAGES


def can_edit_service_order_stage(role: str, stage: ServiceOrderStage) -> bool:
    if role == "admin":
        return True
    if role == "commercial":
        return stage == ServiceOrderStage.ORCAMENTO
    if role in MECHANIC_ROLES:
        return stage in {MECHANIC_EDITABLE_STAGE, MECHANIC_REPAIR_STAGE}
    return role == "pcp" and stage in INITIAL_STAGES


def can_advance_service_order_from(role: str, stage: ServiceOrderStage) -> bool:
    if role == "admin":
        return True
    if role == "commercial":
        return stage == ServiceOrderStage.ORCAMENTO
    if role in MECHANIC_ROLES:
        return stage == MECHANIC_EDITABLE_STAGE
    return role == "pcp" and stage in (INITIAL_STAGES | {ServiceOrderStage.DESMONTAGEM})


def service_order_stage_capabilities(role: str, stage: ServiceOrderStage) -> dict[str, bool]:
    can_edit = can_edit_service_order_stage(role, stage)
    return {
        "canView": can_view_service_order_stage(role, stage),
        "canEdit": can_edit,
        "canComplete": can_edit,
        "canAdvanceTo": can_advance_service_order_from(role, stage),
    }


def can_create_service_order(role: str, stage: ServiceOrderStage) -> bool:
    return role == "admin" or (role == "pcp" and stage in INITIAL_STAGES)


def can_update_service_order(
    role: str,
    current_stage: ServiceOrderStage,
    target_stage: ServiceOrderStage,
) -> bool:
    if role == "admin":
        return True
    if role in MECHANIC_ROLES:
        if current_stage == MECHANIC_REPAIR_STAGE:
            return target_stage in {MECHANIC_REPAIR_STAGE, ServiceOrderStage.ENTREGA}
        return current_stage == MECHANIC_EDITABLE_STAGE and target_stage in {
            MECHANIC_EDITABLE_STAGE,
            ServiceOrderStage.ORCAMENTO,
        }
    if role == "commercial":
        return current_stage == ServiceOrderStage.ORCAMENTO and target_stage in {
            ServiceOrderStage.ORCAMENTO,
            ServiceOrderStage.REPARO,
        }
    if role != "pcp":
        return False
    if current_stage in INITIAL_STAGES:
        return target_stage in {
            ServiceOrderStage.RECEBIMENTO,
            ServiceOrderStage.IDENTIFICACAO,
            ServiceOrderStage.DESMONTAGEM,
        }
    # PCP may return to its receiving section without reopening the workflow.
    return target_stage == current_stage


def visible_sections(role: str) -> set[ServiceOrderSection]:
    return {
        section
        for stage, section in STAGE_SECTIONS.items()
        if can_view_service_order_stage(role, stage)
    }
