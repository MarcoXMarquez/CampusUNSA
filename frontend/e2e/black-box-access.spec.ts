import { expect, test, type Page } from "@playwright/test";

const identifier = process.env.CAMPUSUNSA_E2E_STUDENT ?? "";
const password = process.env.CAMPUSUNSA_E2E_PASSWORD ?? "";

const signInHeading = "¡Bienvenido de nuevo!";
const signInButton = "Iniciar sesión";

test.use({ trace: "off" });

async function openSignIn(page: Page): Promise<void> {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Saltar", exact: true }).click();
  await expect(page.getByRole("heading", { name: signInHeading })).toBeVisible();
}

test("A-001 advances through onboarding and remembers completion after reload", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  for (const heading of [
    "CampusUNSA",
    "Centraliza tus cursos y apuntes",
    "Recordatorios y horarios al día",
  ]) {
    await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
    await page.getByRole("button", { name: "SIGUIENTE", exact: true }).click();
  }
  await expect(page.getByRole("heading", { name: "¡Bienvenido a Campus UNSA!" })).toBeVisible();
  await page.getByRole("button", { name: "Ya tengo una cuenta", exact: true }).click();
  await expect(page.getByRole("heading", { name: signInHeading })).toBeVisible();

  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: signInHeading })).toBeVisible();
});

test("A-002 keeps the academic workspace behind sign-in for a new visitor", async ({ page }) => {
  await openSignIn(page);
  await expect(page.getByRole("button", { name: "Horario", exact: true })).toBeHidden();
  await expect(page.getByRole("button", { name: "Crear nueva tarea" })).toBeHidden();
});

test("A-003 prompts for both credentials when the form is empty", async ({ page }) => {
  await openSignIn(page);
  await page.getByRole("button", { name: signInButton, exact: true }).click();

  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    "Completa tu usuario o correo institucional y contraseña.",
  );
  await expect(page.getByRole("heading", { name: signInHeading })).toBeVisible();
});

test("A-004 rejects a noninstitutional email in the sign-in form", async ({ page }) => {
  await openSignIn(page);
  await page.getByPlaceholder("usuario o correo@unsa.edu.pe").fill("student@example.com");
  await page.getByPlaceholder("Ingresa tu contraseña").fill("sample-password");
  await page.getByRole("button", { name: signInButton, exact: true }).click();

  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    "Usa exclusivamente tu correo institucional @unsa.edu.pe.",
  );
  await expect(page.getByRole("button", { name: "Crear nueva tarea" })).toBeHidden();
});

test("A-005 preserves a remembered login and keeps the user signed out after logout", async ({ page }) => {
  test.skip(!identifier || !password, "Set CAMPUSUNSA_E2E_STUDENT and CAMPUSUNSA_E2E_PASSWORD for a QA student.");
  await openSignIn(page);
  await page.getByPlaceholder("usuario o correo@unsa.edu.pe").fill(identifier);
  await page.getByPlaceholder("Ingresa tu contraseña").fill(password);
  const rememberSwitch = page.getByRole("switch", { name: "Recordarme" });
  if ((await rememberSwitch.getAttribute("aria-checked")) !== "true") {
    await rememberSwitch.click();
  }
  await page.getByRole("button", { name: signInButton, exact: true }).click();

  const settings = page.getByRole("button", { name: "Tú", exact: true });
  await expect(settings).toBeVisible();
  await page.reload({ waitUntil: "domcontentloaded" });
  await settings.click();
  await page.getByRole("button", { name: /Cuenta y datos/i }).first().click();
  await page.getByText("Cerrar sesión", { exact: true }).click();
  await page.getByRole("dialog", { name: "¿Cerrar sesión?" }).getByRole("button", { name: "Cerrar sesión" }).click();
  await expect(page.getByRole("heading", { name: signInHeading })).toBeVisible();

  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: signInHeading })).toBeVisible();
  await expect(settings).toBeHidden();
});
