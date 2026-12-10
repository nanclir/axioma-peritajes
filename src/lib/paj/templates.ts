import { Criterion, ExpertRecord, PairwiseJudgment, StudyRecord } from "./types";
import { evaluateIndividualAhp, pairKey, parseFractionInput } from "./math";

/**
 * Los 7 criterios oficiales de la Guía Metodológica para la Identificación
 * de Zonas Potenciales de Recarga de Acuíferos (MinAmbiente – IDEAM – SGC).
 */
export const ACUIFEROS_7_CRITERIA: Criterion[] = [
  {
    id: "X1",
    symbol: "X1",
    name: "Litología",
    unitOrScale: "Calificación 1 a 5 (discreta)",
    direction: "higher_better",
    component: "Geología",
    subcomponent: "Litología",
    shortDescription:
      "Tipo de roca o sedimento y características texturales (porosidad primaria, tamaño de grano, matriz, cementación y karstificación).",
    pedagogicalDetail:
      "Evalúa la capacidad intrínseca de las unidades geológicas (depósitos no litificados o rocas sedimentarias, ígneas y metamórficas) para permitir el paso y almacenamiento de agua hacia el subsuelo. Depósitos gruesos bien seleccionados o rocas kársticas reciben mayores calificaciones (4–5), mientras que rocas cristalinas masivas no fracturadas o lodos/arcillas reciben calificaciones bajas (1–2).",
  },
  {
    id: "X2",
    symbol: "X2",
    name: "Densidad de lineamientos",
    unitOrScale: "km/km² (continua)",
    direction: "higher_better",
    component: "Geología",
    subcomponent: "Incidencia geoestructural",
    shortDescription:
      "Longitud total de rasgos lineales morfotectónicos por unidad de área, ponderados según su orientación respecto al campo de esfuerzos.",
    pedagogicalDetail:
      "Expresa la intensidad de la deformación frágil en superficie como indicador de fracturamiento y porosidad secundaria. Mayor densidad de lineamientos —especialmente aquellos paralelos al esfuerzo horizontal máximo (carácter tensional) y en zonas de daño de fallas transcurrentes o normales— indica mayor potencial de infiltración.",
  },
  {
    id: "X3",
    symbol: "X3",
    name: "Conectividad de lineamientos",
    unitOrScale: "Índice de nodos conectados X e Y (continua)",
    direction: "higher_better",
    component: "Geología",
    subcomponent: "Incidencia geoestructural",
    shortDescription:
      "Frecuencia espacial de intersecciones topológicas (nodos tipo X y tipo Y) en la red de fracturas y lineamientos.",
    pedagogicalDetail:
      "Cuantifica qué tan interconectada está la red de fracturas para transmitir efectivamente el agua subterránea. Las zonas con alta densidad de nodos cruzados (X) o terminaciones sobre otra fractura (Y) presentan mucho mayor potencial de recarga que los sectores dominados por terminaciones aisladas (nodos tipo I).",
  },
  {
    id: "X4",
    symbol: "X4",
    name: "Cobertura y uso de la tierra",
    unitOrScale: "Calificación 1 a 5 (discreta, Corine Land Cover)",
    direction: "higher_better",
    component: "Suelo",
    subcomponent: "Cobertura de la tierra",
    shortDescription:
      "Capa biofísica superficial (vegetación natural, cultivos, pastos, cuerpos de agua o superficies impermeables urbanas).",
    pedagogicalDetail:
      "Controla la intercepción inicial de la lluvia, la protección frente a erosión y la porosidad superficial gracias a las raíces y materia orgánica. Bosques naturales, humedales y zonas arenosas reciben calificaciones muy altas (5), mientras que tejidos urbanos continuos, zonas industriales o afloramientos rocosos masivos reciben calificación muy baja (1).",
  },
  {
    id: "X5",
    symbol: "X5",
    name: "Infiltración del suelo",
    unitOrScale: "Indicador IS = 0.40·GT + 0.60·DN (1 a 5)",
    direction: "higher_better",
    component: "Suelo",
    subcomponent: "Suelos",
    shortDescription:
      "Capacidad de la matriz del suelo (zona no saturada) para permitir el ingreso vertical del agua, combinando Grupo Textural (40%) y Drenaje Natural (60%).",
    pedagogicalDetail:
      "Integra dos propiedades edáficas clave del Mapa Geopedológico (IGAC): el Grupo Textural (arenas/gruesas = 5 vs. arcillas/finas = 2) y el Drenaje Natural interno y externo (excesivo = 5, bueno = 4, imperfecto = 3, pobre = 2). Valores más altos reflejan suelos que facilitan el descenso del agua hacia la recarga en tránsito.",
  },
  {
    id: "X6",
    symbol: "X6",
    name: "Densidad de drenaje",
    unitOrScale: "km/km² (continua — relación INVERSA)",
    direction: "lower_better",
    component: "Suelo",
    subcomponent: "Relieve",
    shortDescription:
      "Longitud total de cauces superficiales por unidad de área. Es un indicador INVERSAMENTE proporcional a la permeabilidad e infiltración.",
    pedagogicalDetail:
      "ATENCIÓN — Criterio de sentido inverso: una ALTA densidad de drenaje indica predominio de escorrentía superficial sobre sustratos poco permeables (baja infiltración). Por el contrario, una BAJA densidad de drenaje sugiere sustratos permeables o fracturados donde el agua se infiltra fácilmente. Al comparar por pares, evalúe qué tan determinante es esta variable para diferenciar zonas de recarga en el área de estudio.",
  },
  {
    id: "X7",
    symbol: "X7",
    name: "Índice Topográfico de Humedad (ITH)",
    unitOrScale: "Adimensional: ln(α / tan β) (continua)",
    direction: "higher_better",
    component: "Suelo",
    subcomponent: "Relieve",
    shortDescription:
      "Tendencia topográfica de cada píxel a acumular humedad y flujo superficial según su área aferente (α) y pendiente (β).",
    pedagogicalDetail:
      "Relaciona el área de contribución aguas arriba con la pendiente local obtenida de un Modelo Digital de Elevación (DEM). Superficies planas o cóncavas con pendientes bajas presentan valores altos de ITH, favoreciendo mayor tiempo de contacto del agua con el suelo y mayor susceptibilidad a la infiltración.",
  },
];

