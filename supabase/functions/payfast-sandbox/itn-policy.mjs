export const PAYFAST_SOURCE_HOSTS = Object.freeze([
  "www.payfast.co.za",
  "w1w.payfast.co.za",
  "w2w.payfast.co.za",
  "sandbox.payfast.co.za"
]);

export function isIPv4Address(address) {
  if (typeof address !== "string") return false;
  const parts = address.trim().split(".");
  if (parts.length !== 4) return false;
  return parts.every((part) => /^(0|[1-9][0-9]{0,2})$/.test(part) && Number(part) <= 255);
}

export function isPayFastSourceIpAllowed(candidateIp, resolvedAddresses) {
  return isIPv4Address(candidateIp) &&
    Array.isArray(resolvedAddresses) &&
    resolvedAddresses.some((resolved) => resolved === candidateIp && isIPv4Address(resolved));
}

export function phpUrlEncode(value) {
  return encodeURIComponent(String(value))
    .replace(/[!'()*~]/g, (character) => "%" + character.charCodeAt(0).toString(16).toUpperCase())
    .replace(/%20/g, "+");
}

export function buildCanonicalSignatureString(fields, passphrase = "") {
  const pairs = Object.entries(fields)
    .filter(([key, value]) => key !== "signature" && value !== undefined && value !== null && value.length > 0)
    .map(([key, value]) => key + "=" + phpUrlEncode(String(value).trim()));
  if (typeof passphrase === "string" && passphrase.trim()) {
    pairs.push("passphrase=" + phpUrlEncode(passphrase.trim()));
  }
  return pairs.join("&");
}

export function parseMoneyCents(value, { allowNegative = false, allowMissing = false } = {}) {
  if ((value === null || value === undefined || value === "") && allowMissing) return null;
  if (typeof value !== "string" && typeof value !== "number") return null;
  const text = String(value);
  const pattern = allowNegative ? /^-?[0-9]+(?:\.[0-9]{1,2})?$/ : /^[0-9]+(?:\.[0-9]{1,2})?$/;
  if (!pattern.test(text)) return null;
  const numeric = Number(text);
  if (!Number.isFinite(numeric)) return null;
  const cents = Math.round(numeric * 100);
  return Number.isSafeInteger(cents) ? cents : null;
}
