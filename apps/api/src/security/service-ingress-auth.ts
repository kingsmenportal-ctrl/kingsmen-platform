import { timingSafeEqual } from "node:crypto";

export type ServiceIngressDecision =
  | { readonly allowed: true }
  | {
      readonly allowed: false;
      readonly statusCode: 401 | 503;
      readonly code: "API_AUTHENTICATION_REQUIRED" | "API_INGRESS_AUTH_NOT_CONFIGURED";
      readonly message: string;
    };

/**
 * The Kingsmen API ingress credential is a server-to-server shared secret.
 * It authenticates the calling service only; it must never stand in for a
 * candidate's Supabase session or an individual's founder/operator role.
 */
export function authorizeServiceIngress(
  suppliedHeader: string | undefined,
  expectedToken: string | undefined
): ServiceIngressDecision {
  if (
    typeof expectedToken !== "string" ||
    expectedToken.length < 32 ||
    expectedToken.length > 2048 ||
    expectedToken.trim() !== expectedToken ||
    !/^[A-Za-z0-9._~-]+$/.test(expectedToken)
  ) {
    return {
      allowed: false,
      statusCode: 503,
      code: "API_INGRESS_AUTH_NOT_CONFIGURED",
      message: "Service ingress authentication is not configured with a high-entropy token."
    };
  }

  if (typeof suppliedHeader !== "string" || suppliedHeader.length > 2100) {
    return {
      allowed: false,
      statusCode: 401,
      code: "API_AUTHENTICATION_REQUIRED",
      message: "A valid internal service credential is required."
    };
  }

  const match = /^Bearer\s+([A-Za-z0-9._~-]{32,2048})$/i.exec(suppliedHeader);
  if (!match) {
    return {
      allowed: false,
      statusCode: 401,
      code: "API_AUTHENTICATION_REQUIRED",
      message: "A valid internal service credential is required."
    };
  }

  const expected = Buffer.from(expectedToken, "utf8");
  const supplied = Buffer.from(match[1], "utf8");
  if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) {
    return {
      allowed: false,
      statusCode: 401,
      code: "API_AUTHENTICATION_REQUIRED",
      message: "A valid internal service credential is required."
    };
  }

  return { allowed: true };
}
