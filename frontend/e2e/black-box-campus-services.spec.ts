import { randomInt, randomUUID } from "node:crypto";
import { expect, test, type APIRequestContext, type Browser, type Page } from "@playwright/test";

// Black-box cases for the campus directory, study tools, calendar feed, regulations and
// lost and found. They run against a real backend with disposable QA accounts passed through
// environment variables; no API route is intercepted. Some cases create records.
const apiUrl = (process.env.CAMPUSUNSA_E2E_API_URL ?? "http://localhost:9000/api/v1").replace(/\/+$/, "");
const student = {
  identifier: process.env.CAMPUSUNSA_E2E_STUDENT ?? "",
  password: process.env.CAMPUSUNSA_E2E_PASSWORD ?? "",
};
const otherStudent = {
  identifier: process.env.CAMPUSUNSA_E2E_STUDENT_B ?? "",
  password: process.env.CAMPUSUNSA_E2E_STUDENT_B_PASSWORD ?? "",
};
const staff = {
  identifier: process.env.CAMPUSUNSA_E2E_STAFF ?? "",
  password: process.env.CAMPUSUNSA_E2E_STAFF_PASSWORD ?? "",
};
// Official catalog course used for the disposable schedule (Razonamiento Logico Matematico).
const scheduleCourseCode = process.env.CAMPUSUNSA_E2E_COURSE_CODE ?? "1701102";

interface Account {
  identifier: string;
  password: string;
}

test.use({ serviceWorkers: "block", trace: "off" });

function requireAccounts(...accounts: Account[]): void {
  test.skip(
    accounts.some((account) => !account.identifier || !account.password),
    "Set CAMPUSUNSA_E2E_STUDENT, CAMPUSUNSA_E2E_PASSWORD, CAMPUSUNSA_E2E_STUDENT_B, CAMPUSUNSA_E2E_STUDENT_B_PASSWORD, CAMPUSUNSA_E2E_STAFF and CAMPUSUNSA_E2E_STAFF_PASSWORD as each case requires.",
  );
}

async function apiLogin(request: APIRequestContext, account: Account): Promise<string> {
  const response = await request.post(`${apiUrl}/auth/login`, {
    data: { identifier: account.identifier, password: account.password },
  });
  expect(response.status(), "QA account must sign in through /auth/login").toBe(200);
  return ((await response.json()) as { access_token: string }).access_token;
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

async function newSignedInPage(browser: Browser, request: APIRequestContext, account: Account): Promise<Page> {
  const context = await browser.newContext({ serviceWorkers: "block" });
  const page = await context.newPage();
  await openAppAs(page, request, account);
  return page;
}

async function openHugoTool(page: Page, tool: string): Promise<void> {
  await page.getByRole("button", { name: "Hugo", exact: true }).click();
  await page.getByRole("button", { name: "Abrir herramientas de Hugo" }).click();
  await page.getByRole("menuitem", { name: tool }).click();
}

async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}

test("B-006 searches the campus directory, filters by campus and shows the selected school address", async ({ page, request }, info) => {
  requireAccounts(student);
  await openAppAs(page, request, student);
  await page.getByRole("button", { name: "Horario", exact: true }).click();
  await page.getByRole("button", { name: "Mapa universitario" }).click();
  await expect(page.getByRole("heading", { name: "Mapa universitario" })).toBeVisible();
  const results = page.getByRole("region", { name: "Escuelas profesionales" });
  const search = page.getByRole("searchbox");

  // Search with results.
  await search.fill("Sistemas");
  await expect(results.getByRole("button", { name: /Ingeniería de Sistemas/i })).toBeVisible();
  // Search without results.
  await search.fill(`zzqa${randomUUID().slice(0, 4)}`);
  await expect(page.getByText("No hay escuelas que coincidan con tu búsqueda.")).toBeVisible();
  await page.getByRole("button", { name: "Borrar búsqueda" }).click();
  await expect(search).toHaveValue("");

  // Filter by campus: only Biomedicas schools remain listed.
  const filters = page.getByRole("group", { name: "Filtrar por área" });
  await filters.getByRole("button", { name: /Biomédicas/ }).click();
  await expect(filters.getByRole("button", { name: /Biomédicas/ })).toHaveAttribute("aria-pressed", "true");
  await expect(results.getByRole("heading", { name: "Biomédicas" })).toBeVisible();
  await expect(results.getByRole("heading", { name: "Ingenierías" })).toHaveCount(0);
  await expect(results.getByRole("heading", { name: "Sociales" })).toHaveCount(0);
  await filters.getByRole("button", { name: "Todas" }).click();

  // Selecting a school shows its address.
  await search.fill("Sistemas");
  const school = results.getByRole("button", { name: /Ingeniería de Sistemas/i });
  await school.click();
  await expect(school).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByText(/Av\. Independencia/).first()).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await page.screenshot({ path: info.outputPath("b-006-directory-address.png") });
});

