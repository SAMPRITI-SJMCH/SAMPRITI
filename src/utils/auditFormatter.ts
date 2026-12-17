import type { AuditLogEntry } from '@/types/domain';

export interface FormattedAuditEntry {
  headline: string;
  description: string;
  tone: 'navy' | 'emerald' | 'amber' | 'rose';
}

function str(val: unknown, fallback = ''): string {
  return typeof val === 'string' && val.trim() ? val : fallback;
}

export function formatAuditLogEntry(log: AuditLogEntry): FormattedAuditEntry {
  const details = log.details || {};
  const actor = log.actorEmail || log.actorUid;

  switch (log.action) {
    case 'config.draft_saved':
      return {
        headline: 'Configuration draft saved',
        description: `${actor} saved draft revision #${String(details.draftRevision ?? '?')} (${Array.isArray(details.dirtySections) && details.dirtySections.length > 0
          ? details.dirtySections.join(', ')
          : 'general'
          }).`,
        tone: 'navy',
      };
    case 'config.published':
      return {
        headline: `Published live configuration v${String(details.versionNumber ?? '')}`.trim(),
        description: `${actor} published updated portal settings: "${str(
          details.changeSummary,
          'Configuration update',
        )}".`,
        tone: 'emerald',
      };
    case 'config.rolled_back':
      return {
        headline: `Rolled back portal configuration to v${String(details.targetVersionNumber ?? '')}`.trim(),
        description: `${actor} created live version v${String(
          details.versionNumber ?? '?',
        )} restoring configuration snapshot ${str(details.rolledBackFromVersionId, log.targetId)}.`,
        tone: 'amber',
      };
    case 'member.role_updated':
      return {
        headline: 'Updated member governance role or status',
        description: `${actor} updated account ${log.targetId} to role "${str(
          details.role,
          'member',
        )}" (status: ${str(details.status, 'active')}).`,
        tone: 'amber',
      };
    case 'member.invite_created':
      return {
        headline: 'Issued membership invitation',
        description: `${actor} invited ${str(details.email, log.targetId)} with initial role "${str(
          details.role,
          'member',
        )}".`,
        tone: 'navy',
      };
    case 'member.invite_deleted':
      return {
        headline: 'Revoked pending invitation',
        description: `${actor} removed the unused membership invitation for ${log.targetId}.`,
        tone: 'rose',
      };
    case 'member.self_provisioned':
      return {
        headline: 'Claimed portal membership account',
        description: `${actor} activated their verified member profile with role "${str(
          details.assignedRole,
          'member',
        )}".`,
        tone: 'emerald',
      };
    case 'member.auto_matched_role':
      return {
        headline: 'Claimed verified invite role',
        description: `${actor} verified their email and claimed invited role "${str(
          details.assignedRole,
          'member',
        )}".`,
        tone: 'emerald',
      };
    case 'member.super_admin_succession_nominated':
      return {
        headline: 'Initiated Super Admin handover nomination',
        description: `${actor} nominated ${str(
          details.incomingEmail,
          str(details.incomingUid, log.targetId),
        )} as incoming institutional Super Admin.`,
        tone: 'amber',
      };
    case 'member.super_admin_succession_accepted':
      return {
        headline: 'Completed Super Admin custody handover',
        description: `${actor} accepted institutional custody and transferred governance from outgoing administrator ${str(
          details.outgoingUid,
          'previous custodian',
        )}.`,
        tone: 'emerald',
      };
    case 'member.super_admin_succession_cancelled':
      return {
        headline: 'Cancelled Super Admin handover nomination',
        description: `${actor} cancelled the pending Super Admin custody invitation.`,
        tone: 'rose',
      };
    case 'enrollment.approved':
      return {
        headline: 'Approved member access request',
        description: `${actor} approved access request for ${str(
          details.email,
          log.targetId,
        )} as ${str(details.assignedRole, 'member')}.`,
        tone: 'emerald',
      };
    case 'enrollment.rejected':
      return {
        headline: 'Declined member access request',
        description: `${actor} declined the access request from ${str(details.email, log.targetId)}.`,
        tone: 'rose',
      };
    case 'credit.adjusted': {
      const amt = Number(details.amount || 0);
      return {
        headline: amt >= 0 ? `Awarded +${amt} contribution credits` : `Adjusted ${amt} credits`,
        description: `${actor} recorded ${amt >= 0 ? `+${amt}` : amt} credits for member ${str(
          details.memberUid,
          log.targetId,
        )}: "${str(details.reason, 'Manual ledger adjustment')}".`,
        tone: amt >= 0 ? 'emerald' : 'rose',
      };
    }
    case 'submission.approved':
      return {
        headline: 'Approved member task submission',
        description: `${actor} approved submission ${log.targetId} and awarded ${String(
          details.creditsAwarded ?? 0,
        )} credits to ${str(details.memberUid, 'member')}.`,
        tone: 'emerald',
      };
    case 'submission.revision_required':
    case 'submission.rejected':
    case 'submission.under_review':
      return {
        headline: `Updated submission status (${log.action.split('.')[1].replace('_', ' ')})`,
        description: `${actor} reviewed submission ${log.targetId} for member ${str(
          details.memberUid,
          '',
        )}.`,
        tone: 'amber',
      };
    case 'event.created':
    case 'event.updated':
      return {
        headline: log.action === 'event.created' ? 'Created society event' : 'Updated society event',
        description: `${actor} saved event "${str(details.title, log.targetId)}".`,
        tone: 'navy',
      };
    case 'event.deleted':
      return {
        headline: 'Deleted society event',
        description: `${actor} permanently deleted event ${log.targetId}.`,
        tone: 'rose',
      };
    case 'task.created':
    case 'task.updated':
      return {
        headline: log.action === 'task.created' ? 'Assigned new society task' : 'Updated task details',
        description: `${actor} saved task "${str(details.title, log.targetId)}".`,
        tone: 'navy',
      };
    case 'task.leader_coordinated':
      return {
        headline: 'Team Leader updated task brief',
        description: `${actor} coordinated team brief & instructions for task ${log.targetId}.`,
        tone: 'navy',
      };
    case 'team.leader_updated':
      return {
        headline: 'Team Leader coordinated saved team',
        description: `${actor} updated team "${str(details.name, log.targetId)}" roster (${String(details.memberCount ?? 0)} members).`,
        tone: 'navy',
      };
    case 'project.created':
    case 'project.updated':
    case 'project.coordinator_updated':
      return {
        headline:
          log.action === 'project.created'
            ? 'Created multi-team society project'
            : 'Updated project workspace details',
        description: `${actor} saved project "${str(details.title, log.targetId)}".`,
        tone: 'navy',
      };
    case 'project.completed':
      return {
        headline: 'Approved project final completion',
        description: `${actor} signed off project "${str(details.title, log.targetId)}" (${String(details.overallPercent ?? 100)}% complete).`,
        tone: 'emerald',
      };
    case 'project.archived':
      return {
        headline: 'Archived completed project',
        description: `${actor} archived project "${str(details.title, log.targetId)}" read-only.`,
        tone: 'amber',
      };
    case 'project.duplicated':
      return {
        headline: 'Duplicated project structure cleanly',
        description: `${actor} duplicated blueprint structure into "${str(details.title, log.targetId)}" with fresh zero-credit progress.`,
        tone: 'navy',
      };
    case 'project.milestone_updated':
      return {
        headline: 'Updated project milestone',
        description: `${actor} updated milestone "${str(details.title, log.targetId)}" (${str(details.status, 'planned')}).`,
        tone: 'navy',
      };
    case 'project.template_saved':
      return {
        headline: 'Saved reusable project template',
        description: `${actor} saved project blueprint "${str(details.name, log.targetId)}".`,
        tone: 'navy',
      };
    case 'announcement.published':
      return {
        headline: 'Published society announcement',
        description: `${actor} posted notice "${str(details.title, log.targetId)}".`,
        tone: 'navy',
      };
    case 'announcement.deleted':
      return {
        headline: 'Removed society announcement',
        description: `${actor} deleted announcement ${log.targetId}.`,
        tone: 'rose',
      };
    case 'session.created':
    case 'session.created_and_activated':
      return {
        headline:
          log.action === 'session.created_and_activated'
            ? 'Initialized active academic session'
            : 'Scheduled upcoming academic session',
        description: `${actor} created academic session ${str(details.label, log.targetId)}.`,
        tone: 'emerald',
      };
    case 'session.rollover_preflight_reviewed':
    case 'session.rollover_snapshots_captured':
      return {
        headline:
          log.action === 'session.rollover_snapshots_captured'
            ? 'Captured annual archive snapshots'
            : 'Saved annual rollover checklist progress',
        description: `${actor} updated rollover checkpoint on session ${log.targetId} (target next: ${str(
          details.targetNextSessionId,
          'pending',
        )}).`,
        tone: 'amber',
      };
    case 'session.annual_rollover_completed':
      return {
        headline: 'Completed Annual Session Rollover',
        description: `${actor} archived ${str(
          details.closingSessionId,
          'previous session',
        )} (${String(details.totalSessionCreditsPreserved ?? 0)} session credits preserved) and activated ${str(
          details.nextSessionId,
          log.targetId,
        )}.`,
        tone: 'emerald',
      };
    case 'role.created':
    case 'role.updated':
      return {
        headline: log.action === 'role.created' ? 'Created custom role' : 'Updated custom role permissions',
        description: `${actor} configured custom role "${str(details.name, log.targetId)}".`,
        tone: 'navy',
      };
    case 'role.archived':
      return {
        headline: 'Archived custom society role',
        description: `${actor} archived role "${str(details.roleName, log.targetId)}" and cleared ${String(
          details.clearedMembers ?? 0,
        )} assignments.`,
        tone: 'amber',
      };
    case 'role.member_assigned':
    case 'role.member_revoked':
      return {
        headline:
          log.action === 'role.member_assigned'
            ? 'Assigned custom society role'
            : 'Revoked custom society role',
        description: `${actor} ${log.action === 'role.member_assigned'
          ? `assigned "${str(details.customRoleName, str(details.customRoleId))}" to`
          : 'removed custom role from'
          } member ${log.targetId}.`,
        tone: log.action === 'role.member_assigned' ? 'emerald' : 'amber',
      };
    case 'workflow.defaults_initialized':
      return {
        headline: 'Initialized society workflow templates',
        description: `${actor} loaded ${String(details.seededCount ?? 6)} initial editorial & society workflow templates.`,
        tone: 'emerald',
      };
    case 'workflow.draft_saved':
      return {
        headline: 'Saved workflow template draft',
        description: `${actor} updated draft workflow "${str(details.name, log.targetId)}" (${String(
          details.stageCount ?? 0,
        )} stages).`,
        tone: 'navy',
      };
    case 'workflow.published':
      return {
        headline: `Published workflow v${String(details.versionNumber ?? '')}`.trim(),
        description: `${actor} published immutable workflow version for "${str(details.name, log.targetId)}".`,
        tone: 'emerald',
      };
    case 'workflow.rolled_back':
      return {
        headline: `Rolled back workflow to v${String(details.targetVersionNumber ?? '')}`.trim(),
        description: `${actor} created forward workflow version v${String(details.newVersionNumber ?? '?')} for ${str(
          details.templateId,
          log.targetId,
        )}.`,
        tone: 'amber',
      };
    case 'workflow.archived':
      return {
        headline: 'Archived workflow template',
        description: `${actor} archived workflow template "${str(details.name, log.targetId)}" (historical tasks unaffected).`,
        tone: 'rose',
      };
    case 'event.template_saved':
      return {
        headline: 'Updated event / competition template',
        description: `${actor} saved event blueprint "${str(details.name, log.targetId)}".`,
        tone: 'navy',
      };
    case 'form.draft_saved':
      return {
        headline: 'Saved dynamic form draft',
        description: `${actor} updated form "${str(details.title, log.targetId)}" (${String(details.fieldCount ?? 0)} fields).`,
        tone: 'navy',
      };
    case 'form.published':
      return {
        headline: `Published dynamic form ${details.versionNumber ? `v${String(details.versionNumber)}` : ''}`.trim(),
        description: `${actor} published immutable form snapshot "${str(details.title, log.targetId)}".`,
        tone: 'emerald',
      };
    case 'form.submitted':
      return {
        headline: 'Submitted dynamic form response',
        description: `${actor} submitted response under form version ${str(details.formVersionId, log.targetId)}.`,
        tone: 'navy',
      };
    case 'event.registered':
      return {
        headline: 'Registered for event / competition',
        description: `${actor} registered (${str(details.registrationType, 'individual')}, status: ${str(details.status, 'pending')}).`,
        tone: 'navy',
      };
    case 'registration.reviewed':
      return {
        headline: `Updated participant registration (${str(details.decision, 'reviewed')})`,
        description: `${actor} marked participant registration ${log.targetId} as ${str(details.decision, 'reviewed')}.`,
        tone: details.decision === 'approved' ? 'emerald' : 'amber',
      };
    case 'attendance.updated':
      return {
        headline: 'Recorded participant attendance',
        description: `${actor} marked ${log.targetId} attendance as ${str(details.attendanceStatus, 'present')}${Number(details.creditsAwarded || 0) > 0 ? ` (+${String(details.creditsAwarded)} credits)` : ''}.`,
        tone: 'emerald',
      };
    case 'rubric.published':
      return {
        headline: `Published judging rubric ${details.versionNumber ? `v${String(details.versionNumber)}` : ''}`.trim(),
        description: `${actor} published immutable rubric "${str(details.name, log.targetId)}".`,
        tone: 'emerald',
      };
    case 'judge.score_submitted':
      return {
        headline: 'Submitted judge evaluation score',
        description: `${actor} scored entry ${log.targetId} (${String(details.weightedTotal ?? 0)} weighted points).`,
        tone: 'navy',
      };
    case 'judge.score_corrected':
      return {
        headline: 'Corrected judge evaluation score',
        description: `${actor} updated score ${log.targetId} (${String(details.weightedTotal ?? 0)} pts) — reason: "${str(details.reason, 'Adjustment')}".`,
        tone: 'amber',
      };
    case 'competition.result_drafted':
      return {
        headline: 'Computed draft competition rankings',
        description: `${actor} generated deterministic rankings for ${log.targetId} (${String(details.rowCount ?? 0)} ranked entries).`,
        tone: 'navy',
      };
    case 'competition.result_approved':
      return {
        headline: 'Approved competition results',
        description: `${actor} approved result sheet ${log.targetId} prior to publication.`,
        tone: 'emerald',
      };
    case 'competition.result_published':
      return {
        headline: 'Published competition results',
        description: `${actor} published final competition results ${log.targetId}.`,
        tone: 'emerald',
      };
    case 'competition.result_corrected':
      return {
        headline: `Issued controlled result correction #${String(details.correctionVersion ?? '')}`.trim(),
        description: `${actor} recorded correction on ${log.targetId}: "${str(details.reason, 'Correction logged')}".`,
        tone: 'amber',
      };
    case 'competition.credits_released':
      return {
        headline: 'Released verified competition credits',
        description: `${actor} released verified achievement/participation credits for ${String(details.awardedCount ?? 0)} participants.`,
        tone: 'emerald',
      };
    case 'cms.draft_saved':
      return {
        headline: 'Saved website configuration draft',
        description: `${actor} updated website draft (${str(details.dirtySection, 'site settings')}).`,
        tone: 'navy',
      };
    case 'cms.page_saved':
      return {
        headline: 'Saved website page layout draft',
        description: `${actor} updated page "${str(details.title, log.targetId)}" (/${str(details.slug, '')}).`,
        tone: 'navy',
      };
    case 'cms.page_archived':
      return {
        headline: 'Archived website page',
        description: `${actor} archived website page ${log.targetId} and removed it from navigation.`,
        tone: 'amber',
      };
    case 'cms.release_published':
      return {
        headline: `Published website release v${String(details.releaseNumber ?? '')}`.trim(),
        description: `${actor} published atomic website release (${String(details.pageCount ?? 0)} pages): "${str(details.changeSummary, 'Website release')}".`,
        tone: 'emerald',
      };
    case 'cms.release_rolled_back':
      return {
        headline: `Rolled back public website to release #${String(details.releaseNumber ?? '')}`.trim(),
        description: `${actor} restored historical release ${str(details.rolledBackFromReleaseId, log.targetId)}: "${str(details.reason, 'Rollback')}".`,
        tone: 'amber',
      };
    case 'cms.publication_published':
    case 'cms.publication_saved':
      return {
        headline: log.action === 'cms.publication_published' ? 'Published society publication' : 'Saved publication draft',
        description: `${actor} saved "${str(details.title, log.targetId)}" (${str(details.status, 'draft')}).`,
        tone: log.action === 'cms.publication_published' ? 'emerald' : 'navy',
      };
    case 'cms.board_published':
    case 'cms.board_saved':
      return {
        headline: log.action === 'cms.board_published' ? 'Published editorial board snapshot' : 'Saved editorial board draft',
        description: `${actor} updated board "${str(details.title, log.targetId)}" (${String(details.memberCount ?? 0)} public profiles).`,
        tone: log.action === 'cms.board_published' ? 'emerald' : 'navy',
      };
    case 'cms.media_uploaded':
    case 'cms.media_published':
    case 'cms.media_deleted':
      return {
        headline:
          log.action === 'cms.media_published'
            ? 'Published media asset'
            : log.action === 'cms.media_deleted'
              ? 'Removed unused media asset'
              : 'Uploaded CMS media asset',
        description: `${actor} updated media asset ${log.targetId}.`,
        tone: log.action === 'cms.media_deleted' ? 'rose' : 'navy',
      };
    case 'cms.public_content_updated':
      return {
        headline: 'Updated curated public website feed',
        description: `${actor} updated public ${str(details.projectionType, 'content')} showcase (${log.targetId}).`,
        tone: 'navy',
      };
    case 'continuity.backup_exported':
      return {
        headline: 'Exported institutional backup bundle',
        description: `${actor} exported ${String(details.totalRecords ?? 0)} records (${str(details.format, 'json').toUpperCase()}) with integrity checksum verification.`,
        tone: 'emerald',
      };
    case 'continuity.recovery_executed':
      return {
        headline: 'Restored configuration drafts from backup',
        description: `${actor} restored ${String(details.restoredCount ?? 0)} non-destructive draft targets from backup ${str(details.backupId, log.targetId)}.`,
        tone: 'amber',
      };
    case 'continuity.recovery_aborted':
      return {
        headline: 'Recovery interrupted or aborted safely',
        description: `${actor} recorded an interrupted/aborted recovery (${str(details.backupId, log.targetId)}) without altering custody, ledger, or archives.`,
        tone: 'rose',
      };
    case 'continuity.handover_saved':
    case 'continuity.handover_completed':
      return {
        headline:
          log.action === 'continuity.handover_completed'
            ? 'Completed annual institutional handover record'
            : 'Updated annual handover checklist progress',
        description: `${actor} recorded handover state for session ${str(details.sessionId, log.targetId)}.`,
        tone: log.action === 'continuity.handover_completed' ? 'emerald' : 'navy',
      };
    case 'continuity.asset_updated':
    case 'continuity.asset_deleted':
      return {
        headline:
          log.action === 'continuity.asset_deleted'
            ? 'Removed institutional asset record'
            : 'Updated Institutional Asset Register entry',
        description: `${actor} updated institutional register entry "${str(details.name, log.targetId)}".`,
        tone: log.action === 'continuity.asset_deleted' ? 'rose' : 'navy',
      };
    case 'continuity.institutional_export':
      return {
        headline: `Generated Institutional Export (${str(details.mode, 'export')})`,
        description: `${actor} recorded export manifest ${log.targetId} (${str(details.availabilityStatus, 'client')}).`,
        tone: 'emerald',
      };
    default:
      return {
        headline: log.action.replace(/[._]/g, ' '),
        description: `${actor} acted on ${log.targetType} (${log.targetId}).`,
        tone: 'navy',
      };
  }
}
