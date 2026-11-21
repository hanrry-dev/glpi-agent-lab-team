
import asyncio
import os
import time

import httpx


GLPI_BASE_URL = os.getenv(
    "GLPI_BASE_URL", "http://localhost:8080"
).rstrip("/")

TOKEN_URL = f"{GLPI_BASE_URL}/api.php/token"

cached_token = None
token_expires_at = 0
refresh_token = None
token_lock = asyncio.Lock()


class GLPIError(Exception):
    def __init__(self, message, status=None):
        super().__init__(message)
        self.status = status


def get_timeout():
    return float(os.getenv("GLPI_TIMEOUT", "15000")) / 1000


async def request_token(params):
    global cached_token, refresh_token, token_expires_at

    try:
        async with httpx.AsyncClient(
            timeout=get_timeout()
        ) as client:
            response = await client.post(
                TOKEN_URL,
                data=params,
                headers={
                    "Content-Type": "application/x-www-form-urlencoded",
                    "Accept": "application/json",
                },
            )
    except httpx.RequestError as exc:
        raise GLPIError(
            "Não foi possível conectar ao servidor GLPI."
        ) from exc

    try:
        data = response.json()
    except ValueError:
        data = {}

    if (
        response.status_code >= 400
        or not isinstance(data, dict)
        or not data.get("access_token")
    ):
        raise GLPIError(
            f"Falha na autenticação OAuth do GLPI "
            f"(HTTP {response.status_code}).",
            response.status_code,
        )

    cached_token = data["access_token"]
    refresh_token = data.get("refresh_token") or refresh_token
    token_expires_at = time.time() + float(
        data.get("expires_in") or 3600
    )

    return cached_token


async def get_token(force_refresh=False):
    global cached_token, refresh_token, token_expires_at

    if (
        not force_refresh
        and cached_token
        and token_expires_at - time.time() > 120
    ):
        return cached_token

    async with token_lock:
        if (
            not force_refresh
            and cached_token
            and token_expires_at - time.time() > 120
        ):
            return cached_token

        if refresh_token:
            try:
                return await request_token({
                    "grant_type": "refresh_token",
                    "refresh_token": refresh_token,
                    "client_id": os.getenv("GLPI_CLIENT_ID", ""),
                    "client_secret": os.getenv(
                        "GLPI_CLIENT_SECRET", ""
                    ),
                })
            except GLPIError:
                cached_token = None
                refresh_token = None

        return await request_token({
            "grant_type": "password",
            "client_id": os.getenv("GLPI_CLIENT_ID", ""),
            "client_secret": os.getenv("GLPI_CLIENT_SECRET", ""),
            "username": os.getenv("GLPI_USERNAME", ""),
            "password": os.getenv("GLPI_PASSWORD", ""),
            "scope": os.getenv("GLPI_SCOPE", "api"),
        })


async def glpi_request(path, method="GET", json_body=None, retry=True):
    global cached_token, token_expires_at

    token = await get_token()

    try:
        async with httpx.AsyncClient(
            timeout=get_timeout()
        ) as client:
            response = await client.request(
                method,
                f"{GLPI_BASE_URL}/api.php/v2{path}",
                json=json_body,
                headers={
                    "Authorization": f"Bearer {token}",
                    "Accept": "application/json",
                },
            )
    except httpx.RequestError as exc:
        raise GLPIError(
            "Não foi possível consultar a API do GLPI."
        ) from exc

    if response.status_code == 401 and retry:
        cached_token = None
        token_expires_at = 0
        await get_token(force_refresh=True)
        return await glpi_request(
            path,
            method=method,
            json_body=json_body,
            retry=False,
        )

    if (
        response.status_code >= 400
        and response.status_code != 206
    ):
        raise GLPIError(
            f"A API do GLPI retornou HTTP "
            f"{response.status_code}.",
            response.status_code,
        )

    if response.status_code == 204 or not response.content:
        data = {}
    else:
        try:
            data = response.json()
        except ValueError as exc:
            raise GLPIError(
                "O GLPI retornou uma resposta JSON inválida.",
                response.status_code,
            ) from exc

    return {
        "data": data,
        "contentRange": response.headers.get("content-range"),
    }


async def list_tickets(start=0, limit=20):
    safe_start = max(0, int(start))
    safe_limit = min(100, max(1, int(limit)))

    return await glpi_request(
        f"/Assistance/Ticket?start={safe_start}&limit={safe_limit}"
    )


def _resource_id(value, resource):
    try:
        resource_id = int(value)
    except (TypeError, ValueError) as exc:
        raise GLPIError(f"ID de {resource} inválido.") from exc

    if resource_id < 1:
        raise GLPIError(f"ID de {resource} inválido.")
    return resource_id


async def get_session():
    return await glpi_request("/session")


async def get_ticket(ticket_id):
    safe_id = _resource_id(ticket_id, "chamado")
    return await glpi_request(f"/Assistance/Ticket/{safe_id}")


async def get_ticket_timeline(ticket_id):
    safe_id = _resource_id(ticket_id, "chamado")
    return await glpi_request(
        f"/Assistance/Ticket/{safe_id}/Timeline"
    )


async def list_articles(start=0, limit=20):
    safe_start = max(0, int(start))
    safe_limit = min(100, max(1, int(limit)))

    return await glpi_request(
        f"/Knowledgebase/Article?start={safe_start}&limit={safe_limit}"
    )


async def get_article(article_id):
    safe_id = _resource_id(article_id, "artigo")
    return await glpi_request(f"/Knowledgebase/Article/{safe_id}")


async def list_categories():
    categories = []
    start = 0
    limit = 100

    while True:
        result = await glpi_request(
            f"/Dropdowns/ITILCategory?start={start}&limit={limit}"
        )
        batch = result["data"]

        if not isinstance(batch, list):
            raise GLPIError(
                "A API do GLPI retornou uma lista de categorias inválida."
            )

        for category in batch:
            if not isinstance(category, dict):
                continue

            category_id = category.get("id")
            name = category.get("completename") or category.get("name")

            if category_id is not None and name:
                categories.append({
                    "id": category_id,
                    "name": name,
                })

        content_range = result.get("contentRange") or ""
        total_match = content_range.rsplit("/", 1)

        if len(total_match) != 2 or not total_match[1].isdigit():
            if len(batch) < limit:
                break
        elif start + len(batch) >= int(total_match[1]):
            break

        if not batch:
            break

        start += len(batch)

    return categories


async def create_ticket(name, content, category_id, urgency):
    return await glpi_request(
        "/Assistance/Ticket",
        method="POST",
        json_body={
            "name": name,
            "content": content,
            "category": {"id": category_id},
            "urgency": urgency,
        },
    )
