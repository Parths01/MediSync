// Deterministic, offline projection of checked-in OpenAPI contracts. No live
// credentials, examples of real data, request execution, or network calls.
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

export const profiles = Object.freeze([
  {
    key: "demo",
    file: "openapi.json",
    title: "Isolated synthetic demo",
    base: "demoBaseUrl",
    origin: "demoOrigin",
  },
  {
    key: "account",
    file: "openapi.production.json",
    title: "Restricted account (operator-reviewed HTTPS)",
    base: "accountBaseUrl",
    origin: "accountOrigin",
  },
  {
    key: "scheduling",
    file: "openapi.scheduling.json",
    title: "Restricted scheduling (operator-reviewed HTTPS)",
    base: "schedulingBaseUrl",
    origin: "schedulingOrigin",
  },
]);
const methods = new Set([
  "get",
  "head",
  "post",
  "put",
  "patch",
  "delete",
  "options",
  "trace",
]);
const local = (name) => new URL("../" + name, import.meta.url);
const digest = (text) => createHash("sha256").update(text).digest("hex");
function resolveSchema(contract, type) {
  if (!type?.$ref) return type || {};
  if (!type.$ref.startsWith("#/components/schemas/"))
    throw Error("Non-local or unsupported schema ref");
  const key = type.$ref.split("/").at(-1),
    found = contract.components?.schemas?.[key];
  if (!found) throw Error("Unresolved body schema");
  return found;
}
function fieldsFor(contract, schema) {
  const t = resolveSchema(contract, schema);
  if (t.allOf) {
    const merged = { required: [], properties: {} };
    for (const s of t.allOf) {
      const x = fieldsFor(contract, s);
      Object.assign(merged.properties, x.properties);
      merged.required.push(...x.required);
    }
    return merged;
  }
  return { required: t.required || [], properties: t.properties || {} };
}
function describeType(contract, type) {
  const t = resolveSchema(contract, type);
  const primitive = Array.isArray(t.type)
    ? t.type.join(" | ")
    : t.type || "schema-defined";
  return [
    primitive,
    t.enum?.length ? "allowed: " + t.enum.map(String).join(", ") : "",
    t.description || "",
  ]
    .filter(Boolean)
    .join("; ");
}
function requestFor(contract, profile, path, item, method, operation) {
  const params = [...(item.parameters || []), ...(operation.parameters || [])];
  const unique = new Map(params.map((p) => [p.in + ":" + p.name, p]));
  const pp = [...unique.values()].filter((p) => p.in === "path");
  const qp = [...unique.values()].filter((p) => p.in === "query");
  const headers = [...unique.values()].filter((p) => p.in === "header");
  const acceptCodes = Object.keys(operation.responses || {})
    .filter((c) => /^2\d\d$/.test(c))
    .sort();
  const successContent = acceptCodes.flatMap((c) =>
    Object.keys(operation.responses[c]?.content || {}),
  );
  const accept = successContent.includes("application/json")
    ? "application/json"
    : successContent[0] || "*/*";
  const header = [{ key: "Accept", value: accept }];
  for (const p of headers) {
    if (p.name.toLowerCase() === "origin")
      header.push({
        key: "Origin",
        value: "{{" + profile.origin + "}}",
        description: "Set to the exact separately authorized profile origin.",
      });
    else
      header.push({
        key: p.name,
        value: "",
        description: "Configure this header from the reviewed API contract.",
      });
  }
  const pathSegments = path
    .slice(1)
    .split("/")
    .map((s) => s.replace(/\{([^}]+)\}/g, ":$1"));
  const query = qp.map((p) => ({
    key: p.name,
    value: "",
    disabled: !p.required,
    description: [
      p.required ? "Required." : "Optional (disabled until configured).",
      p.description || "",
      describeType(contract, p.schema),
    ]
      .join(" ")
      .trim(),
  }));
  const requiredQuery = query
    .filter((q) => !q.disabled)
    .map((q) => encodeURIComponent(q.key) + "=")
    .join("&");
  const raw =
    "{{" +
    profile.base +
    "}}/" +
    pathSegments.join("/") +
    (requiredQuery ? "?" + requiredQuery : "");
  const description = [
    "Source: " + profile.file + " — " + method.toUpperCase() + " " + path,
    operation.summary || "",
    operation.description || "",
    "Offline reference only. Fill variables and body manually, authorize any state change, and never use real patient data. For cookie sessions, rely on Postman's local cookie jar; no tokens or passwords are saved here.",
  ];
  if (params.length)
    description.push(
      "Parameters: " +
        [...unique.values()]
          .map(
            (p) =>
              p.in +
              " " +
              p.name +
              (p.required ? " (required)" : " (optional)") +
              " — " +
              describeType(contract, p.schema),
          )
          .join("\n"),
    );
  const request = {
    method: method.toUpperCase(),
    header,
    auth: (operation.security || []).some((s) =>
      Object.hasOwn(s, "PassportBearer"),
    )
      ? {
          type: "bearer",
          bearer: [
            { key: "token", value: "{{demoPassportBearer}}", type: "string" },
          ],
        }
      : { type: "noauth" },
    url: {
      raw,
      host: ["{{" + profile.base + "}}"],
      path: pathSegments,
      query,
      variable: pp.map((p) => ({
        key: p.name,
        value: "",
        description:
          "Required; fill a synthetic or explicitly authorized reference. " +
          describeType(contract, p.schema),
      })),
    },
    description: "",
  };
  if (operation.requestBody) {
    const media = operation.requestBody.content?.["application/json"];
    if (!media?.schema) throw Error("Unsupported request body");
    const f = fieldsFor(contract, media.schema);
    // Required fields are null deliberately until explicitly provided. Never
    // embed live creds, generated secret values or medical-looking examples.
    const placeholders = Object.fromEntries(f.required.map((k) => [k, null]));
    request.header.push({ key: "Content-Type", value: "application/json" });
    request.body = {
      mode: "raw",
      raw: JSON.stringify(placeholders, null, 2),
      options: { raw: { language: "json" } },
    };
    description.push(
      "Required JSON fields have null placeholders; replace with contract-appropriate values before use. Optional fields are omitted. Do not run a mutation just because a body is present.",
    );
    description.push(
      "Body schema fields:\n" +
        Object.entries(f.properties)
          .map(
            ([k, v]) =>
              k +
              (f.required.includes(k) ? " (required)" : " (optional)") +
              " — " +
              describeType(contract, v),
          )
          .join("\n"),
    );
  }
  request.description = description.filter(Boolean).join("\n\n");
  return { name: method.toUpperCase() + " " + path, request, response: [] };
}
export async function generateCollection() {
  const sources = [],
    folders = [];
  for (const p of profiles) {
    const raw = await readFile(local(p.file), "utf8");
    const contract = JSON.parse(raw);
    sources.push(p.file + ": SHA-256 " + digest(raw));
    const groups = new Map();
    for (const [path, item] of Object.entries(contract.paths || {})) {
      for (const [method, op] of Object.entries(item)) {
        if (!methods.has(method)) continue;
        const tag = op.tags?.[0] || "Other";
        if (!groups.has(tag)) groups.set(tag, []);
        groups.get(tag).push(requestFor(contract, p, path, item, method, op));
      }
    }
    folders.push({
      name: p.title,
      description:
        p.key === "demo"
          ? "Configure only your explicitly authorized loopback synthetic environment. No real patient data."
          : "No default/live host is supplied. Enable this only against an independently authorized restricted HTTPS deployment; never enable clinical functionality.",
      item: [...groups].map(([name, item]) => ({ name, item })),
    });
  }
  return {
    info: {
      name: "MediSync — offline contract collection",
      schema:
        "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
      description:
        "Read-only offline generation from exact checked-in API contracts. No live host, authentication data, clinical data or request execution. All base/origin variables intentionally blank. Configure only approved targets, use manually, and do not run state-changing operations in bulk. Cookie authentication uses the private local cookie jar; do not share/export cookies.\n\n" +
        sources.join("\n"),
    },
    variable: [
      ...profiles.flatMap((p) => [
        {
          key: p.base,
          value: "",
          type: "string",
          description:
            "Exact approved base URL, no trailing slash; no default.",
        },
        {
          key: p.origin,
          value: "",
          type: "string",
          description: "Exact approved browser Origin; no default.",
        },
      ]),
      {
        key: "demoPassportBearer",
        value: "",
        type: "string",
        description:
          "Optional one-time synthetic passport bearer capability; set locally only; do not sync/export.",
        disabled: true,
      },
    ],
    auth: { type: "noauth" },
    item: folders,
  };
}
export function serialized(collection) {
  return JSON.stringify(collection, null, 2) + "\n";
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const content = serialized(await generateCollection()),
    target = local("postman.collection.json");
  if (process.argv[2] === "--check") {
    if ((await readFile(target, "utf8")) !== content) {
      console.error(
        "Collection requires regeneration from reviewed OpenAPI contracts.",
      );
      process.exitCode = 1;
    } else
      console.log(
        "Offline Postman collection matches all three source contracts.",
      );
  } else if (process.argv.length === 2) {
    await writeFile(target, content);
    console.log(
      "Regenerated offline Postman collection; no requests executed.",
    );
  } else {
    console.error("Usage: node scripts/generate-postman.mjs [--check]");
    process.exitCode = 2;
  }
}
