import pytest
from fastapi.testclient import TestClient

from backend.app import database, main
from backend.app.security import create_access_token


@pytest.fixture
def client(tmp_path, monkeypatch):
    test_db = tmp_path / "glpiloto_test_tickets.db"
    monkeypatch.setattr(database, "DB_PATH", test_db)
    monkeypatch.setenv(
        "JWT_SECRET",
        "chave-segura-exclusiva-para-testes-automatizados-2026"
    )
    database.init_db()

    with TestClient(main.app) as test_client:
        yield test_client


def test_criar_chamado_sucesso(client):
    token = create_access_token(1, "usuario_teste")

    response = client.post(
        "/api/tickets",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "title": "Problema no Monitor",
            "description": "Tela piscando sem parar",
            "category": "Hardware",
            "urgency": "Alta"
        }
    )

    assert response.status_code == 201
    data = response.json()
    assert data["ticket"]["title"] == "Problema no Monitor"
    assert data["ticket"]["status"] == "aberto"
    assert data["ticket"]["id"] > 0


def test_criar_chamado_sem_autenticacao(client):
    response = client.post(
        "/api/tickets",
        json={
            "title": "Problema no Monitor",
            "description": "Tela piscando sem parar",
            "category": "Hardware",
            "urgency": "Alta"
        }
    )

    assert response.status_code == 401


def test_criar_chamado_campos_vazios(client):
    token = create_access_token(1, "usuario_teste")

    response = client.post(
        "/api/tickets",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "title": "   ",
            "description": "",
            "category": "Hardware",
            "urgency": "Média"
        }
    )

    assert response.status_code == 400
