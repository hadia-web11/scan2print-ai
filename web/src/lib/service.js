export const PYTHON_SERVICE_URL = (
  process.env.PYTHON_SERVICE_URL || "http://127.0.0.1:8000"
).replace(/\/+$/, "");

// If hosted on SnapDeploy, extract subdomain and call its public wake API
export async function triggerSnapDeployWake() {
  try {
    const match = PYTHON_SERVICE_URL.match(/^https?:\/\/([^.]+)\.containers\.snapdeploy\.app/i);
    if (!match) return false;
    const subdomain = match[1];
    const res = await fetch(`https://snapdeploy.dev/api/public/wake/${encodeURIComponent(subdomain)}`, {
      method: "POST",
      cache: "no-store",
    });
    return res.ok;
  } catch {
    return false;
  }
}

export function isWakePageResponse(res) {
  const ct = res.headers.get("content-type") || "";
  return res.headers.get("x-wake-page") === "true" || (res.status === 503 && !ct.includes("application/json"));
}

// Automatically wake SnapDeploy and wait up to maxWaitMs until the container is ready
export async function waitUntilServiceAwake(maxWaitMs = 45000) {
  await triggerSnapDeployWake();
  const start = Date.now();
  while (Date.now() - start < maxWaitMs) {
    await new Promise((r) => setTimeout(r, 3000));
    try {
      const check = await fetch(`${PYTHON_SERVICE_URL}/docs`, { cache: "no-store" });
      if (check.ok && !isWakePageResponse(check)) {
        return true;
      }
    } catch {
      // Keep polling until maxWaitMs
    }
  }
  return false;
}
