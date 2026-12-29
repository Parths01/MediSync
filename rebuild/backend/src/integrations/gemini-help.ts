import { z } from "zod";
import { ApiError } from "../http/errors.js";
export const helpTopic = z.enum(["appointments", "privacy", "navigation"]);
export type HelpTopic = z.infer<typeof helpTopic>;
// The user selects a fixed platform topic; no account, record, symptom, or free
// text is sent. Gemini chooses a known help ID. Only reviewed local copy is rendered.
const helpContent: Record<
  HelpTopic,
  { title: string; body: string; prompt: string }
> = {
  appointments: {
    title: "Finding an appointment in the demo",
    body: "Open Doctors, choose a synthetic provider and an available slot. Your appointment starts pending; the demo provider can confirm it. The waitlist and administrative queue are training exercises, not actual care.",
    prompt:
      "Which approved help ID explains how to find a demo provider, select a slot, and view appointment status? Return appointments only.",
  },
  privacy: {
    title: "Protecting account records in the demo",
    body: "Use your own workspace for notes. A synthetic consent grant controls provider access and can be revoked. Use Security to manage your sessions. Never enter actual patient information in this demo.",
    prompt:
      "Which approved help ID explains how to manage your own account sessions and demo record consent? Return privacy only.",
  },
  navigation: {
    title: "Finding your dashboard features",
    body: "Open your dashboard and use the role-specific navigation to see permitted tools. Use Help for platform instructions and Notifications for your own in-app activity. External clinical and payment services are not live.",
    prompt:
      "Which approved help ID explains how to find the dashboard, help and notifications? Return navigation only.",
  },
};
export function validGeminiModel(model: string): boolean {
  return /^gemini-[A-Za-z0-9][A-Za-z0-9._-]{0,95}$/.test(model);
}
const clientHelpContent: typeof helpContent = {
  appointments: {
    title: "Scheduling appointments",
    body: "Open Scheduling, choose a reviewed provider and an available slot. View or manage your booking in your account. Scheduling coordinates appointments only; it does not deliver medical care.",
    prompt:
      "Which approved help ID explains scheduling a reviewed provider slot? Return appointments only.",
  },
  privacy: {
    title: "Protecting your account",
    body: "Use Account security to review active sessions, change your password, sign out or export your own account metadata. This help tool never receives account or patient records.",
    prompt:
      "Which approved help ID explains account session security? Return privacy only.",
  },
  navigation: {
    title: "Finding portal features",
    body: "Use Account security and Scheduling to access your role-specific tools. External clinical, payment and emergency services are not enabled.",
    prompt:
      "Which approved help ID explains portal navigation? Return navigation only.",
  },
};
const responseSchema = z.object({
  candidates: z
    .array(
      z.object({
        finishReason: z.literal("STOP"),
        content: z.object({
          parts: z.array(
            z
              .object({
                text: z.string().optional(),
                thought: z.boolean().optional(),
              })
              .passthrough(),
          ),
        }),
      }),
    )
    .length(1),
});
export async function geminiHelpPreview(
  topic: HelpTopic,
  settings: { apiKey: string; model: string; client?: boolean },
  fetcher: typeof fetch = fetch,
) {
  const selected = helpTopic.parse(topic);
  if (!validGeminiModel(settings.model) || !settings.apiKey.trim())
    throw new ApiError(
      503,
      "Gemini platform-help integration is not configured",
    );
  const item = (settings.client ? clientHelpContent : helpContent)[selected];
  let data: unknown;
  try {
    const response = await fetcher(
      "https://generativelanguage.googleapis.com/v1beta/models/" +
        settings.model +
        ":generateContent",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": settings.apiKey,
        },
        redirect: "error",
        signal: AbortSignal.timeout(15000),
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [
                {
                  text:
                    (settings.client
                      ? "MediSync is an administrative scheduling portal. "
                      : "MediSync is a synthetic software demo. ") +
                    "Do not return medical advice or free text. Select exactly one approved platform-help ID: appointments, privacy, navigation. " +
                    item.prompt,
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0,
            maxOutputTokens: 128,
            candidateCount: 1,
          },
        }),
      },
    );
    if (!response.ok) throw new Error("Provider request rejected");
    // Bound bytes while streaming rather than allocate an arbitrary response.
    const reader = response.body?.getReader();
    if (!reader) throw new Error("Provider returned no body");
    const decoder = new TextDecoder();
    let body = "",
      bytes = 0;
    try {
      while (true) {
        const next = await reader.read();
        if (next.done) break;
        bytes += next.value.byteLength;
        if (bytes > 32768) {
          await reader.cancel();
          throw new Error("Provider response exceeded size limit");
        }
        body += decoder.decode(next.value, { stream: true });
      }
      body += decoder.decode();
    } finally {
      reader.releaseLock();
    }
    data = JSON.parse(body);
  } catch {
    throw new ApiError(
      502,
      "Gemini platform-help request unavailable; no generated content displayed",
    );
  }
  const parsed = responseSchema.safeParse(data);
  if (!parsed.success)
    throw new ApiError(502, "Gemini returned no approved help selection");
  const value = parsed.data.candidates[0]!.content.parts.filter(
    (p) => !p.thought,
  )
    .map((p) => p.text || "")
    .join("")
    .trim();
  // Unknown text, clinical advice, another topic, blocked or truncated results
  // are never displayed or persisted. There is no fabricated provider success.
  if (value !== selected)
    throw new ApiError(502, "Gemini returned no approved help selection");
  return {
    topic: selected,
    title: item.title,
    body: item.body,
    provider: "gemini" as const,
    notice:
      "Gemini selected an approved help ID; the displayed instructions are reviewed local platform help, not medical advice.",
  };
}
