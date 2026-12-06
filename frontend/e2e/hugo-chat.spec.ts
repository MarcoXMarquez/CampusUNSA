import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "block" });

test("answers with official sources in Hugo and keeps the conversation after opening the guide", async ({ page }, info) => {
  if (info.project.name.startsWith("360")) await page.setViewportSize({ width: 390, height: 844 });
  const auditedExcerpt = "El documento oficial establece los requisitos aplicables al grado.";
  const longEvidence = auditedExcerpt + " " + "DocumentoDePrueba".repeat(45);
  await page.route("https://accounts.google.com/**", (route) => route.abort());
  await page.addInitScript(() => {
    localStorage.setItem("campusunsa_token", "header." + btoa(JSON.stringify({ sub: "hugo-student" })) + ".signature");
  });
  await page.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/auth/me")) {
      return route.fulfill({
        json: { id: "hugo-student", email: "student@unsa.edu.pe", role: "student", is_active: true },
      });
    }
    if (path.endsWith("/regulations/query")) {
      const payload = route.request().postDataJSON() as { question?: string } | null;
      if (payload?.question?.includes("jalo un curso")) {
        return route.fulfill({ json: { status: "not_found", offer_ticket: true } });
      }
      return route.fulfill({
        json: { status: "answered", offer_ticket: false, answer: longEvidence, citation: {
          article: "30", title: "Reglamento de prueba", resolution: "0127-2020", page: 9,
          source_url: "https://transparencia.unsa.edu.pe/example.pdf",
        } },
      });
    }
    return route.fulfill({ json: path.endsWith("/status") ? {} : [] });
  });

  await Promise.all([
    page.waitForResponse((response) => new URL(response.url()).pathname.endsWith("/auth/me")),
    page.goto("/"),
  ]);
  await page.getByRole("button", { name: "Hugo", exact: true }).click();
  const conversation = page.getByRole("log", { name: "Conversación con Hugo" });
  await expect(page.getByRole("heading", { name: "¿En qué te ayudo?" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Enviar pregunta" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Secretaría", exact: true })).toHaveCount(0);
  await page.screenshot({ path: info.outputPath("hugo-chat.png") });

  const question = page.getByRole("textbox", { name: "Pregunta para Hugo" });
  await question.fill("¿Qué pasa si jalo un curso tres veces?");
  await question.press("Enter");
  await expect(conversation.getByRole("link", { name: /Art\. 14/ })).toHaveAttribute("href", /#page=4$/);
  await expect(conversation.getByText(/separa temporalmente por un año/)).toBeVisible();
  await page.screenshot({ path: info.outputPath("hugo-regulation-answer.png") });

  await question.fill("¿Cómo retiro un curso?");
  await question.press("Enter");
  await expect(conversation.getByRole("link", { name: /ficha oficial.*Excel/ })).toBeVisible();
  await conversation.getByRole("button", { name: "Ver guía paso a paso" }).click();
  await expect(page.getByRole("heading", { name: "Retiro de curso" })).toBeVisible();
  await page.getByRole("button", { name: "Volver a trámites" }).click();
  await page.getByRole("button", { name: "Volver a Hugo" }).click();
  await expect(conversation.getByText("¿Cómo retiro un curso?", { exact: true })).toBeVisible();

  await question.fill("¿Cuáles son las reglas para obtener el grado?");
  await page.getByRole("button", { name: "Enviar pregunta" }).click();
  await expect(conversation.getByText(auditedExcerpt, { exact: false })).toBeVisible();
  await expect(conversation.getByRole("link", { name: /Art\. 30/ })).toHaveAttribute("href", /example\.pdf#page=9$/);
  await expect(page.getByRole("button", { name: "Secretaría", exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  if (info.project.name.startsWith("360")) {
    await page.setViewportSize({ width: 360, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});
