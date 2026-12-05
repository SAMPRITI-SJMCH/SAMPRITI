import type {
  CompetitionEntry,
  CompetitionRankingRow,
  CompetitionResult,
  CompetitionRoundConfig,
  CompetitionRoundRuleIndex,
  EventCreditPolicy,
  EventEntryLink,
  EventTemplateDefinition,
  JudgeScore,
  JudgingCriterion,
  JudgingRubricDefinition,
  PublicEventProjection,
  ScoreAggregationMethod,
  SocietyEvent,
  TieBreakerMethod,
} from '@/types/domain';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function buildJudgingRubricDefinition(params: {
  name: string;
  description: string;
  criteria: JudgingCriterion[];
}): JudgingRubricDefinition {
  const cleanCriteria: JudgingCriterion[] = params.criteria.map((c, idx) => ({
    id: c.id || `crit_${idx + 1}`,
    title: c.title.trim(),
    ...(c.description?.trim() ? { description: c.description.trim() } : {}),
    maxMarks: Math.max(1, Number(c.maxMarks || 10)),
    weightPercent: Math.max(0, Number(c.weightPercent || 0)),
  }));

  const criterionMaxMarks: Record<string, number> = {};
  const criterionWeights: Record<string, number> = {};
  let maxRawScore = 0;

  for (const c of cleanCriteria) {
    criterionMaxMarks[c.id] = c.maxMarks;
    criterionWeights[c.id] = c.weightPercent;
    maxRawScore += c.maxMarks;
  }

  // Compute maximum possible weighted score on a 100-point scale (or sum of weighted proportions)
  const totalWeight = cleanCriteria.reduce((acc, c) => acc + c.weightPercent, 0);
  const maxWeightedScore = totalWeight > 0 ? round2(totalWeight) : round2(maxRawScore);

  return {
    name: params.name.trim(),
    description: params.description.trim(),
    criteria: cleanCriteria,
    criterionMaxMarks,
    criterionWeights,
    maxRawScore: round2(maxRawScore),
    maxWeightedScore,
  };
}

export function validateJudgingRubric(def: JudgingRubricDefinition): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!def.name.trim()) errors.push('Rubric name is required.');
  if (!Array.isArray(def.criteria) || def.criteria.length === 0) {
    errors.push('Rubric must include at least one judging criterion.');
    return { valid: false, errors };
  }
  const seen = new Set<string>();
  let totalWeight = 0;
  for (const c of def.criteria) {
    if (!c.id || seen.has(c.id)) errors.push(`Duplicate or missing criterion ID "${c.id}".`);
    seen.add(c.id);
    if (!c.title.trim()) errors.push('All criteria require a non-empty title.');
    if (!Number.isFinite(c.maxMarks) || c.maxMarks <= 0 || c.maxMarks > 1000) {
      errors.push(`Criterion "${c.title || c.id}" maximum marks must be between 1 and 1000.`);
    }
    if (!Number.isFinite(c.weightPercent) || c.weightPercent < 0 || c.weightPercent > 100) {
      errors.push(`Criterion "${c.title || c.id}" weight must be between 0% and 100%.`);
    }
    totalWeight += c.weightPercent;
  }
  if (totalWeight <= 0) {
    errors.push('Total criterion weight must exceed 0% (recommended: 100%).');
  }
  if (Math.abs(totalWeight - 100) > 0.5) {
    errors.push(`Total criterion weights currently equal ${round2(totalWeight)}%. Normalized weights must total 100%.`);
  }
  return { valid: errors.length === 0, errors };
}

