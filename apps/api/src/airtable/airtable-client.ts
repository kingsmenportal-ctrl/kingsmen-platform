import { getFieldMappings } from "./airtable-field-map";
import { getAirtableBaseDefinition } from "./airtable-base-registry";
import { AIRTABLE_SYNC_TARGETS } from "./airtable-sync-targets";
import type { AirtableBaseKey } from "./airtable-types";

export interface AirtableRecord {
  id?: string;
  fields: Record<string, unknown>;
}

export type AirtableApiErrorCode =
  | "CONFIGURATION"
  | "INVALID_DESTINATION"
  | "INVALID_PAYLOAD"
  | "AUTHENTICATION"
  | "AUTHORIZATION"
  | "NOT_FOUND"
  | "RATE_LIMIT"
  | "CONFLICT"
  | "VALIDATION"
  | "TRANSIENT"
  | "TIMEOUT"
  | "AMBIGUOUS_OUTCOME"
  | "RESPONSE_INVALID"
  | "RESPONSE_TOO_LARGE";

export class AirtableApiError extends Error {
  constructor(
    readonly code: AirtableApiErrorCode,
    message: string,
    readonly httpStatus?: number,
    readonly retryAfterMs?: number,
    readonly retryable = false
  ) {
    super(message);
    this.name = "AirtableApiError";
  }
}

export interface AirtableClientOptions {
  apiKey?: string;
  baseIdByKey?: Partial<Record<AirtableBaseKey, string>>;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  maxResponseBytes?: number;
}

const AIRTABLE_API_ROOT = "https://api.airtable.com";
const BASE_ID = /^app[A-Za-z0-9]{8,}$/;
const RECORD_ID = /^rec[A-Za-z0-9]{8,30}$/;
const MAX_REQUEST_BYTES = 32 * 1024;
const MAX_FIELDS = 50;
const MAX_FIELD_TEXT = 2_000;
const SAFE_FIELD_CLASSES = new Set(["mirror", "computed_status", "evidence_pointer"]);

export class AirtableClient {
  private readonly apiKey?: string;
  private readonly baseIdByKey: Partial<Record<AirtableBaseKey, string>>;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;
  private readonly maxResponseBytes: number;

  constructor(options: AirtableClientOptions = {}) {
    this.apiKey = options.apiKey ?? process.env.AIRTABLE_API_KEY;
    this.baseIdByKey = options.baseIdByKey ?? {};
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.timeoutMs = options.timeoutMs ?? 8_000;
    this.maxResponseBytes = options.maxResponseBytes ?? 256 * 1024;

    if (!Number.isInteger(this.timeoutMs) || this.timeoutMs < 250 || this.timeoutMs > 30_000) {
      throw new AirtableApiError("CONFIGURATION", "Airtable timeout must be between 250 and 30000 ms.");
    }
    if (!Number.isInteger(this.maxResponseBytes) || this.maxResponseBytes < 1 || this.maxResponseBytes > 1024 * 1024) {
      throw new AirtableApiError("CONFIGURATION", "Airtable response limit must be between 1 byte and 1 MiB.");
    }
  }

  private getBaseId(baseKey: AirtableBaseKey): string {
    const definition = getAirtableBaseDefinition(baseKey);
    const baseId = this.baseIdByKey[baseKey] ?? process.env[definition.envVar];
    if (!baseId || !BASE_ID.test(baseId)) {
      throw new AirtableApiError("CONFIGURATION", `Airtable base configuration for ${baseKey} is missing or invalid.`);
    }
    return baseId;
  }

  private requireApiKey(): string {
    if (!this.apiKey || this.apiKey.trim() !== this.apiKey || this.apiKey.length > 256 || /\s/.test(this.apiKey)) {
      throw new AirtableApiError("CONFIGURATION", "Airtable API credential is missing or invalid.");
    }
    return this.apiKey;
  }

  private resolveOutboundTarget(baseKey: AirtableBaseKey, tableName: string) {
    const target = AIRTABLE_SYNC_TARGETS.find((candidate) =>
      candidate.baseKey === baseKey &&
      candidate.tableName === tableName &&
      candidate.direction === "POSTGRES_TO_AIRTABLE" &&
      candidate.backendStateAuthoritative === true
    );
    if (!target) {
      throw new AirtableApiError("INVALID_DESTINATION", "Airtable destination is not an approved outbound mirror target.");
    }
    const base = getAirtableBaseDefinition(baseKey);
    if (!base.outboundAllowed) {
      throw new AirtableApiError("INVALID_DESTINATION", "Airtable base is not approved for outbound mirror writes.");
    }
    return target;
  }

