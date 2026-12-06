import { expect, test, type Page } from "@playwright/test";

function makeFakeJwt(): string {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({ sub: "42", exp: Math.floor(Date.now() / 1000) + 86400 }),
  ).toString("base64url");
  return `${header}.${payload}.signature`;
}

async function seedAuthenticatedSession(page: Page): Promise<void> {
  const token = makeFakeJwt();
  await page.addInitScript((t) => {
    localStorage.setItem("campusunsa_token", t);
    localStorage.setItem("campusunsa_onboarding_seen", "true");
  }, token);

  await page.route("**/api/v1/**", async (route) => {
    const url = route.request().url();
    const json = (data: unknown) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(data),
      });
    if (url.includes("/auth/me")) {
      return json({
        id: "42",
        email: "marco@unsa.edu.pe",
        role: "student",
        full_name: "Marco Marquez",
      });
    }
    if (url.includes("/auth/google/classroom/status") || url.includes("/dutic/ical/status")) {
      return json({ connected: true, sync_status: "CONNECTED" });
    }
    if (url.includes("/health")) {
      return json({ status: "healthy" });
    }
    return json([]);
  });
}

async function openSystemsDirections(page: Page): Promise<void> {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Horario", exact: true }).click();
  await page.getByRole("button", { name: "Mapa universitario" }).click();
  await expect(page.getByRole("heading", { name: "Mapa universitario" })).toBeVisible();

  await page.getByRole("searchbox").fill("Sistemas");
  await page.getByRole("button", { name: /Ingeniería de Sistemas/i }).click();
  await page.getByRole("button", { name: "Cómo llegar" }).click();
  await expect(page.getByRole("dialog", { name: "Navegar hasta el pabellón" })).toBeVisible();
}

test("NAV-001 routes with mocked geolocation, pauses on visibilitychange hidden, and leaks zero coordinates", async ({
  page,
  context,
}) => {
  const leakedRequests: string[] = [];
  page.on("request", (req) => {
    const url = req.url();
    const postData = req.postData() ?? "";
    let isOsmTileHost = false;
    try {
      const { hostname } = new URL(url);
      isOsmTileHost =
        hostname === "tile.openstreetmap.org" ||
        hostname.endsWith(".tile.openstreetmap.org");
    } catch {
      isOsmTileHost = false;
    }
    if (
      isOsmTileHost ||
      url.includes("-16.40485") ||
      url.includes("-71.52562") ||
      postData.includes("-16.40485") ||
      postData.includes("-71.52562")
    ) {
      leakedRequests.push(url);
    }
  });

  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: -16.40485, longitude: -71.52562, accuracy: 8 });
  await seedAuthenticatedSession(page);

  await openSystemsDirections(page);
  await page.getByRole("button", { name: "Iniciar navegación" }).click();

  await expect(page.getByRole("button", { name: "Salir" })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/Camina hacia|Sigue recto|Gira/i).first()).toBeVisible();

  // Trigger foreground visibility hidden -> pauses navigation and shows resume sheet
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", {
      value: "hidden",
      configurable: true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(page.getByRole("dialog", { name: "Reanudar navegación" })).toBeVisible();

  await page.getByRole("button", { name: "Salir" }).click();
  await expect(page.getByRole("heading", { name: "Mapa universitario" })).toBeVisible();
  expect(leakedRequests).toEqual([]);
});

test("NAV-002 handles denied location with gate picker preview and external Google/Apple Maps links", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "geolocation", {
      value: {
        watchPosition: (_cb: unknown, errCb?: (err: { code: number; PERMISSION_DENIED: number }) => void) => {
          errCb?.({ code: 1, PERMISSION_DENIED: 1 });
          return 1;
        },
        clearWatch: () => undefined,
      },
      configurable: true,
    });
  });

  await seedAuthenticatedSession(page);
  await openSystemsDirections(page);

  await page.getByRole("button", { name: "Iniciar navegación" }).click();
  await expect(page.getByRole("dialog", { name: "Elige tu punto de inicio" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Abrir en Google Maps/i })).toBeVisible();
  await expect(page.getByRole("link", { name: /Abrir en Apple Maps/i })).toBeVisible();

  await page.getByRole("button", { name: /Puerta Av\. Independencia/i }).click();
  await expect(page.getByText("Vista previa de ruta")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Salir" })).toBeVisible();
});
