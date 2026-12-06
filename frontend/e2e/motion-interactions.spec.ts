import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "block" });

async function openAuthenticatedBoard(page: import("@playwright/test").Page) {
  const token =
    "header." +
    Buffer.from(JSON.stringify({ sub: "motion-student" })).toString("base64url") +
    ".signature";

  await page.addInitScript((tok) => {
    localStorage.setItem("campusunsa_token", tok);
    localStorage.setItem("campusunsa_onboarding_seen", "1");
  }, token);

  await page.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/auth/me")) {
      return route.fulfill({
        json: {
          id: "motion-student",
          email: "motion@unsa.edu.pe",
          role: "student",
          is_active: true,
          has_password: true,
        },
      });
    }
    if (
      path.endsWith("/auth/google/classroom/status") ||
      path.endsWith("/dutic/ical/status")
    ) {
      return route.fulfill({ json: { connected: true, sync_status: "CONNECTED" } });
    }
    if (path.endsWith("/courses/enrolled")) {
      return route.fulfill({
        json: [
          {
            id: "c-1",
            classroom_course_id: "1705275",
            course_code: "1705275",
            name: "Computacion Grafica",
            theory_group: "B",
            lab_group: "A",
            mapping_status: "LINKED",
            schedule_blocks: [
              {
                id: "b-1",
                component_type: "TEORIA",
                group_code: "B",
                day_of_week: 1,
                start_time: "08:40",
                end_time: "10:20",
                room: "Aula 204",
                pavilion: "Ingenieria",
              },
              {
                id: "b-2",
                component_type: "LABORATORIO",
                group_code: "A",
                day_of_week: 3,
                start_time: "14:00",
                end_time: "15:40",
                room: "Lab 3",
                pavilion: "Sistemas",
              },
            ],
          },
        ],
      });
    }
    if (path.endsWith("/classroom/assignments")) {
      return route.fulfill({
        json: [
          {
            id: "t-1",
            course_id: "c-1",
            course_code: "1705275",
            classroom_assignment_id: "a-1",
            title: "Entrega Shader",
            due_date: new Date(Date.now() + 86_400_000).toISOString(),
            origin: "classroom",
            component_type: "TEORIA",
            group_code: "B",
            is_completed: false,
          },
        ],
      });
    }
    if (path.endsWith("/health")) {
      return route.fulfill({ json: { status: "healthy" } });
    }
    return route.fulfill({ json: [] });
  });

  await page.goto("/", { waitUntil: "domcontentloaded" });
}

test("validates day strip rapid taps, lupa inert/aria-expanded, and segmented control", async ({
  page,
}) => {
  await openAuthenticatedBoard(page);

  const segGroup = page.getByRole("group", { name: "Filtrar por tipo" });
  await expect(segGroup).toHaveAttribute("style", /--i:\s*0/);
  await page.getByRole("button", { name: "Lab" }).click();
  await expect(segGroup).toHaveAttribute("style", /--i:\s*2/);
  await page.getByRole("button", { name: "Todas" }).click();
  await expect(segGroup).toHaveAttribute("style", /--i:\s*0/);

  const lupaBtn = page.getByRole("button", { name: "Buscar tareas" });
  const lupaRaw = page.locator("button.lupa-lp");
  await expect(lupaBtn).toHaveAttribute("aria-expanded", "false");
  await lupaBtn.click();
  await expect(lupaRaw).toHaveAttribute("aria-expanded", "true");
  await expect(lupaRaw).toHaveJSProperty("inert", true);

  const searchInput = page.getByPlaceholder("Buscar por título o curso...");
  await expect(searchInput).toBeFocused();
  await page.getByRole("button", { name: "Cancelar" }).click();
  await expect(lupaBtn).toHaveAttribute("aria-expanded", "false");
  await expect(lupaRaw).toHaveJSProperty("inert", false);

  await page.getByRole("button", { name: "Horario", exact: true }).click();
  const tablist = page.getByRole("tablist", { name: "Semana" });
  await tablist.getByRole("tab", { name: "Martes" }).click();
  await tablist.getByRole("tab", { name: "Miércoles" }).click();
  await expect(tablist.getByRole("tab", { name: "Miércoles" })).toHaveAttribute(
    "aria-selected",
    "true"
  );
  await expect(tablist).toHaveAttribute("style", /--i:\s*2/);
  await expect(page.getByTestId("weekly-agenda-list")).toContainText("Lab 3");
});

test("reaches final states immediately under prefers-reduced-motion", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openAuthenticatedBoard(page);

  await page.getByRole("button", { name: "Horario", exact: true }).click();
  const tablist = page.getByRole("tablist", { name: "Semana" });
  await tablist.getByRole("tab", { name: "Miércoles" }).click();
  await expect(tablist.getByRole("tab", { name: "Miércoles" })).toHaveAttribute(
    "aria-selected",
    "true"
  );
  await expect(page.getByTestId("weekly-agenda-list")).toContainText("Lab 3");
});
