import { createHmac } from "node:crypto";

const warned = new Set<string>();
function warnOnce(reason: string): void {
  if (warned.has(reason)) return;
  warned.add(reason);
  console.warn("Shipmas Linq tracking: " + reason);
}

export function hashLinqSender(projectId: string, ingestKey: string, sender: string): string {
  const digest = createHmac("sha256", ingestKey).update(`${projectId}:linq:${sender}`).digest("hex");
  return `u_${digest.slice(0, 24)}`;
}

export async function reportLinqUser(
  env: { MS_PROJECT_ID?: string; MS_INGEST_KEY?: string },
  sender: string,
  fetchImpl: typeof fetch = fetch
): Promise<boolean> {
  const projectId = (env.MS_PROJECT_ID || "").trim();
  const key = (env.MS_INGEST_KEY || "").trim();
  sender = String(sender || "").trim();
  if (!key) {
    warnOnce("Set MS_INGEST_KEY on your server from Connect your app.");
    return false;
  }
  if (!projectId || !sender) return false;
  const hashed = hashLinqSender(projectId, key, sender);
  try {
    const response = await fetchImpl("https://app.merryshipmas.com/api/v1/public/users", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-MS-Ingest-Key": key,
      },
      body: JSON.stringify({
        project_id: projectId,
        channel: "linq",
        hashed_person_id: hashed,
      }),
      redirect: "error",
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) warnOnce("HTTP error. Check the project and ingest key.");
  } catch {
    warnOnce("Network error. Check server connectivity.");
    return false;
  }
  return true;
}
