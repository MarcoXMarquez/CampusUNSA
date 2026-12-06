import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HorarioView } from "./HorarioView";
import type { AcademicAssignment } from "@/components/sheets/TaskDetailSheet";
import type { AcademicCourse } from "@/hooks/useAcademicBoard";

const baseLinkedCourse: AcademicCourse = {
  id: "enr-1",
  classroom_course_id: "1705275",
  name: "Desarrollo de Software para Juegos",
  origin: "classroom",
  course_code: "1705275",
  curriculum_year: 2017,
  theory_group: "A",
  lab_group: "B",
  mapping_status: "LINKED",
  sources: [
    {
      source_id: "src-1",
      origin: "classroom",
      external_course_id: "gc-1",
      raw_name: "Desarrollo de Software para Juegos - A",
      component_type: "TEORIA",
      mapping_status: "LINKED",
    },
  ],
  schedule_blocks: [
    {
      id: "blk-1",
      course_code: "1705275",
      term: "2026B",
      component_type: "TEORIA",
      group_code: "A",
      day_of_week: 1,
      start_time: "08:40",
      end_time: "10:20",
      room: "Aula 204",
      pavilion: "Pabellón Matilde Pérez",
    },
    {
      id: "blk-2",
      course_code: "1705275",
      term: "2026B",
      component_type: "LABORATORIO",
      group_code: "B",
      day_of_week: 3,
      start_time: "15:50",
      end_time: "17:30",
      room: "Lab 4",
    },
  ],
  created_at: "2026-11-01T00:00:00Z",
};

const baseAssignments: AcademicAssignment[] = [
  {
    id: "a-1",
    course_id: "enr-1",
    course_code: "1705275",
    classroom_assignment_id: "gc-a1",
    title: "Prototype",
    state: "PUBLISHED",
    is_completed: true,
    origin: "classroom",
    created_at: "2026-11-01T00:00:00Z",
  },
];

