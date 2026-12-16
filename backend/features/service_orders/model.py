"""Persistence model for the flexible service order document."""

from __future__ import annotations

from datetime import datetime
from enum import StrEnum
from typing import TYPE_CHECKING, Any

from sqlalchemy import DateTime, Enum, ForeignKey, Index, JSON, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

if TYPE_CHECKING:
    from ..clients.model import Client
    from ..file_storage.model import File

try:
    from ..auth.model import Base
except ImportError:
    from features.auth.model import Base


class ArrivalMethod(StrEnum):
    COLETA_CLIENTE = "coleta_cliente"
    CLIENTE_ENTREGOU = "cliente_entregou"


class ServiceOrder(Base):
    """Stable query envelope around an intentionally flexible OS payload."""

    __tablename__ = "service_orders"
    __table_args__ = (Index("ix_service_orders_status", "status"),)

    id: Mapped[str] = mapped_column(String, primary_key=True)
    order_number: Mapped[str] = mapped_column(String, unique=True, nullable=False, index=True)
    client_id: Mapped[int] = mapped_column(ForeignKey("clients.id"), nullable=False, index=True)
    client: Mapped["Client"] = relationship("Client")
    invoice_file_id: Mapped[str | None] = mapped_column(
        ForeignKey("files.id", ondelete="SET NULL"), nullable=True, index=True
    )
    invoice_file: Mapped["File | None"] = relationship("File")
    created_by: Mapped[str] = mapped_column(ForeignKey("users.id"), nullable=False, index=True)
    created_by_user: Mapped["User"] = relationship("User", foreign_keys=[created_by])
    status: Mapped[str] = mapped_column(String, nullable=False, default="Recebido")
    stage: Mapped[str] = mapped_column(String, nullable=False, default="recebimento")
    arrival_method: Mapped[ArrivalMethod | None] = mapped_column(
        Enum(
            ArrivalMethod,
            native_enum=False,
            validate_strings=True,
            values_callable=lambda enum: [method.value for method in enum],
        ),
        nullable=True,
    )
    payload: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    stage_changes: Mapped[list["ServiceOrderStageChange"]] = relationship(
        back_populates="service_order",
        order_by="ServiceOrderStageChange.changed_at",
        cascade="all, delete-orphan",
    )


class ServiceOrderStageChange(Base):
    """Append-only record of a service order stage transition."""

    __tablename__ = "service_order_stage_changes"
    __table_args__ = (Index("ix_service_order_stage_changes_order", "service_order_id", "changed_at"),)

    id: Mapped[str] = mapped_column(String, primary_key=True)
    service_order_id: Mapped[str] = mapped_column(
        ForeignKey("service_orders.id", ondelete="CASCADE"), nullable=False
    )
    from_stage: Mapped[str] = mapped_column(String, nullable=False)
    to_stage: Mapped[str] = mapped_column(String, nullable=False)
    changed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    changed_by_id: Mapped[str] = mapped_column(String, nullable=False)
    changed_by_name: Mapped[str] = mapped_column(String, nullable=False)
    service_order: Mapped[ServiceOrder] = relationship(back_populates="stage_changes")