export const ACUIFEROS_DEFAULT_PROBLEM =
  "Identificar y ponderar la importancia relativa de los siete (7) criterios biofísicos que controlan la susceptibilidad a la infiltración y la delimitación de Zonas Potenciales de Recarga de Acuíferos (ZPRA), conforme a la Guía Metodológica del Ministerio de Ambiente y Desarrollo Sostenible, IDEAM y Servicio Geológico Colombiano (SGC).";

export const ACUIFEROS_DEFAULT_METHODOLOGY =
  "Aplicación del método subjetivo Proceso Analítico Jerárquico (PAJ/AHP) desarrollado por T.L. Saaty (1987). Cada experto compara los criterios por pares utilizando la escala fundamental de 1 a 9 y sus fracciones recíprocas (1/9 a 1/2). Los pesos individuales se obtienen por el método exacto del vector propio principal verificando una Razón de Consistencia CR ≤ 0.10 (10%). Finalmente, las matrices individuales aprobadas se integran mediante Agregación de Juicios Individuales (AIJ) por media geométrica, obteniendo los pesos subjetivos definitivos w(PAJ) listos para integrarse con el método objetivo CRITIC (50%/50%) en álgebra de mapas SIG.";

/**
 * Datos exactos del caso demostrativo de 5 expertos de la presentación
 * "Multicriterio en la definición de ZPRA" para validación y demostración.
 */
