"""
Veridian BI — Drop-in Python Client for JupyterLab, VS Code & Data Engineering Pipelines.

Zero mandatory third-party dependencies (uses Python stdlib urllib/json).
Optional: install `pandas` or `polars` for `.df()` / `.polars()` DataFrame helpers.

Quickstart in Jupyter:
    from veridian_client import VeridianClient

    v = VeridianClient("https://forecast.itneubauer.com", persona_id="persona-director")
    df = v.df("SELECT * FROM ontology_objects LIMIT 25")
    df.head()
"""

from __future__ import annotations

import json
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Dict, List, Optional


class VeridianError(RuntimeError):
    """Raised when the Veridian API returns a non-2xx HTTP response."""

    def __init__(self, status: int, message: str, body: str = ""):
        super().__init__(f"Veridian HTTP {status}: {message}")
        self.status = status
        self.body = body


class VeridianClient:
    """Governed SQL, Semantic Layer, dbt & BI-as-Code client for Veridian Enterprise."""

    def __init__(
        self,
        base_url: str,
        *,
        username: Optional[str] = None,
        password: Optional[str] = None,
        token: Optional[str] = None,
        api_key: Optional[str] = None,
        persona_id: Optional[str] = None,
        tenant_id: Optional[str] = None,
        timeout: float = 30.0,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self.token = token
        self.api_key = api_key
        self.persona_id = persona_id
        self.tenant_id = tenant_id
        self.timeout = timeout
        if username and password and not self.token:
            self.login(username, password)

    def _headers(self, extra: Optional[Dict[str, str]] = None) -> Dict[str, str]:
        h: Dict[str, str] = {"Accept": "application/json"}
        if self.token:
            h["Authorization"] = f"Bearer {self.token}"
        if self.api_key:
            h["x-api-key"] = self.api_key
        if self.persona_id:
            h["x-persona-id"] = self.persona_id
            h["x-access-purpose"] = "GENERAL_ANALYTICS"
        if self.tenant_id:
            h["x-tenant-id"] = self.tenant_id
        if extra:
            h.update(extra)
        return h

    def _request(
        self,
        method: str,
        path: str,
        payload: Any = None,
        *,
        content_type: str = "application/json",
        raw_text: bool = False,
    ) -> Any:
        url = f"{self.base_url}{path}"
        data: Optional[bytes] = None
        extra_headers: Dict[str, str] = {}
        if payload is not None:
            extra_headers["Content-Type"] = content_type
            if isinstance(payload, (bytes, bytearray)):
                data = bytes(payload)
            elif isinstance(payload, str):
                data = payload.encode("utf-8")
            else:
                data = json.dumps(payload).encode("utf-8")

        req = urllib.request.Request(url, data=data, headers=self._headers(extra_headers), method=method)
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                body = resp.read().decode("utf-8")
                if raw_text:
                    return body
                return json.loads(body) if body else {}
        except urllib.error.HTTPError as exc:
            err_body = exc.read().decode("utf-8", errors="replace")
            msg = err_body
            try:
                parsed = json.loads(err_body)
                msg = parsed.get("error") or parsed.get("message") or err_body
            except Exception:
                pass
            raise VeridianError(exc.code, str(msg), err_body) from None

    def login(self, username: str, password: str) -> Dict[str, Any]:
        res = self._request("POST", "/api/auth/login", {"username": username, "password": password})
        self.token = res.get("token")
        return res

    def logout(self) -> Dict[str, Any]:
        res = self._request("POST", "/api/auth/logout", {})
        self.token = None
        return res

    def sql(
        self,
        query: str,
        *,
        engine: str = "duckdb",
        dataset_ids: Optional[List[str]] = None,
        max_rows: int = 5000,
    ) -> Dict[str, Any]:
        body: Dict[str, Any] = {"sql": query, "engine": engine, "maxRows": max_rows}
        if dataset_ids:
            body["datasetIds"] = dataset_ids
        return self._request("POST", "/api/forge/sql-lab/execute", body)

    def df(self, query: str, *, engine: str = "duckdb", dataset_ids: Optional[List[str]] = None, max_rows: int = 5000):
        import pandas as pd  # type: ignore
        result = self.sql(query, engine=engine, dataset_ids=dataset_ids, max_rows=max_rows)
        return pd.DataFrame(result.get("rows", []), columns=result.get("columns") or None)

    def datasets(self) -> List[Dict[str, Any]]:
        res = self._request("GET", "/api/forge/datasets")
        return res.get("datasets", res) if isinstance(res, dict) else res

    def measures(self) -> List[Dict[str, Any]]:
        res = self._request("GET", "/api/forge/semantic")
        return res.get("measures", res) if isinstance(res, dict) else res