export const STARTER_JUDGING_RUBRICS: Array<{ id: string; definition: JudgingRubricDefinition }> = [
  {
    id: 'literary_editorial_rubric',
    definition: buildJudgingRubricDefinition({
      name: 'Literary & Editorial Evaluation Rubric',
      description: 'Assesses originality, depth of reflection, structure, and language precision.',
      criteria: [
        { id: 'originality', title: 'Originality & Theme Depth', maxMarks: 25, weightPercent: 30 },
        { id: 'structure', title: 'Narrative Coherence & Structure', maxMarks: 25, weightPercent: 25 },
        { id: 'expression', title: 'Literary Style & Language', maxMarks: 25, weightPercent: 30 },
        { id: 'formatting', title: 'Adherence to Prompt & Guidelines', maxMarks: 25, weightPercent: 15 },
      ],
    }),
  },
  {
    id: 'debate_oratory_rubric',
    definition: buildJudgingRubricDefinition({
      name: 'Debate & Oratory Rubric',
      description: 'Scores argument rigor, rebuttal agility, evidence grounding, and delivery.',
      criteria: [
        { id: 'argumentation', title: 'Logic & Case Construction', maxMarks: 30, weightPercent: 35 },
        { id: 'rebuttal', title: 'Rebuttal & Cross-Examination', maxMarks: 30, weightPercent: 30 },
        { id: 'evidence', title: 'Evidence & Clinical Ethics Context', maxMarks: 20, weightPercent: 20 },
        { id: 'delivery', title: 'Diction, Poise & Time Control', maxMarks: 20, weightPercent: 15 },
      ],
    }),
  },
  {
    id: 'research_presentation_rubric',
    definition: buildJudgingRubricDefinition({
      name: 'Research Paper & Poster Presentation Rubric',
      description: 'Clinical & academic research quality evaluation criteria.',
      criteria: [
        { id: 'methodology', title: 'Study Design & Methodology', maxMarks: 30, weightPercent: 35 },
        { id: 'analysis', title: 'Data Integrity & Interpretation', maxMarks: 25, weightPercent: 30 },
        { id: 'relevance', title: 'Clinical / Community Relevance', maxMarks: 25, weightPercent: 20 },
        { id: 'defense', title: 'Visual Slides & Q&A Defense', maxMarks: 20, weightPercent: 15 },
      ],
    }),
  },
  {
    id: 'photography_visual_rubric',
    definition: buildJudgingRubricDefinition({
      name: 'Visual Media & Photography Rubric',
      description: 'Composition, storytelling impact, exposure quality, and caption fidelity.',
      criteria: [
        { id: 'composition', title: 'Framing & Visual Composition', maxMarks: 25, weightPercent: 35 },
        { id: 'storytelling', title: 'Humanities Storytelling Impact', maxMarks: 25, weightPercent: 35 },
        { id: 'technique', title: 'Lighting, Focus & Color Balance', maxMarks: 25, weightPercent: 20 },
        { id: 'caption', title: 'Editorial Caption & Ethics', maxMarks: 25, weightPercent: 10 },
      ],
    }),
  },
];

export function computeMaxEventAwardCredits(cp?: EventCreditPolicy | null): number {
  if (!cp) return 0;
  return Math.max(
    0,
    Number(cp.participationCredits || 0),
    Number(cp.attendanceCredits || 0),
    Number(cp.winnerCredits || 0),
    Number(cp.runnerUpCredits || 0),
    Number(cp.thirdPlaceCredits || 0),
  );
}

export function buildPublicEventProjection(ev: SocietyEvent, nowIso = new Date().toISOString()): PublicEventProjection {
  return {
    id: ev.id,
    title: ev.title,
    description: ev.description,
    category: ev.category,
    venue: ev.venue,
    format: ev.format || 'offline',
    isMultiDay: Boolean(ev.isMultiDay),
    isCompetition: Boolean(ev.isCompetition),
    participationMode: ev.participationMode || 'individual',
    teamSizeMin: Number(ev.teamSizeMin || 1),
    teamSizeMax: Number(ev.teamSizeMax || 1),
    ...(ev.eligibilityNotes ? { eligibilityNotes: ev.eligibilityNotes } : {}),
    ...(ev.participantLimit !== undefined ? { participantLimit: ev.participantLimit } : {}),
    enableWaitlist: Boolean(ev.enableWaitlist),
    ...(ev.registrationOpenAt ? { registrationOpenAt: ev.registrationOpenAt } : {}),
    ...(ev.registrationCloseAt ? { registrationCloseAt: ev.registrationCloseAt } : {}),
    ...(ev.rulesAndInstructions ? { rulesAndInstructions: ev.rulesAndInstructions } : {}),
    startAt: ev.startAt,
    endAt: ev.endAt,
    status: ev.status,
    // Public unauthenticated form registration remains explicitly disabled by default under Spark
    publicRegistrationEnabled: false,
    ...(ev.sessionId ? { sessionId: ev.sessionId } : {}),
    ...(ev.sessionLabel ? { sessionLabel: ev.sessionLabel } : {}),
    ...(ev.configVersionId ? { configVersionId: ev.configVersionId } : {}),
    ...(ev.configVersionNumber ? { configVersionNumber: ev.configVersionNumber } : {}),
    publishedAt: ev.updatedAt || nowIso,
    updatedAt: nowIso,
  };
}

