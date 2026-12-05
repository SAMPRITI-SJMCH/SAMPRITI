import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { getFirebaseClient } from '@/services/firebase/client';
import { COLLECTIONS } from '@/services/db/collections';
import {
  assertCallerPermissionSpark,
  dispatchInAppNotifications,
  getActiveSessionContextSpark,
  getCallerIdentity,
  getCreditPolicySpark,
  writeAudit,
} from '@/services/functions/sparkFallback';
import {
  STARTER_EVENT_TEMPLATES,
  STARTER_JUDGING_RUBRICS,
  buildEventRoundRulesMap,
  buildJudgingRubricDefinition,
  buildPublicEventProjection,
  computeOverallCompetitionRankings,
  computeRoundRankings,
  computeWeightedJudgeScore,
  validateJudgingRubric,
} from '@/config/competitionEngine';
import {
  STARTER_FORM_TEMPLATES,
  validateFormSchema,
  validateFormSubmission,
} from '@/config/formEngine';
import type {
  AttendanceStatus,
  AttachmentRef,
  CompetitionEntry,
  CompetitionRankingRow,
  CompetitionResult,
  CompetitionRoundConfig,
  EventCreditPolicy,
  EventEntryLink,
  EventFormat,
  EventPublicationStatus,
  EventRegistration,
  EventScheduleItem,
  EventStatus,
  EventTemplateDefinition,
  EventVisibility,
  FormSchemaDefinition,
  FormVersion,
  JudgeScore,
  JudgingRubricDefinition,
  ParticipationMode,
  RegistrationStatus,
  RoundScoringStatus,
  TeamMemberEntry,
} from '@/types/domain';

function sanitizeId(raw: string, fallbackPrefix = 'item'): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 64);
  return cleaned.length >= 2 ? cleaned : `${fallbackPrefix}_${Date.now()}`;
}

function generateOpaqueToken(length = 12): string {
  const bytes = new Uint8Array(length);
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(36).padStart(2, '0')).join('').slice(0, length).toUpperCase();
}

function generateParticipantCode(): string {
  return `SMP-${generateOpaqueToken(6)}`;
}

function generateOpaqueUploadKey(): string {
  return `uk_${generateOpaqueToken(14).toLowerCase()}`;
}

