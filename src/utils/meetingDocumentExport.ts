import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import { formatDateInTimezone } from '@/utils/deadlineEngine';
import { formatDateTimeInTimezone, sanitizeCsvCell } from '@/utils/meetingEngine';
import type {
  MeetingActionItemRecord,
  MeetingAttendanceRecord,
  MeetingConfigSettings,
  MeetingMinutesRecord,
  MeetingRecord,
  MeetingResolutionRecord,
  RoomUsageRegisterRecord,
} from '@/types/domain';

export type OfficialMeetingDocumentType =
  | 'meeting_notice'
  | 'meeting_agenda'
  | 'attendance_sheet'
  | 'minutes_of_meeting'
  | 'resolution_summary'
  | 'followup_action_report'
  | 'room_usage_register'
  | 'participation_report';

export async function generateMeetingQrDataUrl(payloadUrl: string): Promise<string> {
  return QRCode.toDataURL(payloadUrl, {
    width: 260,
    margin: 2,
    color: {
      dark: '#102542',
      light: '#FFFFFF',
    },
  });
}

function addDocumentHeader(params: {
  doc: jsPDF;
  config: MeetingConfigSettings;
  meeting: MeetingRecord;
  documentTitle: string;
  isDraft: boolean;
}) {
  const { doc, config, meeting, documentTitle, isDraft } = params;
  doc.setFont('times', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(16, 37, 66);
  doc.text(config.documentInstitutionHeader || 'SAMPRITI — JOURNAL SOCIETY', 105, 16, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    config.documentInstitutionSubheader || 'SHRI JAGANNATH MEDICAL COLLEGE & HOSPITAL, PURI',
    105,
    22,
    { align: 'center' },
  );

  doc.setDrawColor(216, 195, 158);
  doc.setLineWidth(0.6);
  doc.line(15, 25, 195, 25);

  doc.setFont('times', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(16, 37, 66);
  doc.text(documentTitle.toUpperCase(), 15, 33);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(51, 65, 85);
  doc.text(`Ref: ${meeting.referenceNumber}   |   Session: ${meeting.sessionLabel || meeting.sessionId || 'Active Term'}`, 15, 39);
  doc.text(`Date: ${formatDateInTimezone(meeting.startAt, meeting.timezone)}   |   Venue: ${meeting.venueName}`, 15, 44);

  if (isDraft) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(28);
    doc.setTextColor(226, 232, 240);
    doc.text('DRAFT — UNAPPROVED', 105, 150, { align: 'center', angle: 30 });
    doc.setTextColor(15, 23, 42);
  }
}

function finalizeFooters(doc: jsPDF) {
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i += 1) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `SAMPRITI Institutional Record • Account approvals represent internal governance sign-off (not certified digital signatures).`,
      15,
      286,
    );
    doc.text(`Page ${i} of ${totalPages}`, 195, 286, { align: 'right' });
  }
}

