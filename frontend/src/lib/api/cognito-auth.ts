"use client";

// Real Cognito sign-in for the live Driver Chat. Uses the Cognito user-pool API
// (InitiateAuth / USER_AUTH with PASSWORD, public client) and keeps the resulting ACCESS token for the tab only.
// No token, user or identity is ever hardcoded. If the env vars are absent, live auth is unavailable.
const REGION = process.env.NEXT_PUBLIC_COGNITO_REGION?.trim() ?? "";
const CLIENT_ID = process.env.NEXT_PUBLIC_COGNITO_APP_CLIENT_ID?.trim() ?? "";
const KEY = "setuhaul.cognito-access.v1";
const SKEW_MS = 30_000;

interface Stored { accessToken: string; expiresAt: number }

export class AuthError extends Error {}

export function cognitoConfigured(): boolean {
  return Boolean(REGION && CLIENT_ID && process.env.NEXT_PUBLIC_API_BASE_URL?.trim());
}

export function getAccessToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Stored;
    if (!s.accessToken || Date.now() >= s.expiresAt - SKEW_MS) {
      window.sessionStorage.removeItem(KEY);
      return null;
    }
    return s.accessToken;
  } catch {
    return null;
  }
}

export function signOut(): void {
  if (typeof window !== "undefined") window.sessionStorage.removeItem(KEY);
}

/** Opaque handle for a pending NEW_PASSWORD_REQUIRED challenge. Held in memory only; never logged or persisted. */
export interface NewPasswordChallenge {
  readonly username: string;
  readonly session: string;
}

export type SignInResult = { status: "signed-in" } | { status: "new-password-required"; challenge: NewPasswordChallenge };

/** Thrown when the challenge session is no longer valid and the user must sign in again. */
export class ChallengeExpiredError extends AuthError {}

interface CognitoBody {
  AuthenticationResult?: { AccessToken?: string; ExpiresIn?: number };
  ChallengeName?: string;
  Session?: string;
  __type?: string;
}

async function callCognito(target: string, payload: Record<string, unknown>): Promise<{ ok: boolean; body: CognitoBody }> {
  let res: Response;
  try {
    res = await fetch(`https://cognito-idp.${REGION}.amazonaws.com/`, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-amz-json-1.1",
        "X-Amz-Target": `AWSCognitoIdentityProviderService.${target}`,
      },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new AuthError("Could not reach the sign-in service. Check your connection and try again.");
  }
  const body = (await res.json().catch(() => ({}))) as CognitoBody;
  return { ok: res.ok, body };
}

function storeToken(result: NonNullable<CognitoBody["AuthenticationResult"]>): void {
  if (!result.AccessToken) throw new AuthError("Sign-in failed.");
  window.sessionStorage.setItem(
    KEY,
    JSON.stringify({ accessToken: result.AccessToken, expiresAt: Date.now() + (result.ExpiresIn ?? 3600) * 1000 } satisfies Stored),
  );
}

function failSignIn(body: CognitoBody): never {
  const t = body.__type ?? "";
  if (t.includes("NotAuthorizedException") || t.includes("UserNotFoundException")) {
    throw new AuthError("Incorrect username or password.");
  }
  if (t.includes("TooManyRequestsException") || t.includes("LimitExceededException")) {
    throw new AuthError("Too many attempts. Wait a moment and try again.");
  }
  throw new AuthError("Sign-in failed. Please try again.");
}

/**
 * Choice-based sign-in (USER_AUTH) for the public SPA client (no client secret):
 *   InitiateAuth(USER_AUTH, PREFERRED_CHALLENGE=PASSWORD)
 *   -> [SELECT_CHALLENGE -> answer PASSWORD]
 *   -> PASSWORD challenge -> RespondToAuthChallenge(USERNAME, PASSWORD, Session)
 *   -> tokens, or NEW_PASSWORD_REQUIRED (first sign-in with a temporary password).
 * The Session is held only inside this call or the returned in-memory challenge.
 */
export async function signIn(username: string, password: string): Promise<SignInResult> {
  if (!cognitoConfigured()) throw new AuthError("Cognito is not configured for this frontend.");
  let { ok, body } = await callCognito("InitiateAuth", {
    AuthFlow: "USER_AUTH",
    ClientId: CLIENT_ID,
    AuthParameters: { USERNAME: username, PREFERRED_CHALLENGE: "PASSWORD" },
  });
  if (!ok) failSignIn(body);

  for (let step = 0; step < 3 && body.ChallengeName === "SELECT_CHALLENGE"; step++) {
    if (!body.Session) throw new AuthError("Sign-in failed. Please try again.");
    ({ ok, body } = await callCognito("RespondToAuthChallenge", {
      ChallengeName: "SELECT_CHALLENGE",
      ClientId: CLIENT_ID,
      Session: body.Session,
      ChallengeResponses: { USERNAME: username, ANSWER: "PASSWORD" },
    }));
    if (!ok) failSignIn(body);
  }

  if (body.ChallengeName === "PASSWORD") {
    if (!body.Session) throw new AuthError("Sign-in failed. Please try again.");
    ({ ok, body } = await callCognito("RespondToAuthChallenge", {
      ChallengeName: "PASSWORD",
      ClientId: CLIENT_ID,
      Session: body.Session,
      ChallengeResponses: { USERNAME: username, PASSWORD: password },
    }));
    if (!ok) failSignIn(body);
  }

  if (body.ChallengeName === "NEW_PASSWORD_REQUIRED") {
    if (!body.Session) throw new AuthError("Sign-in failed. Please try again.");
    return { status: "new-password-required", challenge: { username, session: body.Session } };
  }
  if (!body.AuthenticationResult?.AccessToken) {
    throw new AuthError(
      body.ChallengeName ? `Additional sign-in step required (${body.ChallengeName}); not supported here.` : "Sign-in failed.",
    );
  }
  storeToken(body.AuthenticationResult);
  return { status: "signed-in" };
}

export async function completeNewPassword(challenge: NewPasswordChallenge, newPassword: string): Promise<void> {
  if (!cognitoConfigured()) throw new AuthError("Cognito is not configured for this frontend.");
  const { ok, body } = await callCognito("RespondToAuthChallenge", {
    ChallengeName: "NEW_PASSWORD_REQUIRED",
    ClientId: CLIENT_ID,
    Session: challenge.session,
    ChallengeResponses: { USERNAME: challenge.username, NEW_PASSWORD: newPassword },
  });
  if (!ok) {
    const t = body.__type ?? "";
    if (t.includes("InvalidPasswordException")) {
      throw new AuthError(
        "That password doesn't meet the password policy. Use a longer password with upper and lower case letters, a number and a symbol.",
      );
    }
    if (t.includes("NotAuthorizedException") || t.includes("ExpiredCodeException") || t.includes("CodeMismatchException")) {
      throw new ChallengeExpiredError("This step timed out. Please sign in again with your temporary password.");
    }
    if (t.includes("TooManyRequestsException") || t.includes("LimitExceededException")) {
      throw new AuthError("Too many attempts. Wait a moment and try again.");
    }
    throw new AuthError("Could not set the new password. Please try again.");
  }
  if (body.ChallengeName || !body.AuthenticationResult?.AccessToken) {
    throw new AuthError("Additional sign-in step required; not supported here.");
  }
  storeToken(body.AuthenticationResult);
}
