
from datetime import datetime, timedelta, timezone

import jwt
import pytest

from backend.app.security import (
    hash_password,
    verify_password,
    create_access_token,
    verify_access_token,
)


@pytest.fixture(autouse=True)
def configure_test_secret(monkeypatch):
    # Usa uma chave exclusiva para os testes
    monkeypatch.setenv(
        "JWT_SECRET",
        "chave-exclusiva-para-testes-automatizados"
    )


def test_hash_password():
    senha = "Teste12345"

    senha_hash = hash_password(senha)

    assert senha_hash != senha
    assert verify_password(senha, senha_hash) is True


def test_senha_incorreta():
    senha_hash = hash_password("Teste12345")

    assert verify_password("SenhaErrada", senha_hash) is False


def test_criar_token_jwt():
    token = create_access_token(1, "usuario_teste")

    dados = verify_access_token(token)

    assert dados is not None
    assert dados["id"] == 1
    assert dados["username"] == "usuario_teste"


def test_token_invalido():
    resultado = verify_access_token("token_invalido")

    assert resultado is None


def test_token_expirado():
    payload = {
        "id": 1,
        "username": "usuario_teste",
        "exp": datetime.now(timezone.utc) - timedelta(hours=1),
    }

    token = jwt.encode(
        payload,
        "chave-exclusiva-para-testes-automatizados",
        algorithm="HS256",
    )

    assert verify_access_token(token) is None