test("B-007 offers the documented Pomodoro timer between 5 and 120 minutes", async ({ page, request }, info) => {
  requireAccounts(student);
  // Expected behavior from SRS REQ-33 and docs/testing/us19-study-tools.md: open Horario,
  // expand "Temporizador Pomodoro", choose 5 to 120 minutes, then pause and resume.
  // Control names follow the documented study-tools copy introduced in #132.
  await openAppAs(page, request, student);
  await page.getByRole("button", { name: "Horario", exact: true }).click();
  await expect(page.getByRole("button", { name: "Mapa universitario" })).toBeVisible();
  await page.screenshot({ path: info.outputPath("b-007-horario.png") });
  const timer = page.getByText("Temporizador Pomodoro", { exact: true });
  await expect(timer, "Documented entry point 'Temporizador Pomodoro' must be present in Horario").toBeVisible();
  await timer.click();

  const minutes = page.getByRole("spinbutton", { name: "Duración en minutos" });
  const isValid = () => minutes.evaluate((input: HTMLInputElement) => input.checkValidity());
  for (const value of ["5", "120"]) {
    await minutes.fill(value);
    expect(await isValid(), `${value} minutes must be accepted`).toBe(true);
  }
  for (const value of ["4", "121", "0"]) {
    await minutes.fill(value);
    expect(await isValid(), `${value} minutes must be rejected`).toBe(false);
  }

  await minutes.fill("5");
  const remaining = page.getByLabel("Tiempo restante");
  await page.getByRole("button", { name: "Empezar" }).click();
  await expect(remaining).not.toHaveText("05:00", { timeout: 3_000 });
  await page.getByRole("button", { name: "Pausar" }).click();
  const paused = (await remaining.textContent()) ?? "";
  await page.waitForTimeout(2_000);
  await expect(remaining).toHaveText(paused);
  await page.getByRole("button", { name: "Reanudar" }).click();
  await expect(remaining).not.toHaveText(paused, { timeout: 3_000 });
});

test("B-008 publishes the student schedule as a calendar feed and stops serving it after revocation", async ({ page, request }, info) => {
  requireAccounts(student);
  // The subscription controls were removed from Horario in #188; the documented API remains.
  const token = await openAppAs(page, request, student);
  const auth = { Authorization: `Bearer ${token}` };
  const room = `QA-${randomInt(100, 999)}`;
  const pavilion = "Pabellon QA";

  // Arrange a disposable schedule through the documented course endpoints.
  let enrolled = await request.get(`${apiUrl}/courses/enrolled`, { headers: auth });
  const courses = (await enrolled.json()) as Array<{ course_code: string | null }>;
  if (!courses.some((course) => course.course_code === scheduleCourseCode)) {
    const ics = [
      "BEGIN:VCALENDAR", "VERSION:2.0", "BEGIN:VEVENT",
      `UID:qa-${randomUUID()}@aulavirtual.unsa.edu.pe/2026B`, "SUMMARY:Vencimiento de Laboratorio QA",
      "DTSTART:20261230T050000Z", "DTEND:20261230T050000Z", "CATEGORIES:26B_SISTEMAS_QA",
      "END:VEVENT", "END:VCALENDAR", "",
    ].join("\n");
    expect((await request.post(`${apiUrl}/dutic/ical/import`, { headers: auth, data: { ics_content: ics } })).ok()).toBe(true);
    const pending = (await (await request.get(`${apiUrl}/courses/pending-links`, { headers: auth })).json()) as Array<{ source_id: string }>;
    expect(pending.length).toBeGreaterThan(0);
    const linked = await request.post(`${apiUrl}/courses/sources/${pending[0].source_id}/link`, {
      headers: auth, data: { course_code: scheduleCourseCode, component_type: "TEORIA", group_code: "A" },
    });
    expect(linked.ok()).toBe(true);
  }
  const scheduled = await request.put(`${apiUrl}/courses/enrolled/${scheduleCourseCode}/schedule`, {
    headers: auth,
    data: {
      theory_group: "A",
      blocks: [{ component_type: "TEORIA", group_code: "A", day_of_week: 3, start_time: "07:00", end_time: "08:40", room, pavilion }],
    },
  });
  expect(scheduled.ok()).toBe(true);
  const courseName = ((await scheduled.json()) as { name: string }).name;

  // The same schedule is visible in Horario.
  await page.reload();
  await page.getByRole("button", { name: "Horario", exact: true }).click();
  await expect(page.getByText(room).first()).toBeVisible();
  await page.screenshot({ path: info.outputPath("b-008-horario-schedule.png") });

  // Subscribe, read the feed and compare it with the schedule.
  const endsOn = new Date(Date.now() + 28 * 86_400_000).toISOString().slice(0, 10);
  const subscription = await request.post(`${apiUrl}/courses/calendar/subscription`, { headers: auth, data: { ends_on: endsOn } });
  expect(subscription.ok()).toBe(true);
  const feedUrl = `${apiUrl}${((await subscription.json()) as { path: string }).path}`;
  expect(feedUrl).toMatch(/^https?:\/\/.+\/courses\/calendar\/[A-Za-z0-9_-]{43}\.ics$/);
  const feed = await request.get(feedUrl);
  expect(feed.status()).toBe(200);
  expect(feed.headers()["content-type"]).toContain("text/calendar");
  const body = (await feed.text()).replace(/\r?\n[ \t]/g, "");
  expect(body).toContain("BEGIN:VCALENDAR");
  expect(body).toContain(`SUMMARY:${courseName}`);
  expect(body).toContain(`LOCATION:${pavilion}\\, ${room}`);
  expect(body).toMatch(/RRULE:FREQ=WEEKLY;UNTIL=\d{8}T\d{6}Z/);
  // Wednesday 07:00 in America/Lima is 12:00 UTC.
  expect(body).toMatch(/DTSTART:\d{8}T120000Z/);
  expect(body).toMatch(/DTEND:\d{8}T134000Z/);

  // Revocation makes the same link unavailable.
  expect((await request.delete(`${apiUrl}/courses/calendar/subscription`, { headers: auth })).status()).toBe(204);
  expect((await request.get(feedUrl)).status()).toBe(404);
});

