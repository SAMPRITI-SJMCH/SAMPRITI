import { adminDb, COLLECTIONS, DEFAULT_CREDIT_POLICY } from './helpers.js';

export async function recalculateMemberStats(uid: string): Promise<void> {
  const memberRef = adminDb.collection(COLLECTIONS.MEMBERS).doc(uid);
  const [memberSnap, tasksSnap, txSnap, eventsSnap, policySnap] = await Promise.all([
    memberRef.get(),
    adminDb.collection(COLLECTIONS.TASKS).where('assignedTo', 'array-contains', uid).get(),
    adminDb.collection(COLLECTIONS.CREDIT_TRANSACTIONS).where('memberUid', '==', uid).get(),
    adminDb.collection(COLLECTIONS.EVENTS).where('organizerUids', 'array-contains', uid).get(),
    adminDb.collection(COLLECTIONS.SYSTEM_SETTINGS).doc('credit_policy').get(),
  ]);

  if (!memberSnap.exists) return;

  let completedTasks = 0;
  let pendingTasks = 0;
  let overdueTasks = 0;
  const nowMs = Date.now();

  for (const doc of tasksSnap.docs) {
    const data = doc.data();
    const state = (data.assigneeStates || {})[uid] || { status: 'assigned' };
    const status = String(state.status || 'assigned');
    if (status === 'approved') {
      completedTasks += 1;
    } else {
      pendingTasks += 1;
      const deadlineMs = new Date(String(data.deadline || '')).getTime();
      if (
        !Number.isNaN(deadlineMs) &&
        nowMs > deadlineMs &&
        status !== 'submitted' &&
        status !== 'under_review'
      ) {
        overdueTasks += 1;
      }
    }
  }

  const totalTasks = completedTasks + pendingTasks;
  const completionRate = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

  let totalCredits = 0;
  for (const doc of txSnap.docs) {
    totalCredits += Number(doc.data().amount || 0);
  }
  totalCredits = Math.max(0, totalCredits);

  const policy = policySnap.exists
    ? { ...DEFAULT_CREDIT_POLICY, ...(policySnap.data() || {}) }
    : DEFAULT_CREDIT_POLICY;

  const existingAchievements: Array<Record<string, unknown>> = Array.isArray(
    memberSnap.data()?.achievements,
  )
    ? memberSnap.data()!.achievements
    : [];
  const existingCodes = new Set(existingAchievements.map((a) => String(a.badgeCode)));
  const updatedAchievements = [...existingAchievements];
  const nowIso = new Date().toISOString();

  for (const milestone of policy.achievementMilestones || []) {
    if (existingCodes.has(milestone.badgeCode)) continue;
    const meetsCredits =
      milestone.minCredits !== undefined && totalCredits >= milestone.minCredits;
    const meetsTasks =
      milestone.minCompletedTasks !== undefined && completedTasks >= milestone.minCompletedTasks;

    if (meetsCredits || meetsTasks) {
      updatedAchievements.push({
        id: `${milestone.badgeCode}_${Date.now()}`,
        badgeCode: milestone.badgeCode,
        title: milestone.title,
        description: milestone.description,
        earnedAt: nowIso,
      });
    }
  }

  await memberRef.update({
    stats: {
      totalCredits,
      completedTasks,
      pendingTasks,
      overdueTasks,
      completionRate,
      eventsParticipated: eventsSnap.size,
    },
    achievements: updatedAchievements,
    updatedAt: nowIso,
  });
}