export function buildCompetitionRoundRuleIndex(round: CompetitionRoundConfig): CompetitionRoundRuleIndex {
  const assignedJudges: Record<string, boolean> = {};
  const assignedJudgeList: string[] = [];
  for (const uid of round.assignedJudgeUids || []) {
    if (uid && !assignedJudges[uid]) {
      assignedJudges[uid] = true;
      assignedJudgeList.push(uid);
    }
  }
  const maxRawScore = round.rubricSnapshot?.maxRawScore ?? 100;
  const maxWeightedScore = round.rubricSnapshot?.maxWeightedScore ?? 100;
  return {
    scoringStatus: round.scoringStatus || 'draft',
    assignedJudges,
    assignedJudgeList,
    anonymousJudging: Boolean(round.anonymousJudging),
    maxRawScore,
    maxWeightedScore,
  };
}

export function buildEventRoundRulesMap(
  rounds: CompetitionRoundConfig[] | undefined,
): Record<string, CompetitionRoundRuleIndex> {
  const out: Record<string, CompetitionRoundRuleIndex> = {};
  for (const r of rounds || []) {
    out[r.id] = buildCompetitionRoundRuleIndex(r);
  }
  return out;
}

/**
 * Computes deterministic raw and weighted scores from judge criterion marks.
 * Weighted score normalizes each criterion to percentage of its maxMarks * weightPercent,
 * giving a consistent 0..100 scale regardless of arbitrary criterion maxMarks.
 */
export function computeWeightedJudgeScore(
  rubric: JudgingRubricDefinition,
  criteriaScores: Record<string, number>,
  method: ScoreAggregationMethod = 'weighted_sum',
): { rawTotal: number; weightedTotal: number; clampedScores: Record<string, number> } {
  let rawTotal = 0;
  let weightedSum = 0;
  let totalWeight = 0;
  const clampedScores: Record<string, number> = {};

  for (const c of rubric.criteria) {
    const val = Number(criteriaScores[c.id] ?? 0);
    const clamped = Number.isFinite(val) ? Math.min(c.maxMarks, Math.max(0, round2(val))) : 0;
    clampedScores[c.id] = clamped;
    rawTotal += clamped;
    weightedSum += (clamped / Math.max(1, c.maxMarks)) * c.weightPercent;
    totalWeight += c.weightPercent;
  }

  rawTotal = round2(rawTotal);
  if (method === 'average_total') {
    const maxRaw = Math.max(1, rubric.maxRawScore);
    return { rawTotal, weightedTotal: round2((rawTotal / maxRaw) * 100), clampedScores };
  }
  if (method === 'weighted_average' && totalWeight > 0) {
    return { rawTotal, weightedTotal: round2((weightedSum / totalWeight) * 100), clampedScores };
  }
  return { rawTotal, weightedTotal: round2(weightedSum), clampedScores };
}

