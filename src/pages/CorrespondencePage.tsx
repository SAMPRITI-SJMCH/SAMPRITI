import { useCallback, useState, type FormEvent } from 'react';
import type { QueryDocumentSnapshot } from 'firebase/firestore';
import { useAuth } from '@/contexts/AuthContext';
import { useConfiguration } from '@/contexts/ConfigurationContext';
import { usePortalData } from '@/contexts/PortalDataContext';
import { DEFAULT_CREDENTIALS_CONFIG } from '@/config/defaultPortalConfig';
import { actionButton, CredentialHistory, field, panel, RegisterFeedback, useCredentialRegister } from '@/components/credentials/CredentialRegister';
import { LetterPdfButton } from '@/components/credentials/LetterPdfButton';
import {
  actOnLetter, createOfficialLetter, getIssuedLetter, getOfficialLetter, memberLettersPage, officerLettersPage,
  type LetterAction,
} from '@/services/db/correspondence.repo';
import type { LetterConfidentialityLevel, OfficialLetterRecord, OfficialLetterSnapshotVersion } from '@/types/domain';

function letterFields(subject: string, body: string) {
  const bodyParagraphs = body.trim().split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean);
  if (!subject.trim() || !bodyParagraphs.length || bodyParagraphs.length > 20 || body.length > 12000) {
    throw new Error('Enter a subject and up to 20 paragraphs with no more than 12,000 characters in total.');
  }
  return { subject: subject.trim(), bodyParagraphs };
}

function MemberLetter({ snapshot }: { snapshot: OfficialLetterSnapshotVersion }) {
  const [current, setCurrent] = useState<OfficialLetterRecord | null>();
  const [expanded, setExpanded] = useState(false);
  async function open() {
    setExpanded(!expanded);
    if (!expanded) setCurrent(await getOfficialLetter(snapshot.letterId).catch(() => null));
  }
  return <article className={panel}>
    <h3 className="break-words font-bold text-navy-900">{snapshot.subject}</h3>
    <p className="break-words text-sm">{snapshot.referenceNumber} · {snapshot.sessionLabel}</p>
    <button className={actionButton} onClick={() => void open()}>{expanded ? 'Close letter' : 'Open letter'}</button>
    {expanded && <>
      <p className="whitespace-pre-wrap break-words text-sm">{snapshot.bodyParagraphs.join('\n\n')}</p>
      {current && <><p className="text-sm">Status {current.status}</p><CredentialHistory entries={current.history} /></>}
      <LetterPdfButton load={async () => {
        const [letter, lifecycle] = await Promise.all([getIssuedLetter(snapshot.letterId), getOfficialLetter(snapshot.letterId).catch(() => null)]);
        return { letter, status: lifecycle?.status || 'status unavailable' };
      }} />
    </>}
  </article>;
}

export function MemberCorrespondence() {
  const { identity } = useAuth();
  const uid = identity?.uid || '';
  const load = useCallback((cursor: QueryDocumentSnapshot | null) => memberLettersPage(uid, cursor), [uid]);
  const register = useCredentialRegister(load);
  const [search, setSearch] = useState('');
  const [session, setSession] = useState('');
  const letters = register.rows.filter((item) => (!session || item.sessionId === session)
    && `${item.subject} ${item.referenceNumber}`.toLowerCase().includes(search.trim().toLowerCase()));
  return <div className="space-y-3">
    <RegisterFeedback error={register.error} message={register.message} />
    <div className="grid gap-2 sm:grid-cols-2">
      <label>Search my letters<input className={field} value={search} onChange={(e) => setSearch(e.target.value)} /></label>
      <label>Academic session<select className={field} value={session} onChange={(e) => setSession(e.target.value)}>
        <option value="">All loaded sessions</option>
        {[...new Map(register.rows.map((letter) => [letter.sessionId, letter.sessionLabel]))].map(([id, label]) =>
          <option key={id} value={id}>{label}</option>)}
      </select></label>
    </div>
    {!letters.length && <p className={panel}>{register.loading ? 'Loading correspondence…' : 'No issued letters match this view.'}</p>}
    {letters.map((snapshot) => <MemberLetter key={snapshot.id} snapshot={snapshot} />)}
    {register.cursor && <button className={actionButton} onClick={register.more} disabled={register.loading}>Load more letters</button>}
  </div>;
}

