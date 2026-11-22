import logging
import os
from dataclasses import dataclass
from functools import lru_cache
from typing import Any

import jwt
from jwt import PyJWKClient
from jwt.exceptions import (
    PyJWKClientConnectionError,
    PyJWKClientError,
    PyJWTError,
)

logger = logging.getLogger(__name__)

# Cognito user-pool access tokens are signed using RS256.
SUPPORTED_ALGORITHM = "RS256"

# Cache the Cognito public signing-key set for five minutes.
JWKS_CACHE_LIFESPAN_SECONDS = 300

# Limit how long the API waits for the public-key endpoint.
JWKS_REQUEST_TIMEOUT_SECONDS = 5

# Allow a small clock difference between systems.
TOKEN_CLOCK_LEEWAY_SECONDS = 60


class CognitoConfigurationError(RuntimeError):
    """Raised when Cognito configuration is missing or invalid."""


class InvalidCognitoToken(ValueError):
    """Raised when a Cognito access token is invalid."""


class CognitoJwksUnavailable(RuntimeError):
    """Raised when Cognito's public signing keys cannot be reached."""


@dataclass(frozen=True)
class CognitoSettings:
    """Configuration required to verify Cognito access tokens."""

    region: str
    user_pool_id: str
    app_client_id: str

    def __post_init__(self):
        if not self.region or not self.region.strip():
            raise CognitoConfigurationError(
                "Cognito region cannot be empty."
            )

        if not self.user_pool_id or not self.user_pool_id.strip():
            raise CognitoConfigurationError(
                "Cognito user pool ID cannot be empty."
            )

        if not self.app_client_id or not self.app_client_id.strip():
            raise CognitoConfigurationError(
                "Cognito app client ID cannot be empty."
            )

        if not self.user_pool_id.startswith(f"{self.region}_"):
            raise CognitoConfigurationError(
                "Cognito user-pool ID does not match COGNITO_REGION."
            )

    @property
    def issuer(self) -> str:
        return (
            f"https://cognito-idp.{self.region}.amazonaws.com/"
            f"{self.user_pool_id}"
        )

    @property
    def jwks_url(self) -> str:
        return f"{self.issuer}/.well-known/jwks.json"

    @classmethod
    def from_environment(cls) -> "CognitoSettings":
        """Load Cognito configuration from environment variables."""

        required_variables = (
            "COGNITO_REGION",
            "COGNITO_USER_POOL_ID",
            "COGNITO_APP_CLIENT_ID",
        )

        values = {
            name: os.getenv(name, "").strip()
            for name in required_variables
        }

        missing = [
            name
            for name, value in values.items()
            if not value
        ]

        if missing:
            raise CognitoConfigurationError(
                "Missing Cognito environment variables: "
                + ", ".join(missing)
            )

        return cls(
            region=values["COGNITO_REGION"],
            user_pool_id=values["COGNITO_USER_POOL_ID"],
            app_client_id=values["COGNITO_APP_CLIENT_ID"],
        )

@lru_cache(maxsize=4)
def _create_jwks_client(jwks_url: str) -> PyJWKClient:
    """
    Create a reusable JWKS client.

    PyJWT caches the public key set to avoid making a network
    request for every authenticated API call.
    """

    return PyJWKClient(
        jwks_url,
        cache_keys=False,
        cache_jwk_set=True,
        lifespan=JWKS_CACHE_LIFESPAN_SECONDS,
        timeout=JWKS_REQUEST_TIMEOUT_SECONDS,
        cooldown_duration=0,
    )


def clear_jwks_client_cache() -> None:
    """Clear cached JWKS clients, primarily for testing."""

    _create_jwks_client.cache_clear()


def decode_cognito_access_token(
    token: str,
    settings: CognitoSettings | None = None,
    jwks_client: Any | None = None,
) -> dict[str, Any]:
    """
    Verify a Cognito access token and return its trusted claims.

    Verifications:
        1. JWT structure and signing algorithm.
        2. Cognito RSA signature using the matching JWKS key.
        3. Token issuer.
        4. Token expiration and issue time.
        5. Access-token purpose.
        6. Cognito app client ID.
        7. Required subject claim.

    The optional settings and jwks_client parameters allow
    deterministic tests without making real AWS network requests.
    """

    if not isinstance(token, str) or not token.strip():
        raise InvalidCognitoToken("Bearer token is missing.")

    token = token.strip()

    # 1. Load configuration.
    if settings is None:
        settings = CognitoSettings.from_environment()

    # 2. Inspect the unverified header only to select the
    # expected signing key. It is not trusted at this stage.
    try:
        header = jwt.get_unverified_header(token)

    except jwt.PyJWTError as error:
        raise InvalidCognitoToken(
            "Bearer token has an invalid JWT header."
        ) from error

    if header.get("alg") != SUPPORTED_ALGORITHM:
        raise InvalidCognitoToken(
            "Unsupported JWT signing algorithm."
        )

    if not header.get("kid"):
        raise InvalidCognitoToken(
            "JWT signing key identifier is missing."
        )

    # 3. Retrieve the signing key matching the token's key ID.
    client = (
        jwks_client
        if jwks_client is not None
        else _create_jwks_client(settings.jwks_url)
    )

    try:
        signing_key = client.get_signing_key_from_jwt(token)

    except PyJWKClientConnectionError as error:
        logger.exception(
            "Unable to contact Cognito JWKS endpoint."
        )

        raise CognitoJwksUnavailable(
            "Unable to retrieve Cognito signing keys."
        ) from error

    except (PyJWKClientError, jwt.PyJWTError) as error:
        raise InvalidCognitoToken(
            "Unable to identify a valid Cognito signing key."
        ) from error

    # 4. Verify signature and standard JWT claims.
    try:
        claims = jwt.decode(
            token,
            signing_key.key,
            algorithms=[SUPPORTED_ALGORITHM],
            issuer=settings.issuer,
            leeway=TOKEN_CLOCK_LEEWAY_SECONDS,
            options={
                "require": [
                    "exp",
                    "iat",
                    "iss",
                    "sub",
                    "token_use",
                    "client_id",
                ],
                # Cognito access tokens identify their app client
                # through client_id. An ID-token-style aud check
                # is therefore not used here.
                "verify_aud": False,
            },
        )

    except jwt.PyJWTError as error:
        raise InvalidCognitoToken(
            "Cognito access token signature or claims are invalid."
        ) from error

    # 5. Ensure the token is an access token, not an ID token.
    if claims.get("token_use") != "access":
        raise InvalidCognitoToken(
            "Only Cognito access tokens are accepted."
        )

    # 6. Confirm that the token was issued to our application.
    if claims.get("client_id") != settings.app_client_id:
        raise InvalidCognitoToken(
            "Cognito app client does not match."
        )

    # 7. Validate the authenticated user's identity.
    subject = claims.get("sub")

    if not isinstance(subject, str) or not subject.strip():
        raise InvalidCognitoToken(
            "Cognito subject claim is missing or invalid."
        )

    logger.debug(
        "Cognito access token verified for subject %s.",
        subject,
    )

    return claims