export function exportOfficialMeetingPdf(params: {
  docType: OfficialMeetingDocumentType;
  meeting: MeetingRecord;
  config: MeetingConfigSettings;
  attendance: MeetingAttendanceRecord[];
  minutes: MeetingMinutesRecord | null;
  resolutions: MeetingResolutionRecord[];
  actionItems: MeetingActionItemRecord[];
  roomRegister: RoomUsageRegisterRecord | null;
}): void {
  const { docType, meeting, config, attendance, minutes, resolutions, actionItems, roomRegister } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  const isDraft =
    docType === 'minutes_of_meeting'
      ? !minutes || (minutes.status !== 'approved' && minutes.status !== 'finalized')
      : meeting.status === 'draft' || meeting.status === 'proposed' || meeting.status === 'awaiting_approval';

  const titles: Record<OfficialMeetingDocumentType, string> = {
    meeting_notice: 'Official Meeting Notice',
    meeting_agenda: 'Meeting Agenda',
    attendance_sheet: 'Official Attendance Sheet',
    minutes_of_meeting: 'Minutes of Meeting',
    resolution_summary: 'Resolution & Decision Summary',
    followup_action_report: 'Follow-up Action Report',
    room_usage_register: 'Journal Society Room Usage Register',
    participation_report: 'Meeting Participation Report',
  };

  addDocumentHeader({
    doc,
    config,
    meeting,
    documentTitle: titles[docType],
    isDraft,
  });

  let y = 53;
  const writeWrapped = (text: string, fontSize = 9.5, bold = false) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(fontSize);
    doc.setTextColor(15, 23, 42);
    const lines = doc.splitTextToSize(text, 178);
    for (const line of lines) {
      if (y > 268) {
        doc.addPage();
        y = 20;
      }
      doc.text(line, 15, y);
      y += fontSize * 0.48 + 1;
    }
    y += 1.5;
  };

  writeWrapped(`Meeting Title: ${meeting.title}`, 10.5, true);
  writeWrapped(`Category: ${meeting.categoryLabel}   •   Format: ${meeting.format.toUpperCase()}   •   Organizer: ${meeting.organizerName}`);
  writeWrapped(`Schedule: ${formatDateTimeInTimezone(meeting.startAt, meeting.timezone)} to ${formatDateTimeInTimezone(meeting.endAt, meeting.timezone)}`);

  if (docType === 'meeting_notice') {
    writeWrapped(`Purpose: ${meeting.purpose}`);
    writeWrapped(`Invited Participants: ${meeting.invitedUids.length} member(s)`);
    if (meeting.supportingNotes) writeWrapped(`Notes: ${meeting.supportingNotes}`);
  } else if (docType === 'meeting_agenda') {
    writeWrapped('Agenda Items:', 10, true);
    meeting.agendaItems
      .filter((a) => a.approvalState === 'approved')
      .forEach((a, idx) => {
        writeWrapped(
          `${idx + 1}. ${a.title} (${a.estimatedMinutes} min) — ${a.presenterName || 'TBD'} [${a.status}]`,
          9.5,
          true,
        );
        if (a.description) writeWrapped(`   ${a.description}`, 9);
      });
  } else if (docType === 'attendance_sheet' || docType === 'participation_report') {
    writeWrapped(`Attendance Session Status: ${meeting.attendanceStatus.toUpperCase()}`, 10, true);
    attendance.forEach((rec, idx) => {
      writeWrapped(
        `${idx + 1}. ${rec.memberName} (${rec.memberDesignation || 'Member'}) — ${rec.status.toUpperCase()} via ${rec.method} [${rec.verificationStatus}]${rec.creditsAwarded ? ` (+${rec.creditsAwarded} credits)` : ''}`,
      );
    });
  } else if (docType === 'minutes_of_meeting') {
    const presentNames = attendance.filter((a) => a.status === 'present' || a.status === 'late').map((a) => a.memberName);
    const absentNames = attendance.filter((a) => a.status === 'absent' || a.status === 'excused').map((a) => a.memberName);
    writeWrapped(`Prepared By: ${minutes?.preparedByName || meeting.organizerName}   •   Version: v${minutes?.currentVersion || 1}`, 9.5, true);
    writeWrapped(`Members Present (${presentNames.length}): ${presentNames.join(', ') || 'None recorded'}`);
    writeWrapped(`Members Absent (${absentNames.length}): ${absentNames.join(', ') || 'None recorded'}`);
    writeWrapped('Summary:', 10, true);
    writeWrapped(minutes?.summary || 'No summary recorded.');
    writeWrapped('Discussion Notes:', 10, true);
    writeWrapped(minutes?.discussionNotes || 'No discussion notes recorded.');
    writeWrapped('Decisions Taken:', 10, true);
    writeWrapped(minutes?.decisionsTaken || 'No decisions recorded.');
    if (minutes?.deferredMatters) {
      writeWrapped('Deferred Matters:', 10, true);
      writeWrapped(minutes.deferredMatters);
    }
    if (minutes?.approvalSlots?.length) {
      writeWrapped('Approval Sign-Offs:', 10, true);
      minutes.approvalSlots.forEach((s) => {
        writeWrapped(`- ${s.label}: ${s.status.toUpperCase()}${s.actorName ? ` by ${s.actorName}` : ''}`);
      });
    }
  } else if (docType === 'resolution_summary') {
    writeWrapped(`Resolutions Recorded (${resolutions.length}):`, 10, true);
    resolutions.forEach((r) => {
      writeWrapped(`${r.referenceNumber} — ${r.title} [${r.status.toUpperCase()}]`, 9.5, true);
      writeWrapped(r.decisionText);
    });
  } else if (docType === 'followup_action_report') {
    writeWrapped(`Action Items (${actionItems.length}):`, 10, true);
    actionItems.forEach((a, idx) => {
      writeWrapped(
        `${idx + 1}. ${a.title} — Assignee: ${a.responsibleName} | Due: ${formatDateInTimezone(a.dueDate, meeting.timezone)} | Status: ${a.status}${a.linkedTaskId ? ` (Task: ${a.linkedTaskId})` : ''}`,
      );
    });
  } else if (docType === 'room_usage_register') {
    writeWrapped(
      'Institutional Notice: Digital register supplements the physical Library Register and does not replace official college authorization.',
      9,
      true,
    );
    if (roomRegister) {
      writeWrapped(`Room: ${roomRegister.roomName} | Officer: ${roomRegister.responsibleOfficerName}`);
      writeWrapped(`Planned Entry/Exit: ${roomRegister.plannedEntryTime} – ${roomRegister.plannedExitTime}`);
      writeWrapped(`Actual Entry/Exit: ${roomRegister.actualEntryTime || '—'} – ${roomRegister.actualExitTime || '—'}`);
      writeWrapped(`Expected Participants: ${roomRegister.expectedParticipants} | Actual Attendance: ${roomRegister.actualAttendanceCount}`);
      writeWrapped(`Library Assistant Informed: ${roomRegister.libraryAssistantInformed ? 'Yes' : 'No'} | Physical Register Completed: ${roomRegister.physicalRegisterCompleted ? 'Yes' : 'No'}`);
      writeWrapped(`Key Collected: ${roomRegister.keyCollected ? 'Yes' : 'No'} | Key Returned: ${roomRegister.keyReturned ? 'Yes' : 'No'} | Room Condition Confirmed: ${roomRegister.roomConditionConfirmed ? 'Yes' : 'No'}`);
      if (roomRegister.remarks) writeWrapped(`Remarks: ${roomRegister.remarks}`);
    } else {
      writeWrapped('No room usage register entry recorded yet for this meeting.');
    }
  }

  if (y > 240) {
    doc.addPage();
    y = 25;
  }
  y += 8;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text('_____________________________', 15, y);
  doc.text('_____________________________', 125, y);
  y += 5;
  doc.text('Secretary / Organizer', 15, y);
  doc.text('Chairperson / Super Admin', 125, y);

  finalizeFooters(doc);
  doc.save(`${meeting.referenceNumber.replace(/[/\\]/g, '-')}-${docType}.pdf`);
}