export function computeRoundRankings(params: {
  entries: CompetitionEntry[];
  scores: JudgeScore[];
  round: CompetitionRoundConfig;
  identityLinks?: EventEntryLink[];
}): CompetitionRankingRow[] {
  const { entries, scores, round, identityLinks } = params;
  const linkByEntryId = new Map<string, EventEntryLink>((identityLinks || []).map((l) => [l.entryId, l]));

  // Identify highest-weight criterion ID for deterministic tie-breaking
  const sortedCriteria = [...(round.rubricSnapshot?.criteria || [])].sort(
    (a, b) => b.weightPercent - a.weightPercent,
  );
  const topCriterion = sortedCriteria[0];

  const scoresByEntry = new Map<string, JudgeScore[]>();
  for (const s of scores) {
    if (s.roundId !== round.id) continue;
    const arr = scoresByEntry.get(s.entryId) || [];
    arr.push(s);
    scoresByEntry.set(s.entryId, arr);
  }

  const rows: CompetitionRankingRow[] = entries
    .filter((e) => e.roundId === round.id)
    .map((entry) => {
      const entryScores = scoresByEntry.get(entry.id) || [];
      const judgeCount = entryScores.length;
      const weightedList = entryScores.map((s) => s.weightedTotal);
      const rawList = entryScores.map((s) => s.rawTotal);

      const aggregatedScore =
        judgeCount > 0 ? round2(weightedList.reduce((a, b) => a + b, 0) / judgeCount) : 0;
      const rawAverageScore =
        judgeCount > 0 ? round2(rawList.reduce((a, b) => a + b, 0) / judgeCount) : 0;

      const highestWeightedCriterionScore =
        judgeCount > 0 && topCriterion
          ? round2(
              entryScores.reduce((acc, s) => acc + Number(s.criteriaScores[topCriterion.id] ?? 0), 0) /
                judgeCount,
            )
          : 0;

      let scoreVariance = 0;
      if (judgeCount > 1) {
        const sqDiffs = weightedList.reduce((acc, v) => acc + (v - aggregatedScore) ** 2, 0);
        scoreVariance = round2(sqDiffs / judgeCount);
      }

      const link = linkByEntryId.get(entry.id);
      const displayName = link
        ? link.teamName
          ? `${link.teamName} (${link.participantName})`
          : link.participantName
        : entry.participantLabel || entry.displayLabel;

      const meetsThreshold =
        round.qualificationThreshold === undefined ||
        round.qualificationThreshold === null ||
        aggregatedScore >= round.qualificationThreshold;

      return {
        rank: 0,
        entryId: entry.id,
        entryCode: entry.entryCode,
        ...(link ? { registrationId: link.registrationId, participantUid: link.participantUid, participantCode: link.participantCode } : {}),
        ...(link?.teamName ? { teamName: link.teamName } : {}),
        displayName,
        aggregatedScore,
        rawAverageScore,
        judgeCount,
        highestWeightedCriterionScore,
        scoreVariance,
        submittedAt: entry.submittedAt,
        qualified: judgeCount > 0 && meetsThreshold,
        tieBrokenBy: 'none' as const,
      };
    });

  const tieMethod = round.tieBreakerMethod;

  rows.sort((a, b) => {
    if (b.aggregatedScore !== a.aggregatedScore) {
      return b.aggregatedScore - a.aggregatedScore;
    }
    if (tieMethod === 'highest_weighted_criterion' && b.highestWeightedCriterionScore !== a.highestWeightedCriterionScore) {
      return b.highestWeightedCriterionScore - a.highestWeightedCriterionScore;
    }
    if (tieMethod === 'lowest_variance' && a.scoreVariance !== b.scoreVariance) {
      return a.scoreVariance - b.scoreVariance;
    }
    if (tieMethod === 'earlier_submission' && a.submittedAt !== b.submittedAt) {
      return a.submittedAt.localeCompare(b.submittedAt);
    }
    return a.entryCode.localeCompare(b.entryCode);
  });

  return rows.map((row, idx) => {
    const prev = idx > 0 ? rows[idx - 1] : null;
    let rank = idx + 1;
    let tieBrokenBy: TieBreakerMethod | 'none' = 'none';

    if (prev && prev.aggregatedScore === row.aggregatedScore) {
      if (tieMethod === 'manual_tiebreak') {
        rank = idx; // shared tie indicator corrected below
      } else {
        tieBrokenBy = tieMethod;
      }
    }

    const withinMaxQualifiers =
      round.maxQualifiers === undefined || round.maxQualifiers === null || idx < round.maxQualifiers;

    return {
      ...row,
      rank,
      qualified: row.qualified && withinMaxQualifiers,
      tieBrokenBy,
    };
  });
}

