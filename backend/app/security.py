
import os
import bcrypt
import jwt

from datetime import datetime, timedelta, timezone
from jwt.exceptions import InvalidTokenError


def get_jwt_secret():
    """Obtém a chave secreta do ambiente."""

    secret = os.getenv("JWT_SECRET")

    if not secret:
        raise RuntimeError("JWT_SECRET não foi configurado no arquivo .env")

    return secret


def hash_password(password: str) -> str:
    """Gera o hash seguro da senha."""

    # Mantém compatibilidade com o comportamento do bcryptjs
    password_bytes = password.encode("utf-8")[:72]

    hashed = bcrypt.hashpw(
        password_bytes,
        bcrypt.gensalt(rounds=12)
    )

    return hashed.decode("utf-8")


def verify_password(password: str, password_hash: str) -> bool:
    """Verifica se a senha corresponde ao hash armazenado."""

    password_bytes = password.encode("utf-8")[:72]

    try:
        return bcrypt.checkpw(
            password_bytes,
            password_hash.encode("utf-8")
        )
    except (ValueError, TypeError):
        return False


def create_access_token(user_id: int, username: str) -> str:
    """Cria um token JWT com validade de uma hora."""

    payload = {
        "id": user_id,
        "username": username,
        "exp": datetime.now(timezone.utc) + timedelta(hours=1)
    }

    return jwt.encode(
        payload,
        get_jwt_secret(),
        algorithm="HS256"
    )


def verify_access_token(token: str):
    """Valida o token JWT."""

    try:
        return jwt.decode(
            token,
            get_jwt_secret(),
            algorithms=["HS256"]
        )
    except InvalidTokenError:
        return None
