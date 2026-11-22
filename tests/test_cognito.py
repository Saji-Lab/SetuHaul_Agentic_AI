from datetime import datetime, timezone
from types import SimpleNamespace
from typing import Any

import jwt
import pytest

from cryptography.hazmat.primitives.asymmetric import rsa
from jwt.exceptions import PyJWKClientConnectionError

from security.cognito import (
    CognitoSettings,
    CognitoConfigurationError,
    CognitoJwksUnavailable,
    InvalidCognitoToken,
    decode_cognito_access_token,
)


# ---------------------------------------------------------
# Test configuration
# ---------------------------------------------------------

@pytest.fixture
def cognito_settings():
    return CognitoSettings(
        region="ap-southeast-2",
        user_pool_id="ap-southeast-2_testpool",
        app_client_id="setuhaul-test-client",
    )


# ---------------------------------------------------------
# Generate RSA keys for local testing
# ---------------------------------------------------------

@pytest.fixture
def rsa_keys():
    private_key = rsa.generate_private_key(
        public_exponent=65537,
        key_size=2048,
    )

    another_private_key = rsa.generate_private_key(
        public_exponent=65537,
        key_size=2048,
    )

    return {
        "private": private_key,
        "public": private_key.public_key(),
        "another_private": another_private_key,
    }


# ---------------------------------------------------------
# Mock Cognito JWKS client
# ---------------------------------------------------------

class FakeJwksClient:

    def __init__(
        self,
        public_key: Any = None,
        error: Exception | None = None,
    ):
        self.public_key = public_key
        self.error = error

    def get_signing_key_from_jwt(self, token: str):
        if self.error is not None:
            raise self.error

        if self.public_key is None:
            raise RuntimeError("Test public key is unavailable.")

        return SimpleNamespace(key=self.public_key)


# ---------------------------------------------------------
# JWT creation helper
# ---------------------------------------------------------

def create_claims(
    settings: CognitoSettings,
    **overrides,
) -> dict:

    now = int(datetime.now(timezone.utc).timestamp())

    claims = {
        "sub": "test-cognito-user-001",
        "iss": settings.issuer,
        "client_id": settings.app_client_id,
        "token_use": "access",
        "iat": now,
        "exp": now + 300,
        "scope": "openid",
        "username": "test-user",
    }

    claims.update(overrides)

    return claims


def create_token(
    private_key,
    settings: CognitoSettings,
    claims: dict | None = None,
    algorithm: str = "RS256",
    headers: dict | None = None,
) -> str:

    token_headers = {
        "kid": "test-signing-key",
    }

    if headers is not None:
        token_headers.update(headers)

    if claims is None:
        claims = create_claims(settings)

    return jwt.encode(
        claims,
        private_key,
        algorithm=algorithm,
        headers=token_headers,
    )


# ---------------------------------------------------------
# Successful verification
# ---------------------------------------------------------

def test_valid_cognito_access_token_is_accepted(
    cognito_settings,
    rsa_keys,
):
    token = create_token(
        rsa_keys["private"],
        cognito_settings,
    )

    jwks_client = FakeJwksClient(
        public_key=rsa_keys["public"],
    )

    claims = decode_cognito_access_token(
        token,
        settings=cognito_settings,
        jwks_client=jwks_client,
    )

    assert claims["sub"] == "test-cognito-user-001"
    assert claims["token_use"] == "access"
    assert claims["client_id"] == cognito_settings.app_client_id


# ---------------------------------------------------------
# Signature verification
# ---------------------------------------------------------

def test_invalid_rsa_signature_is_rejected(
    cognito_settings,
    rsa_keys,
):
    token = create_token(
        rsa_keys["another_private"],
        cognito_settings,
    )

    jwks_client = FakeJwksClient(
        public_key=rsa_keys["public"],
    )

    with pytest.raises(InvalidCognitoToken):
        decode_cognito_access_token(
            token,
            settings=cognito_settings,
            jwks_client=jwks_client,
        )


# ---------------------------------------------------------
# Expiry verification
# ---------------------------------------------------------

def test_expired_token_is_rejected(
    cognito_settings,
    rsa_keys,
):
    expired_time = int(
        datetime.now(timezone.utc).timestamp()
    ) - 120

    claims = create_claims(
        cognito_settings,
        exp=expired_time,
    )

    token = create_token(
        rsa_keys["private"],
        cognito_settings,
        claims=claims,
    )

    jwks_client = FakeJwksClient(
        public_key=rsa_keys["public"],
    )

    with pytest.raises(InvalidCognitoToken):
        decode_cognito_access_token(
            token,
            settings=cognito_settings,
            jwks_client=jwks_client,
        )


# ---------------------------------------------------------
# Issuer verification
# ---------------------------------------------------------

def test_wrong_issuer_is_rejected(
    cognito_settings,
    rsa_keys,
):
    claims = create_claims(
        cognito_settings,
        iss="https://wrong-issuer.example.com",
    )

    token = create_token(
        rsa_keys["private"],
        cognito_settings,
        claims=claims,
    )

    jwks_client = FakeJwksClient(
        public_key=rsa_keys["public"],
    )

    with pytest.raises(InvalidCognitoToken):
        decode_cognito_access_token(
            token,
            settings=cognito_settings,
            jwks_client=jwks_client,
        )