export function computeOverallCompetitionRankings(
  roundResults: CompetitionResult[],
): {
  rows: CompetitionRankingRow[];
  winnerEntryIds: string[];
  runnerUpEntryIds: string[];
  thirdPlaceEntryIds: string[];
} {
  const byKey = new Map<
    string,
    {
      latestEntryId: string;
      entryCode: string;
      registrationId?: string;
      participantUid?: string;
      participantCode?: string;
      displayName: string;
      teamName?: string;
      totalScore: number;
      rawScore: number;
      judgeCount: number;
      highestWeightedCriterionScore: number;
      scoreVariance: number;
      submittedAt: string;
    }
  >();

  for (const res of roundResults) {
    if (res.scope !== 'round') continue;
    for (const r of res.rows) {
      const identityKey = r.participantUid || r.registrationId || r.entryCode;
      const cur = byKey.get(identityKey);
      if (!cur) {
        byKey.set(identityKey, {
          latestEntryId: r.entryId,
          entryCode: r.entryCode,
          registrationId: r.registrationId,
          participantUid: r.participantUid,
          participantCode: r.participantCode,
          displayName: r.displayName,
          teamName: r.teamName,
          totalScore: r.aggregatedScore,
          rawScore: r.rawAverageScore,
          judgeCount: r.judgeCount,
          highestWeightedCriterionScore: r.highestWeightedCriterionScore,
          scoreVariance: r.scoreVariance,
          submittedAt: r.submittedAt,
        });
      } else {
        cur.totalScore = round2(cur.totalScore + r.aggregatedScore);
        cur.rawScore = round2(cur.rawScore + r.rawAverageScore);
        cur.judgeCount += r.judgeCount;
        cur.highestWeightedCriterionScore = Math.max(
          cur.highestWeightedCriterionScore,
          r.highestWeightedCriterionScore,
        );
      }
    }
  }

  const combined = Array.from(byKey.values()).sort((a, b) => {
    if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
    if (b.highestWeightedCriterionScore !== a.highestWeightedCriterionScore) {
      return b.highestWeightedCriterionScore - a.highestWeightedCriterionScore;
    }
    return a.submittedAt.localeCompare(b.submittedAt);
  });

  const rows: CompetitionRankingRow[] = combined.map((item, idx) => {
    const rank = idx + 1;
    const placement =
      rank === 1 ? 'winner' : rank === 2 ? 'runner_up' : rank === 3 ? 'third_place' : 'participant';
    return {
      rank,
      entryId: item.latestEntryId,
      entryCode: item.entryCode,
      ...(item.registrationId ? { registrationId: item.registrationId } : {}),
      ...(item.participantUid ? { participantUid: item.participantUid } : {}),
      ...(item.participantCode ? { participantCode: item.participantCode } : {}),
      ...(item.teamName ? { teamName: item.teamName } : {}),
      displayName: item.displayName,
      aggregatedScore: item.totalScore,
      rawAverageScore: item.rawScore,
      judgeCount: item.judgeCount,
      highestWeightedCriterionScore: item.highestWeightedCriterionScore,
      scoreVariance: item.scoreVariance,
      submittedAt: item.submittedAt,
      qualified: rank <= 3,
      placement,
      tieBrokenBy: 'none',
    };
  });

  return {
    rows,
    winnerEntryIds: rows.filter((r) => r.placement === 'winner').map((r) => r.entryId),
    runnerUpEntryIds: rows.filter((r) => r.placement === 'runner_up').map((r) => r.entryId),
    thirdPlaceEntryIds: rows.filter((r) => r.placement === 'third_place').map((r) => r.entryId),
  };
}

export const DEFAULT_EVENT_CREDIT_POLICY: EventCreditPolicy = {
  participationCredits: 5,
  attendanceCredits: 5,
  winnerCredits: 30,
  runnerUpCredits: 20,
  thirdPlaceCredits: 10,
  autoAwardOnPublish: false,
};

function makeStarterRound(params: {
  id: string;
  name: string;
  sortOrder: number;
  anonymousJudging: boolean;
  submissionRequired: boolean;
  rubricPresetId?: string;
}): CompetitionRoundConfig {
  const rubric = params.rubricPresetId
    ? STARTER_JUDGING_RUBRICS.find((r) => r.id === params.rubricPresetId)?.definition
    : STARTER_JUDGING_RUBRICS[0].definition;
  return {
    id: params.id,
    name: params.name,
    sortOrder: params.sortOrder,
    submissionRequired: params.submissionRequired,
    anonymousJudging: params.anonymousJudging,
    ...(params.rubricPresetId ? { rubricId: params.rubricPresetId } : {}),
    ...(rubric ? { rubricSnapshot: rubric } : {}),
    assignedJudgeUids: [],
    aggregationMethod: 'weighted_sum',
    tieBreakerMethod: 'highest_weighted_criterion',
    scoringStatus: 'draft',
  };
}