export function buildMeetingAttendanceCsv(
  meeting: MeetingRecord,
  attendance: MeetingAttendanceRecord[],
): string {
  const headers = ['Meeting Ref', 'Member Name', 'Designation', 'Status', 'Method', 'Verification', 'Credits Awarded', 'Checked In At'];
  const rows = attendance.map((a) => [
    meeting.referenceNumber,
    a.memberName,
    a.memberDesignation || '',
    a.status,
    a.method,
    a.verificationStatus,
    a.creditsAwarded ?? 0,
    a.checkedInAt || '',
  ]);
  return [headers, ...rows].map((r) => r.map(sanitizeCsvCell).join(',')).join('\r\n') + '\r\n';
}

export function buildMeetingResolutionsCsv(resolutions: MeetingResolutionRecord[]): string {
  const headers = ['Resolution Ref', 'Meeting Ref', 'Title', 'Status', 'Proposed By', 'Responsible', 'Deadline', 'Decision'];
  const rows = resolutions.map((r) => [
    r.referenceNumber,
    r.meetingRef,
    r.title,
    r.status,
    r.proposedByName,
    r.responsibleName || r.responsibleTeamName || '',
    r.deadline || '',
    r.decisionText,
  ]);
  return [headers, ...rows].map((r) => r.map(sanitizeCsvCell).join(',')).join('\r\n') + '\r\n';
}
