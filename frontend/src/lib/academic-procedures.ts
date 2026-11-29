import catalog from "@/lib/messages/academic-procedures.es-PE.json";

export interface ProcedureLink {
  label: string;
  url: string;
}

interface ProcedureStep {
  id: string;
  title: string;
  description: string;
  links: readonly ProcedureLink[];
}

export interface AcademicProcedure {
  id: string;
  title: string;
  summary: string;
  prerequisites: readonly string[];
  forms: readonly ProcedureLink[];
  sources: readonly ProcedureLink[];
  steps: readonly ProcedureStep[];
}

export const academicProcedures: readonly AcademicProcedure[] = catalog.procedures;