test("B-009 answers a regulation query with a verifiable citation from a published resolution", async ({ browser, request }, info) => {
  requireAccounts(student, staff);
  test.setTimeout(120_000);
  const resolution = `${randomInt(1000, 99999)}-2026`;
  const sourceUrl = `https://transparencia.unsa.edu.pe/qa/resolucion-${resolution}.pdf`;
  const marker = `cuadernillo${randomUUID().slice(0, 6)}`;
  const staffPage = await newSignedInPage(browser, request, staff);
  const studentPage = await newSignedInPage(browser, request, student);
  try {
    // Render a disposable text PDF with explicitly numbered articles.
    const pdfPage = await staffPage.context().newPage();
    await pdfPage.setContent(`<main style="font-family:sans-serif">
      <h1>RESOLUCION N.° ${resolution}</h1><p>Reglamento de prueba QA</p>
      <p>Artículo 1. El presente reglamento regula el uso del ${marker} en las aulas.</p>
      <p>Artículo 2. El estudiante debe presentar el ${marker} firmado al docente antes del examen.</p>
    </main>`);
    const pdf = await pdfPage.pdf({ format: "A4" });
    await pdfPage.close();

    // Staff publishes and activates the resolution from Hugo's source management.
    await openHugoTool(staffPage, "Gestionar resoluciones");
    await staffPage.getByLabel("Título del documento").fill(`Reglamento QA ${marker}`);
    await staffPage.getByLabel("Número de resolución").fill(resolution);
    await staffPage.getByLabel("Enlace oficial del documento").fill(sourceUrl);
    await staffPage.getByLabel("Categoría").selectOption({ label: "Normas académicas" });
    await staffPage.getByLabel("PDF oficial").setInputFiles({ name: `${resolution}.pdf`, mimeType: "application/pdf", buffer: pdf });
    await staffPage.getByRole("button", { name: "Indexar PDF" }).click();
    await expect(staffPage.getByText("Resolución indexada. Revisa la fuente oficial antes de activarla.")).toBeVisible({ timeout: 30_000 });
    const restore = staffPage.getByRole("button", { name: "Activar" });
    if (await restore.count()) await restore.first().click();
    await staffPage.screenshot({ path: info.outputPath("b-009-staff-published.png") });

    // The student receives the article with a citation that points to the official PDF page.
    await studentPage.getByRole("button", { name: "Hugo", exact: true }).click();
    await studentPage.getByRole("textbox", { name: "Pregunta para Hugo" }).fill(`¿Qué dice el artículo 2 de la resolución ${resolution}?`);
    await studentPage.getByRole("button", { name: "Enviar pregunta" }).click();
    const conversation = studentPage.getByRole("log", { name: "Conversación con Hugo" });
    await expect(conversation.getByText(new RegExp(`presentar el ${marker} firmado`))).toBeVisible({ timeout: 30_000 });
    const citation = conversation.getByRole("link", { name: /Art\. 2/ });
    await expect(citation).toBeVisible();
    await expect(citation).toHaveAttribute("href", `${sourceUrl}#page=1`);
    await expectNoHorizontalOverflow(studentPage);
    await studentPage.screenshot({ path: info.outputPath("b-009-student-citation.png") });
  } finally {
    await staffPage.context().close();
    await studentPage.context().close();
  }
});

