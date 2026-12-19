import { useCallback, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import type { QueryDocumentSnapshot } from 'firebase/firestore';
import { useAuth } from '@/contexts/AuthContext';
import { useConfiguration } from '@/contexts/ConfigurationContext';
import { usePortalData } from '@/contexts/PortalDataContext';
import { DEFAULT_CREDENTIALS_CONFIG } from '@/config/defaultPortalConfig';
import { actionButton, CredentialHistory, field, panel, RegisterFeedback, useCredentialRegister } from '@/components/credentials/CredentialRegister';
import { actOnRecognition, nominateRecognition, recognitionPage, type RecognitionAction } from '@/services/db/correspondence.repo';

export function RecognitionPage() {
  const { identity } = useAuth();
  const { publishedConfig } = useConfiguration();
  const { hasPermission, members, activeSession } = usePortalData();
  const actor = { uid: identity?.uid || '', name: identity?.displayName || 'Member' };
  const cfg = publishedConfig.credentialsConfig ?? DEFAULT_CREDENTIALS_CONFIG;
  const categories = cfg.recognitionCategories.filter((item) => item.enabled).sort((a, b) => a.sortOrder - b.sortOrder);
  const mayNominate = hasPermission('recognition.nominate');
  const mayReview = hasPermission('recognition.approve');
  const mayPublish = hasPermission('cms.publish');
  const mayPrepare = hasPermission('certificates.prepare');
  const [scope, setScope] = useState<'mine' | 'nominations' | 'committee'>(mayReview ? 'committee' : mayNominate ? 'nominations' : 'mine');
  const [showForm, setShowForm] = useState(false);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [session, setSession] = useState('');
  const [recipients, setRecipients] = useState<string[]>(['']);
  const [expanded, setExpanded] = useState('');
  const [reason, setReason] = useState('');
  const load = useCallback((cursor: QueryDocumentSnapshot | null) => recognitionPage(actor.uid, scope, cursor), [actor.uid, scope]);
  const register = useCredentialRegister(load);
  const selectableMembers = members.filter((item) => item.status === 'active' && item.uid !== actor.uid);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const category = categories.find((item) => item.key === form.get('category'));
    const selected = recipients.map((uid) => selectableMembers.find((member) => member.uid === uid));
    const sessionId = activeSession?.id || publishedConfig.session.academicCycle;
    const evidence = [...new Set(String(form.get('evidence')).split(/[\s,]+/).filter(Boolean))];
    const title = String(form.get('title')).trim();
    const citation = String(form.get('citation')).trim();
    const teamName = String(form.get('team') || '').trim();
    const saved = await register.perform(async () => {
      if (!category || !title || !citation || selected.some((member) => !member) || new Set(recipients).size !== recipients.length) {
        throw new Error('Select a category and distinct eligible recipients, and enter a title and citation.');
      }
      if (recipients.length > 1 && !teamName) throw new Error('Enter the team name.');
      if (!evidence.length || evidence.length > 3 || evidence.some((id) => !/^[\w-]{1,128}$/.test(id))) {
        throw new Error('Enter one to three approved contribution claim IDs from this academic session.');
      }
      await nominateRecognition({
        sessionId, sessionLabel: activeSession?.label || sessionId, categoryKey: category.key, categoryLabel: category.label,
        recipientUids: recipients, recipientName: recipients.length > 1 ? teamName : selected[0]!.name,
        title, citation, evidenceRefs: evidence.map((id) => ({ id, module: 'claim', label: id })),
      }, actor);
    }, 'Nomination submitted.');
    if (saved) { setShowForm(false); setRecipients(['']); setScope(mayReview ? 'committee' : 'nominations'); }
  }

  const rows = register.rows.filter((r) => (!status || r.status === status || (status === 'queue' && ['nominated', 'under_review'].includes(r.status)))
    && (!session || r.sessionId === session)
    && `${r.title} ${r.recipientName} ${r.categoryLabel}`.toLowerCase().includes(search.toLowerCase().trim()));

  return <section className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-bold text-navy-900">Recognition</h1>
      {mayNominate && cfg.enabled && <button className={actionButton} onClick={() => setShowForm(!showForm)}>{showForm ? 'Close nomination form' : 'New nomination'}</button>}
    </div>
    <RegisterFeedback error={register.error} message={register.message} />
    {showForm && <form className={panel} onSubmit={(e) => void submit(e)}>
      <h2 className="font-bold">Nominate a member or team</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <label>Category<select name="category" className={field} required defaultValue=""><option value="">Select category</option>
          {categories.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}</select></label>
        <label>Recognition title<input name="title" className={field} required maxLength={240} /></label>
      </div>
      {recipients.map((uid, index) => <div className="flex items-end gap-2" key={index}>
        <label className="min-w-0 flex-1">{index === 0 ? 'Recipient' : `Team member ${index + 1}`}
          <select required className={field} value={uid} onChange={(e) => setRecipients((old) => old.map((value, i) => i === index ? e.target.value : value))}>
            <option value="">Select active member</option>
            {selectableMembers.map((member) => <option key={member.uid} value={member.uid}>{member.name}</option>)}
          </select>
        </label>
        {index > 0 && <button type="button" className={actionButton} onClick={() => setRecipients((old) => old.filter((_, i) => i !== index))}>Remove</button>}
      </div>)}
      {recipients.length < 4 && <button type="button" className={actionButton} onClick={() => setRecipients([...recipients, ''])}>Add team member</button>}
      {recipients.length > 1 && <label className="block">Team name<input name="team" className={field} required maxLength={240} /></label>}
      <label className="block">Citation<textarea name="citation" className={field} rows={3} required maxLength={4000} /></label>
      <label className="block">Approved contribution claim IDs<input name="evidence" className={field} required /></label>
      <p className="text-sm text-slate-600">Enter one to three approved claim IDs from this session, separated by spaces or commas.</p>
      <button className={actionButton} disabled={register.loading}>Submit nomination</button>
    </form>}
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
      <label>Register<select className={field} value={scope} onChange={(e) => { setScope(e.target.value as typeof scope); register.refresh(); }}>
        <option value="mine">My recognitions</option>{mayNominate && <option value="nominations">My nominations</option>}
        {mayReview && <option value="committee">Committee register</option>}
      </select></label>
      <label>Search recognition<input className={field} value={search} onChange={(e) => setSearch(e.target.value)} /></label>
      <label>Recognition status<select className={field} value={status} onChange={(e) => setStatus(e.target.value)}>
        <option value="">All statuses</option><option value="queue">Approval queue</option>
        {['nominated', 'under_review', 'approved', 'rejected', 'withdrawn', 'revoked'].map((x) => <option key={x}>{x}</option>)}
      </select></label>
      <label>Academic session<select className={field} value={session} onChange={(e) => setSession(e.target.value)}>
        <option value="">All loaded sessions</option>
        {[...new Map(register.rows.map((item) => [item.sessionId, item.sessionLabel]))].map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select></label>
    </div>
    {!rows.length && <p className={panel}>{register.loading ? 'Loading recognition…' : 'No recognition records match this view.'}</p>}
    {rows.map((r) => {
      const isRecipient = (r.recipientUids ?? [r.recipientUid]).includes(actor.uid);
      const conflict = r.nominatedByUid === actor.uid || isRecipient || r.recusedUids?.includes(actor.uid);
      const pending = ['nominated', 'under_review'].includes(r.status);
      const consent = (r.consentUids ?? []).includes(actor.uid);
      const action = (operation: RecognitionAction, label: string, needsReason = false) =>
        <button key={operation} className={actionButton} disabled={register.loading || (needsReason && reason.trim().length < 5)}
          onClick={() => void register.perform(() => actOnRecognition(r.id, operation, actor, needsReason ? reason : undefined), `${label} saved.`)}>{label}</button>;
      return <article key={r.id} className={panel}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 break-words"><h2 className="font-bold text-navy-900">{r.title}</h2>
            <p className="text-sm">{r.recipientName} · {r.categoryLabel} · {r.sessionLabel}</p></div>
          <span className="rounded-full bg-beige-100 px-3 py-1 text-sm">{r.status.replaceAll('_', ' ')}</span>
        </div>
        <button className={actionButton} onClick={() => { setExpanded(expanded === r.id ? '' : r.id); setReason(''); }}>
          {expanded === r.id ? 'Close details' : 'Open recognition'}
        </button>
        {expanded === r.id && <div className="space-y-3">
          <p className="whitespace-pre-wrap break-words text-sm">{r.citation}</p>
          <p className="break-words text-sm">Evidence claims {r.evidenceRefs.map((item) => item.id).join(', ')}</p>
          {r.recusedUids?.includes(actor.uid) && <p className="text-sm">You have declared a conflict of interest.</p>}
          <CredentialHistory entries={r.history} />
          {((mayReview && !conflict && pending) || (mayReview && !conflict && r.status === 'approved')) &&
            <label className="block">Reason for rejection or revocation<input className={field} value={reason} maxLength={1000} onChange={(e) => setReason(e.target.value)} /></label>}
          <div className="flex flex-wrap gap-2">
            {mayReview && !conflict && pending && r.status === 'nominated' && action('review', 'Start review')}
            {mayReview && !conflict && pending && !r.approvalSlots.some((slot) => slot.actorUid === actor.uid) && action('approve', 'Approve nomination')}
            {mayReview && !conflict && pending && !r.approvalSlots.some((slot) => slot.actorUid === actor.uid) && action('recuse', 'Declare conflict')}
            {mayReview && !conflict && pending && action('reject', 'Reject nomination', true)}
            {mayReview && !conflict && r.status === 'approved' && action('revoke', 'Revoke recognition', true)}
            {mayNominate && pending && r.nominatedByUid === actor.uid && action('withdraw', 'Withdraw nomination')}
            {r.status === 'approved' && isRecipient && (consent ? action('withdrawConsent', 'Withdraw public consent') :
              cfg.recognitionShowcaseEnabled && action('consent', 'Consent to public display'))}
            {mayPublish && !conflict && r.status === 'approved' && (r.showcasePublished ? action('unpublish', 'Remove from showcase') :
              cfg.recognitionShowcaseEnabled && r.recipientUids?.length === r.consentUids?.length && action('publish', 'Publish to showcase'))}
          </div>
          {r.status === 'approved' && mayPrepare && <div className="flex flex-wrap gap-2">
            {(r.recipientUids ?? []).map((uid) => <Link className={actionButton} key={uid}
              to={`/certificates?recognition=${encodeURIComponent(r.id)}&recipient=${encodeURIComponent(uid)}`}>
              Prepare certificate for {members.find((member) => member.uid === uid)?.name || r.recipientName}
            </Link>)}
          </div>}
        </div>}
      </article>;
    })}
    {register.cursor && <button className={actionButton} disabled={register.loading} onClick={register.more}>Load more recognition</button>}
  </section>;
}
