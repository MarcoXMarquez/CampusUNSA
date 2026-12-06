import { describe, expect, it } from "vitest";
import { findHugoEvidence } from "./hugo-evidence";

describe("Hugo's reviewed evidence", () => {
  it("answers course withdrawal using the guide and its official form", () => {
    const reply = findHugoEvidence("¿Cómo retiro una asignatura?");
    expect(reply?.procedureId).toBe("course-withdrawal");
    expect(reply?.paragraphs.join(" ")).toContain("Constancia de matrícula anterior");
    expect(reply?.links.some(({ url }) => url.endsWith(".xlsx"))).toBe(true);
  });

  it("handles a short follow-up within the last procedure only", () => {
    expect(findHugoEvidence("¿Y cuánto cuesta?", "course-withdrawal")?.paragraphs.join(" ")).toContain("S/ 10,00");
    expect(findHugoEvidence("¿Y cuánto cuesta un boleto para Lima?", "course-withdrawal")).toBeNull();
    expect(findHugoEvidence("¿Y cuándo?", "course-withdrawal")?.paragraphs.join(" ")).toContain("2026-B");
  });

  it.each([
    ["¿Dónde rectifico mi matrícula?", "enrollment-rectification"],
    ["¿Cómo solicito la exoneración de pagos?", "fee-waiver"],
    ["¿Cómo accedo a la biblioteca virtual?", "library-access"],
  ])("uses the documented procedure for %s", (question, id) => {
    expect(findHugoEvidence(question)?.procedureId).toBe(id);
  });

  it("cites the exact article and PDF page for a colloquial regulation question", () => {
    const reply = findHugoEvidence("¿Qué pasa si jalo el mismo curso tres veces?");
    expect(reply?.paragraphs.join(" ")).toContain("un año");
    expect(reply?.links[0]).toMatchObject({
      label: expect.stringContaining("Art. 14"),
      url: expect.stringContaining("#page=4"),
    });
  });

  it("distinguishes a required minimum from extra credits and reservation", () => {
    expect(findHugoEvidence("¿Cuántos créditos mínimos debo llevar?")?.links[0].label).toContain("Art. 6");
    expect(findHugoEvidence("¿Cuántos créditos adicionales puedo llevar?")?.links[0].label).toContain("Art. 13");
    expect(findHugoEvidence("¿Dónde se solicita la reserva de matrícula?")?.links[0].label).toContain("Art. 24");
  });

  it("abstains on unsupported topics and compound questions", () => {
    expect(findHugoEvidence("¿Cuál es la contraseña de mi cuenta institucional?")).toBeNull();
    expect(findHugoEvidence("¿Cuánto cuesta un boleto de fútbol?")).toBeNull();
    expect(findHugoEvidence("¿Cómo retiro un curso y qué pasa si lo jalo tres veces?")).toBeNull();
  });

  it("answers greetings and thanks deterministically with zero links", () => {
    const greeting = findHugoEvidence("Hola Hugo");
    expect(greeting?.paragraphs[0]).toContain("reglamentos oficiales");
    expect(greeting?.links).toEqual([]);

    const thanks = findHugoEvidence("Muchas gracias");
    expect(thanks?.paragraphs[0]).toContain("De nada");
    expect(thanks?.links).toEqual([]);
  });
});
