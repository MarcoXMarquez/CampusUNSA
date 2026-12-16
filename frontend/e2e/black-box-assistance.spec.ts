import { randomUUID } from "node:crypto";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

// Black-box cases for Hugo, procedure guides, secretarial support and messaging channels.
// They run against a real backend with disposable QA accounts passed through environment
// variables; no API route is intercepted. Cases skip when their accounts or channels are absent.
const apiUrl = (process.env.CAMPUSUNSA_E2E_API_URL ?? "http://localhost:9000/api/v1").replace(/\/+$/, "");
const student = {
  identifier: process.env.CAMPUSUNSA_E2E_STUDENT ?? "",
  password: process.env.CAMPUSUNSA_E2E_PASSWORD ?? "",
};
const staff = {
  identifier: process.env.CAMPUSUNSA_E2E_STAFF ?? "",
  password: process.env.CAMPUSUNSA_E2E_STAFF_PASSWORD ?? "",
};
const telegramSecret = process.env.CAMPUSUNSA_E2E_TELEGRAM_WEBHOOK_SECRET ?? "";
const telegramChatId = process.env.CAMPUSUNSA_E2E_TELEGRAM_CHAT_ID ?? "";
const whatsappNumber = process.env.CAMPUSUNSA_E2E_WHATSAPP_NUMBER ?? "";

interface Account {
  identifier: string;
  password: string;
}

test.use({ serviceWorkers: "block", trace: "off" });

async function apiLogin(request: APIRequestContext, account: Account): Promise<string> {
  const response = await request.post(`${apiUrl}/auth/login`, {
    data: { identifier: account.identifier, password: account.password },
  });
  expect(response.status(), "QA account must sign in through /auth/login").toBe(200);
  const body = (await response.json()) as { access_token: string };
  return body.access_token;
}

// Signs in through the documented API and opens the app with the issued session token.
async function openAppAs(page: Page, request: APIRequestContext, account: Account): Promise<string> {
  const token = await apiLogin(request, account);
  await page.route("https://accounts.google.com/**", (route) => route.abort());
  await page.addInitScript((value) => {
    localStorage.setItem("campusunsa_token", value);
  }, token);
  await Promise.all([
    page.waitForResponse((response) => new URL(response.url()).pathname.endsWith("/auth/me")),
    page.goto("/"),
  ]);
  return token;
}

async function openHugo(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Hugo", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Hugo", exact: true })).toBeVisible();
}

async function askHugo(page: Page, question: string): Promise<void> {
  const input = page.getByRole("textbox", { name: "Pregunta para Hugo" });
  await input.fill(question);
  await page.getByRole("button", { name: "Enviar pregunta" }).click();
}

async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}

