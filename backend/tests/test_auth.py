
import sqlite3

import pytest
from fastapi.testclient import TestClient

from backend.app import auth, database, main


@pytest.fixture
def client(tmp_path, monkeypatch):
    # Banco temporário, separado do banco real
    test_db = tmp_path / "glpiloto_test.db"

    monkeypatch.setattr(database, "DB_PATH", test_db)
    monkeypatch.setattr(auth, "get_connection", database.get_connection)
    monkeypatch.setenv(
    "JWT_SECRET",
    "chave-segura-exclusiva-para-testes-automatizados-2026"
)

    database.init_db()

    with TestClient(main.app) as test_client:
        yield test_client


def test_cadastro_valido(client):
    response = client.post(
        "/api/auth/register",
        json={
            "username": "usuario_teste",
            "password": "Teste12345"
        }
    )

    assert response.status_code == 201
    assert response.json()["user"]["username"] == "usuario_teste"


def test_cadastro_invalido(client):
    response = client.post(
        "/api/auth/register",
        json={
            "username": "ab",
            "password": "123"
        }
    )

    assert response.status_code == 400


def test_usuario_duplicado(client):
    dados = {
        "username": "usuario_teste",
        "password": "Teste12345"
    }

    client.post("/api/auth/register", json=dados)
    response = client.post("/api/auth/register", json=dados)

    assert response.status_code == 409


def test_login_valido(client):
    dados = {
        "username": "usuario_teste",
        "password": "Teste12345"
    }

    client.post("/api/auth/register", json=dados)
    response = client.post("/api/auth/login", json=dados)

    assert response.status_code == 200
    assert "token" in response.json()
    assert response.json()["user"]["username"] == "usuario_teste"


def test_login_invalido(client):
    client.post(
        "/api/auth/register",
        json={
            "username": "usuario_teste",
            "password": "Teste12345"
        }
    )

    response = client.post(
        "/api/auth/login",
        json={
            "username": "usuario_teste",
            "password": "SenhaErrada"
        }
    )

    assert response.status_code == 401