export const stage24Api = {
  // ---------------- Part B: Event Templates & Universal Event/Competition Builder ----------------
  async initializeStarterEventTemplates(): Promise<{ seededCount: number }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const callerCtx = await assertCallerPermissionSpark(user.uid, 'events.manage');
    const existingSnap = await getDocs(collection(db, COLLECTIONS.EVENT_TEMPLATES));
    const existingIds = new Set(existingSnap.docs.map((d) => d.id));
    const now = new Date().toISOString();

    const batch = writeBatch(db);
    let seededCount = 0;
    for (const item of STARTER_EVENT_TEMPLATES) {
      if (existingIds.has(item.id)) continue;
      batch.set(doc(db, COLLECTIONS.EVENT_TEMPLATES, item.id), {
        id: item.id,
        name: item.definition.name,
        description: item.definition.description,
        category: item.definition.category,
        status: 'published',
        isStarterPreset: true,
        definition: item.definition,
        createdByUid: user.uid,
        createdAt: now,
        updatedAt: now,
      });
      seededCount += 1;
    }

    if (seededCount > 0) {
      await batch.commit();
      await writeAudit({
        actorUid: user.uid,
        actorEmail: user.email,
        actorRole: callerCtx.role,
        action: 'event.template_saved',
        targetType: 'event',
        targetId: 'starter_event_templates',
        details: { seededCount },
      });
    }
    return { seededCount };
  },

  async saveEventTemplate(payload: {
    templateId: string;
    status: 'draft' | 'published' | 'archived';
    definition: EventTemplateDefinition;
  }): Promise<{ templateId: string }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const callerCtx = await assertCallerPermissionSpark(user.uid, 'events.manage');
    const cleanId = sanitizeId(payload.templateId, 'tpl');
    if (!payload.definition.name.trim()) {
      throw new Error('Event template name is required.');
    }

    const now = new Date().toISOString();
    const ref = doc(db, COLLECTIONS.EVENT_TEMPLATES, cleanId);
    const existing = await getDoc(ref);

    await setDoc(
      ref,
      {
        id: cleanId,
        name: payload.definition.name.trim(),
        description: payload.definition.description.trim(),
        category: payload.definition.category,
        status: payload.status,
        definition: payload.definition,
        createdByUid: existing.exists() ? existing.data().createdByUid : user.uid,
        createdAt: existing.exists() ? existing.data().createdAt : now,
        updatedAt: now,
      },
      { merge: true },
    );

    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerCtx.role,
      action: 'event.template_saved',
      targetType: 'event',
      targetId: cleanId,
      details: { name: payload.definition.name, status: payload.status },
    });
    return { templateId: cleanId };
  },

  async saveCompetitionEvent(payload: {
    eventId?: string;
    title: string;
    description: string;
    category: string;
    venue: string;
    format: EventFormat;
    meetingLink?: string;
    isMultiDay: boolean;
    visibility: EventVisibility;
    publicationStatus: EventPublicationStatus;
    isCompetition: boolean;
    participationMode: ParticipationMode;
    teamSizeMin: number;
    teamSizeMax: number;
    eligibilityNotes?: string;
    participantLimit?: number;
    enableWaitlist: boolean;
    registrationOpenAt?: string;
    registrationCloseAt?: string;
    rulesAndInstructions?: string;
    templateId?: string;
    registrationFormId?: string;
    submissionFormId?: string;
    feedbackFormId?: string;
    attendanceFormId?: string;
    judgingFormId?: string;
    rounds: CompetitionRoundConfig[];
    creditPolicy?: EventCreditPolicy;
    startAt: string;
    endAt: string;
    manualStatusOverride?: boolean;
    status?: EventStatus;
    schedule: EventScheduleItem[];
    organizerUids: string[];
    attachments?: AttachmentRef[];
    photoUrls?: string[];
  }): Promise<{ eventId: string }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const [callerCtx, activeContext] = await Promise.all([
      assertCallerPermissionSpark(user.uid, 'events.manage'),
      getActiveSessionContextSpark(),
    ]);

    const startMs = new Date(payload.startAt).getTime();
    const endMs = new Date(payload.endAt).getTime();
    if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
      throw new Error('Event end date/time must be after start date/time.');
    }

    const regOpenMs = payload.registrationOpenAt ? new Date(payload.registrationOpenAt).getTime() : undefined;
    const regCloseMs = payload.registrationCloseAt ? new Date(payload.registrationCloseAt).getTime() : undefined;
    if (regOpenMs && regCloseMs && regCloseMs <= regOpenMs) {
      throw new Error('Registration closing date must be after opening date.');
    }

    if (payload.teamSizeMin < 1 || payload.teamSizeMax < payload.teamSizeMin) {
      throw new Error('Team size bounds must satisfy 1 <= min <= max.');
    }

    const ref = payload.eventId
      ? doc(db, COLLECTIONS.EVENTS, payload.eventId)
      : doc(collection(db, COLLECTIONS.EVENTS));
    const existingSnap = payload.eventId ? await getDoc(ref) : null;
    if (existingSnap?.exists() && existingSnap.data().publicationStatus === 'archived') {
      throw new Error('Archived competitions and events are immutable and cannot be modified.');
    }
    if (existingSnap?.exists() && existingSnap.data().sessionId) {
      const sesSnap = await getDoc(doc(db, COLLECTIONS.ACADEMIC_SESSIONS, String(existingSnap.data().sessionId)));
      if (sesSnap.exists() && sesSnap.data().status === 'archived') {
        throw new Error('Archived academic-session events cannot be modified.');
      }
    }

    const nowMs = Date.now();
    const status =
      payload.manualStatusOverride && payload.status
        ? payload.status
        : nowMs < startMs
          ? 'upcoming'
          : nowMs <= endMs
            ? 'ongoing'
            : 'completed';

    const cleanRounds: CompetitionRoundConfig[] = (payload.rounds || []).map((r, idx) => ({
      ...r,
      id: r.id || `round_${idx + 1}`,
      name: r.name.trim() || `Round ${idx + 1}`,
      sortOrder: idx + 1,
      assignedJudgeUids: Array.from(new Set(r.assignedJudgeUids || [])),
      scoringStatus: r.scoringStatus || 'draft',
    }));
    const roundRules = buildEventRoundRulesMap(cleanRounds);
    const nowIso = new Date().toISOString();

    const eventPayload = {
      title: payload.title.trim(),
      description: payload.description.trim(),
      category: payload.category,
      venue: payload.venue.trim(),
      format: payload.format,
      ...(payload.meetingLink?.trim() ? { meetingLink: payload.meetingLink.trim() } : { meetingLink: '' }),
      isMultiDay: Boolean(payload.isMultiDay),
      visibility: payload.visibility,
      publicationStatus: payload.publicationStatus,
      isCompetition: Boolean(payload.isCompetition),
      participationMode: payload.participationMode,
      teamSizeMin: Number(payload.teamSizeMin || 1),
      teamSizeMax: Number(payload.teamSizeMax || 1),
      ...(payload.eligibilityNotes ? { eligibilityNotes: payload.eligibilityNotes.trim() } : { eligibilityNotes: '' }),
      ...(payload.participantLimit !== undefined ? { participantLimit: Number(payload.participantLimit) } : {}),
      enableWaitlist: Boolean(payload.enableWaitlist),
      ...(payload.registrationOpenAt ? { registrationOpenAt: new Date(payload.registrationOpenAt).toISOString(), registrationOpenMs: regOpenMs } : {}),
      ...(payload.registrationCloseAt ? { registrationCloseAt: new Date(payload.registrationCloseAt).toISOString(), registrationCloseMs: regCloseMs } : {}),
      ...(payload.rulesAndInstructions ? { rulesAndInstructions: payload.rulesAndInstructions.trim() } : { rulesAndInstructions: '' }),
      ...(payload.templateId ? { templateId: payload.templateId } : {}),
      ...(payload.registrationFormId ? { registrationFormId: payload.registrationFormId } : {}),
      ...(payload.submissionFormId ? { submissionFormId: payload.submissionFormId } : {}),
      ...(payload.feedbackFormId ? { feedbackFormId: payload.feedbackFormId } : {}),
      ...(payload.attendanceFormId ? { attendanceFormId: payload.attendanceFormId } : {}),
      ...(payload.judgingFormId ? { judgingFormId: payload.judgingFormId } : {}),
      rounds: cleanRounds,
      roundRules,
      ...(payload.creditPolicy ? { creditPolicy: payload.creditPolicy } : {}),
      startAt: new Date(startMs).toISOString(),
      endAt: new Date(endMs).toISOString(),
      status,
      manualStatusOverride: Boolean(payload.manualStatusOverride),
      schedule: payload.schedule || [],
      organizerUids: payload.organizerUids || [],
      attachments: payload.attachments || [],
      photoUrls: payload.photoUrls || [],
      updatedAt: nowIso,
      ...(existingSnap?.exists()
        ? {
          ...(existingSnap.data().sessionId ? { sessionId: existingSnap.data().sessionId } : activeContext.sessionId ? { sessionId: activeContext.sessionId } : {}),
          ...(existingSnap.data().sessionLabel ? { sessionLabel: existingSnap.data().sessionLabel } : activeContext.sessionLabel ? { sessionLabel: activeContext.sessionLabel } : {}),
          ...(existingSnap.data().configVersionId ? { configVersionId: existingSnap.data().configVersionId } : activeContext.configVersionId ? { configVersionId: activeContext.configVersionId } : {}),
          ...(existingSnap.data().configVersionNumber ? { configVersionNumber: existingSnap.data().configVersionNumber } : activeContext.configVersionNumber ? { configVersionNumber: activeContext.configVersionNumber } : {}),
        }
        : {
          ...(activeContext.sessionId ? { sessionId: activeContext.sessionId } : {}),
          ...(activeContext.sessionLabel ? { sessionLabel: activeContext.sessionLabel } : {}),
          ...(activeContext.configVersionId ? { configVersionId: activeContext.configVersionId } : {}),
          ...(activeContext.configVersionNumber ? { configVersionNumber: activeContext.configVersionNumber } : {}),
          createdByUid: user.uid,
          createdAt: nowIso,
        }),
    };

    await setDoc(ref, eventPayload, { merge: true });

    const limitNum = payload.participantLimit !== undefined ? Number(payload.participantLimit) : 0;
    const slotRef = doc(db, COLLECTIONS.EVENT_SLOTS, ref.id);
    if (limitNum > 0) {
      const slotSnap = await getDoc(slotRef).catch(() => null);
      await setDoc(
        slotRef,
        {
          eventId: ref.id,
          participantLimit: limitNum,
          enableWaitlist: Boolean(payload.enableWaitlist),
          reservedCount: Number(slotSnap?.data()?.reservedCount || 0),
          waitlistCount: Number(slotSnap?.data()?.waitlistCount || 0),
          updatedAt: nowIso,
        },
        { merge: true },
      );
    }

    const publicRef = doc(db, COLLECTIONS.PUBLIC_EVENTS, ref.id);
    if (payload.visibility === 'public' && payload.publicationStatus === 'published') {
      const projection = buildPublicEventProjection(
        {
          ...(existingSnap?.exists() ? existingSnap.data() : {}),
          ...eventPayload,
          id: ref.id,
          createdByUid: existingSnap?.exists() ? String(existingSnap.data().createdByUid || user.uid) : user.uid,
          createdAt: existingSnap?.exists() ? String(existingSnap.data().createdAt || nowIso) : nowIso,
        } as never,
        nowIso,
      );
      await setDoc(publicRef, projection);
    } else {
      await deleteDoc(publicRef).catch(() => {});
    }

    if (payload.publicationStatus === 'published') {
      const membersSnap = await getDocs(query(collection(db, COLLECTIONS.MEMBERS), where('status', '==', 'active')));
      await dispatchInAppNotifications({
        recipientUids: membersSnap.docs.map((d) => d.id),
        type: 'event_update',
        title: `${payload.isCompetition ? 'Competition' : 'Event'}: ${payload.title.trim()}`,
        body: `${payload.venue.trim()} • ${new Date(startMs).toLocaleDateString('en-IN')}`,
        actionRoute: '/events',
      });
    }

    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerCtx.role,
      action: existingSnap?.exists() ? 'event.updated' : 'event.created',
      targetType: 'event',
      targetId: ref.id,
      details: { title: payload.title.trim(), publicationStatus: payload.publicationStatus, isCompetition: payload.isCompetition },
    });

    return { eventId: ref.id };
  },

  async updateRoundScoringStatus(payload: {
    eventId: string;
    roundId: string;
    scoringStatus: RoundScoringStatus;
  }): Promise<{ success: boolean }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const callerCtx = await assertCallerPermissionSpark(user.uid, 'events.manage');
    const evRef = doc(db, COLLECTIONS.EVENTS, payload.eventId);
    const evSnap = await getDoc(evRef);
    if (!evSnap.exists()) throw new Error('Event not found.');
    const rounds = (evSnap.data().rounds || []) as CompetitionRoundConfig[];
    const nextRounds = rounds.map((r) =>
      r.id === payload.roundId ? { ...r, scoringStatus: payload.scoringStatus } : r,
    );
    await updateDoc(evRef, {
      rounds: nextRounds,
      roundRules: buildEventRoundRulesMap(nextRounds),
      updatedAt: new Date().toISOString(),
    });
    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerCtx.role,
      action: 'event.updated',
      targetType: 'competition',
      targetId: `${payload.eventId}__${payload.roundId}`,
      details: { scoringStatus: payload.scoringStatus },
    });
    return { success: true };
  },

  // ---------------- Part C: Dynamic Form Builder & Immutable Versioning ----------------
  async initializeStarterForms(): Promise<{ seededCount: number }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const [callerCtx, callerSnap, activeContext] = await Promise.all([
      assertCallerPermissionSpark(user.uid, 'events.manage'),
      getDoc(doc(db, COLLECTIONS.MEMBERS, user.uid)),
      getActiveSessionContextSpark(),
    ]);
    const publisherName = callerSnap.exists() ? String(callerSnap.data().name || '') : user.email || 'Admin';
    const existingSnap = await getDocs(collection(db, COLLECTIONS.FORM_DEFINITIONS));
    const existingIds = new Set(existingSnap.docs.map((d) => d.id));
    const now = new Date().toISOString();

    const batch = writeBatch(db);
    let seededCount = 0;

    for (const item of STARTER_FORM_TEMPLATES) {
      if (existingIds.has(item.id)) continue;
      const verId = `${item.id}_v0001`;
      batch.set(doc(db, COLLECTIONS.FORM_VERSIONS, verId), {
        formId: item.id,
        formTitle: item.schema.title,
        purpose: item.purpose,
        versionNumber: 1,
        changeSummary: 'Initial starter form template',
        schema: item.schema,
        ...(activeContext.sessionId ? { sessionId: activeContext.sessionId } : {}),
        ...(activeContext.sessionLabel ? { sessionLabel: activeContext.sessionLabel } : {}),
        ...(activeContext.configVersionId ? { configVersionId: activeContext.configVersionId } : {}),
        ...(activeContext.configVersionNumber ? { configVersionNumber: activeContext.configVersionNumber } : {}),
        publishedAt: now,
        publishedByUid: user.uid,
        publishedByName: publisherName,
      });
      batch.set(doc(db, COLLECTIONS.FORM_DEFINITIONS, item.id), {
        id: item.id,
        title: item.schema.title,
        description: item.schema.description,
        purpose: item.purpose,
        status: 'published',
        draft: item.schema,
        latestVersionNumber: 1,
        latestPublishedVersionId: verId,
        latestPublishedSchema: item.schema,
        ...(activeContext.sessionId ? { sessionId: activeContext.sessionId } : {}),
        ...(activeContext.sessionLabel ? { sessionLabel: activeContext.sessionLabel } : {}),
        ...(activeContext.configVersionId ? { configVersionId: activeContext.configVersionId } : {}),
        ...(activeContext.configVersionNumber ? { configVersionNumber: activeContext.configVersionNumber } : {}),
        createdByUid: user.uid,
        createdAt: now,
        updatedAt: now,
        publishedAt: now,
        publishedByUid: user.uid,
      });
      seededCount += 1;
    }

    if (seededCount > 0) {
      await batch.commit();
      await writeAudit({
        actorUid: user.uid,
        actorEmail: user.email,
        actorRole: callerCtx.role,
        action: 'form.published',
        targetType: 'form',
        targetId: 'starter_forms',
        details: { seededCount },
      });
    }
    return { seededCount };
  },

  async saveFormDefinitionDraft(payload: {
    formId: string;
    eventId?: string;
    schema: FormSchemaDefinition;
  }): Promise<{ formId: string }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const callerCtx = await assertCallerPermissionSpark(user.uid, 'events.manage');
    const cleanId = sanitizeId(payload.formId, 'form');
    const validation = validateFormSchema(payload.schema);
    if (!validation.valid) {
      throw new Error(validation.errors[0]);
    }

    const ref = doc(db, COLLECTIONS.FORM_DEFINITIONS, cleanId);
    const existing = await getDoc(ref);
    if (existing.exists() && existing.data().status === 'archived') {
      throw new Error('Archived forms cannot be modified. Duplicate into a new form instead.');
    }

    const now = new Date().toISOString();
    await setDoc(
      ref,
      {
        id: cleanId,
        title: payload.schema.title.trim(),
        description: payload.schema.description.trim(),
        purpose: payload.schema.purpose,
        ...(payload.eventId ? { eventId: payload.eventId } : {}),
        status: existing.exists() ? existing.data().status : 'draft',
        draft: payload.schema,
        latestVersionNumber: existing.exists() ? Number(existing.data().latestVersionNumber || 0) : 0,
        createdByUid: existing.exists() ? existing.data().createdByUid : user.uid,
        createdAt: existing.exists() ? existing.data().createdAt : now,
        updatedAt: now,
      },
      { merge: true },
    );

    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerCtx.role,
      action: 'form.draft_saved',
      targetType: 'form',
      targetId: cleanId,
      details: { title: payload.schema.title, fieldCount: payload.schema.fields.length },
    });
    return { formId: cleanId };
  },

  async publishFormDefinition(payload: {
    formId: string;
    eventId?: string;
    schema: FormSchemaDefinition;
    changeSummary?: string;
  }): Promise<{ versionId: string; versionNumber: number }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const [callerCtx, callerSnap, activeContext] = await Promise.all([
      assertCallerPermissionSpark(user.uid, 'events.manage'),
      getDoc(doc(db, COLLECTIONS.MEMBERS, user.uid)),
      getActiveSessionContextSpark(),
    ]);
    const cleanId = sanitizeId(payload.formId, 'form');
    const validation = validateFormSchema(payload.schema);
    if (!validation.valid) throw new Error(validation.errors[0]);

    const formRef = doc(db, COLLECTIONS.FORM_DEFINITIONS, cleanId);
    const existing = await getDoc(formRef);
    if (existing.exists() && existing.data().status === 'archived') {
      throw new Error('Archived forms cannot be published.');
    }

    const nextVersion = (existing.exists() ? Number(existing.data().latestVersionNumber || 0) : 0) + 1;
    const versionId = `${cleanId}_v${String(nextVersion).padStart(4, '0')}`;
    const publisherName = callerSnap.exists() ? String(callerSnap.data().name || '') : user.email || 'Admin';
    const now = new Date().toISOString();

    const batch = writeBatch(db);
    batch.set(doc(db, COLLECTIONS.FORM_VERSIONS, versionId), {
      formId: cleanId,
      formTitle: payload.schema.title.trim(),
      purpose: payload.schema.purpose,
      versionNumber: nextVersion,
      changeSummary: payload.changeSummary?.trim().slice(0, 200) || `Published form v${nextVersion}`,
      schema: payload.schema,
      ...(activeContext.sessionId ? { sessionId: activeContext.sessionId } : {}),
      ...(activeContext.sessionLabel ? { sessionLabel: activeContext.sessionLabel } : {}),
      ...(activeContext.configVersionId ? { configVersionId: activeContext.configVersionId } : {}),
      ...(activeContext.configVersionNumber ? { configVersionNumber: activeContext.configVersionNumber } : {}),
      publishedAt: now,
      publishedByUid: user.uid,
      publishedByName: publisherName,
    });
    batch.set(
      formRef,
      {
        id: cleanId,
        title: payload.schema.title.trim(),
        description: payload.schema.description.trim(),
        purpose: payload.schema.purpose,
        ...(payload.eventId ? { eventId: payload.eventId } : {}),
        status: 'published',
        draft: payload.schema,
        latestVersionNumber: nextVersion,
        latestPublishedVersionId: versionId,
        latestPublishedSchema: payload.schema,
        ...(activeContext.sessionId ? { sessionId: activeContext.sessionId } : {}),
        ...(activeContext.sessionLabel ? { sessionLabel: activeContext.sessionLabel } : {}),
        ...(activeContext.configVersionId ? { configVersionId: activeContext.configVersionId } : {}),
        ...(activeContext.configVersionNumber ? { configVersionNumber: activeContext.configVersionNumber } : {}),
        createdByUid: existing.exists() ? existing.data().createdByUid : user.uid,
        createdAt: existing.exists() ? existing.data().createdAt : now,
        updatedAt: now,
        publishedAt: now,
        publishedByUid: user.uid,
      },
      { merge: true },
    );
    await batch.commit();

    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerCtx.role,
      action: 'form.published',
      targetType: 'form',
      targetId: versionId,
      details: { formId: cleanId, versionNumber: nextVersion, title: payload.schema.title },
    });
    return { versionId, versionNumber: nextVersion };
  },

  async submitFormResponse(payload: {
    formId: string;
    eventId?: string;
    roundId?: string;
    participantCode?: string;
    answers: Record<string, unknown>;
    attachments?: AttachmentRef[];
  }): Promise<{ responseId: string; versionId: string }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const [formSnap, memberSnap, activeContext] = await Promise.all([
      getDoc(doc(db, COLLECTIONS.FORM_DEFINITIONS, payload.formId)),
      getDoc(doc(db, COLLECTIONS.MEMBERS, user.uid)),
      getActiveSessionContextSpark(),
    ]);
    if (!formSnap.exists() || formSnap.data().status !== 'published') {
      throw new Error('This form is not currently published for responses.');
    }
    const verId = String(formSnap.data().latestPublishedVersionId || '');
    const verSnap = await getDoc(doc(db, COLLECTIONS.FORM_VERSIONS, verId));
    if (!verSnap.exists()) {
      throw new Error('Published form version snapshot could not be found.');
    }
    const formVer = verSnap.data() as Omit<FormVersion, 'id'>;
    const validation = validateFormSubmission(formVer.schema, payload.answers, payload.attachments || []);
    if (!validation.valid) {
      const firstErr = Object.values(validation.errors)[0];
      throw new Error(firstErr || 'Please check required form responses.');
    }

    const nowMs = Date.now();
    const now = new Date(nowMs).toISOString();
    const retentionExpiresAt = new Date(nowMs + formVer.schema.retentionDays * 86_400_000).toISOString();
    const respRef = doc(collection(db, COLLECTIONS.FORM_RESPONSES));

    await setDoc(respRef, {
      formId: payload.formId,
      formTitle: formVer.formTitle,
      formVersionId: verId,
      formVersionNumber: formVer.versionNumber,
      purpose: formVer.purpose,
      ...(payload.eventId ? { eventId: payload.eventId } : {}),
      ...(payload.roundId ? { roundId: payload.roundId } : {}),
      respondentUid: user.uid,
      respondentName: memberSnap.exists() ? String(memberSnap.data().name || '') : user.email || 'Member',
      ...(payload.participantCode ? { participantCode: payload.participantCode } : {}),
      answers: payload.answers,
      attachments: payload.attachments || [],
      retentionExpiresAt,
      ...(activeContext.sessionId ? { sessionId: activeContext.sessionId } : {}),
      ...(activeContext.sessionLabel ? { sessionLabel: activeContext.sessionLabel } : {}),
      ...(activeContext.configVersionId ? { configVersionId: activeContext.configVersionId } : {}),
      ...(activeContext.configVersionNumber ? { configVersionNumber: activeContext.configVersionNumber } : {}),
      createdAt: now,
    });

    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: memberSnap.exists() ? memberSnap.data().role : 'member',
      action: 'form.submitted',
      targetType: 'form',
      targetId: respRef.id,
      details: { formId: payload.formId, formVersionId: verId },
    });
    return { responseId: respRef.id, versionId: verId };
  },

  // ---------------- Part D: Participant & Team Management ----------------
  async registerForEvent(payload: {
    eventId: string;
    registrationType: 'individual' | 'team';
    teamName?: string;
    teamMembers?: Array<{ uid?: string; name: string; email?: string }>;
    formAnswers?: Record<string, unknown>;
    attachments?: AttachmentRef[];
  }): Promise<{ registrationId: string; participantCode: string; status: RegistrationStatus }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const regId = `${payload.eventId}__${user.uid}`;
    const regRef = doc(db, COLLECTIONS.EVENT_REGISTRATIONS, regId);
    const evRef = doc(db, COLLECTIONS.EVENTS, payload.eventId);
    const slotRef = doc(db, COLLECTIONS.EVENT_SLOTS, payload.eventId);

    const [evSnap, existingReg, memberSnap, activeContext] = await Promise.all([
      getDoc(evRef),
      getDoc(regRef),
      getDoc(doc(db, COLLECTIONS.MEMBERS, user.uid)),
      getActiveSessionContextSpark(),
    ]);

    if (!evSnap.exists()) throw new Error('Event or competition not found.');
    if (existingReg.exists()) throw new Error('You have already registered for this event.');
    if (!memberSnap.exists() || memberSnap.data().status !== 'active') {
      throw new Error('Only active society members may register.');
    }

    const ev = evSnap.data();
    if (ev.publicationStatus && ev.publicationStatus !== 'published') {
      throw new Error('Registration is only available on published events.');
    }
    const nowMs = Date.now();
    if (ev.registrationOpenMs && nowMs < Number(ev.registrationOpenMs)) {
      throw new Error('Registration has not opened yet.');
    }
    if (ev.registrationCloseMs && nowMs > Number(ev.registrationCloseMs)) {
      throw new Error('Registration deadline has passed.');
    }

    if (payload.registrationType === 'team') {
      if (ev.participationMode === 'individual') {
        throw new Error('This event accepts individual entries only.');
      }
      const minSize = Number(ev.teamSizeMin || 1);
      const maxSize = Number(ev.teamSizeMax || 5);
      const rosterCount = (payload.teamMembers || []).filter((m) => m.name.trim()).length;
      if (!payload.teamName?.trim()) throw new Error('Team name is required.');
      if (rosterCount < minSize || rosterCount > maxSize) {
        throw new Error(`Team roster must have between ${minSize} and ${maxSize} members (currently ${rosterCount}).`);
      }
    } else if (ev.participationMode === 'team') {
      throw new Error('This competition accepts team entries only.');
    }

    let formVersionId: string | undefined;
    let formVersionNumber: number | undefined;
    if (ev.registrationFormId) {
      const fSnap = await getDoc(doc(db, COLLECTIONS.FORM_DEFINITIONS, String(ev.registrationFormId)));
      if (!fSnap.exists() || !fSnap.data().latestPublishedVersionId) {
        throw new Error('Linked registration form is not published.');
      }
      formVersionId = String(fSnap.data().latestPublishedVersionId);
      const vSnap = await getDoc(doc(db, COLLECTIONS.FORM_VERSIONS, formVersionId));
      if (!vSnap.exists()) throw new Error('Published registration form version is missing.');
      const formVer = vSnap.data() as Omit<FormVersion, 'id'>;
      formVersionNumber = formVer.versionNumber;
      const check = validateFormSubmission(formVer.schema, payload.formAnswers || {}, payload.attachments || []);
      if (!check.valid) {
        throw new Error(Object.values(check.errors)[0] || 'Check required registration fields.');
      }
    }

    const participantCode = generateParticipantCode();
    const uploadKey = generateOpaqueUploadKey();
    const memberName = String(memberSnap.data().name || user.email || 'Participant');
    const memberEmail = String(memberSnap.data().email || user.email || '');
    const now = new Date().toISOString();

    const teamMembers: TeamMemberEntry[] = (payload.teamMembers || [])
      .filter((m) => m.name.trim())
      .map((m, idx) => ({
        ...(m.uid ? { uid: m.uid } : {}),
        name: m.name.trim(),
        ...(m.email ? { email: m.email.trim() } : {}),
        participantCode: idx === 0 ? participantCode : `${participantCode}-${idx + 1}`,
        isLeader: idx === 0,
      }));

    const provenanceSessionId = ev.sessionId ? String(ev.sessionId) : activeContext.sessionId;
    const provenanceSessionLabel = ev.sessionLabel ? String(ev.sessionLabel) : activeContext.sessionLabel;
    const provenanceConfigId = ev.configVersionId ? String(ev.configVersionId) : activeContext.configVersionId;
    const provenanceConfigNum = ev.configVersionNumber ? Number(ev.configVersionNumber) : activeContext.configVersionNumber;

    const initialStatus = await runTransaction<RegistrationStatus>(db, async (tx) => {
      const [txEvSnap, txRegSnap, txSlotSnap] = await Promise.all([
        tx.get(evRef),
        tx.get(regRef),
        ev.participantLimit && Number(ev.participantLimit) > 0 ? tx.get(slotRef) : Promise.resolve(null),
      ]);
      if (!txEvSnap.exists()) throw new Error('Event or competition not found.');
      if (txRegSnap.exists()) throw new Error('You have already registered for this event.');

      const txEv = txEvSnap.data();
      const limit = Number(txEv.participantLimit || 0);
      let nextStatus: RegistrationStatus = 'pending';

      if (limit > 0) {
        const reservedCount = txSlotSnap?.exists() ? Number(txSlotSnap.data().reservedCount || 0) : 0;
        if (reservedCount < limit) {
          if (txSlotSnap?.exists()) {
            tx.update(slotRef, {
              reservedCount: reservedCount + 1,
              lastRegId: regId,
              updatedAt: now,
            });
          } else {
            tx.set(slotRef, {
              eventId: payload.eventId,
              participantLimit: limit,
              enableWaitlist: Boolean(txEv.enableWaitlist),
              reservedCount: 1,
              lastRegId: regId,
              waitlistCount: 0,
              updatedAt: now,
            });
          }
        } else if (txEv.enableWaitlist) {
          nextStatus = 'waitlisted';
        } else {
          throw new Error('Participant capacity is full and waitlist is disabled.');
        }
      }

      tx.set(regRef, {
        eventId: payload.eventId,
        eventTitle: String(txEv.title || ''),
        uid: user.uid,
        memberName,
        memberEmail,
        participantCode,
        uploadKey,
        registrationType: payload.registrationType,
        ...(payload.registrationType === 'team' ? { teamName: payload.teamName!.trim(), teamMembers } : {}),
        status: nextStatus,
        attendanceStatus: 'unmarked',
        qualifiedRoundIds: [],
        ...(txEv.registrationFormId ? { formId: String(txEv.registrationFormId) } : {}),
        ...(formVersionId ? { formVersionId, formVersionNumber } : {}),
        answers: payload.formAnswers || {},
        ...(provenanceSessionId ? { sessionId: provenanceSessionId } : {}),
        ...(provenanceSessionLabel ? { sessionLabel: provenanceSessionLabel } : {}),
        ...(provenanceConfigId ? { configVersionId: provenanceConfigId } : {}),
        ...(provenanceConfigNum ? { configVersionNumber: provenanceConfigNum } : {}),
        createdAt: now,
        updatedAt: now,
      });

      return nextStatus;
    });

    if (ev.registrationFormId && formVersionId && formVersionNumber) {
      const respRef = doc(collection(db, COLLECTIONS.FORM_RESPONSES));
      await setDoc(respRef, {
        formId: String(ev.registrationFormId),
        formTitle: String(ev.title || ''),
        formVersionId,
        formVersionNumber,
        purpose: 'registration',
        eventId: payload.eventId,
        respondentUid: user.uid,
        respondentName: memberName,
        participantCode,
        answers: payload.formAnswers || {},
        attachments: payload.attachments || [],
        ...(provenanceSessionId ? { sessionId: provenanceSessionId } : {}),
        ...(provenanceSessionLabel ? { sessionLabel: provenanceSessionLabel } : {}),
        ...(provenanceConfigId ? { configVersionId: provenanceConfigId } : {}),
        ...(provenanceConfigNum ? { configVersionNumber: provenanceConfigNum } : {}),
        createdAt: now,
      });
    }

    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: memberSnap.data().role || 'member',
      action: 'event.registered',
      targetType: 'event',
      targetId: regId,
      details: { eventId: payload.eventId, status: initialStatus, registrationType: payload.registrationType },
    });

    return { registrationId: regId, participantCode, status: initialStatus };
  },

  async reviewEventRegistration(payload: {
    registrationId: string;
    decision: Extract<RegistrationStatus, 'approved' | 'rejected' | 'waitlisted' | 'eliminated'>;
    reviewNote?: string;
    qualifiedRoundId?: string;
    eliminatedInRoundId?: string;
  }): Promise<{ success: boolean }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const callerCtx = await assertCallerPermissionSpark(user.uid, 'events.manage');
    const regRef = doc(db, COLLECTIONS.EVENT_REGISTRATIONS, payload.registrationId);
    const snap = await getDoc(regRef);
    if (!snap.exists()) throw new Error('Registration record not found.');
    const cur = snap.data() as EventRegistration;
    const now = new Date().toISOString();

    const qualifiedRoundIds = Array.from(
      new Set([
        ...(cur.qualifiedRoundIds || []),
        ...(payload.qualifiedRoundId ? [payload.qualifiedRoundId] : []),
      ]),
    );

    await updateDoc(regRef, {
      status: payload.decision,
      qualifiedRoundIds,
      ...(payload.eliminatedInRoundId ? { eliminatedInRoundId: payload.eliminatedInRoundId } : {}),
      ...(payload.reviewNote !== undefined ? { reviewNote: payload.reviewNote } : {}),
      reviewedByUid: user.uid,
      reviewedAt: now,
      updatedAt: now,
    });

    const allEventRegsSnap = await getDocs(
      query(collection(db, COLLECTIONS.EVENT_REGISTRATIONS), where('eventId', '==', cur.eventId)),
    );
    const approvedRegistrationCount = allEventRegsSnap.docs.filter(
      (d) => String(d.data().status) === 'approved',
    ).length;
    await updateDoc(doc(db, COLLECTIONS.EVENTS, cur.eventId), {
      approvedRegistrationCount,
      updatedAt: now,
    }).catch(() => {});

    await dispatchInAppNotifications({
      recipientUids: [cur.uid],
      type: 'event_update',
      title: `Registration ${payload.decision.toUpperCase()}: ${cur.eventTitle}`,
      body: payload.reviewNote || `Participant ID: ${cur.participantCode}`,
      actionRoute: '/events',
    });

    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerCtx.role,
      action: 'registration.reviewed',
      targetType: 'event',
      targetId: payload.registrationId,
      details: { decision: payload.decision, eventId: cur.eventId },
    });
    return { success: true };
  },

  async withdrawEventRegistration(payload: { eventId: string }): Promise<{ success: boolean }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const regRef = doc(db, COLLECTIONS.EVENT_REGISTRATIONS, `${payload.eventId}__${user.uid}`);
    await updateDoc(regRef, {
      status: 'withdrawn',
      updatedAt: new Date().toISOString(),
    });
    return { success: true };
  },

  async recordEventAttendance(payload: {
    registrationId: string;
    attendanceStatus: AttendanceStatus;
    awardAttendanceCredits?: boolean;
  }): Promise<{ success: boolean; creditsAwarded: number }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const callerCtx = await assertCallerPermissionSpark(user.uid, 'events.manage');
    const regRef = doc(db, COLLECTIONS.EVENT_REGISTRATIONS, payload.registrationId);
    const snap = await getDoc(regRef);
    if (!snap.exists()) throw new Error('Registration not found.');
    const reg = snap.data() as EventRegistration;
    const evSnap = await getDoc(doc(db, COLLECTIONS.EVENTS, reg.eventId));
    const ev = evSnap.exists() ? evSnap.data() : null;
    const now = new Date().toISOString();

    await updateDoc(regRef, {
      attendanceStatus: payload.attendanceStatus,
      attendanceMarkedAt: now,
      attendanceMarkedByUid: user.uid,
      updatedAt: now,
    });

    let creditsAwarded = 0;
    const attAmount = Number(ev?.creditPolicy?.attendanceCredits || 0);
    if (
      payload.awardAttendanceCredits &&
      payload.attendanceStatus === 'present' &&
      attAmount > 0 &&
      callerCtx.permissions['credits.award']
    ) {
      const creditPolicy = await getCreditPolicySpark();
      const activeContext = await getActiveSessionContextSpark();
      if (callerCtx.role !== 'super_admin' && attAmount > creditPolicy.secretaryMaxAwardPerAction) {
        throw new Error(`Attendance credit exceeds cap (${creditPolicy.secretaryMaxAwardPerAction}).`);
      }
      const txId = `event_att_${reg.eventId}_${reg.uid}`;
      const txRef = doc(db, COLLECTIONS.CREDIT_TRANSACTIONS, txId);
      const memberRef = doc(db, COLLECTIONS.MEMBERS, reg.uid);

      await runTransaction(db, async (tx) => {
        const [existingTx, mSnap] = await Promise.all([tx.get(txRef), tx.get(memberRef)]);
        if (existingTx.exists() || !mSnap.exists()) return;
        const curStats = (mSnap.data().stats || {}) as Record<string, unknown>;
        const prevTotal = Number(curStats.totalCredits || 0);
        tx.set(txRef, {
          memberUid: reg.uid,
          memberName: reg.memberName,
          type: 'event_contribution',
          amount: attAmount,
          eventId: reg.eventId,
          reason: `Verified attendance: ${reg.eventTitle}`,
          issuedByUid: user.uid,
          issuedByRole: callerCtx.role,
          ...(reg.sessionId || activeContext.sessionId ? { sessionId: reg.sessionId || activeContext.sessionId } : {}),
          ...(activeContext.sessionLabel ? { sessionLabel: activeContext.sessionLabel } : {}),
          ...(activeContext.configVersionId ? { configVersionId: activeContext.configVersionId } : {}),
          ...(activeContext.configVersionNumber ? { configVersionNumber: activeContext.configVersionNumber } : {}),
          createdAt: now,
        });
        tx.update(memberRef, {
          stats: {
            ...curStats,
            totalCredits: prevTotal + attAmount,
            eventsParticipated: Number(curStats.eventsParticipated || 0) + 1,
            lastCreditTxId: txId,
          },
          updatedAt: now,
        });
        creditsAwarded = attAmount;
      });
    }

    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerCtx.role,
      action: 'attendance.updated',
      targetType: 'event',
      targetId: payload.registrationId,
      details: { attendanceStatus: payload.attendanceStatus, creditsAwarded },
    });
    return { success: true, creditsAwarded };
  },

  // ---------------- Part E: Rubrics, Entries & Judging Engine ----------------
  async initializeStarterRubrics(): Promise<{ seededCount: number }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const [callerCtx, callerSnap, activeContext] = await Promise.all([
      assertCallerPermissionSpark(user.uid, 'events.manage'),
      getDoc(doc(db, COLLECTIONS.MEMBERS, user.uid)),
      getActiveSessionContextSpark(),
    ]);
    const publisherName = callerSnap.exists() ? String(callerSnap.data().name || '') : user.email || 'Admin';
    const existingSnap = await getDocs(collection(db, COLLECTIONS.JUDGING_RUBRICS));
    const existingIds = new Set(existingSnap.docs.map((d) => d.id));
    const now = new Date().toISOString();

    const batch = writeBatch(db);
    let seededCount = 0;

    for (const item of STARTER_JUDGING_RUBRICS) {
      if (existingIds.has(item.id)) continue;
      const verId = `${item.id}_v0001`;
      batch.set(doc(db, COLLECTIONS.RUBRIC_VERSIONS, verId), {
        rubricId: item.id,
        rubricName: item.definition.name,
        versionNumber: 1,
        changeSummary: 'Initial starter judging rubric',
        definition: item.definition,
        ...(activeContext.sessionId ? { sessionId: activeContext.sessionId } : {}),
        ...(activeContext.sessionLabel ? { sessionLabel: activeContext.sessionLabel } : {}),
        ...(activeContext.configVersionId ? { configVersionId: activeContext.configVersionId } : {}),
        ...(activeContext.configVersionNumber ? { configVersionNumber: activeContext.configVersionNumber } : {}),
        publishedAt: now,
        publishedByUid: user.uid,
        publishedByName: publisherName,
      });
      batch.set(doc(db, COLLECTIONS.JUDGING_RUBRICS, item.id), {
        id: item.id,
        name: item.definition.name,
        description: item.definition.description,
        status: 'published',
        draft: item.definition,
        latestVersionNumber: 1,
        latestPublishedVersionId: verId,
        latestPublishedDefinition: item.definition,
        ...(activeContext.sessionId ? { sessionId: activeContext.sessionId } : {}),
        ...(activeContext.sessionLabel ? { sessionLabel: activeContext.sessionLabel } : {}),
        ...(activeContext.configVersionId ? { configVersionId: activeContext.configVersionId } : {}),
        ...(activeContext.configVersionNumber ? { configVersionNumber: activeContext.configVersionNumber } : {}),
        createdByUid: user.uid,
        createdAt: now,
        updatedAt: now,
      });
      seededCount += 1;
    }

    if (seededCount > 0) {
      await batch.commit();
      await writeAudit({
        actorUid: user.uid,
        actorEmail: user.email,
        actorRole: callerCtx.role,
        action: 'rubric.published',
        targetType: 'competition',
        targetId: 'starter_rubrics',
        details: { seededCount },
      });
    }
    return { seededCount };
  },

  async publishJudgingRubric(payload: {
    rubricId: string;
    definition: JudgingRubricDefinition;
    changeSummary?: string;
  }): Promise<{ versionId: string; versionNumber: number }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const [callerCtx, callerSnap, activeContext] = await Promise.all([
      assertCallerPermissionSpark(user.uid, 'events.manage'),
      getDoc(doc(db, COLLECTIONS.MEMBERS, user.uid)),
      getActiveSessionContextSpark(),
    ]);
    const cleanId = sanitizeId(payload.rubricId, 'rubric');
    const normalized = buildJudgingRubricDefinition(payload.definition);
    const val = validateJudgingRubric(normalized);
    if (!val.valid) throw new Error(val.errors[0]);

    const ref = doc(db, COLLECTIONS.JUDGING_RUBRICS, cleanId);
    const existing = await getDoc(ref);
    const nextVersion = (existing.exists() ? Number(existing.data().latestVersionNumber || 0) : 0) + 1;
    const versionId = `${cleanId}_v${String(nextVersion).padStart(4, '0')}`;
    const publisherName = callerSnap.exists() ? String(callerSnap.data().name || '') : user.email || 'Admin';
    const now = new Date().toISOString();

    const batch = writeBatch(db);
    batch.set(doc(db, COLLECTIONS.RUBRIC_VERSIONS, versionId), {
      rubricId: cleanId,
      rubricName: normalized.name,
      versionNumber: nextVersion,
      changeSummary: payload.changeSummary?.trim().slice(0, 200) || `Published rubric v${nextVersion}`,
      definition: normalized,
      ...(activeContext.sessionId ? { sessionId: activeContext.sessionId } : {}),
      ...(activeContext.sessionLabel ? { sessionLabel: activeContext.sessionLabel } : {}),
      ...(activeContext.configVersionId ? { configVersionId: activeContext.configVersionId } : {}),
      ...(activeContext.configVersionNumber ? { configVersionNumber: activeContext.configVersionNumber } : {}),
      publishedAt: now,
      publishedByUid: user.uid,
      publishedByName: publisherName,
    });
    batch.set(
      ref,
      {
        id: cleanId,
        name: normalized.name,
        description: normalized.description,
        status: 'published',
        draft: normalized,
        latestVersionNumber: nextVersion,
        latestPublishedVersionId: versionId,
        latestPublishedDefinition: normalized,
        ...(activeContext.sessionId ? { sessionId: activeContext.sessionId } : {}),
        ...(activeContext.sessionLabel ? { sessionLabel: activeContext.sessionLabel } : {}),
        ...(activeContext.configVersionId ? { configVersionId: activeContext.configVersionId } : {}),
        ...(activeContext.configVersionNumber ? { configVersionNumber: activeContext.configVersionNumber } : {}),
        createdByUid: existing.exists() ? existing.data().createdByUid : user.uid,
        createdAt: existing.exists() ? existing.data().createdAt : now,
        updatedAt: now,
      },
      { merge: true },
    );
    await batch.commit();

    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerCtx.role,
      action: 'rubric.published',
      targetType: 'competition',
      targetId: versionId,
      details: { rubricId: cleanId, versionNumber: nextVersion, name: normalized.name },
    });
    return { versionId, versionNumber: nextVersion };
  },

  async createCompetitionRoundEntry(payload: {
    eventId: string;
    roundId: string;
    registrationId?: string;
    submissionTitle: string;
    submissionSummary: string;
    externalLinks?: string[];
    attachments?: AttachmentRef[];
    formVersionId?: string;
  }): Promise<{ entryId: string; entryCode: string }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const regId = payload.registrationId || `${payload.eventId}__${user.uid}`;
    const evRef = doc(db, COLLECTIONS.EVENTS, payload.eventId);
    const regRef = doc(db, COLLECTIONS.EVENT_REGISTRATIONS, regId);
    const entryRef = doc(collection(db, COLLECTIONS.COMPETITION_ENTRIES));
    const now = new Date().toISOString();

    const { reg, entryCode } = await runTransaction(db, async (tx) => {
      const [evSnap, regSnap] = await Promise.all([tx.get(evRef), tx.get(regRef)]);
      if (!evSnap.exists()) throw new Error('Competition not found.');
      const evData = evSnap.data();
      if (evData.publicationStatus === 'archived') {
        throw new Error('Archived competitions cannot accept new entries.');
      }
      if (!regSnap.exists()) {
        throw new Error('Approved event registration required before submitting an entry.');
      }
      const regData = regSnap.data() as EventRegistration & {
        submittedEntries?: Record<string, unknown>;
      };
      if (regData.status !== 'approved') {
        throw new Error('Registration must be approved before entering a competition round.');
      }
      if (regData.submittedEntries?.[payload.roundId]) {
        throw new Error('An entry has already been submitted for this round.');
      }

      const rounds = (evData.rounds || []) as CompetitionRoundConfig[];
      const round = rounds.find((r) => r.id === payload.roundId);
      if (!round) throw new Error('Competition round not found.');

      const rand = generateOpaqueToken(5);
      const generatedEntryCode = `ENT-R${round.sortOrder}-${rand}`;
      const anonymous = Boolean(round.anonymousJudging);

      const sanitizedAttachments: AttachmentRef[] = (payload.attachments || []).map((att) => {
        if (!anonymous) return att;
        const { uploadedByUid: _omitted, ...rest } = att;
        return rest;
      });

      tx.set(entryRef, {
        id: entryRef.id,
        eventId: payload.eventId,
        roundId: payload.roundId,
        roundName: round.name,
        entryCode: generatedEntryCode,
        anonymousJudging: anonymous,
        displayLabel: anonymous
          ? `Anonymous Entry #${generatedEntryCode}`
          : regData.teamName
            ? `${regData.teamName} (${regData.participantCode})`
            : `${regData.memberName} (${regData.participantCode})`,
        registrationType: regData.registrationType,
        ...(anonymous
          ? {}
          : {
            participantUid: regData.uid,
            participantLabel: regData.teamName ? `${regData.teamName} — ${regData.memberName}` : regData.memberName,
          }),
        submissionTitle: payload.submissionTitle.trim(),
        submissionSummary: payload.submissionSummary.trim(),
        externalLinks: payload.externalLinks || [],
        attachments: sanitizedAttachments,
        ...(payload.formVersionId ? { formVersionId: payload.formVersionId } : {}),
        assignedJudgeUids: round.assignedJudgeUids || [],
        qualificationStatus: 'submitted',
        submittedAt: now,
        updatedAt: now,
      });

      tx.update(regRef, {
        submittedEntries: {
          ...(regData.submittedEntries || {}),
          [payload.roundId]: { entryId: entryRef.id, entryCode: generatedEntryCode },
        },
        updatedAt: now,
      });

      return { reg: regData, entryCode: generatedEntryCode };
    });

    const callerCtx = await assertCallerPermissionSpark(user.uid, 'events.manage').catch(() => null);
    if (callerCtx) {
      await setDoc(doc(db, COLLECTIONS.EVENT_ENTRY_LINKS, entryRef.id), {
        id: entryRef.id,
        eventId: payload.eventId,
        roundId: payload.roundId,
        entryId: entryRef.id,
        entryCode,
        registrationId: regId,
        participantUid: reg.uid,
        participantCode: reg.participantCode,
        participantName: reg.memberName,
        ...(reg.teamName ? { teamName: reg.teamName } : {}),
        createdAt: now,
      });
    }

    return { entryId: entryRef.id, entryCode };
  },

  async linkEntryIdentityAdmin(payload: {
    entryId: string;
    registrationId: string;
  }): Promise<{ success: boolean }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    await assertCallerPermissionSpark(user.uid, 'events.manage');
    const [entrySnap, regSnap] = await Promise.all([
      getDoc(doc(db, COLLECTIONS.COMPETITION_ENTRIES, payload.entryId)),
      getDoc(doc(db, COLLECTIONS.EVENT_REGISTRATIONS, payload.registrationId)),
    ]);
    if (!entrySnap.exists() || !regSnap.exists()) {
      throw new Error('Entry or registration not found.');
    }
    const entry = entrySnap.data() as CompetitionEntry;
    const reg = regSnap.data() as EventRegistration;
    await setDoc(doc(db, COLLECTIONS.EVENT_ENTRY_LINKS, payload.entryId), {
      id: entry.id,
      eventId: entry.eventId,
      roundId: entry.roundId,
      entryId: payload.entryId,
      entryCode: entry.entryCode,
      registrationId: payload.registrationId,
      participantUid: reg.uid,
      participantCode: reg.participantCode,
      participantName: reg.memberName,
      ...(reg.teamName ? { teamName: reg.teamName } : {}),
      createdAt: new Date().toISOString(),
    });
    return { success: true };
  },

  async submitJudgeScore(payload: {
    eventId: string;
    roundId: string;
    entryId: string;
    criteriaScores: Record<string, number>;
    comments?: string;
    correctionReason?: string;
  }): Promise<{ scoreId: string; rawTotal: number; weightedTotal: number }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const scoreId = `${payload.eventId}__${payload.roundId}__${payload.entryId}__${user.uid}`;
    const scoreRef = doc(db, COLLECTIONS.JUDGE_SCORES, scoreId);

    const [evSnap, entrySnap, existingScoreSnap, memberSnap] = await Promise.all([
      getDoc(doc(db, COLLECTIONS.EVENTS, payload.eventId)),
      getDoc(doc(db, COLLECTIONS.COMPETITION_ENTRIES, payload.entryId)),
      getDoc(scoreRef),
      getDoc(doc(db, COLLECTIONS.MEMBERS, user.uid)),
    ]);
    if (!evSnap.exists()) throw new Error('Event not found.');
    if (!entrySnap.exists()) throw new Error('Competition entry not found.');

    const rounds = (evSnap.data().rounds || []) as CompetitionRoundConfig[];
    const round = rounds.find((r) => r.id === payload.roundId);
    if (!round) throw new Error('Round not found.');
    if (round.scoringStatus !== 'scoring_open') {
      throw new Error(`Scoring is currently "${round.scoringStatus}", not open for submissions.`);
    }
    if (!round.assignedJudgeUids.includes(user.uid)) {
      throw new Error('You are not an assigned judge for this round.');
    }
    const rubric = round.rubricSnapshot;
    if (!rubric) throw new Error('Round has no pinned evaluation rubric.');

    const { rawTotal, weightedTotal, clampedScores } = computeWeightedJudgeScore(
      rubric,
      payload.criteriaScores,
      round.aggregationMethod,
    );

    const isCorrection = existingScoreSnap.exists();
    if (isCorrection && (!payload.correctionReason || payload.correctionReason.trim().length < 3)) {
      throw new Error('Provide a correction reason (minimum 3 characters) when updating a submitted score.');
    }

    const now = new Date().toISOString();
    const judgeName = memberSnap.exists() ? String(memberSnap.data().name || '') : user.email || 'Judge';
    const prevHistory = isCorrection && Array.isArray(existingScoreSnap.data().history)
      ? [...existingScoreSnap.data().history]
      : [];
    prevHistory.push({
      criteriaScores: clampedScores,
      rawTotal,
      weightedTotal,
      ...(payload.comments ? { comments: payload.comments.trim() } : {}),
      ...(isCorrection && payload.correctionReason ? { reason: payload.correctionReason.trim() } : {}),
      actorUid: user.uid,
      timestamp: now,
    });

    await setDoc(scoreRef, {
      id: scoreId,
      eventId: payload.eventId,
      roundId: payload.roundId,
      entryId: payload.entryId,
      entryCode: String(entrySnap.data().entryCode || ''),
      judgeUid: user.uid,
      judgeName,
      rubricId: round.rubricId || 'custom',
      rubricVersionId: round.rubricVersionId || 'pinned_v1',
      rubricVersionNumber: Number(round.rubricVersionNumber || 1),
      criteriaScores: clampedScores,
      rawTotal,
      weightedTotal,
      ...(payload.comments ? { comments: payload.comments.trim() } : {}),
      status: isCorrection ? 'corrected' : 'submitted',
      ...(isCorrection ? { correctionReason: payload.correctionReason!.trim() } : {}),
      submittedAt: isCorrection ? String(existingScoreSnap.data().submittedAt || now) : now,
      updatedAt: now,
      history: prevHistory,
    });

    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: memberSnap.exists() ? memberSnap.data().role : 'member',
      action: isCorrection ? 'judge.score_corrected' : 'judge.score_submitted',
      targetType: 'competition',
      targetId: scoreId,
      details: { weightedTotal, rawTotal, ...(isCorrection ? { reason: payload.correctionReason } : {}) },
    });

    return { scoreId, rawTotal, weightedTotal };
  },

  // ---------------- Part F: Results, Publication, Corrections & Credits ----------------
  async generateDraftCompetitionResult(payload: {
    eventId: string;
    scope: 'round' | 'overall';
    roundId?: string;
  }): Promise<{ resultId: string }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const [callerCtx, activeContext] = await Promise.all([
      assertCallerPermissionSpark(user.uid, 'events.manage'),
      getActiveSessionContextSpark(),
    ]);

    const [evSnap, entriesSnap, scoresSnap, linksSnap, regsSnap, resultsSnap] = await Promise.all([
      getDoc(doc(db, COLLECTIONS.EVENTS, payload.eventId)),
      getDocs(query(collection(db, COLLECTIONS.COMPETITION_ENTRIES), where('eventId', '==', payload.eventId))),
      getDocs(query(collection(db, COLLECTIONS.JUDGE_SCORES), where('eventId', '==', payload.eventId))),
      getDocs(query(collection(db, COLLECTIONS.EVENT_ENTRY_LINKS), where('eventId', '==', payload.eventId))),
      getDocs(query(collection(db, COLLECTIONS.EVENT_REGISTRATIONS), where('eventId', '==', payload.eventId))),
      getDocs(query(collection(db, COLLECTIONS.COMPETITION_RESULTS), where('eventId', '==', payload.eventId))),
    ]);
    if (!evSnap.exists()) throw new Error('Event not found.');
    const ev = evSnap.data();
    if (ev.publicationStatus === 'archived') {
      throw new Error('Archived competition results cannot be regenerated.');
    }
    const rounds = (ev.rounds || []) as CompetitionRoundConfig[];
    const entries = entriesSnap.docs.map((d) => d.data() as CompetitionEntry);
    const scores = scoresSnap.docs.map((d) => d.data() as JudgeScore);

    const linksByEntryId = new Map<string, EventEntryLink>(
      linksSnap.docs.map((d) => {
        const l = d.data() as EventEntryLink;
        return [l.entryId, l];
      }),
    );
    for (const rDoc of regsSnap.docs) {
      const regData = rDoc.data() as EventRegistration & {
        submittedEntries?: Record<string, { entryId?: string; entryCode?: string }>;
      };
      if (!regData.submittedEntries) continue;
      for (const [rId, info] of Object.entries(regData.submittedEntries)) {
        if (info?.entryId && !linksByEntryId.has(info.entryId)) {
          linksByEntryId.set(info.entryId, {
            id: info.entryId,
            eventId: payload.eventId,
            roundId: rId,
            entryId: info.entryId,
            entryCode: String(info.entryCode || ''),
            registrationId: rDoc.id,
            participantUid: regData.uid,
            participantCode: regData.participantCode,
            participantName: regData.memberName,
            ...(regData.teamName ? { teamName: regData.teamName } : {}),
            createdAt: regData.updatedAt,
          });
        }
      }
    }
    const links = Array.from(linksByEntryId.values());

    const resultId = payload.scope === 'overall' ? `${payload.eventId}__overall` : `${payload.eventId}__${payload.roundId}`;
    let rows: CompetitionRankingRow[] = [];
    let roundName: string | undefined;
    let winnerEntryIds: string[] = [];
    let runnerUpEntryIds: string[] = [];
    let thirdPlaceEntryIds: string[] = [];

    if (payload.scope === 'round') {
      const round = rounds.find((r) => r.id === payload.roundId);
      if (!round) throw new Error('Competition round not found.');
      roundName = round.name;
      rows = computeRoundRankings({ entries, scores, round, identityLinks: links }).map((r, i) => ({
        ...r,
        placement: i === 0 ? 'winner' : i === 1 ? 'runner_up' : i === 2 ? 'third_place' : r.qualified ? 'finalist' : 'participant',
      }));
      winnerEntryIds = rows.filter((r) => r.placement === 'winner').map((r) => r.entryId);
      runnerUpEntryIds = rows.filter((r) => r.placement === 'runner_up').map((r) => r.entryId);
      thirdPlaceEntryIds = rows.filter((r) => r.placement === 'third_place').map((r) => r.entryId);
    } else {
      const roundResults = resultsSnap.docs.map((d) => d.data() as CompetitionResult);
      const overall = computeOverallCompetitionRankings(roundResults);
      rows = overall.rows;
      winnerEntryIds = overall.winnerEntryIds;
      runnerUpEntryIds = overall.runnerUpEntryIds;
      thirdPlaceEntryIds = overall.thirdPlaceEntryIds;
    }

    const now = new Date().toISOString();
    await setDoc(doc(db, COLLECTIONS.COMPETITION_RESULTS, resultId), {
      id: resultId,
      eventId: payload.eventId,
      eventTitle: String(ev.title || ''),
      ...(payload.roundId ? { roundId: payload.roundId, roundName } : {}),
      scope: payload.scope,
      status: 'draft',
      rows,
      winnerEntryIds,
      runnerUpEntryIds,
      thirdPlaceEntryIds,
      correctionVersion: 0,
      correctionHistory: [],
      ...(ev.sessionId || activeContext.sessionId ? { sessionId: String(ev.sessionId || activeContext.sessionId) } : {}),
      ...(ev.sessionLabel || activeContext.sessionLabel ? { sessionLabel: String(ev.sessionLabel || activeContext.sessionLabel) } : {}),
      ...(ev.configVersionId || activeContext.configVersionId ? { configVersionId: String(ev.configVersionId || activeContext.configVersionId) } : {}),
      ...(ev.configVersionNumber || activeContext.configVersionNumber ? { configVersionNumber: Number(ev.configVersionNumber || activeContext.configVersionNumber) } : {}),
      createdByUid: user.uid,
      createdAt: now,
      updatedAt: now,
    });

    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerCtx.role,
      action: 'competition.result_drafted',
      targetType: 'competition',
      targetId: resultId,
      details: { scope: payload.scope, rowCount: rows.length },
    });
    return { resultId };
  },

  async approveAndPublishCompetitionResult(payload: {
    resultId: string;
    action: 'approve' | 'publish';
  }): Promise<{ success: boolean }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const [callerCtx, callerSnap] = await Promise.all([
      assertCallerPermissionSpark(user.uid, 'events.manage'),
      getDoc(doc(db, COLLECTIONS.MEMBERS, user.uid)),
    ]);
    const actorName = callerSnap.exists() ? String(callerSnap.data().name || '') : user.email || 'Admin';
    const ref = doc(db, COLLECTIONS.COMPETITION_RESULTS, payload.resultId);
    const snap = await getDoc(ref);
    if (!snap.exists()) throw new Error('Result record not found.');
    const res = snap.data() as CompetitionResult;
    const now = new Date().toISOString();

    if (payload.action === 'approve') {
      await updateDoc(ref, {
        status: 'approved',
        approvedByUid: user.uid,
        approvedByName: actorName,
        approvedAt: now,
        updatedAt: now,
      });
      await writeAudit({
        actorUid: user.uid,
        actorEmail: user.email,
        actorRole: callerCtx.role,
        action: 'competition.result_approved',
        targetType: 'competition',
        targetId: payload.resultId,
        details: { eventId: res.eventId },
      });
    } else {
      await updateDoc(ref, {
        status: 'published',
        approvedByUid: res.approvedByUid || user.uid,
        approvedByName: res.approvedByName || actorName,
        approvedAt: res.approvedAt || now,
        publishedByUid: user.uid,
        publishedByName: actorName,
        publishedAt: now,
        updatedAt: now,
      });
      if (res.roundId) {
        await stage24Api.updateRoundScoringStatus({
          eventId: res.eventId,
          roundId: res.roundId,
          scoringStatus: 'finalized',
        });
      }
      const participantUids = res.rows.map((r) => r.participantUid).filter((x): x is string => Boolean(x));
      if (participantUids.length > 0) {
        await dispatchInAppNotifications({
          recipientUids: participantUids,
          type: 'competition_result',
          title: `Results Published: ${res.eventTitle}`,
          body: res.roundName ? `${res.roundName} official standings are now live.` : 'Official competition results are now published.',
          actionRoute: '/events',
        });
      }
      await writeAudit({
        actorUid: user.uid,
        actorEmail: user.email,
        actorRole: callerCtx.role,
        action: 'competition.result_published',
        targetType: 'competition',
        targetId: payload.resultId,
        details: { eventId: res.eventId, roundId: res.roundId },
      });
    }
    return { success: true };
  },

  async correctPublishedCompetitionResult(payload: {
    resultId: string;
    rows: CompetitionRankingRow[];
    reason: string;
  }): Promise<{ correctionVersion: number }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const [callerCtx, callerSnap] = await Promise.all([
      assertCallerPermissionSpark(user.uid, 'events.manage'),
      getDoc(doc(db, COLLECTIONS.MEMBERS, user.uid)),
    ]);
    if (!payload.reason || payload.reason.trim().length < 5) {
      throw new Error('A documented correction reason (minimum 5 characters) is mandatory.');
    }
    const actorName = callerSnap.exists() ? String(callerSnap.data().name || '') : user.email || 'Admin';
    const ref = doc(db, COLLECTIONS.COMPETITION_RESULTS, payload.resultId);
    const snap = await getDoc(ref);
    if (!snap.exists()) throw new Error('Result record not found.');
    const cur = snap.data() as CompetitionResult;
    const nextVersion = Number(cur.correctionVersion || 0) + 1;
    const now = new Date().toISOString();

    const correctionHistory = Array.isArray(cur.correctionHistory) ? [...cur.correctionHistory] : [];
    correctionHistory.push({
      version: nextVersion,
      reason: payload.reason.trim(),
      editedByUid: user.uid,
      editedByName: actorName,
      timestamp: now,
      previousRows: cur.rows,
    });

    await updateDoc(ref, {
      rows: payload.rows,
      winnerEntryIds: payload.rows.filter((r) => r.placement === 'winner').map((r) => r.entryId),
      runnerUpEntryIds: payload.rows.filter((r) => r.placement === 'runner_up').map((r) => r.entryId),
      thirdPlaceEntryIds: payload.rows.filter((r) => r.placement === 'third_place').map((r) => r.entryId),
      correctionVersion: nextVersion,
      lastCorrectionReason: payload.reason.trim(),
      correctionHistory,
      updatedAt: now,
    });

    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerCtx.role,
      action: 'competition.result_corrected',
      targetType: 'competition',
      targetId: payload.resultId,
      details: { correctionVersion: nextVersion, reason: payload.reason.trim() },
    });
    return { correctionVersion: nextVersion };
  },

  async releaseCompetitionCredits(payload: {
    eventId: string;
    resultId: string;
  }): Promise<{ awardedCount: number }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const [callerCtx, creditPolicy, activeContext] = await Promise.all([
      assertCallerPermissionSpark(user.uid, 'credits.award', 'Credit Award permission is required to release competition credits.'),
      getCreditPolicySpark(),
      getActiveSessionContextSpark(),
    ]);

    const [evSnap, resSnap] = await Promise.all([
      getDoc(doc(db, COLLECTIONS.EVENTS, payload.eventId)),
      getDoc(doc(db, COLLECTIONS.COMPETITION_RESULTS, payload.resultId)),
    ]);
    if (!evSnap.exists() || !resSnap.exists()) throw new Error('Event or result not found.');
    const ev = evSnap.data();
    if (ev.publicationStatus === 'archived') {
      throw new Error('Archived competitions cannot issue new credits.');
    }
    const res = resSnap.data() as CompetitionResult;
    if (res.status !== 'published') {
      throw new Error('Results must be published before competition credits can be released.');
    }

    const cp = (ev.creditPolicy || {}) as Partial<EventCreditPolicy>;
    let awardedCount = 0;
    const now = new Date().toISOString();

    for (const row of res.rows) {
      if (!row.participantUid) continue;
      let amount = Number(cp.participationCredits || 0);
      let label = 'Participation';
      if (row.placement === 'winner' && Number(cp.winnerCredits || 0) > 0) {
        amount = Number(cp.winnerCredits);
        label = 'Winner';
      } else if (row.placement === 'runner_up' && Number(cp.runnerUpCredits || 0) > 0) {
        amount = Number(cp.runnerUpCredits);
        label = 'Runner-Up';
      } else if (row.placement === 'third_place' && Number(cp.thirdPlaceCredits || 0) > 0) {
        amount = Number(cp.thirdPlaceCredits);
        label = 'Third Place';
      }
      if (amount <= 0) continue;
      if (callerCtx.role !== 'super_admin' && amount > creditPolicy.secretaryMaxAwardPerAction) {
        throw new Error(`Credit award (${amount}) exceeds configured limit (${creditPolicy.secretaryMaxAwardPerAction}).`);
      }

      const txId = `comp_${payload.eventId}_${row.placement || 'part'}_${row.participantUid}`;
      const txRef = doc(db, COLLECTIONS.CREDIT_TRANSACTIONS, txId);
      const memberRef = doc(db, COLLECTIONS.MEMBERS, row.participantUid);

      const awarded = await runTransaction(db, async (tx) => {
        const [ex, mSnap] = await Promise.all([tx.get(txRef), tx.get(memberRef)]);
        if (ex.exists() || !mSnap.exists()) return false;
        const curStats = (mSnap.data().stats || {}) as Record<string, unknown>;
        tx.set(txRef, {
          memberUid: row.participantUid,
          memberName: row.displayName,
          type: 'competition_award',
          amount,
          eventId: payload.eventId,
          resultId: payload.resultId,
          reason: `${label} • ${res.eventTitle}`,
          issuedByUid: user.uid,
          issuedByRole: callerCtx.role,
          ...(ev.sessionId || activeContext.sessionId ? { sessionId: ev.sessionId || activeContext.sessionId } : {}),
          ...(ev.sessionLabel || activeContext.sessionLabel ? { sessionLabel: ev.sessionLabel || activeContext.sessionLabel } : {}),
          ...(ev.configVersionId || activeContext.configVersionId ? { configVersionId: ev.configVersionId || activeContext.configVersionId } : {}),
          ...(ev.configVersionNumber || activeContext.configVersionNumber ? { configVersionNumber: ev.configVersionNumber || activeContext.configVersionNumber } : {}),
          createdAt: now,
        });
        tx.update(memberRef, {
          stats: {
            ...curStats,
            totalCredits: Number(curStats.totalCredits || 0) + amount,
            lastCreditTxId: txId,
          },
          updatedAt: now,
        });
        return true;
      });
      if (awarded) awardedCount += 1;
    }

    await updateDoc(doc(db, COLLECTIONS.COMPETITION_RESULTS, payload.resultId), {
      creditsReleasedAt: now,
      creditsReleasedByUid: user.uid,
      updatedAt: now,
    });

    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerCtx.role,
      action: 'competition.credits_released',
      targetType: 'credit',
      targetId: payload.resultId,
      details: { eventId: payload.eventId, awardedCount },
    });

    return { awardedCount };
  },
};
