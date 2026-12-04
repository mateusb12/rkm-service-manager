"""Persistence models and auth domain constants."""

from __future__ import annotations

from typing import Any

from sqlalchemy import Boolean, ForeignKey, Integer, String
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


ROLE_PERMISSIONS = {"admin": ["*"]}

ROLE_CAPABILITIES = {
    "admin": [
        "ui.dashboard", "ui.receiving", "ui.inspection", "ui.execution", "ui.finished",
        "ui.workshop_benches", "ui.roadmap", "ui.files", "ui.users", "ui.pcp_clients",
        "ui.price_catalog", "ui.populator",
    ],
}

ROLE_LABELS = {
    "admin": "Admin",
    "mechanic": "Mecânico",
    "workshop_supervisor": "Supervisor de Oficina",
    "commercial_supervisor": "Supervisor Comercial",
    "pcp": "PCP",
    "commercial": "Comercial",
}
ADMIN_ROLE_LABELS = {
    "admin": "Administrador",
    "pcp": "PCP",
    "mechanic": "Mecânico",
    "workshop_supervisor": "Supervisor de Oficina",
    "commercial_supervisor": "Supervisor Comercial",
    "commercial": "Comercial",
}

ADMIN_OPERATIONAL_PERMISSIONS = [
    "authorization.request",
    "clients.manage",
    "clients.view",
    "dashboard.mybench",
    "dashboard.pcp",
    "dashboard.view",
    "dev.metrics",
    "files.manage",
    "files.view",
    "price_catalog.create",
    "price_catalog.manage",
    "price_catalog.view",
    "service.budget.update",
    "service.budget.view",
    "service.close_administrative",
    "service.create",
    "service.edit_assigned",
    "service.update_initial",
    "service.view_assigned",
    "service.view_status",
]

ADMIN_OPERATIONAL_CAPABILITIES = [
    capability for capability in ROLE_CAPABILITIES["admin"] if capability != "ui.users"
]

for role in ROLE_LABELS:
    if role != "admin":
        if role == "commercial_supervisor":
            ROLE_PERMISSIONS[role] = ROLE_PERMISSIONS["admin"]
            ROLE_CAPABILITIES[role] = ROLE_CAPABILITIES["admin"]
        else:
            ROLE_PERMISSIONS[role] = ADMIN_OPERATIONAL_PERMISSIONS
            ROLE_CAPABILITIES[role] = ADMIN_OPERATIONAL_CAPABILITIES


def permissions_for_role(role: str) -> list[str] | None:
    return ROLE_PERMISSIONS.get(role)


def capabilities_for_role(role: str) -> list[str] | None:
    return ROLE_CAPABILITIES.get(role)


def authorization_role(role: str) -> str:
    return "admin" if role in ROLE_LABELS else role


class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String, primary_key=True)
    email: Mapped[str] = mapped_column(String, unique=True, nullable=False)
    name: Mapped[str] = mapped_column(String, nullable=False)
    role: Mapped[str] = mapped_column(String, nullable=False)
    bench: Mapped[str | None] = mapped_column(String, nullable=True)
    password_hash: Mapped[str] = mapped_column(String, nullable=False)
    active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[int] = mapped_column(Integer, nullable=False)
    last_login_at: Mapped[int | None] = mapped_column(Integer, nullable=True)
    sessions: Mapped[list["AuthSession"]] = relationship(back_populates="user")


class AuthSession(Base):
    __tablename__ = "sessions"

    id: Mapped[str] = mapped_column(String, primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"), nullable=False, index=True)
    access_hash: Mapped[str] = mapped_column(String, unique=True, nullable=False, index=True)
    refresh_hash: Mapped[str] = mapped_column(String, unique=True, nullable=False, index=True)
    created_at: Mapped[int] = mapped_column(Integer, nullable=False)
    last_used_at: Mapped[int] = mapped_column(Integer, nullable=False)
    access_expires_at: Mapped[int] = mapped_column(Integer, nullable=False)
    expires_at: Mapped[int] = mapped_column(Integer, nullable=False)
    absolute_expires_at: Mapped[int] = mapped_column(Integer, nullable=False)
    revoked_at: Mapped[int | None] = mapped_column(Integer, nullable=True)
    user: Mapped[User] = relationship(back_populates="sessions")


def serialize_user(user: User) -> dict[str, Any] | None:
    permissions = permissions_for_role(user.role)
    capabilities = capabilities_for_role(user.role)
    if permissions is None or capabilities is None:
        return None
    return {
        "id": user.id,
        "email": user.email,
        "name": user.name,
        "role": user.role,
        "bench": user.bench,
        "roleLabel": ROLE_LABELS[user.role],
        "permissions": permissions,
        "capabilities": capabilities,
    }


def summarize_user(user: User) -> dict[str, Any]:
    return {
        "id": user.id,
        "email": user.email,
        "name": user.name,
        "role": user.role,
        "bench": user.bench,
        "roleLabel": ADMIN_ROLE_LABELS.get(user.role, ""),
        "active": user.active,
        "createdAt": user.created_at,
        "lastLoginAt": user.last_login_at,
    }