test.describe("Hugo assistant", () => {
  test.beforeEach(() => {
    test.skip(!student.identifier || !student.password, "Set CAMPUSUNSA_E2E_STUDENT and CAMPUSUNSA_E2E_PASSWORD.");
  });

  test("B-001 answers a reviewed regulation question with its official source", async ({ page, request }, info) => {
    await openAppAs(page, request, student);
    await openHugo(page);
    // Suggested question published in the Hugo empty state. The "desapruebo" phrasing is
    // not recognized by the same rule (defect D-01 in the test report for this suite).
    await askHugo(page, "¿Qué pasa si jalo un curso tres veces?");

    const conversation = page.getByRole("log", { name: "Conversación con Hugo" });
    await expect(conversation.getByText(/te separa temporalmente por un año/)).toBeVisible();
    const source = conversation.getByRole("link", { name: /Art\. 14/ });
    await expect(source).toBeVisible();
    await expect(source).toHaveAttribute("href", /^https:\/\/transparencia\.unsa\.edu\.pe\/.*RCU-0127-2020\.pdf.*#page=4$/);
    await expectNoHorizontalOverflow(page);
    await page.screenshot({ path: info.outputPath("b-001-hugo-sourced-answer.png") });
  });

  test("B-002 states that it has no evidence for an unsupported question", async ({ page, request }, info) => {
    await openAppAs(page, request, student);
    await openHugo(page);
    const question = `¿Cuál es el menú del comedor universitario el día ${randomUUID().slice(0, 8)}?`;
    const answer = page.waitForResponse((response) => new URL(response.url()).pathname.endsWith("/regulations/query"));
    await askHugo(page, question);
    const payload = (await (await answer).json()) as { status: string; citation: unknown };
    expect(payload.status).toBe("not_found");
    expect(payload.citation).toBeNull();

    const conversation = page.getByRole("log", { name: "Conversación con Hugo" });
    await expect(conversation.getByText("No encontré esto en los reglamentos que tengo. Secretaría puede confirmártelo.")).toBeVisible();
    await expect(conversation.getByRole("link", { name: /Art\./ })).toHaveCount(0);
    await expect(conversation.getByRole("button", { name: "Consultar a secretaría" })).toBeVisible();
    await page.screenshot({ path: info.outputPath("b-002-hugo-no-evidence.png") });
  });
});

test("B-003 moves forward and back through a procedure guide and shows its official source", async ({ page, request }, info) => {
  test.skip(!student.identifier || !student.password, "Set CAMPUSUNSA_E2E_STUDENT and CAMPUSUNSA_E2E_PASSWORD.");
  await openAppAs(page, request, student);
  await openHugo(page);
  await page.getByRole("button", { name: "Abrir herramientas de Hugo" }).click();
  await page.getByRole("menuitem", { name: "Guía de trámites" }).click();
  await expect(page.getByRole("heading", { name: "Guía de trámites" })).toBeFocused();
  await page.getByRole("button", { name: /^Retiro de curso/ }).click();

  await expect(page.getByRole("heading", { name: "Requisitos" })).toBeFocused();
  await expect(page.getByText("Paso 1 de 4")).toBeVisible();
  await page.getByRole("button", { name: "Siguiente" }).click();
  await expect(page.getByRole("heading", { name: "Plazo de presentación" })).toBeFocused();
  await expect(page.getByText("Paso 2 de 4")).toBeVisible();
  await page.getByRole("button", { name: "Anterior" }).click();
  await expect(page.getByRole("heading", { name: "Requisitos" })).toBeFocused();
  await expect(page.getByText("Paso 1 de 4")).toBeVisible();
  for (const heading of ["Plazo de presentación", "Pago y código", "Formulario y entrega"]) {
    await page.getByRole("button", { name: "Siguiente" }).click();
    await expect(page.getByRole("heading", { name: heading })).toBeFocused();
  }
  await expect(page.getByText("Paso 4 de 4")).toBeVisible();

  const official = page.getByRole("link", { name: /ficha oficial/i });
  await expect(official).toBeVisible();
  await expect(official).toHaveAttribute("href", /^https:\/\/[^/]*unsa\.edu\.pe\//);
  await expectNoHorizontalOverflow(page);
  await page.screenshot({ path: info.outputPath("b-003-guide-official-source.png") });
});

test("B-004 delivers a student query to staff and returns the official resolution", async ({ browser, request }, info) => {
  test.skip(
    !student.identifier || !student.password || !staff.identifier || !staff.password,
    "Set CAMPUSUNSA_E2E_STUDENT, CAMPUSUNSA_E2E_PASSWORD, CAMPUSUNSA_E2E_STAFF and CAMPUSUNSA_E2E_STAFF_PASSWORD; both profiles must share a faculty.",
  );
  test.setTimeout(90_000);
  const marker = `QA ${randomUUID().slice(0, 8)}`;
  const query = `Necesito confirmar mi grupo de matrícula. Referencia ${marker}.`;
  const resolution = `Se confirmó el grupo de matrícula. Referencia ${marker}.`;
  const studentContext = await browser.newContext({ serviceWorkers: "block" });
  const staffContext = await browser.newContext({ serviceWorkers: "block" });
  try {
    // Student sends the query and receives a confirmation with a tracking code.
    const studentPage = await studentContext.newPage();
    await openAppAs(studentPage, request, student);
    await studentPage.getByRole("button", { name: "Tú", exact: true }).click();
    await studentPage.getByRole("button", { name: "Secretaría", exact: true }).click();
    await studentPage.getByLabel("Tema").selectOption("Matrícula y grupos");
    await studentPage.getByLabel("Tu consulta").fill(query);
    const send = studentPage.getByRole("button", { name: "Enviar consulta" });
    await expect(send).toBeDisabled();
    await studentPage.getByRole("checkbox", { name: /confirmo/i }).check();
    const created = studentPage.waitForResponse((response) =>
      response.request().method() === "POST" && new URL(response.url()).pathname.endsWith("/tickets"));
    await send.click();
    const ticket = (await (await created).json()) as { tracking_code: string; status: string };
    expect(ticket.status).toBe("OPEN");
    await expect(studentPage.getByText(ticket.tracking_code).first()).toBeVisible();
    await expect(studentPage.getByText("Abierta").first()).toBeVisible();
    await studentPage.screenshot({ path: info.outputPath("b-004-student-confirmation.png") });

    // Staff reviews and resolves the same ticket from the secretarial queue.
    const staffPage = await staffContext.newPage();
    await openAppAs(staffPage, request, staff);
    await staffPage.getByRole("button", { name: "Tú", exact: true }).click();
    await staffPage.getByRole("button", { name: "Secretaría", exact: true }).click();
    await staffPage.getByRole("button", { name: new RegExp(ticket.tracking_code) }).click();
    await expect(staffPage.getByText(query, { exact: true })).toBeVisible();
    await staffPage.getByRole("button", { name: "Iniciar revisión" }).click();
    await staffPage.getByLabel("Resolución oficial").fill(resolution);
    await staffPage.getByRole("button", { name: "Resolver solicitud" }).click();
    await expect(staffPage.getByText(resolution, { exact: true })).toBeVisible();
    await expect(staffPage.getByText("Resuelta").first()).toBeVisible();
    await staffPage.screenshot({ path: info.outputPath("b-004-staff-resolution.png") });

    // The student sees the official response after reopening the request.
    await studentPage.reload();
    await studentPage.getByRole("button", { name: "Tú", exact: true }).click();
    await studentPage.getByRole("button", { name: "Secretaría", exact: true }).click();
    await studentPage.getByRole("button", { name: new RegExp(ticket.tracking_code) }).click();
    await expect(studentPage.getByText(resolution, { exact: true })).toBeVisible();
    await expect(studentPage.getByText("Resuelta").first()).toBeVisible();
    await expectNoHorizontalOverflow(studentPage);
    await studentPage.screenshot({ path: info.outputPath("b-004-student-response.png") });
  } finally {
    await studentContext.close();
    await staffContext.close();
  }
});

test("B-005 links Telegram with an OTP and turns a chat message into a visible task", async ({ page, request }, info) => {
  test.skip(
    !student.identifier || !student.password || !telegramSecret || !telegramChatId,
    "Blocked: requires a Telegram test channel (CAMPUSUNSA_E2E_TELEGRAM_WEBHOOK_SECRET, CAMPUSUNSA_E2E_TELEGRAM_CHAT_ID) and a task parser provider on the backend.",
  );
  test.setTimeout(90_000);
  const token = await openAppAs(page, request, student);
  const auth = { Authorization: `Bearer ${token}` };
  const generated = await request.post(`${apiUrl}/auth/otp/generate`, { headers: auth, data: { channel: "telegram" } });
  expect(generated.ok()).toBe(true);
  const otp = (await generated.json()) as { otp_code: string; expires_in_seconds: number };
  expect(otp.otp_code).toMatch(/^\d{6}$/);
  expect(otp.expires_in_seconds).toBe(300);

  // Telegram delivers chat messages through this authenticated webhook. When the test chat
  // is driven by a real bot client, these two posts are replaced by messages sent in the chat.
  const update = (updateId: number, text: string) => ({
    update_id: updateId,
    message: {
      message_id: updateId, date: Math.floor(Date.now() / 1000), text,
      chat: { id: Number(telegramChatId), type: "private" },
      from: { id: Number(telegramChatId), is_bot: false, first_name: "QA" },
    },
  });
  const headers = { "X-Telegram-Bot-Api-Secret-Token": telegramSecret };
  const base = Date.now() % 1_000_000_000;
  expect((await request.post(`${apiUrl}/webhooks/telegram`, { headers, data: update(base, `/start ${otp.otp_code}`) })).ok()).toBe(true);
  const status = await request.get(`${apiUrl}/auth/otp/status`, { headers: auth });
  expect(((await status.json()) as { telegram_connected: boolean }).telegram_connected).toBe(true);

  const title = `Informe QA ${randomUUID().slice(0, 6)}`;
  expect((await request.post(`${apiUrl}/webhooks/telegram`, {
    headers, data: update(base + 1, `entregar ${title} manana 11:00`),
  })).ok()).toBe(true);
  await page.reload();
  const continueButton = page.getByRole("button", { name: "Continuar al tablero" });
  const task = page.getByRole("heading", { name: new RegExp(title) });
  await expect(continueButton.or(task)).toBeVisible({ timeout: 30_000 });
  if (await continueButton.isVisible()) await continueButton.click();
  await expect(task).toBeVisible();
  await page.screenshot({ path: info.outputPath("b-005-telegram-task.png") });
});

test("B-011 (additional) links WhatsApp with an OTP and turns a chat message into a visible task", () => {
  // Blocked by design until a paired WhatsApp test number exists: Playwright cannot send
  // WhatsApp messages, and the Evolution webhook would only simulate the provider.
  test.skip(
    true,
    whatsappNumber
      ? "Run manually: send the OTP and a task message from the paired number, then check the board."
      : "Blocked: requires a paired Evolution API or WhatsApp Cloud test number (CAMPUSUNSA_E2E_WHATSAPP_NUMBER).",
  );
});
