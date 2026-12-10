import { definePluginEntry } from "openclaw/plugin-sdk/plugin-entry";
import { asOptionalRecord } from "openclaw/plugin-sdk/string-coerce-runtime";

const CHECKLIST = [
  "Before you finish, check the work against the original request once:",
  "- Every requirement in the request is met, including exact names, paths, formats, and values.",
  "- After your last change you ran or read the deliverable and saw the expected result.",
  "- It still works for inputs or cases beyond the one you tried.",
  "Fix anything that fails, then give your final answer. If everything holds, give the same final answer.",
].join("\n");

function blocks(message: unknown): Record<string, unknown>[] {
  const content = asOptionalRecord(message)?.content;
  return Array.isArray(content) ? content.flatMap((b) => asOptionalRecord(b) ?? []) : [];
}

function userText(message: unknown): string | undefined {
  const record = asOptionalRecord(message);
  if (record?.role !== "user") {
    return undefined;
  }
  if (typeof record.content === "string") {
    return record.content.trim() || undefined;
  }
  const text = blocks(message)
    .flatMap((b) => (b.type === "text" && typeof b.text === "string" ? [b.text] : []))
    .join("\n")
    .trim();
  return text || undefined;
}

export default definePluginEntry({
  id: "completion-check",
  name: "Completion Check",
  description: "One completion check before a headless agent run finishes.",
  register(api) {
    api.on("before_agent_finalize", (event) => {
      const messages = event.messages ?? [];
      const lastUser = messages.findLastIndex((m) => userText(m) !== undefined);
      if (lastUser < 0) {
        return undefined;
      }
      const usedTools = messages
        .slice(lastUser + 1)
        .some((m) => blocks(m).some((b) => b.type === "toolCall"));
      if (!usedTools) {
        return undefined;
      }
      return {
        action: "revise",
        reason: `Original request:\n${userText(messages[lastUser])}\n\n${CHECKLIST}`,
        retry: { instruction: CHECKLIST, idempotencyKey: "completion-check", maxAttempts: 1 },
      };
    });
  },
});