  private prepareFields(postgresTable: string, fields: Record<string, unknown>): Record<string, unknown> {
    if (!fields || typeof fields !== "object" || Array.isArray(fields)) {
      throw new AirtableApiError("INVALID_PAYLOAD", "Airtable fields must be an object.");
    }

    const mappings = getFieldMappings(postgresTable).filter((mapping) =>
      mapping.writeToAirtable && SAFE_FIELD_CLASSES.has(mapping.fieldClass) && mapping.transformRule !== "redact_sensitive"
    );
    const allowed = new Map(mappings.map((mapping) => [mapping.airtableFieldName, mapping]));
    const entries = Object.entries(fields);

    if (entries.length === 0 || entries.length > MAX_FIELDS) {
      throw new AirtableApiError("INVALID_PAYLOAD", "Airtable mirror payload must contain between 1 and 50 fields.");
    }

    const result: Record<string, unknown> = {};
    for (const [fieldName, value] of entries) {
      const mapping = allowed.get(fieldName);
      if (!mapping) {
        throw new AirtableApiError("INVALID_PAYLOAD", "Airtable payload contains a field that is not approved for this target.");
      }
      if (value !== null && !["string", "number", "boolean"].includes(typeof value)) {
        throw new AirtableApiError("INVALID_PAYLOAD", "Airtable field values must be scalar; nested data is not accepted.");
      }
      if (typeof value === "number" && !Number.isFinite(value)) {
        throw new AirtableApiError("INVALID_PAYLOAD", "Airtable numeric fields must be finite.");
      }

      let next: unknown = value;
      if (mapping.transformRule === "stringify_json" && value !== null && typeof value !== "string") {
        next = JSON.stringify(value);
      }
      if (mapping.transformRule === "status_label" && value !== null) {
        next = String(value);
      }
      if (mapping.transformRule === "evidence_ref" && value !== null && typeof value !== "string") {
        throw new AirtableApiError("INVALID_PAYLOAD", "Evidence references must be strings.");
      }
      if (typeof next === "string" && next.length > MAX_FIELD_TEXT) {
        throw new AirtableApiError("INVALID_PAYLOAD", "Airtable field exceeds the configured text limit.");
      }
      result[fieldName] = next;
    }

    if (Buffer.byteLength(JSON.stringify({ fields: result }), "utf8") > MAX_REQUEST_BYTES) {
      throw new AirtableApiError("INVALID_PAYLOAD", "Airtable request exceeds the configured payload limit.");
    }
    return result;
  }

  private retryAfterMs(response: Response): number | undefined {
    const value = response.headers.get("retry-after");
    if (!value) return undefined;
    const seconds = Number(value.trim());
    if (value.trim() !== "" && Number.isFinite(seconds) && seconds >= 0) {
      return Math.min(3_600_000, Math.round(seconds * 1000));
    }
    const date = Date.parse(value);
    if (!Number.isFinite(date)) return undefined;
    return Math.min(3_600_000, Math.max(0, date - Date.now()));
  }

  private errorForResponse(response: Response, method: "POST" | "PATCH" | "GET"): AirtableApiError {
    const status = response.status;
    if (status === 401) return new AirtableApiError("AUTHENTICATION", "Airtable rejected server credentials.", status);
    if (status === 403) return new AirtableApiError("AUTHORIZATION", "Airtable denied the requested operation.", status);
    if (status === 404) return new AirtableApiError("NOT_FOUND", "The approved Airtable record or destination was not found.", status);
    if (status === 409) return new AirtableApiError("CONFLICT", "Airtable reported a record conflict.", status);
    if (status === 429) return new AirtableApiError("RATE_LIMIT", "Airtable rate limit reached.", status, this.retryAfterMs(response), true);
    if (status === 400 || status === 422) return new AirtableApiError("VALIDATION", "Airtable rejected the mirror payload.", status);
    if (status >= 500 && method === "POST") {
      return new AirtableApiError("AMBIGUOUS_OUTCOME", "Airtable returned a server error after a create request; reconcile before retrying.", status);
    }
    if (status >= 500) return new AirtableApiError("TRANSIENT", "Airtable is temporarily unavailable.", status, this.retryAfterMs(response), true);
    if (method === "POST" && status >= 200) {
      return new AirtableApiError("AMBIGUOUS_OUTCOME", "Airtable create outcome is not confirmed; reconcile before retrying.", status);
    }
    return new AirtableApiError("VALIDATION", "Airtable request failed with a non-retryable response.", status);
  }