test("B-010 publishes, claims and returns a lost item between two student accounts", async ({ browser, request }, info) => {
  requireAccounts(student, otherStudent);
  test.setTimeout(120_000);
  const item = `Calculadora QA ${randomUUID().slice(0, 6)}`;
  const proof = "Tiene una etiqueta azul con mis iniciales bajo la tapa de pilas.";
  const pickup = "Recógela en la secretaría de Sistemas el lunes a las 10:00.";
  const finder = await newSignedInPage(browser, request, student);
  const owner = await newSignedInPage(browser, request, otherStudent);
  try {
    // Finder publishes the item with a photo.
    const photoPage = await finder.context().newPage();
    await photoPage.setViewportSize({ width: 64, height: 48 });
    await photoPage.setContent('<body style="margin:0;background:#2563eb"></body>');
    const photo = await photoPage.screenshot({ type: "jpeg" });
    await photoPage.close();
    await openHugoTool(finder, "Objetos perdidos");
    await finder.getByRole("button", { name: "Reportar objeto" }).click();
    await finder.getByLabel("Foto del objeto").setInputFiles({ name: "item.jpg", mimeType: "image/jpeg", buffer: photo });
    await finder.getByLabel("Nombre del objeto").fill(item);
    await finder.getByLabel("Descripción pública").fill("Calculadora científica gris encontrada en un aula.");
    await finder.getByLabel("Facultad o lugar del hallazgo").fill("Pabellón de Sistemas, aula 301");
    await finder.getByLabel("Campus").selectOption({ label: "Ingenierías" });
    await finder.getByRole("button", { name: "Publicar" }).click();
    await expect(finder.getByText("Objeto publicado.")).toBeVisible({ timeout: 20_000 });
    await expect(finder.getByText(item).first()).toBeVisible();

    // Owner finds it in the catalog and sends a private proof of ownership.
    await openHugoTool(owner, "Objetos perdidos");
    const listed = owner.getByRole("article").filter({ has: owner.getByRole("heading", { name: item }) });
    await listed.getByRole("button", { name: "Reclamar" }).click();
    await owner.getByLabel("Prueba de pertenencia").fill(proof);
    await owner.getByRole("button", { name: "Enviar reclamo" }).click();
    await expect(owner.getByText("Reclamo enviado. Puedes seguirlo en Mis reclamos.")).toBeVisible({ timeout: 20_000 });

    // Finder approves the claim with private pickup instructions and marks the item returned.
    await finder.reload();
    await openHugoTool(finder, "Objetos perdidos");
    await finder.getByRole("button", { name: "Mis reclamos" }).click();
    const received = finder.getByRole("article").filter({ has: finder.getByRole("heading", { name: item }) });
    await expect(received.getByText(proof)).toBeVisible();
    await received.getByRole("button", { name: "Aprobar" }).click();
    await received.getByLabel("Indicaciones privadas para la entrega").fill(pickup);
    await received.getByRole("button", { name: "Aprobar" }).click();
    await expect(finder.getByText("Reclamo actualizado.")).toBeVisible();
    await received.getByRole("button", { name: "Marcar como devuelto" }).click();
    await expect(finder.getByText("Objeto marcado como devuelto.")).toBeVisible();
    await finder.screenshot({ path: info.outputPath("b-010-finder-returned.png") });

    // Owner sees the approval, the private instructions and the returned status.
    await owner.reload();
    await openHugoTool(owner, "Objetos perdidos");
    await owner.getByRole("button", { name: "Mis reclamos" }).click();
    const sent = owner.getByRole("article").filter({ has: owner.getByRole("heading", { name: item }) });
    await expect(sent.getByText(/Aprobado/)).toBeVisible();
    await expect(sent.getByText(/Devuelto/)).toBeVisible();
    await expect(sent.getByText(pickup)).toBeVisible();
    await expectNoHorizontalOverflow(owner);
    await owner.screenshot({ path: info.outputPath("b-010-owner-approved.png") });
  } finally {
    await finder.context().close();
    await owner.context().close();
  }
});
