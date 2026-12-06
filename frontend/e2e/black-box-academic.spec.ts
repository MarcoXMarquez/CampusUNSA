import { randomUUID } from "node:crypto";
import { expect, test, type Locator, type Page, type Response } from "@playwright/test";

// Use a dedicated QA student on a disposable backend. The task cases create records.
const identifier = process.env.CAMPUSUNSA_E2E_STUDENT ?? "";
const password = process.env.CAMPUSUNSA_E2E_PASSWORD ?? "";
const scheduledRoom = process.env.CAMPUSUNSA_E2E_SCHEDULE_ROOM ?? "";

test.use({ trace: "off" });

async function openNewTask(page: Page): Promise<Locator> {
  await page.getByRole("button", { name: "Crear nueva tarea" }).click();
  return page.getByRole("dialog", { name: "Nueva tarea" });
}

async function openBoard(page: Page, taskTitle: string): Promise<Locator> {
  const continueButton = page.getByRole("button", { name: "Continuar al tablero" });
  const task = page.getByRole("heading", { name: taskTitle, exact: true });
  await expect(continueButton.or(task)).toBeVisible();
  if (await continueButton.isVisible()) {
    await continueButton.click();
  }
  await expect(task).toBeVisible();
  return task;
}

async function createPersonalTask(page: Page): Promise<string> {
  const taskTitle = `QA personal task ${randomUUID()}`;
  const dialog = await openNewTask(page);
  await dialog.getByPlaceholder("Nombre de la tarea").fill(taskTitle);
  await dialog.getByRole("button", { name: "Agregar", exact: true }).click();
  await expect(dialog).toBeHidden();
  await openBoard(page, taskTitle);
  return taskTitle;
}

function isCompletionResponse(response: Response): boolean {
  return response.request().method() === "PATCH" &&
    new URL(response.url()).pathname.endsWith("/completion");
}

test.beforeEach(async ({ page }) => {
  test.skip(!identifier || !password, "Set CAMPUSUNSA_E2E_STUDENT and CAMPUSUNSA_E2E_PASSWORD for a QA student.");
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Saltar", exact: true }).click();
  await page.getByPlaceholder("usuario o correo@unsa.edu.pe").fill(identifier);
  await page.getByPlaceholder("Ingresa tu contraseña").fill(password);
  await page.getByRole("button", { name: "Iniciar sesión", exact: true }).click();
  await expect(page.getByRole("button", { name: "Crear nueva tarea" })).toBeVisible();
});

test("A-006 requires a nonblank title to add a task", async ({ page }) => {
  const dialog = await openNewTask(page);
  const title = dialog.getByPlaceholder("Nombre de la tarea");
  const add = dialog.getByRole("button", { name: "Agregar", exact: true });

  await expect(add).toBeDisabled();
  await title.fill("   ");
  await expect(add).toBeDisabled();
  await title.fill("QA valid title");
  await expect(add).toBeEnabled();
  await dialog.getByRole("button", { name: "Cancelar", exact: true }).click();
  await expect(dialog).toBeHidden();
});

test("A-007 keeps a newly created personal task visible after an online reload", async ({ page }) => {
  const title = await createPersonalTask(page);

  await page.reload({ waitUntil: "domcontentloaded" });
  await openBoard(page, title);
  await page.getByRole("button").filter({ has: page.getByRole("heading", { name: title, exact: true }) }).click();
  await expect(page.getByRole("dialog", { name: title }).getByText("Tarea personal", { exact: true })).toBeVisible();
});

test("A-008 saves completion and keeps the task pending after undo and reload", async ({ page }) => {
  const title = await createPersonalTask(page);
  const task = page.getByRole("heading", { name: title, exact: true });
  const [completed] = await Promise.all([
    page.waitForResponse(isCompletionResponse),
    page.getByRole("button", { name: `Marcar como completada: ${title}`, exact: true }).click(),
  ]);
  expect(completed.ok(), "The server accepted task completion").toBe(true);
  await expect(task).toBeHidden();

  const [reopened] = await Promise.all([
    page.waitForResponse(isCompletionResponse),
    page.getByRole("button", { name: "Deshacer", exact: true }).click(),
  ]);
  expect(reopened.ok(), "The server accepted undo").toBe(true);
  await expect(task).toBeVisible();

  await page.reload({ waitUntil: "domcontentloaded" });
  await openBoard(page, title);
});

test("A-009 displays the room from the QA student's weekly schedule", async ({ page }) => {
  test.skip(!scheduledRoom, "Set CAMPUSUNSA_E2E_SCHEDULE_ROOM to a room in the QA student's schedule.");
  await page.getByRole("button", { name: "Horario", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Horario", exact: true })).toBeVisible();
  const enrolledCourses = page.getByRole("region", { name: "Mis cursos", exact: true });
  await expect(enrolledCourses.getByText(scheduledRoom).first()).toBeVisible();
});

test("A-010 reloads a saved task offline and blocks new task creation until reconnect", async ({ page, context }) => {
  const title = await createPersonalTask(page);
  await expect.poll(
    () => page.evaluate(() => Boolean(navigator.serviceWorker.controller)),
    { timeout: 12_000, message: "The service worker controls the page before disconnecting" },
  ).toBe(true);
  await page.reload({ waitUntil: "domcontentloaded" });
  await openBoard(page, title);

  await context.setOffline(true);
  try {
    await page.reload({ waitUntil: "domcontentloaded" });
    await openBoard(page, title);
    await expect(page.getByText("Sin conexión · mostrando datos guardados", { exact: true })).toBeVisible();
    const dialog = await openNewTask(page);
    await dialog.getByPlaceholder("Nombre de la tarea").fill("QA offline draft");
    await expect(dialog.getByRole("button", { name: "Agregar", exact: true })).toBeDisabled();
  } finally {
    await context.setOffline(false);
  }

  const dialog = page.getByRole("dialog", { name: "Nueva tarea" });
  await expect(dialog.getByRole("button", { name: "Agregar", exact: true })).toBeEnabled();
  await dialog.getByRole("button", { name: "Cancelar", exact: true }).click();
  await openBoard(page, title);
});
