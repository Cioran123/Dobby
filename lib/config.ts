// All configuration lives here. Every value comes from the environment (see .env.example).
const num = (v: string | undefined, d: number) => (v && !Number.isNaN(Number(v)) ? Number(v) : d);
const bool = (v: string | undefined) => v === "1" || v === "true";
/** Same normalization as Photon handles: lowercase emails, phone numbers without spaces, dashes, dots or parentheses. */
const normHandle = (v: string) => {
  const h = v.trim().toLowerCase();
  return /^[+\d][\d\s().-]*$/.test(h) ? h.replace(/[\s().-]/g, "") : h;
};

export const config = {
  notte: {
    apiKey: process.env.NOTTE_API_KEY ?? "",
    // Desktop viewport: real stores (Walmart) render a broken half-mobile layout at phone width, and the demo
    // watches on a laptop. Set 430x655 to fit the live view on a phone. The iframe aspect ratio follows (lib/notte.ts).
    viewport: { width: num(process.env.NOTTE_VIEWPORT_WIDTH, 1280), height: num(process.env.NOTTE_VIEWPORT_HEIGHT, 800) },
    // Optional sticky exit location, saved on the profile (PUT /profiles/{id}/session-config).
    proxyCountry: process.env.NOTTE_PROXY_COUNTRY || undefined,
    proxyCity: process.env.NOTTE_PROXY_CITY || undefined,
  },
  llm: {
    provider: process.env.LLM_PROVIDER ?? "openai",
    model: process.env.LLM_MODEL ?? "gpt-5.4-mini",
  },
  trust: {
    maxPerPaymentUsd: num(process.env.MAX_PER_PAYMENT_USD, 100),
    maxDailyUsd: num(process.env.MAX_DAILY_USD, 200),
    // Comma-separated payee allowlist. Empty = any payee (still needs approval).
    allowedPayees: (process.env.ALLOWED_PAYEES ?? "").split(",").map((s) => s.trim()).filter(Boolean),
    approvalTimeoutSec: num(process.env.APPROVAL_TIMEOUT_SEC, 300),
  },
  photon: {
    apiKey: process.env.PHOTON_API_KEY ?? "",
    projectId: process.env.PHOTON_PROJECT_ID ?? "",
    webhookSecret: process.env.PHOTON_WEBHOOK_SECRET ?? "",
    // Space (conversation) the agent reports to. Set after the first inbound message, or by hand.
    spaceId: process.env.PHOTON_SPACE_ID ?? "",
    // The agent's own iMessage number (receivedBy.handle). Empty = accept any agent line in this project.
    agentHandle: process.env.PHOTON_AGENT_HANDLE ?? "",
    // Only these senders (phone in E.164, or Apple-account email) can talk to the agent and approve payments:
    // PHOTON_ALLOWED_SENDERS plus PHOTON_TEST_SENDER (the shared-line test number from Photon setup).
    // Empty = nobody: inbound messages are dropped.
    allowedSenders: [process.env.PHOTON_ALLOWED_SENDERS, process.env.PHOTON_TEST_SENDER]
      .join(",")
      .split(",")
      .map((s) => normHandle(s))
      .filter(Boolean),
    mock: bool(process.env.PHOTON_MOCK) || !process.env.PHOTON_API_KEY,
  },
  primitive: {
    apiKey: process.env.PRIMITIVE_API_KEY ?? "",
    webhookSecret: process.env.PRIMITIVE_WEBHOOK_SECRET ?? "",
    from: process.env.PRIMITIVE_FROM ?? "",
    notifyTo: process.env.NOTIFY_EMAIL ?? "",
    mock: bool(process.env.PRIMITIVE_MOCK) || !process.env.PRIMITIVE_API_KEY,
  },
  traceroot: { enabled: Boolean(process.env.TRACEROOT_API_KEY) && process.env.TRACEROOT_ENABLED !== "false" },
  office: {
    // Delivery/pickup location for store orders. Not secret.
    address: process.env.OFFICE_ADDRESS || "1 Market St, San Francisco, CA 94105",
    pantryBudgetUsd: num(process.env.PANTRY_BUDGET_USD, 80),
  },
  appUrl: process.env.APP_URL ?? "http://localhost:3000",
  dataDir: process.env.DATA_DIR ?? ".data",
};