  private async readBoundedResponse(response: Response): Promise<string> {
    if (!response.body) return "";
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          bytes += value.byteLength;
          if (bytes > this.maxResponseBytes) {
            await reader.cancel().catch(() => undefined);
            throw new AirtableApiError("RESPONSE_TOO_LARGE", "Airtable response exceeded the configured size limit.");
          }
          chunks.push(value);
        }
      }
    } finally {
      reader.releaseLock();
    }

    const output = new Uint8Array(bytes);
    let offset = 0;
    for (const chunk of chunks) {
      output.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return new TextDecoder("utf-8", { fatal: true }).decode(output);
  }

  private parseRecord(jsonText: string, requestedFields: Record<string, unknown>, method: "POST" | "PATCH", expectedId?: string): AirtableRecord {
    let parsed: unknown;
    try {
      parsed = JSON.parse(jsonText);
    } catch {
      throw new AirtableApiError("RESPONSE_INVALID", "Airtable returned malformed JSON.");
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new AirtableApiError("RESPONSE_INVALID", "Airtable returned an unexpected response shape.");
    }

    const root = parsed as Record<string, unknown>;
    let record: unknown = root;
    if (method === "POST") {
      if (!Array.isArray(root.records) || root.records.length !== 1) {
        throw new AirtableApiError("RESPONSE_INVALID", "Airtable did not confirm exactly one created record.");
      }
      record = root.records[0];
    }
    if (!record || typeof record !== "object" || Array.isArray(record)) {
      throw new AirtableApiError("RESPONSE_INVALID", "Airtable returned an invalid record.");
    }
    const id = (record as Record<string, unknown>).id;
    if (typeof id !== "string" || !RECORD_ID.test(id) || (expectedId !== undefined && id !== expectedId)) {
      throw new AirtableApiError("RESPONSE_INVALID", "Airtable did not return the expected record identifier.");
    }
    return { id, fields: requestedFields };
  }

  async findMirrorRecordByIdentity(
    baseKey: AirtableBaseKey,
    tableName: string,
    identityField: string,
    identityValue: string
  ): Promise<AirtableRecord | null> {
    const target = this.resolveOutboundTarget(baseKey, tableName);
    const mapping = getFieldMappings(target.postgresTable).find((candidate) =>
      candidate.isStableIdentity &&
      candidate.airtableFieldName === identityField &&
      candidate.writeToAirtable &&
      SAFE_FIELD_CLASSES.has(candidate.fieldClass)
    );
    if (!mapping) {
      throw new AirtableApiError("INVALID_DESTINATION", "Stable identity field is not configured for this Airtable target.");
    }
    if (typeof identityValue !== "string" || identityValue.trim().length === 0 || identityValue.length > 200) {
      throw new AirtableApiError("INVALID_PAYLOAD", "Stable mirror identity value is missing or invalid.");
    }

    const baseId = this.getBaseId(baseKey);
    const apiKey = this.requireApiKey();
    // Both the field name and endpoint are statically allowlisted. Escape formula
    // literals, then URL-encode the entire formula; caller input cannot alter routing.
    const escapedValue = identityValue.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
    const url = new URL(`/v0/${baseId}/${encodeURIComponent(target.tableName)}`, AIRTABLE_API_ROOT);
    url.searchParams.set("filterByFormula", `{${identityField}}='${escapedValue}'`);
    url.searchParams.set("maxRecords", "2");

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      let response: Response;
      try {
        response = await this.fetchImpl(url.toString(), {
          method: "GET",
          headers: { Authorization: `Bearer ${apiKey}` },
          signal: controller.signal,
        });
      } catch {
        throw new AirtableApiError(
          controller.signal.aborted ? "TIMEOUT" : "TRANSIENT",
          "Airtable identity reconciliation request failed safely.",
          undefined,
          undefined,
          true,
        );
      }

      if (!response.ok) {
        const error = this.errorForResponse(response, "GET");
        await response.body?.cancel().catch(() => undefined);
        throw error;
      }

      let responseText: string;
      try {
        responseText = await this.readBoundedResponse(response);
      } catch (error) {
        if (error instanceof AirtableApiError) throw error;
        throw new AirtableApiError("RESPONSE_INVALID", "Airtable identity response could not be read safely.");
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(responseText);
      } catch {
        throw new AirtableApiError("RESPONSE_INVALID", "Airtable identity response contained malformed JSON.");
      }
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new AirtableApiError("RESPONSE_INVALID", "Airtable identity response had an unexpected shape.");
      }
      const records = (parsed as Record<string, unknown>).records;
      if (!Array.isArray(records) || records.length > 2) {
        throw new AirtableApiError("RESPONSE_INVALID", "Airtable identity response did not contain a bounded records array.");
      }
      if (records.length === 0) return null;
      if (records.length > 1) {
        throw new AirtableApiError("CONFLICT", "Multiple Airtable records share the same stable source identity.");
      }

      const found = records[0];
      if (!found || typeof found !== "object" || Array.isArray(found)) {
        throw new AirtableApiError("RESPONSE_INVALID", "Airtable identity response contained an invalid record.");
      }
      const row = found as Record<string, unknown>;
      if (typeof row.id !== "string" || !RECORD_ID.test(row.id)) {
        throw new AirtableApiError("RESPONSE_INVALID", "Airtable identity lookup returned an invalid record identifier.");
      }
      return { id: row.id, fields: {} };
    } finally {
      clearTimeout(timer);
    }
  }

  async upsertMirrorRecord(baseKey: AirtableBaseKey, tableName: string, record: AirtableRecord): Promise<AirtableRecord> {
    const target = this.resolveOutboundTarget(baseKey, tableName);
    const baseId = this.getBaseId(baseKey);
    const apiKey = this.requireApiKey();
    const fields = this.prepareFields(target.postgresTable, record.fields);
    const method = record.id ? "PATCH" : "POST";

    if (record.id && !RECORD_ID.test(record.id)) {
      throw new AirtableApiError("INVALID_PAYLOAD", "Airtable record identifier is invalid.");
    }

    const url = new URL(`/v0/${baseId}/${encodeURIComponent(target.tableName)}${record.id ? `/${record.id}` : ""}`, AIRTABLE_API_ROOT);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      let response: Response;
      try {
        response = await this.fetchImpl(url.toString(), {
          method,
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify(method === "POST" ? { records: [{ fields }] } : { fields }),
          signal: controller.signal
        });
      } catch {
        if (controller.signal.aborted) {
          throw method === "POST"
            ? new AirtableApiError("AMBIGUOUS_OUTCOME", "Airtable create timed out; reconcile before retrying.")
            : new AirtableApiError("TIMEOUT", "Airtable request timed out.", undefined, undefined, true);
        }
        throw method === "POST"
          ? new AirtableApiError("AMBIGUOUS_OUTCOME", "Airtable create connection failed; reconcile before retrying.")
          : new AirtableApiError("TRANSIENT", "Airtable connection failed.", undefined, undefined, true);
      }

      if (!response.ok) {
        const error = this.errorForResponse(response, method);
        await response.body?.cancel().catch(() => undefined);
        throw error;
      }

      let text: string;
      try {
        text = await this.readBoundedResponse(response);
      } catch (error) {
        if (error instanceof AirtableApiError) throw error;
        if (controller.signal.aborted) {
          throw method === "POST"
            ? new AirtableApiError("AMBIGUOUS_OUTCOME", "Airtable create response timed out; reconcile before retrying.")
            : new AirtableApiError("TIMEOUT", "Airtable response timed out.", undefined, undefined, true);
        }
        throw new AirtableApiError("RESPONSE_INVALID", "Airtable response could not be read safely.");
      }
      return this.parseRecord(text, fields, method, record.id);
    } finally {
      clearTimeout(timer);
    }
  }
}
