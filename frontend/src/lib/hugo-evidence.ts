import { academicProcedures, type AcademicProcedure, type ProcedureLink } from "@/lib/academic-procedures";
import { hugoMessages as m } from "@/lib/messages/hugo-messages";
import { regulationsMessages as regulations } from "@/lib/messages/regulations-messages";

export interface HugoEvidence {
  heading?: string;
  paragraphs: readonly string[];
  links: readonly ProcedureLink[];
  procedureId?: string;
}

const procedureTerms = {
  "course-withdrawal": /\b(?:retiro|retir\w*|dar\w* de baja)\b.*\b(?:curso|asignatura|materia|matricula)\b/,
  "enrollment-rectification": /\b(?:rectific\w*|correg\w*|correccion|error|omision)\b.*\bmatricula\b|\bmatricula\b.*\b(?:rectific\w*|error|omision)\b/,
  "fee-waiver": /\b(?:exoner\w*|exent\w*|dispensa)\b.*\b(?:pago|pagos|matricula|tasa|tasas)\b/,
  "library-access": /^(?=.*\b(?:bibliotec\w*|(?:base|bases) de datos)\b)(?=.*\b(?:acces\w*|acced\w*|ingres\w*|us[oa]\w*|registro|registr\w*|cat[aá]logo|requisitos?|consulta\w*|virtual)\b)/,
} as const;

const details = [
  ["requirements", /\b(?:requisitos?|que necesito|que (?:me )?piden)\b/],
  ["calendar", /\b(?:plazo|fecha|cronograma|cuando)\b/],
  ["payment", /\b(?:cuanto (?:cuesta|pago|es)|(?:como|donde) pago|codigo|monto|costo|precio)\b/],
  ["forms", /\b(?:formatos?|formularios?|fichas?|donde (?:lo )?(?:presento|entrego)|donde solicito)\b/],
] as const;

const shortFollowUp = /^(?:y )?(?:cuando|hasta cuando|que plazo|en que fecha|cuanto (?:cuesta|pago|es)|(?:como|donde) pago|y? ?el codigo|que requisitos|que necesito|que (?:me )?piden|que (?:formulario|formato|ficha)|donde (?:lo )?(?:presento|entrego))(?: (?:esto|eso|para eso|el tramite|la solicitud))?$/;

const greetingPattern =
  /^(?=.*\b(?:hola|buenos?\s+dias|buenas?\s+tardes|buenas?\s+noches|que\s+tal|saludos|hey)\b)(?:(?:hola|buenos?\s+dias|buenas?\s+tardes|buenas?\s+noches|que\s+tal|saludos|hey|hugo|bot|asistente)\s*)+$/;
const thanksPattern =
  /^(?:muchas\s+)?(?:gracias|ok|vale|entendido|listo|perfecto|genial)(?:\s+(?:hugo|bot|asistente))?$/;

const regulationSource = "https://transparencia.unsa.edu.pe/bitstream/handle/123456789/456/RCU-0127-2020.pdf?sequence=1&isAllowed=y";
const reviewedRules = [
  { keys: [/\b(?:repet\w*|reprob\w*|desaprob\w*|jal\w*|veces puedo llevar)\b/, /\b(?:curso|materia|asignatura|vez|veces)\b/],
    article: "14", page: 4, summary: m.regulationSummaries.repetition },
  { keys: [/\bcreditos\b/, /\b(?:minim\w*|regular)\b/],
    article: "6", page: 4, summary: m.regulationSummaries.minimumCredits },
  { keys: [/\bcreditos\b/, /\b(?:adicional\w*|extra\w*|maxim\w*|tope)\b/],
    article: "13", page: 4, summary: m.regulationSummaries.extraCredits },
  { keys: [/\breserv\w*\b/, /\bmatricula\b/],
    article: "24", page: 5, summary: m.regulationSummaries.reserveEnrollment },
  { keys: [/\bcondicion\b/, /\bestudiante\b/, /\b(?:quien|como|universidad|unsa)\b/],
    article: "4", page: 3, summary: m.regulationSummaries.studentStatus },
  { keys: [/\belectiv\w*\b/, /\bobligatori\w*\b/],
    article: "8", page: 4, summary: m.regulationSummaries.courseTypes },
] as const;

function procedureReply(procedure: AcademicProcedure, question: string): HugoEvidence {
  const requestedStep = details.find(([, pattern]) => pattern.test(question))?.[0];
  const selectedStep = procedure.steps.find(({ id }) => id === requestedStep);
  const steps = selectedStep ? [selectedStep] : procedure.steps;
  const includeRequirements = !selectedStep || selectedStep.id === "requirements";
  const candidateLinks = [
    ...steps.flatMap(({ links }) => links),
    ...(!selectedStep || selectedStep.id === "forms" ? procedure.forms : []),
    ...procedure.sources,
  ];
  return {
    procedureId: procedure.id,
    heading: procedure.title,
    paragraphs: [
      ...(!selectedStep ? [procedure.summary] : []),
      ...(includeRequirements && procedure.prerequisites.length
        ? [m.requirements + " " + procedure.prerequisites.join(" ")] : []),
      ...steps.map(({ description }) => description),
    ],
    links: Array.from(new Map(candidateLinks.map((link) => [link.url, link])).values()),
  };
}

export function findHugoEvidence(question: string, previousProcedure?: string): HugoEvidence | null {
  const normalized = question.toLocaleLowerCase("es-PE").normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").replace(/[¿?¡!.,]/g, " ").replace(/\s+/g, " ").trim();
  if (greetingPattern.test(normalized)) {
    return {
      paragraphs: [
        "Hola. Puedo ayudarte con trámites académicos frecuentes y reglamentos oficiales de la UNSA.",
      ],
      links: [],
    };
  }
  if (thanksPattern.test(normalized)) {
    return {
      paragraphs: [
        "De nada. Si necesitas consultar otro trámite o artículo del reglamento, escríbeme aquí.",
      ],
      links: [],
    };
  }
  const matchedProcedures = Object.entries(procedureTerms).filter(([, pattern]) => pattern.test(normalized));
  const matchedRules = reviewedRules.filter(({ keys }) => keys.every((term) => term.test(normalized)));
  if (matchedProcedures.length + matchedRules.length > 1) return null;

  const [procedureId] = matchedProcedures[0] ?? [];
  const selected = procedureId ?? (shortFollowUp.test(normalized) ? previousProcedure : undefined);
  const procedure = academicProcedures.find(({ id }) => id === selected);
  if (procedure) return procedureReply(procedure, normalized);
  const rule = matchedRules[0];
  if (!rule) return null;

  return {
    paragraphs: [rule.summary],
    links: [{
      label: regulations.citation(rule.article, "0127-2020", rule.page),
      url: regulationSource + "#page=" + rule.page,
    }],
  };
}
