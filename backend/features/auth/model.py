"""Persistence models and auth domain constants."""

from __future__ import annotations

from typing import Any

from sqlalchemy import Boolean, ForeignKey, Integer, String
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


ROLE_PERMISSIONS = {
    "admin": ["*"],
    "mechanic": ["service.view_assigned", "service.edit_assigned", "authorization.request", "dashboard.mybench", "files.view", "files.manage"],
    "workshop_supervisor": ["service.view_assigned", "service.edit_assigned", "authorization.request", "dashboard.mybench", "files.view", "files.manage"],
    "pcp": ["service.view_status", "service.create", "service.update_initial", "service.close_administrative", "dashboard.pcp", "clients.view", "clients.manage", "price_catalog.manage", "files.view", "files.manage"],
    "commercial": ["dashboard.view", "service.view_status", "service.budget.update", "price_catalog.view", "price_catalog.create"],
}

ROLE_CAPABILITIES = {
    "admin": [
        "ui.dashboard", "ui.receiving", "ui.inspection", "ui.execution", "ui.finished",
        "ui.workshop_benches", "ui.roadmap", "ui.files", "ui.users", "ui.pcp_clients",
        "ui.price_catalog", "ui.populator",
    ],
    "mechanic": [
        "ui.dashboard", "ui.receiving", "ui.inspection", "ui.execution", "ui.finished",
        "ui.workshop_benches", "ui.roadmap",
    ],
    "workshop_supervisor": [
        "ui.dashboard", "ui.receiving", "ui.inspection", "ui.execution", "ui.finished",
        "ui.workshop_benches", "ui.roadmap",
    ],
    "pcp": [
        "ui.dashboard", "ui.receiving", "ui.inspection", "ui.execution", "ui.finished",
        "ui.workshop_benches", "ui.roadmap", "ui.pcp_clients", "ui.price_catalog",
    ],
    "commercial": ["ui.dashboard", "ui.receiving", "ui.price_catalog"],
}

ROLE_LABELS = {"admin": "Admin", "mechanic": "Mecânico", "workshop_supervisor": "Supervisor de Oficina", "pcp": "PCP", "commercial": "Comercial"}
ADMIN_ROLE_LABELS = {"admin": "Administrador", "pcp": "PCP", "mechanic": "Mecânico", "workshop_supervisor": "Supervisor de Oficina", "commercial": "Comercial"}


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
    permissions = ROLE_PERMISSIONS.get(user.role)
    capabilities = ROLE_CAPABILITIES.get(user.role)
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