# ---------------------------------------------------------
# App client verification
# ---------------------------------------------------------

def test_wrong_app_client_is_rejected(
    cognito_settings,
    rsa_keys,
):
    claims = create_claims(
        cognito_settings,
        client_id="unauthorised-client",
    )

    token = create_token(
        rsa_keys["private"],
        cognito_settings,
        claims=claims,
    )

    jwks_client = FakeJwksClient(
        public_key=rsa_keys["public"],
    )

    with pytest.raises(InvalidCognitoToken):
        decode_cognito_access_token(
            token,
            settings=cognito_settings,
            jwks_client=jwks_client,
        )


# ---------------------------------------------------------
# Token purpose verification
# ---------------------------------------------------------

def test_id_token_is_rejected(
    cognito_settings,
    rsa_keys,
):
    claims = create_claims(
        cognito_settings,
        token_use="id",
    )

    token = create_token(
        rsa_keys["private"],
        cognito_settings,
        claims=claims,
    )

    jwks_client = FakeJwksClient(
        public_key=rsa_keys["public"],
    )

    with pytest.raises(InvalidCognitoToken):
        decode_cognito_access_token(
            token,
            settings=cognito_settings,
            jwks_client=jwks_client,
        )


# ---------------------------------------------------------
# Algorithm verification
# ---------------------------------------------------------

def test_unsupported_algorithm_is_rejected(
    cognito_settings,
):
    token = jwt.encode(
        create_claims(cognito_settings),
        "test-secret-key-for-testing-only-32-bytes",
        algorithm="HS256",
        headers={
            "kid": "test-signing-key",
        },
    )

    with pytest.raises(InvalidCognitoToken):
        decode_cognito_access_token(
            token,
            settings=cognito_settings,
            jwks_client=FakeJwksClient(),
        )


# ---------------------------------------------------------
# Required claim verification
# ---------------------------------------------------------

@pytest.mark.parametrize(
    "missing_claim",
    [
        "sub",
        "client_id",
        "token_use",
        "iat",
        "exp",
        "iss",
    ],
)
def test_missing_required_claim_is_rejected(
    cognito_settings,
    rsa_keys,
    missing_claim,
):
    claims = create_claims(cognito_settings)

    claims.pop(missing_claim)

    token = create_token(
        rsa_keys["private"],
        cognito_settings,
        claims=claims,
    )

    jwks_client = FakeJwksClient(
        public_key=rsa_keys["public"],
    )

    with pytest.raises(InvalidCognitoToken):
        decode_cognito_access_token(
            token,
            settings=cognito_settings,
            jwks_client=jwks_client,
        )


# ---------------------------------------------------------
# Key identifier verification
# ---------------------------------------------------------

def test_missing_key_identifier_is_rejected(
    cognito_settings,
    rsa_keys,
):
    # Generate a correctly signed token without a kid header.
    token = jwt.encode(
        create_claims(cognito_settings),
        rsa_keys["private"],
        algorithm="RS256",
    )

    # Confirm that the test token really has no kid.
    header = jwt.get_unverified_header(token)
    assert "kid" not in header

    jwks_client = FakeJwksClient(
        public_key=rsa_keys["public"],
    )

    with pytest.raises(InvalidCognitoToken):
        decode_cognito_access_token(
            token,
            settings=cognito_settings,
            jwks_client=jwks_client,
        )

# ---------------------------------------------------------
# Cognito JWKS availability
# ---------------------------------------------------------

def test_jwks_connection_failure_returns_service_error(
    cognito_settings,
    rsa_keys,
):
    token = create_token(
        rsa_keys["private"],
        cognito_settings,
    )

    jwks_client = FakeJwksClient(
        error=PyJWKClientConnectionError(
            "Simulated Cognito connection failure."
        ),
    )

    with pytest.raises(CognitoJwksUnavailable):
        decode_cognito_access_token(
            token,
            settings=cognito_settings,
            jwks_client=jwks_client,
        )


# ---------------------------------------------------------
# Configuration validation
# ---------------------------------------------------------

def test_missing_environment_configuration_is_rejected(
    monkeypatch,
):
    monkeypatch.delenv("COGNITO_REGION", raising=False)
    monkeypatch.delenv("COGNITO_USER_POOL_ID", raising=False)
    monkeypatch.delenv("COGNITO_APP_CLIENT_ID", raising=False)

    with pytest.raises(CognitoConfigurationError):
        CognitoSettings.from_environment()


def test_user_pool_region_mismatch_is_rejected():
    with pytest.raises(CognitoConfigurationError):
        CognitoSettings(
            region="ap-southeast-2",
            user_pool_id="ap-south-1_testpool",
            app_client_id="test-client",
        ) if not (
            "ap-southeast-2".startswith("ap-south-1_")
        ) else None


# ---------------------------------------------------------
# Empty token validation
# ---------------------------------------------------------

def test_empty_token_is_rejected(cognito_settings):
    with pytest.raises(InvalidCognitoToken):
        decode_cognito_access_token(
            "",
            settings=cognito_settings,
            jwks_client=FakeJwksClient(),
        )