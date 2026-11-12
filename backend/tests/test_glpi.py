
import pytest
from fastapi.testclient import TestClient

from backend.app import main
from backend.app.security import create_access_token
from backend.app.glpi_client import GLPIError


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv(
        "JWT_SECRET",
        "chave-segura-exclusiva-para-testes-automatizados-2026"
    )

    with TestClient(main.app) as test_client:
        yield test_client


def test_glpi_sem_token(client):
    response = client.get("/api/glpi/tickets")

    assert response.status_code == 401


def test_glpi_token_invalido(client):
    response = client.get(
        "/api/glpi/tickets",
        headers={
            "Authorization": "Bearer token_invalido"
        }
    )

    assert response.status_code == 401


def test_glpi_consulta_sucesso(client, monkeypatch):
    async def fake_list_tickets(start, limit):
        return {
            "data": [
                {"id": 1, "name": "Chamado de teste"}
            ],
            "contentRange": "0-0/1"
        }

    monkeypatch.setattr(
        main,
        "list_glpi_tickets",
        fake_list_tickets
    )

    token = create_access_token(1, "usuario_teste")

    response = client.get(
        "/api/glpi/tickets?start=0&limit=20",
        headers={
            "Authorization": f"Bearer {token}"
        }
    )

    assert response.status_code == 200
    assert len(response.json()["tickets"]) == 1
    assert response.json()["tickets"][0]["id"] == 1


def test_glpi_falha_servidor(client, monkeypatch):
    async def fake_list_tickets(start, limit):
        raise GLPIError(
            "Não foi possível conectar ao GLPI.",
            status=503
        )

    monkeypatch.setattr(
        main,
        "list_glpi_tickets",
        fake_list_tickets
    )

    token = create_access_token(1, "usuario_teste")

    response = client.get(
        "/api/glpi/tickets",
        headers={
            "Authorization": f"Bearer {token}"
        }
    )

    assert response.status_code == 502


def test_glpi_limite_invalido(client):
    token = create_access_token(1, "usuario_teste")

    response = client.get(
        "/api/glpi/tickets?limit=200",
        headers={
            "Authorization": f"Bearer {token}"
        }
    )

    assert response.status_code == 422