const DEMO_EXPERT_SPECS = [
  {
    code: "E1",
    name: "Experto 1 — Hidrogeología",
    specialty: "Hidrogeología",
    expectedFocus: "Litología y mecanismos de recarga",
    profile: {
      profession: "Geólogo / Ingeniero Geólogo",
      postgraduate: "Maestría en Hidrogeología",
      yearsExperience: 14,
      organization: "Panel Especializado de Demostración",
      bioSummary: "Especialista en caracterización hidrogeológica regional, modelos conceptuales y recarga de acuíferos.",
    },
    pairs: {
      "X1__X2": "2", "X1__X3": "2", "X1__X4": "5", "X1__X5": "1", "X1__X6": "3", "X1__X7": "5",
      "X2__X3": "1", "X2__X4": "3", "X2__X5": "1", "X2__X6": "2", "X2__X7": "3",
      "X3__X4": "3", "X3__X5": "1", "X3__X6": "2", "X3__X7": "3",
      "X4__X5": "1/4", "X4__X6": "1/2", "X4__X7": "1",
      "X5__X6": "2", "X5__X7": "4",
      "X6__X7": "2",
    },
  },
  {
    code: "E2",
    name: "Experto 2 — Geología Estructural",
    specialty: "Geología estructural",
    expectedFocus: "Lineamientos y conectividad de fracturas",
    profile: {
      profession: "Geólogo",
      postgraduate: "Doctorado en Geología Estructural y Tectónica",
      yearsExperience: 16,
      organization: "Panel Especializado de Demostración",
      bioSummary: "Experto en análisis de redes de fractura, conectividad topológica y zonas de daño en medios cristalinos.",
    },
    pairs: {
      "X1__X2": "1", "X1__X3": "1", "X1__X4": "4", "X1__X5": "1", "X1__X6": "2", "X1__X7": "4",
      "X2__X3": "1", "X2__X4": "5", "X2__X5": "2", "X2__X6": "3", "X2__X7": "5",
      "X3__X4": "5", "X3__X5": "2", "X3__X6": "3", "X3__X7": "5",
      "X4__X5": "1/3", "X4__X6": "1/2", "X4__X7": "1",
      "X5__X6": "2", "X5__X7": "3",
      "X6__X7": "2",
    },
  },
  {
    code: "E3",
    name: "Experto 3 — Hidrología",
    specialty: "Hidrología",
    expectedFocus: "Infiltración y drenaje",
    profile: {
      profession: "Ingeniero Civil",
      postgraduate: "Doctorado en Recursos Hidráulicos",
      yearsExperience: 20,
      organization: "Panel Especializado de Demostración",
      bioSummary: "Investigador en balance hídrico, procesos lluvia-escorrentía, densidad de drenaje e infiltración.",
    },
    pairs: {
      "X1__X2": "2", "X1__X3": "2", "X1__X4": "2", "X1__X5": "1/2", "X1__X6": "1", "X1__X7": "2",
      "X2__X3": "1", "X2__X4": "1", "X2__X5": "1/3", "X2__X6": "1/2", "X2__X7": "1",
      "X3__X4": "1", "X3__X5": "1/3", "X3__X6": "1/2", "X3__X7": "1",
      "X4__X5": "1/3", "X4__X6": "1/2", "X4__X7": "1",
      "X5__X6": "2", "X5__X7": "3",
      "X6__X7": "2",
    },
  },
  {
    code: "E4",
    name: "Experto 4 — Edafología y Suelos",
    specialty: "Edafología y ciencias del suelo",
    expectedFocus: "Infiltración y cobertura de la tierra",
    profile: {
      profession: "Ingeniero Agrónomo / Edafólogo",
      postgraduate: "Maestría en Geomorfología y Suelos",
      yearsExperience: 12,
      organization: "Panel Especializado de Demostración",
      bioSummary: "Especialista en física de suelos, grupos texturales IGAC, drenaje natural y coberturas vegetales.",
    },
    pairs: {
      "X1__X2": "3", "X1__X3": "2", "X1__X4": "1", "X1__X5": "1/2", "X1__X6": "2", "X1__X7": "3",
      "X2__X3": "1/2", "X2__X4": "1/4", "X2__X5": "1/5", "X2__X6": "1/2", "X2__X7": "1",
      "X3__X4": "1/2", "X3__X5": "1/3", "X3__X6": "1", "X3__X7": "2",
      "X4__X5": "1", "X4__X6": "2", "X4__X7": "4",
      "X5__X6": "3", "X5__X7": "5",
      "X6__X7": "2",
    },
  },
  {
    code: "E5",
    name: "Experto 5 — Hidrogeología Aplicada y SIG",
    specialty: "Hidrogeología aplicada y SIG",
    expectedFocus: "Evaluación integral de los criterios",
    profile: {
      profession: "Ingeniero Ambiental / Especialista SIG",
      postgraduate: "Maestría en Sistemas de Información Geográfica",
      yearsExperience: 11,
      organization: "Panel Especializado de Demostración",
      bioSummary: "Especialista en análisis multicriterio espacial, álgebra de mapas y modelación hidrogeológica SIG.",
    },
    pairs: {
      "X1__X2": "2", "X1__X3": "1", "X1__X4": "3", "X1__X5": "1", "X1__X6": "3", "X1__X7": "3",
      "X2__X3": "1", "X2__X4": "2", "X2__X5": "1", "X2__X6": "2", "X2__X7": "2",
      "X3__X4": "2", "X3__X5": "1", "X3__X6": "2", "X3__X7": "2",
      "X4__X5": "1/2", "X4__X6": "1", "X4__X7": "1",
      "X5__X6": "2", "X5__X7": "2",
      "X6__X7": "1",
    },
  },
];