export const STARTER_EVENT_TEMPLATES: Array<{ id: string; definition: EventTemplateDefinition }> = [
  {
    id: 'literary_competition',
    definition: {
      name: 'Literary & Essay Competition',
      description: 'Anonymous peer/faculty-judged creative prose, medical humanities essay, or poetry contest.',
      category: 'competition',
      format: 'hybrid',
      isMultiDay: false,
      isCompetition: true,
      visibility: 'public',
      participationMode: 'individual',
      teamSizeMin: 1,
      teamSizeMax: 1,
      participantLimit: 120,
      enableWaitlist: true,
      defaultVenue: 'SJMCH Central Library Hall & Online Portal',
      eligibilityNotes: 'Open to all active students, interns, and editorial society contributors.',
      rulesAndInstructions: 'Original unpublished work only. Avoid identifying markers inside manuscript PDFs for blind review.',
      defaultRounds: [
        makeStarterRound({
          id: 'round_1',
          name: 'Blind Manuscript Screening',
          sortOrder: 1,
          anonymousJudging: true,
          submissionRequired: true,
          rubricPresetId: 'literary_editorial_rubric',
        }),
        makeStarterRound({
          id: 'round_2',
          name: 'Final Jury Evaluation',
          sortOrder: 2,
          anonymousJudging: true,
          submissionRequired: false,
          rubricPresetId: 'literary_editorial_rubric',
        }),
      ],
      creditPolicy: {
        participationCredits: 10,
        attendanceCredits: 5,
        winnerCredits: 35,
        runnerUpCredits: 25,
        thirdPlaceCredits: 15,
        autoAwardOnPublish: false,
      },
    },
  },
  {
    id: 'quiz_competition',
    definition: {
      name: 'Inter-Batch Quiz Competition',
      description: 'Two-stage team quiz featuring preliminary elimination and live auditorium finals.',
      category: 'competition',
      format: 'offline',
      isMultiDay: false,
      isCompetition: true,
      visibility: 'public',
      participationMode: 'team',
      teamSizeMin: 2,
      teamSizeMax: 3,
      participantLimit: 60,
      enableWaitlist: true,
      defaultVenue: 'SJMCH Lecture Theatre 1',
      eligibilityNotes: 'Teams of 2–3 registered participants.',
      rulesAndInstructions: 'No electronic aids allowed during quiz rounds. Preliminary score determines top 6 finalists.',
      defaultRounds: [
        makeStarterRound({
          id: 'prelims',
          name: 'Written Prelims',
          sortOrder: 1,
          anonymousJudging: false,
          submissionRequired: false,
          rubricPresetId: 'debate_oratory_rubric',
        }),
        makeStarterRound({
          id: 'finals',
          name: 'On-Stage Final Rounds',
          sortOrder: 2,
          anonymousJudging: false,
          submissionRequired: false,
          rubricPresetId: 'debate_oratory_rubric',
        }),
      ],
      creditPolicy: { ...DEFAULT_EVENT_CREDIT_POLICY },
    },
  },
  {
    id: 'debate_championship',
    definition: {
      name: 'Medical Humanities Debate Championship',
      description: 'Parliamentary or formal bioethics debate with rubric-scored preliminary and final rounds.',
      category: 'competition',
      format: 'offline',
      isMultiDay: true,
      isCompetition: true,
      visibility: 'public',
      participationMode: 'both',
      teamSizeMin: 1,
      teamSizeMax: 2,
      participantLimit: 48,
      enableWaitlist: true,
      defaultVenue: 'SJMCH Main Auditorium',
      eligibilityNotes: 'Speakers may enter individually or as 2-member teams.',
      rulesAndInstructions: '3-minute constructive speech + 2-minute rebuttal. Motion announced 45 minutes prior.',
      defaultRounds: [
        makeStarterRound({
          id: 'prelim_round',
          name: 'Preliminary Debate',
          sortOrder: 1,
          anonymousJudging: false,
          submissionRequired: false,
          rubricPresetId: 'debate_oratory_rubric',
        }),
        makeStarterRound({
          id: 'grand_final',
          name: 'Championship Final',
          sortOrder: 2,
          anonymousJudging: false,
          submissionRequired: false,
          rubricPresetId: 'debate_oratory_rubric',
        }),
      ],
      creditPolicy: { ...DEFAULT_EVENT_CREDIT_POLICY },
    },
  },
  {
    id: 'research_presentation',
    definition: {
      name: 'Research Paper & Poster Symposium',
      description: 'Multi-stage clinical research abstract submission followed by live faculty panel defense.',
      category: 'symposium',
      format: 'hybrid',
      isMultiDay: true,
      isCompetition: true,
      visibility: 'public',
      participationMode: 'both',
      teamSizeMin: 1,
      teamSizeMax: 4,
      participantLimit: 80,
      enableWaitlist: true,
      defaultVenue: 'Academic Conference Hall & Hybrid Stream',
      eligibilityNotes: 'Presenting author must be an approved SAMPRITI member or verified institutional registrant.',
      rulesAndInstructions: 'Structured abstract (max 350 words) required for Round 1 screening prior to oral slide defense.',
      defaultRounds: [
        makeStarterRound({
          id: 'abstract_screening',
          name: 'Blind Abstract Screening',
          sortOrder: 1,
          anonymousJudging: true,
          submissionRequired: true,
          rubricPresetId: 'research_presentation_rubric',
        }),
        makeStarterRound({
          id: 'panel_defense',
          name: 'Oral Panel Defense',
          sortOrder: 2,
          anonymousJudging: false,
          submissionRequired: true,
          rubricPresetId: 'research_presentation_rubric',
        }),
      ],
      creditPolicy: {
        participationCredits: 15,
        attendanceCredits: 5,
        winnerCredits: 40,
        runnerUpCredits: 25,
        thirdPlaceCredits: 15,
        autoAwardOnPublish: false,
      },
    },
  },
  {
    id: 'photography_contest',
    definition: {
      name: 'Visual Media & Photography Contest',
      description: 'Anonymous juried visual storytelling competition with mandatory high-resolution image upload.',
      category: 'competition',
      format: 'online',
      isMultiDay: false,
      isCompetition: true,
      visibility: 'public',
      participationMode: 'individual',
      teamSizeMin: 1,
      teamSizeMax: 1,
      participantLimit: 150,
      enableWaitlist: false,
      defaultVenue: 'Online Gallery Portal',
      eligibilityNotes: 'Limit 1 original unwatermarked entry per participant.',
      rulesAndInstructions: 'Do not embed names or watermarks on images so anonymous jury evaluation remains fair.',
      defaultRounds: [
        makeStarterRound({
          id: 'jury_round',
          name: 'Anonymous Jury Curation',
          sortOrder: 1,
          anonymousJudging: true,
          submissionRequired: true,
          rubricPresetId: 'photography_visual_rubric',
        }),
      ],
      creditPolicy: {
        participationCredits: 10,
        attendanceCredits: 0,
        winnerCredits: 30,
        runnerUpCredits: 20,
        thirdPlaceCredits: 10,
        autoAwardOnPublish: false,
      },
    },
  },
  {
    id: 'academic_workshop',
    definition: {
      name: 'Research & Editorial Workshop',
      description: 'Structured workshop tracking seat caps, waitlist promotion, attendance check-in, and feedback.',
      category: 'workshop',
      format: 'hybrid',
      isMultiDay: false,
      isCompetition: false,
      visibility: 'internal',
      participationMode: 'individual',
      teamSizeMin: 1,
      teamSizeMax: 1,
      participantLimit: 80,
      enableWaitlist: true,
      defaultVenue: 'Digital Seminar Room / Lecture Hall',
      eligibilityNotes: 'Open to all active society members.',
      rulesAndInstructions: 'Attendance marking and feedback form unlock verified participation credits.',
      defaultRounds: [],
      creditPolicy: {
        participationCredits: 5,
        attendanceCredits: 10,
        winnerCredits: 0,
        runnerUpCredits: 0,
        thirdPlaceCredits: 0,
        autoAwardOnPublish: false,
      },
    },
  },
  {
    id: 'general_society_event',
    definition: {
      name: 'General Society Meeting / Launch',
      description: 'Institutional journal release, editorial meet, or cultural gathering with optional attendance & RSVP.',
      category: 'meeting',
      format: 'offline',
      isMultiDay: false,
      isCompetition: false,
      visibility: 'internal',
      participationMode: 'individual',
      teamSizeMin: 1,
      teamSizeMax: 1,
      participantLimit: 250,
      enableWaitlist: false,
      defaultVenue: 'SJMCH Auditorium, Puri',
      eligibilityNotes: 'Standard society membership event.',
      rulesAndInstructions: 'Bring society ID or confirmation code for quick attendance check-in.',
      defaultRounds: [],
      creditPolicy: {
        participationCredits: 5,
        attendanceCredits: 5,
        winnerCredits: 0,
        runnerUpCredits: 0,
        thirdPlaceCredits: 0,
        autoAwardOnPublish: false,
      },
    },
  },
];
