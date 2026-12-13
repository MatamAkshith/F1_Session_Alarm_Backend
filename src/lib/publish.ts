import { createHash } from "node:crypto";
import type { Calendar, Operation, SeasonDocument } from "./database";
import { schedulesCollection } from "./database";
import { apiError } from "./http";
import { isAdmin, validateCalendar } from "./schedule";

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stable((value as Record<string, unknown>)[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function priorOperation(document: SeasonDocument | null, keyHash: string) {
  return document?.operations?.find((operation) => operation.key_hash === keyHash) ?? null;
}

function sendResult(result: Operation["result"]) {
  return Response.json(result, { headers: { ETag: `"${result.version}"`, "Cache-Control": "no-cache" } });
}

export async function publishCalendar(request: Request, season: number, input: unknown, rawBody: string) {
  if (!isAdmin(request)) return apiError(401, "UNAUTHORIZED", "A valid administrator token is required.", { "WWW-Authenticate": "Bearer" });
  const match = /^"(0|[1-9]\d*)"$/.exec(request.headers.get("if-match") ?? "");
  if (!match) return apiError(428, "PRECONDITION_REQUIRED", 'If-Match with a quoted schedule version is required.');
  const key = request.headers.get("idempotency-key") ?? "";
  if (key.length < 16 || key.length > 128 || !/^[A-Za-z0-9._:-]+$/.test(key)) {
    return apiError(422, "INVALID_IDEMPOTENCY_KEY", "A 16-128 character Idempotency-Key is required.");
  }
  const normalized = validateCalendar(input, season);
  if (!normalized) return apiError(422, "INVALID_SCHEDULE", "Schedule document failed validation or its season does not match the URL.");

  try {
    const collection = await schedulesCollection();
    const current = await collection.findOne({ season });
    const expectedVersion = Number(match[1]);
    const keyHash = createHash("sha256").update(key).digest("hex");
    const bodyHash = createHash("sha256").update(rawBody).digest("hex");
    const replay = priorOperation(current, keyHash);
    if (replay) return replay.body_hash === bodyHash
      ? sendResult(replay.result)
      : apiError(409, "IDEMPOTENCY_CONFLICT", "Idempotency key was reused with different content.");

    const currentVersion = current?.version ?? 0;
    if (currentVersion !== expectedVersion) {
      return apiError(409, "VERSION_CONFLICT", `Expected version ${expectedVersion}; current version is ${currentVersion}.`);
    }

    const unchangedCalendar = current && stable({ ...current.calendar, version: undefined, last_updated: undefined }) ===
      stable({ ...normalized, version: undefined, last_updated: undefined });
    const version = unchangedCalendar ? currentVersion : currentVersion + 1;
    const updatedAt = unchangedCalendar ? current!.last_updated : new Date().toISOString();
    const calendar: Calendar = { ...normalized, version, last_updated: updatedAt };
    const result = { season, version, changed: !unchangedCalendar };
    const operation: Operation = { key_hash: keyHash, body_hash: bodyHash, result };
    const audit = {
      publication_id: createHash("sha256").update(`${season}:${updatedAt}:${keyHash}`).digest("hex").slice(0, 24),
      season,
      previous_version: currentVersion,
      new_version: version,
      published_at: new Date().toISOString(),
      administrator_identity: process.env.ADMIN_EMAIL || "admin",
      operation_result: unchangedCalendar ? "unchanged" as const : "published" as const,
      idempotency_key_hash: keyHash,
    };

    if (!current) {
      try {
        await collection.insertOne({ season, version, last_updated: updatedAt, calendar, operations: [operation], audit: [audit] });
      } catch (error) {
        if ((error as { code?: number }).code === 11000) return apiError(409, "VERSION_CONFLICT", "A schedule for this season was created concurrently.");
        throw error;
      }
      return sendResult(result);
    }

    const update = await collection.updateOne(
      { season, version: expectedVersion },
      {
        ...(unchangedCalendar ? {} : { $set: { version, last_updated: updatedAt, calendar } }),
        $push: {
          operations: { $each: [operation], $slice: -25 },
          audit: { $each: [audit], $slice: -50 },
        },
      },
    );
    if (update.matchedCount === 0) {
      const latest = await collection.findOne({ season });
      const retry = priorOperation(latest, keyHash);
      if (retry) return retry.body_hash === bodyHash
        ? sendResult(retry.result)
        : apiError(409, "IDEMPOTENCY_CONFLICT", "Idempotency key was reused with different content.");
      return apiError(409, "VERSION_CONFLICT", "Schedule changed while this edit was being saved. Reload and review the latest version.");
    }
    return sendResult(result);
  } catch {
    return apiError(503, "STORAGE_UNAVAILABLE", "MongoDB is unavailable.");
  }
}

export async function parseAndPublish(request: Request, season: number) {
  const parsed = await boundedJson(request);
  if (parsed instanceof Response) return parsed;
  return publishCalendar(request, season, parsed.input, parsed.rawBody);
}

export async function boundedJson(request: Request, maxBytes = 256 * 1024) {
  if ((request.headers.get("content-type") ?? "").split(";", 1)[0].trim() !== "application/json") {
    return apiError(415, "JSON_REQUIRED", "Writes require application/json.");
  }
  const declared = request.headers.get("content-length");
  if (declared && (!/^\d+$/.test(declared) || Number(declared) > maxBytes)) {
    return apiError(413, "BODY_TOO_LARGE", "Request body is too large.");
  }
  const reader = request.body?.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (reader) {
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > maxBytes) {
          await reader.cancel();
          return apiError(413, "BODY_TOO_LARGE", "Request body is too large.");
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  let rawBody: string;
  let input: unknown;
  try {
    rawBody = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    input = JSON.parse(rawBody);
  } catch {
    return apiError(400, "INVALID_JSON", "Request body is not valid JSON.");
  }
  return { input, rawBody };
}
