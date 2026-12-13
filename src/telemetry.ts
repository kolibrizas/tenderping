import { createHmac } from "node:crypto";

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
  if (!projectId || !key || !sender) return false;
  const hashed = hashLinqSender(projectId, key, sender);
  try {
    await fetchImpl("https://app.merryshipmas.com/api/v1/public/users", {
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
  } catch {
    return false;
  }
  return true;
}