export function buildDemoAcuiferosStudy(id: string, code: string): StudyRecord {
  const now = new Date();
  const deadline = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  const criteria = ACUIFEROS_7_CRITERIA.map((c) => ({ ...c }));

  const experts: ExpertRecord[] = DEMO_EXPERT_SPECS.map((spec, idx) => {
    const judgments: Record<string, PairwiseJudgment> = {};
    for (const [k, frac] of Object.entries(spec.pairs)) {
      const [rowId, colId] = k.split("__");
      const parsed = parseFractionInput(frac);
      judgments[pairKey(rowId, colId)] = {
        rowId,
        colId,
        fractionLabel: parsed.label,
        numericValue: parsed.value,
        updatedAt: now.toISOString(),
      };
    }
    const res = evaluateIndividualAhp(criteria, judgments);
    return {
      id: `exp-${idx + 1}`,
      code: spec.code,
      name: spec.name,
      specialty: spec.specialty,
      expectedFocus: spec.expectedFocus,
      weightPercent: 20,
      token: `demo-${id}-${spec.code.toLowerCase()}`,
      status: "approved",
      profile: spec.profile,
      pedagogyConfirmedAt: now.toISOString(),
      judgments,
      revisionRounds: 1,
      lastSavedAt: now.toISOString(),
      submittedAt: now.toISOString(),
      confirmationHash: `DEMO-${spec.code}-${Math.round(res.lambdaMax * 10000)}`,
      individualResult: res,
    };
  });

  return {
    id,
    code,
    title: "Identificación de Zonas Potenciales de Recarga de Acuíferos — Caso Demostrativo Guía MinAmbiente–IDEAM–SGC",
    clientOrganization: "Entidad Ejecutora del Estudio (Ejemplo Metodológico)",
    responsiblePerson: "Coordinador Técnico del Estudio",
    responsibleRole: "Director del Proyecto Hidrogeológico",
    templateId: "acuiferos_guia",
    problemDescription: ACUIFEROS_DEFAULT_PROBLEM,
    methodologyContext: ACUIFEROS_DEFAULT_METHODOLOGY,
    studyAreaContext: "Sistema acuífero de referencia con 7 criterios biofísicos y panel de 5 expertos interdisciplinarios.",
    deadlineIso: deadline.toISOString(),
    estimatedMinutes: 17,
    expertWeightMode: "equal",
    showExpertWeightToExpert: true,
    videoUrl: "/paj/tutorial-paj-ahp.mp4",
    criteria,
    experts,
    auditLog: [
      {
        timestamp: now.toISOString(),
        actor: "admin",
        action: "Creación de estudio demostrativo",
        details: "Precarga oficial de los 7 criterios de la Guía Metodológica y las 5 matrices de expertos del ejemplo.",
      },
    ],
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };
}