function OfficerCorrespondence() {
  const { identity } = useAuth();
  const { activeSession, hasPermission, members } = usePortalData();
  const { publishedConfig } = useConfiguration();
  const cfg = publishedConfig.credentialsConfig ?? DEFAULT_CREDENTIALS_CONFIG;
  const classificationLabels = {
    ...DEFAULT_CREDENTIALS_CONFIG.correspondenceClassificationLabels!,
    ...cfg.correspondenceClassificationLabels,
  };
  const templates = (cfg.correspondenceTemplates ?? DEFAULT_CREDENTIALS_CONFIG.correspondenceTemplates ?? []).filter((item) => item.enabled);
  const canPrepare = hasPermission('letters.prepare');
  const canApprove = hasPermission('letters.approve');
  const canIssue = hasPermission('letters.issue');
  const executive = hasPermission('letters.executive');
  const actor = { uid: identity?.uid || '', name: identity?.displayName || 'Authorized officer' };
  const load = useCallback((cursor: QueryDocumentSnapshot | null) => officerLettersPage(executive, cursor), [executive]);
  const register = useCredentialRegister(load);
  const [templateKey, setTemplateKey] = useState('');
  const [newLetter, setNewLetter] = useState(false);
  const [replacement, setReplacement] = useState<OfficialLetterRecord>();
  const [selected, setSelected] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [reason, setReason] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [levelFilter, setLevelFilter] = useState('');
  const [sessionFilter, setSessionFilter] = useState('');

  const list = register.rows.filter((item) => (!levelFilter || item.confidentialityLevel === levelFilter)
    && (!sessionFilter || item.sessionId === sessionFilter)
    && (!statusFilter || item.status === statusFilter)
    && `${item.subject} ${item.recipientName} ${item.referenceNumber || ''}`.toLowerCase().includes(search.trim().toLowerCase()));

  function openDraft(original?: OfficialLetterRecord) {
    setReplacement(original); setNewLetter(true);
    setTemplateKey(original?.letterType ?? '');
    setSubject(original?.subject ?? '');
    setBody(original?.bodyParagraphs.join('\n\n') ?? '');
    setSelected('');
  }

  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const template = templates.find((item) => item.key === templateKey);
    const recipient = members.find((member) => member.uid === form.get('recipient') && member.status === 'active');
    const recipientUid = replacement?.recipientUid || recipient?.uid;
    const sessionId = activeSession?.id || publishedConfig.session.academicCycle;
    const saved = await register.perform(async () => {
      if ((!template && !replacement) || !recipientUid) throw new Error('Select an active recipient and a correspondence template.');
      const letterhead = {
        heading: cfg.institutionHeader || publishedConfig.branding.societyName,
        subheading: cfg.institutionSubheader,
        footer: cfg.brandingKit?.defaultFooterWording || '',
        color: /^#[a-f\d]{6}$/i.test(cfg.brandingKit?.primaryColorHex || '') ? cfg.brandingKit!.primaryColorHex : '#102542',
      };
      const letterId = await createOfficialLetter({
        ...letterFields(subject, body),
        sessionId, sessionLabel: activeSession?.label || sessionId,
        letterType: template?.key ?? replacement!.letterType,
        templateId: template?.key ?? replacement!.templateId,
        templateVersionId: `config_${publishedConfig.publishedVersionNumber}_${template?.key ?? replacement!.letterType}`,
        templateLabel: template?.label || replacement?.templateLabel || replacement!.letterType,
        letterhead,
        recipientUid, recipientName: replacement?.recipientName || recipient!.name,
        confidentialityLevel: replacement?.confidentialityLevel || form.get('level') as LetterConfidentialityLevel,
        signatoriesSnapshot: (cfg.sessionSignatories[sessionId] || []).filter((item) => item.active).map((item) => ({
          slotId: item.slotId, label: item.label, designation: item.designation, displayName: item.displayName || item.label,
        })),
        ...(replacement ? { supersedesId: replacement.id } : {}),
      }, actor);
      setSelected(letterId);
    }, 'Letter draft saved.');
    if (saved) setNewLetter(false);
  }

  async function change(letter: OfficialLetterRecord, action: LetterAction, label: string) {
    await register.perform(() => actOnLetter(letter.id, action, actor,
      action === 'save' || action === 'submit' ? letterFields(subject, body) : undefined,
      action === 'revoke' || action === 'revise' ? reason : undefined), label);
  }

  return <div className="space-y-4">
    {canPrepare && cfg.enabled && <button className={actionButton} onClick={() => newLetter ? setNewLetter(false) : openDraft()}>
      {newLetter ? 'Close letter form' : 'New letter'}
    </button>}
    <RegisterFeedback error={register.error} message={register.message} />
    {newLetter && <form className={panel} onSubmit={(e) => void create(e)}>
      <h2 className="font-bold">{replacement ? 'Prepare replacement letter' : 'Prepare letter draft'}</h2>
      {replacement ? <p className="text-sm">{replacement.referenceNumber} · {replacement.recipientName}</p> :
        <div className="grid gap-3 sm:grid-cols-3">
          <label>Letter template<select className={field} required value={templateKey} onChange={(e) => {
            const template = templates.find((item) => item.key === e.target.value);
            setTemplateKey(e.target.value); setSubject(template?.subject || ''); setBody(template?.body || '');
          }}><option value="">Select template</option>{templates.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}</select></label>
          <label>Letter recipient<select name="recipient" className={field} required defaultValue="">
            <option value="">Select member</option>{members.filter((item) => item.status === 'active').map((item) => <option value={item.uid} key={item.uid}>{item.name}</option>)}
          </select></label>
          <label>Confidentiality<select name="level" className={field}>
            <option value="recipient_and_officers">{classificationLabels.recipient_and_officers}</option>
            <option value="officers_only">{classificationLabels.officers_only}</option>
            {executive && <option value="executive_only">{classificationLabels.executive_only}</option>}
          </select></label>
        </div>}
      <label className="block">Letter subject<input className={field} value={subject} onChange={(e) => setSubject(e.target.value)} required maxLength={240} /></label>
      <label className="block">Letter body<textarea className={field} value={body} onChange={(e) => setBody(e.target.value)} required rows={6} maxLength={12000} /></label>
      <button className={actionButton} disabled={register.loading}>Save letter draft</button>
    </form>}
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
      <label>Search officer register<input className={field} value={search} onChange={(e) => setSearch(e.target.value)} /></label>
      <label>Letter status<select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={field}>
        <option value="">All statuses</option><option value="pending_approval">Approval queue</option>
        {['draft', 'revision_requested', 'approved', 'issued', 'revoked', 'superseded'].map((item) => <option key={item}>{item}</option>)}
      </select></label>
      <label>Classification<select value={levelFilter} onChange={(e) => setLevelFilter(e.target.value)} className={field}>
        <option value="">All authorized classifications</option>
        {Object.entries(classificationLabels).filter(([id]) => executive || id !== 'executive_only').map(([id, label]) =>
          <option key={id} value={id}>{label}</option>)}
      </select></label>
      <label>Academic session<select value={sessionFilter} onChange={(e) => setSessionFilter(e.target.value)} className={field}>
        <option value="">All loaded sessions</option>
        {[...new Map(register.rows.map((item) => [item.sessionId, item.sessionLabel]))].map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select></label>
    </div>
    {!list.length && <p className={panel}>{register.loading ? 'Loading letters…' : 'No correspondence matches this register.'}</p>}
    {list.map((letter) => {
      const issued = ['issued', 'revoked', 'superseded', 'archived'].includes(letter.status);
      const edit = canPrepare && actor.uid === letter.preparedByUid && !issued;
      const review = canApprove && letter.status === 'pending_approval' && actor.uid !== letter.preparedByUid
        && actor.uid !== letter.recipientUid && !letter.approvalSlots.some((slot) => slot.actorUid === actor.uid);
      const issue = canIssue && actor.uid !== letter.recipientUid;
      const button = (action: LetterAction, label: string, result: string, needsReason = false) =>
        <button className={actionButton} disabled={register.loading || (needsReason && reason.trim().length < 5)}
          onClick={() => void change(letter, action, result)}>{label}</button>;
      return <article className={panel} key={letter.id}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 break-words"><h3 className="font-bold text-navy-900">{letter.subject}</h3>
            <p className="text-sm">{letter.recipientName} · {classificationLabels[letter.confidentialityLevel]}{letter.referenceNumber && ` · ${letter.referenceNumber}`}</p>
          </div>
          <span className="rounded-full bg-beige-100 px-3 py-1 text-sm">{letter.status.replaceAll('_', ' ')}</span>
        </div>
        <button className={actionButton} onClick={() => {
          setNewLetter(false); setSelected(selected === letter.id ? '' : letter.id);
          setSubject(letter.subject); setBody(letter.bodyParagraphs.join('\n\n')); setReason('');
        }}>{selected === letter.id ? 'Close letter details' : 'Open letter details'}</button>
        {selected === letter.id && <div className="space-y-3">
          {edit ? <>
            <label className="block">Edit subject<input className={field} value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={240} /></label>
            <label className="block">Edit letter body<textarea className={field} value={body} onChange={(e) => setBody(e.target.value)} rows={5} maxLength={12000} /></label>
          </> : <p className="whitespace-pre-wrap break-words text-sm">{letter.bodyParagraphs.join('\n\n')}</p>}
          <CredentialHistory entries={letter.history} />
          <LetterPdfButton key={letter.contentRevision + ':' + letter.status} load={async () => issued
            ? { letter: await getIssuedLetter(letter.id), status: (await getOfficialLetter(letter.id))?.status || 'status unavailable' }
            : { letter: edit ? { ...letter, ...letterFields(subject, body) } : letter, status: 'draft preview' }} />
          {(review || (issue && letter.status === 'issued')) && <label className="block">Reason for revision or revocation
            <input className={field} value={reason} maxLength={1000} onChange={(e) => setReason(e.target.value)} /></label>}
          <div className="flex flex-wrap gap-2">
            {edit && button('save', 'Save edits', 'Letter draft updated.')}
            {edit && button('submit', 'Submit for letter approval', 'Letter submitted for approval.')}
            {review && button('approve', 'Approve letter', 'Approval recorded.')}
            {review && button('revise', 'Request letter revision', 'Revision requested.', true)}
            {issue && letter.status === 'approved' && button('issue', 'Issue letter', 'Letter issued.')}
            {issue && letter.status === 'issued' && button('revoke', 'Revoke letter', 'Letter revoked.', true)}
            {canPrepare && cfg.enabled && ['issued', 'revoked'].includes(letter.status)
              && <button className={actionButton} onClick={() => openDraft(letter)}>Prepare replacement</button>}
          </div>
        </div>}
      </article>;
    })}
    {register.cursor && <button className={actionButton} onClick={register.more} disabled={register.loading}>Load more correspondence</button>}
  </div>;
}

export function CorrespondencePage() {
  const { hasPermission } = usePortalData();
  const officer = hasPermission('letters.prepare') || hasPermission('letters.approve') || hasPermission('letters.issue');
  const [mine, setMine] = useState(false);
  return <section className="space-y-4">
    <h1 className="text-2xl font-bold text-navy-900">Official Correspondence</h1>
    {officer && <div className="flex flex-wrap gap-2">
      <button className={actionButton} aria-pressed={!mine} onClick={() => setMine(false)}>Officer register</button>
      <button className={actionButton} aria-pressed={mine} onClick={() => setMine(true)}>My letters</button>
    </div>}
    {officer && !mine ? <OfficerCorrespondence /> : <MemberCorrespondence />}
  </section>;
}
