"""Application factory for the Python backend."""

from __future__ import annotations

import logging
import os
import time
import uuid
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from flask import Flask, abort, current_app, g, jsonify, request, send_from_directory
from flask_cors import CORS
from sqlalchemy.exc import TimeoutError as SQLAlchemyTimeoutError
from werkzeug.exceptions import BadRequest, HTTPException
from werkzeug.utils import safe_join

try:
    from .swagger.api_docs import init_api, register_api_docs
except ImportError:
    from swagger.api_docs import init_api, register_api_docs

try:
    from .features.auth import register_auth
    from .features.clients import register_clients
    from .features.deployment_status import current_deployment
    from .features.devmetrics import register_devmetrics
    from .features.file_storage import register_file_storage
    from .features.price_catalog import register_price_catalog
    from .features.service_orders import register_service_orders
    from .version import current_version
except ImportError:
    from features.auth import register_auth
    from features.clients import register_clients
    from features.deployment_status import current_deployment
    from features.devmetrics import register_devmetrics
    from features.file_storage import register_file_storage
    from features.price_catalog import register_price_catalog
    from features.service_orders import register_service_orders
    from version import current_version


LOGGER = logging.getLogger(__name__)
FRONTEND_DIRECTORY = Path(__file__).resolve().parent / "public"
FRONTEND_API_PREFIXES = (
    "/api",
    "/auth",
    "/admin",
    "/clients",
    "/dev",
    "/files",
    "/price-catalog",
    "/service-orders",
    "/health",
    "/openapi.json",
    "/docs",
)


def _cors_origins() -> list[str]:
    configured_origins = os.getenv("CORS_ORIGINS", "http://localhost:5173")
    return [origin.strip() for origin in configured_origins.split(",") if origin.strip()]


def build_error_payload(message: str, status_code: int) -> tuple[Any, int]:
    return (
        jsonify(
            {
                "error": {
                    "code": status_code,
                    "message": message,
                },
                "request_id": getattr(g, "request_id", None),
            }
        ),
        status_code,
    )


def create_app(test_config: dict[str, Any] | None = None) -> Flask:
    """Create and configure the Flask application."""

    load_dotenv()

    app = Flask(__name__)
    app.config.from_mapping(
        APP_ENV=os.getenv("APP_ENV", "development"),
        CORS_ORIGINS=_cors_origins(),
        AUTH_JWT_SECRET=os.getenv("AUTH_JWT_SECRET", ""),
        DATABASE_URL=os.getenv("DATABASE_URL", ""),
        DB_PATH=os.getenv("DB_PATH", ""),
    )
    if test_config:
        app.config.update(test_config)

    CORS(app, origins=app.config["CORS_ORIGINS"])
    init_api(app)
    register_auth(app)
    register_clients(app)
    register_devmetrics(app)
    register_file_storage(app)
    register_price_catalog(app)
    register_service_orders(app)
    register_api_docs(app)
    return app


app = create_app()


@app.before_request
def start_request() -> None:
    g.request_id = request.headers.get("X-Request-ID") or str(uuid.uuid4())
    g.request_started_at = time.perf_counter()


@app.after_request
def finish_request(response):
    response.headers["X-Request-ID"] = g.request_id
    duration_ms = (time.perf_counter() - g.request_started_at) * 1000
    LOGGER.info(
        "%s %s -> %s (%.2fms) request_id=%s",
        request.method,
        request.path,
        response.status_code,
        duration_ms,
        g.request_id,
    )
    return response


@app.errorhandler(HTTPException)
def handle_http_error(error: HTTPException):
    if error.code == 405 and request.path.startswith(("/auth/", "/admin/", "/clients")):
        return jsonify({"error": "method_not_allowed"}), 405
    return build_error_payload(error.description, error.code or 500)


@app.errorhandler(BadRequest)
def handle_bad_request(error: BadRequest):
    data = getattr(error, "data", {}) or {}
    messages = data.get("messages") or data.get("errors")
    if request.path.startswith("/clients") and messages:
        fields = {
            field: values[0] if isinstance(values, list) else values
            for field, values in messages.get("json", messages).items()
        }
        return jsonify({"error": "validation_failed", "fields": fields}), 400
    return handle_http_error(error)


@app.errorhandler(Exception)
def handle_unexpected_error(error: Exception):
    if isinstance(error, SQLAlchemyTimeoutError):
        database = current_app.extensions.get("rkm_auth_database")
        if database:
            try:
                from .features.auth.repository import database_pool_diagnostics
            except ImportError:
                from features.auth.repository import database_pool_diagnostics
            pool_diagnostics = database_pool_diagnostics()
        else:
            pool_diagnostics = "unavailable"
        LOGGER.exception(
            "Database connection pool checkout failed method=%s path=%s "
            "pool_diagnostics=%s request_id=%s",
            request.method,
            request.path,
            pool_diagnostics,
            g.request_id,
        )
    else:
        LOGGER.exception(
            "Unhandled request error method=%s path=%s request_id=%s",
            request.method,
            request.path,
            g.request_id,
        )
    if current_app.config["APP_ENV"] == "development":
        return build_error_payload(str(error), 500)
    return build_error_payload("Internal server error", 500)


def serve_frontend(path: str = ""):
    """Serve the Vite build, falling back to the SPA entry point for client routes."""

    index_path = FRONTEND_DIRECTORY / "index.html"
    if not index_path.is_file():
        abort(404)

    request_path = f"/{path}" if path else "/"
    if any(
        request_path == prefix or request_path.startswith(f"{prefix}/")
        for prefix in FRONTEND_API_PREFIXES
    ):
        abort(404)

    file_path = safe_join(str(FRONTEND_DIRECTORY), path) if path else None
    if file_path and os.path.isfile(file_path):
        response = send_from_directory(str(FRONTEND_DIRECTORY), path)
        if path.startswith("assets/"):
            response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        else:
            response.headers["Cache-Control"] = "no-cache, must-revalidate"
        return response

    response = send_from_directory(str(FRONTEND_DIRECTORY), "index.html")
    response.headers["Cache-Control"] = "no-cache, must-revalidate"
    return response


@app.get("/health")
def health():
    return jsonify({"status": "ok", "service": "rkm-service-manager-python"})


@app.get("/health/version")
def version():
    response = jsonify(current_version())
    response.headers["Cache-Control"] = "no-store"
    return response


@app.get("/health/deployment")
def deployment():
    response = jsonify(current_deployment())
    response.headers["Cache-Control"] = "no-store"
    return response


@app.get("/")
def root():
    if (FRONTEND_DIRECTORY / "index.html").is_file():
        return serve_frontend()

    return jsonify(
        {
            "service": "rkm-service-manager-python",
            "status": "ok",
            "message": "RKM Service Manager API",
            "health": "/health",
            "swagger": "/docs/",
            "openapi": "/openapi.json",
        }
    )


@app.get("/<path:frontend_path>")
def frontend_route(frontend_path: str):
    return serve_frontend(frontend_path)