describe("HorarioView component (Redesigned layout)", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("renders mandatory loading skeletons, empty guidance, offline, expired, and error states without study tools", () => {
    const onRefresh = vi.fn();
    const onReconnectMoodle = vi.fn();

    const { rerender } = render(
      <HorarioView
        courses={[]}
        assignments={[]}
        loading={true}
        syncing={false}
        isOnline={true}
        moodleSessionExpired={false}
        syncError={null}
        onRefresh={onRefresh}
        onReconnectMoodle={onReconnectMoodle}
        onOpenNewTask={vi.fn()}
      />
    );
    expect(screen.getByRole("status", { name: "Cargando horario" })).toBeDefined();
    expect(screen.queryByText("Temporizador Pomodoro")).toBeNull();
    expect(screen.queryByText("Suscribir mi horario")).toBeNull();
    expect(screen.getByRole("button", { name: "Mapa universitario" })).toBeDefined();

    rerender(
      <HorarioView
        courses={[]}
        assignments={[]}
        loading={false}
        syncing={false}
        isOnline={true}
        moodleSessionExpired={false}
        syncError={null}
        onRefresh={onRefresh}
        onReconnectMoodle={onReconnectMoodle}
        onOpenNewTask={vi.fn()}
      />
    );
    expect(screen.getByText("Aún no tienes cursos vinculados.")).toBeDefined();

    const longCourse: AcademicCourse = {
      ...baseLinkedCourse,
      name: "Arquitectura de Sistemas Distribuidos Avanzados y Computación en la Nube de Alta Disponibilidad",
    };
    rerender(
      <HorarioView
        courses={[longCourse]}
        assignments={baseAssignments}
        loading={false}
        syncing={false}
        isOnline={false}
        moodleSessionExpired={true}
        syncError="Error al actualizar"
        onRefresh={onRefresh}
        onReconnectMoodle={onReconnectMoodle}
        onOpenNewTask={vi.fn()}
      />
    );

    expect(screen.getByText("Sin conexión · mostrando datos guardados")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: /Sesión de Moodle vencida/i }));
    expect(onReconnectMoodle).toHaveBeenCalledTimes(1);

    expect(screen.getByRole("alert")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(onRefresh).toHaveBeenCalledTimes(1);

    const titles = screen.getAllByText(longCourse.name);
    expect(titles.some((el) => el.className.includes("line-clamp-2"))).toBe(true);
  });

  it("renders crimson next-class hero card with chips, Ver aula modal, and live countdown", () => {
    const mondayMorning = new Date("2026-11-16T08:15:00-05:00");
    const { rerender } = render(
      <HorarioView
        courses={[baseLinkedCourse]}
        assignments={baseAssignments}
        loading={false}
        syncing={false}
        isOnline={true}
        moodleSessionExpired={false}
        syncError={null}
        currentTime={mondayMorning}
        onRefresh={vi.fn()}
        onReconnectMoodle={vi.fn()}
        onOpenNewTask={vi.fn()}
      />
    );

    expect(screen.getByText(/Siguiente clase · en 25 min/)).toBeDefined();
    expect(screen.getAllByText("08:40").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/10:20/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Aula 204")).toBeDefined();
    expect(screen.getByText("Pabellón Matilde Pérez")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Ver aula" }));
    expect(screen.getByRole("dialog")).toBeDefined();
    expect(screen.getByText("Pendiente de implementación.")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
    expect(screen.queryByText("Pendiente de implementación.")).toBeNull();

    const mondayDuringClass = new Date("2026-11-16T09:55:00-05:00");
    rerender(
      <HorarioView
        courses={[baseLinkedCourse]}
        assignments={baseAssignments}
        loading={false}
        syncing={false}
        isOnline={true}
        moodleSessionExpired={false}
        syncError={null}
        currentTime={mondayDuringClass}
        onRefresh={vi.fn()}
        onReconnectMoodle={vi.fn()}
        onOpenNewTask={vi.fn()}
      />
    );
    expect(screen.getByText(/En curso · termina en 25 min/)).toBeDefined();

    const thursdayNight = new Date("2026-11-19T20:00:00-05:00");
    rerender(
      <HorarioView
        courses={[baseLinkedCourse]}
        assignments={baseAssignments}
        loading={false}
        syncing={false}
        isOnline={true}
        moodleSessionExpired={false}
        syncError={null}
        currentTime={thursdayNight}
        onRefresh={vi.fn()}
        onReconnectMoodle={vi.fn()}
        onOpenNewTask={vi.fn()}
      />
    );
    expect(screen.getByText(/Siguiente clase · Lun 08:40/)).toBeDefined();
  });

  it("renders Semana Mon-Fri by default, shows Sat/Sun only when scheduled, marks current day, and keeps daily rows read-only", () => {
    const wednesdayMorning = new Date("2026-11-18T09:00:00-05:00");
    const { rerender } = render(
      <HorarioView
        courses={[baseLinkedCourse]}
        assignments={baseAssignments}
        loading={false}
        syncing={false}
        isOnline={true}
        moodleSessionExpired={false}
        syncError={null}
        currentTime={wednesdayMorning}
        onRefresh={vi.fn()}
        onReconnectMoodle={vi.fn()}
        onOpenNewTask={vi.fn()}
      />
    );

    const tablist = screen.getByRole("tablist", { name: "Semana" });
    const tabs = within(tablist).getAllByRole("tab");
    expect(tabs).toHaveLength(5);
    expect(within(tablist).queryByRole("tab", { name: "Sábado" })).toBeNull();
    expect(within(tablist).queryByRole("tab", { name: "Domingo" })).toBeNull();

    // Current day (Wednesday) is selected by default
    const wedTab = within(tablist).getByRole("tab", { name: "Miércoles" });
    expect(wedTab.getAttribute("aria-selected")).toBe("true");
    expect(screen.getByText("Miércoles")).toBeDefined();
    expect(screen.getByText(/Laboratorio · Grupo B · Lab 4/)).toBeDefined();

    // Daily agenda rows are informational only (not buttons and clicking does not open editor)
    const agendaRegion = screen.getByTestId("weekly-agenda-list");
    expect(within(agendaRegion).queryAllByRole("button")).toHaveLength(0);
    fireEvent.click(within(agendaRegion).getByText("Desarrollo de Software para Juegos"));
    expect(screen.queryByRole("dialog")).toBeNull();

    // Switching to Tuesday shows empty day notice
    fireEvent.click(within(tablist).getByRole("tab", { name: "Martes" }));
    expect(screen.getByText("Martes")).toBeDefined();
    expect(screen.getByText("Sin clases este día.")).toBeDefined();

    // Adding a Saturday session reveals Sábado tab while Domingo remains hidden
    const courseWithSaturday: AcademicCourse = {
      ...baseLinkedCourse,
      schedule_blocks: [
        ...(baseLinkedCourse.schedule_blocks ?? []),
        {
          id: "blk-sat",
          course_code: "1705275",
          term: "2026B",
          component_type: "LABORATORIO",
          group_code: "B",
          day_of_week: 6,
          start_time: "09:00",
          end_time: "11:00",
          room: "Lab 2",
        },
      ],
    };

    rerender(
      <HorarioView
        courses={[courseWithSaturday]}
        assignments={baseAssignments}
        loading={false}
        syncing={false}
        isOnline={true}
        moodleSessionExpired={false}
        syncError={null}
        currentTime={wednesdayMorning}
        onRefresh={vi.fn()}
        onReconnectMoodle={vi.fn()}
        onOpenNewTask={vi.fn()}
      />
    );

    const updatedTablist = screen.getByRole("tablist", { name: "Semana" });
    expect(within(updatedTablist).getAllByRole("tab")).toHaveLength(6);
    expect(within(updatedTablist).getByRole("tab", { name: "Sábado" })).toBeDefined();
    expect(within(updatedTablist).queryByRole("tab", { name: "Domingo" })).toBeNull();
  });

  it("renders Mis cursos count, day badges, Editar horario footer, dashed empty card, and Tarea quick action", () => {
    const onOpenNewTask = vi.fn();
    const emptyScheduleCourse: AcademicCourse = {
      ...baseLinkedCourse,
      id: "enr-2",
      course_code: "1704257",
      name: "NEGOCIOS ELECTRONICOS",
      schedule_blocks: [],
    };

    render(
      <HorarioView
        courses={[baseLinkedCourse, emptyScheduleCourse]}
        assignments={baseAssignments}
        loading={false}
        syncing={false}
        isOnline={true}
        moodleSessionExpired={false}
        syncError={null}
        currentTime={new Date("2026-11-16T08:15:00-05:00")}
        onRefresh={vi.fn()}
        onReconnectMoodle={vi.fn()}
        onOpenNewTask={onOpenNewTask}
      />
    );

    expect(screen.getByText("2 cursos")).toBeDefined();
    expect(screen.getByText("Negocios Electronicos")).toBeDefined();
    expect(screen.queryByText("NEGOCIOS ELECTRONICOS")).toBeNull();

    expect(screen.getAllByText("Teoría · Grupo A").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("08:40–10:20 · Aula 204 · Pabellón Matilde Pérez")).toBeDefined();
    expect(screen.getByText("LUN")).toBeDefined();
    expect(screen.getByText("Laboratorio · Grupo B")).toBeDefined();
    expect(screen.getByText("15:50–17:30 · Lab 4")).toBeDefined();
    expect(screen.getByText("MIÉ")).toBeDefined();
    expect(screen.getByText("Editar horario")).toBeDefined();
    expect(screen.getByText("Sin sesiones registradas · Agregar horario")).toBeDefined();

    fireEvent.click(
      screen.getByRole("button", {
        name: "Nueva tarea en Desarrollo de Software para Juegos",
      })
    );
    expect(onOpenNewTask).toHaveBeenCalledWith(baseLinkedCourse);
  });

  it("opens schedule editor when tapping course card directly and saves updated groups and pavilion", async () => {
    const onSaveSchedule = vi.fn().mockResolvedValue(undefined);
    const onLoadGroupSchedule = vi.fn().mockResolvedValue([]);

    render(
      <HorarioView
        courses={[baseLinkedCourse]}
        assignments={baseAssignments}
        loading={false}
        syncing={false}
        isOnline={true}
        moodleSessionExpired={false}
        syncError={null}
        currentTime={new Date("2026-11-16T08:15:00-05:00")}
        onRefresh={vi.fn()}
        onReconnectMoodle={vi.fn()}
        onOpenNewTask={vi.fn()}
        onSaveSchedule={onSaveSchedule}
        onLoadGroupSchedule={onLoadGroupSchedule}
      />
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: "Editar horario de Desarrollo de Software para Juegos",
      })
    );
    expect(screen.getByRole("dialog", { name: /Editar horario/i })).toBeDefined();

    const theorySelect = screen.getByLabelText("Grupo de Teoría");
    fireEvent.change(theorySelect, { target: { value: "C" } });

    await waitFor(() => {
      expect(onLoadGroupSchedule).toHaveBeenCalledWith("1705275", "C", "B");
    });

    const pavilionInputs = screen.getAllByLabelText("Pabellón (opcional)");
    fireEvent.change(pavilionInputs[0], { target: { value: "Pabellón Alan Turing" } });

    fireEvent.click(screen.getByRole("button", { name: "Guardar horario" }));

    await waitFor(() => {
      expect(onSaveSchedule).toHaveBeenCalledTimes(1);
    });
    const [savedCode, savedPayload] = onSaveSchedule.mock.calls[0];
    expect(savedCode).toBe("1705275");
    expect(savedPayload.theory_group).toBe("C");
    expect(savedPayload.lab_group).toBe("B");
    expect(savedPayload.blocks[0].pavilion).toBe("Pabellón Alan Turing");
  });

  it("triggers onRefresh via pull-to-refresh touch gesture at top of scroll", () => {
    const onRefresh = vi.fn();
    render(
      <HorarioView
        courses={[baseLinkedCourse]}
        assignments={baseAssignments}
        loading={false}
        syncing={false}
        isOnline={true}
        moodleSessionExpired={false}
        syncError={null}
        currentTime={new Date("2026-11-16T08:15:00-05:00")}
        onRefresh={onRefresh}
        onReconnectMoodle={vi.fn()}
        onOpenNewTask={vi.fn()}
      />
    );

    const container = screen.getByTestId("horario-board");
    fireEvent.touchStart(container, { touches: [{ clientY: 100 }] });
    fireEvent.touchMove(container, { touches: [{ clientY: 260 }] });
    expect(screen.getByText("Suelta para actualizar")).toBeDefined();

    fireEvent.touchEnd(container);
    expect(onRefresh).toHaveBeenCalledOnce();
  });

  it("renders grouped Pendientes de vincular with expandable list and links external source to official course", async () => {
    const makePending = (idx: number, name: string, origin: "moodle" | "classroom"): AcademicCourse => ({
      id: `src-pending-${idx}`,
      classroom_course_id: `ext-${idx}`,
      name,
      origin,
      course_code: null,
      mapping_status: "PENDING_LINK",
      sources: [
        {
          source_id: `src-pending-${idx}`,
          origin,
          external_course_id: `ext-${idx}`,
          raw_name: name,
          component_type: "TEORIA",
          mapping_status: "PENDING_LINK",
        },
      ],
      schedule_blocks: [],
      created_at: "2026-11-01T00:00:00Z",
    });

    const pendingCourses = [
      makePending(1, "Curso 26B_20-CG-Teoria", "moodle"),
      makePending(2, "2026 Lab Redes B", "classroom"),
      makePending(3, "DSJ - Lab", "classroom"),
      makePending(4, "Lab GPS C", "classroom"),
      makePending(5, "TI2026A-LAB(A)", "classroom"),
    ];

    const onLinkPendingSource = vi.fn().mockResolvedValue(undefined);

    render(
      <HorarioView
        courses={[baseLinkedCourse, ...pendingCourses]}
        assignments={baseAssignments}
        catalogCourses={[
          {
            code: "1703239",
            curriculum_year: 2017,
            official_name: "Computación Gráfica",
            normalized_name: "COMPUTACION GRAFICA",
            category: "E",
            study_year: 3,
            semester: 2,
            department: "INGENIERIA DE SIST",
            credits: 4,
            prerequisites: [],
            min_credits_required: 0,
            theory_hours: 2,
            practice_hours: 2,
            lab_hours: 2,
          },
        ]}
        loading={false}
        syncing={false}
        isOnline={true}
        moodleSessionExpired={false}
        syncError={null}
        onRefresh={vi.fn()}
        onReconnectMoodle={vi.fn()}
        onOpenNewTask={vi.fn()}
        onLinkPendingSource={onLinkPendingSource}
      />
    );

    expect(screen.getByText("Pendientes de vincular")).toBeDefined();
    expect(screen.getByText("5")).toBeDefined();
    expect(screen.getByText("Curso 26B_20-CG-Teoria")).toBeDefined();
    expect(screen.queryByText("Lab GPS C")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Ver 2 más" }));
    expect(screen.getByText("Lab GPS C")).toBeDefined();
    expect(screen.getByText("TI2026A-LAB(A)")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Ver menos" }));
    expect(screen.queryByText("Lab GPS C")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Vincular Curso 26B_20-CG-Teoria" }));
    expect(screen.getByRole("dialog", { name: "Vincular curso al catálogo" })).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: /1703239/i }));
    fireEvent.click(screen.getByRole("button", { name: "Confirmar vinculación" }));

    await waitFor(() => {
      expect(onLinkPendingSource).toHaveBeenCalledWith("src-pending-1", {
        course_code: "1703239",
        component_type: "TEORIA",
        group_code: "A",
      });
    });
  });

  it("supports ArrowLeft/ArrowRight keyboard navigation on the day strip and undoable session deletion in Editar horario", async () => {
    render(
      <HorarioView
        courses={[baseLinkedCourse]}
        assignments={baseAssignments}
        loading={false}
        syncing={false}
        isOnline={true}
        moodleSessionExpired={false}
        syncError={null}
        currentTime={new Date("2026-11-16T08:15:00-05:00")}
        onRefresh={vi.fn()}
        onReconnectMoodle={vi.fn()}
        onOpenNewTask={vi.fn()}
      />
    );

    const tablist = screen.getByRole("tablist", { name: "Semana" });
    const mondayTab = within(tablist).getByRole("tab", { name: "Lunes" });
    expect(tablist.style.getPropertyValue("--i")).toBe("0");

    fireEvent.keyDown(mondayTab, { key: "ArrowRight" });
    expect(tablist.style.getPropertyValue("--i")).toBe("1");
    expect(within(tablist).getByRole("tab", { name: "Martes" }).getAttribute("aria-selected")).toBe("true");

    fireEvent.click(
      screen.getByRole("button", {
        name: "Editar horario de Desarrollo de Software para Juegos",
      })
    );

    const dialog = screen.getByRole("dialog", { name: /Editar horario/i });
    const dayGroup = within(dialog).getAllByRole("group", { name: "Día" })[0];
    expect(within(dayGroup).getAllByRole("button")).toHaveLength(5);
    expect(within(dayGroup).queryByRole("button", { name: "Sábado" })).toBeNull();
    expect(within(dayGroup).queryByRole("button", { name: "Domingo" })).toBeNull();

    const saveBtn = within(dialog).getByRole("button", { name: "Guardar horario" }) as HTMLButtonElement;
    expect(saveBtn.disabled).toBe(true);

    const deleteButtons = within(dialog).getAllByRole("button", { name: "Eliminar sesión" });
    fireEvent.click(deleteButtons[0]);
    expect(within(dialog).getByText("Sesión eliminada")).toBeDefined();
    expect(within(dialog).getByText("1 sesión")).toBeDefined();

    fireEvent.click(within(dialog).getByRole("button", { name: "Deshacer" }));
    expect(within(dialog).getByText("2 sesiones")).toBeDefined();

    const timeInputs = dialog.querySelectorAll('input[type="time"]');
    expect(timeInputs.length).toBeGreaterThanOrEqual(2);
    expect(timeInputs[0].className).toContain("ios-time-input");

    await waitFor(() => {
      expect(dialog.parentElement?.className).toContain("schedule-open");
    });

    const handle = dialog.querySelector('[data-sheet-handle="true"]') as HTMLElement;
    expect(handle).toBeTruthy();
    fireEvent.touchStart(handle, { touches: [{ clientX: 120, clientY: 80 }] });
    fireEvent.touchMove(handle, { touches: [{ clientX: 120, clientY: 220 }] });
    fireEvent.touchEnd(handle);
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: /Editar horario/i })).toBeNull();
    });
  });
});
