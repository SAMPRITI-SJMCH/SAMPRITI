import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Trophy } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useConfiguration } from '@/contexts/ConfigurationContext';
import { usePortalData } from '@/contexts/PortalDataContext';
import { computeSessionLeaderboard } from '@/services/db/sessions.repo';
import { MemberAvatar, RoleBadge } from '@/components/ui/Badges';

export const LeaderboardPage: React.FC = () => {
  const { identity } = useAuth();
  const {
    members,
    creditTransactions,
    tasks,
    selectedSession,
    selectedSessionId,
    legacyBaselineSessionId,
  } = usePortalData();
  const { config } = useConfiguration();
  const lbConfig = config.workflowAndCredits.leaderboard;

  const isArchivedSnapshot = Boolean(
    selectedSession?.status === 'archived' &&
      selectedSession.leaderboardSnapshot &&
      selectedSession.leaderboardSnapshot.length > 0,
  );

  const ranked = useMemo(() => {
    if (
      selectedSession?.status === 'archived' &&
      selectedSession.leaderboardSnapshot &&
      selectedSession.leaderboardSnapshot.length > 0
    ) {
      return selectedSession.leaderboardSnapshot.map((s) => {
        const liveMember = members.find((m) => m.uid === s.uid);
        return {
          uid: s.uid,
          name: s.name,
          designation: s.designation,
          role: s.role,
          avatarUrl: liveMember?.avatarUrl,
          displayCredits: s.sessionCredits,
          lifetimeCredits: liveMember?.stats.totalCredits ?? s.lifetimeCredits,
          completedTasks: s.completedTasks,
          completionRate: liveMember?.stats.completionRate ?? 100,
        };
      });
    }

    if (selectedSessionId && selectedSessionId !== 'all') {
      const sessionRanked = computeSessionLeaderboard({
        members,
        creditTransactions,
        tasks,
        sessionId: selectedSessionId,
        legacyBaselineSessionId,
      });
      return sessionRanked.map((s) => {
        const liveMember = members.find((m) => m.uid === s.uid);
        return {
          uid: s.uid,
          name: s.name,
          designation: s.designation,
          role: s.role,
          avatarUrl: liveMember?.avatarUrl,
          displayCredits: s.sessionCredits,
          lifetimeCredits: s.lifetimeCredits,
          completedTasks: s.completedTasks,
          completionRate: liveMember?.stats.completionRate ?? 0,
        };
      });
    }

    return [...members]
      .filter((m) => m.status === 'active')
      .sort((a, b) => {
        if (b.stats.totalCredits !== a.stats.totalCredits) {
          return b.stats.totalCredits - a.stats.totalCredits;
        }
        if (lbConfig.tieBreaker === 'earliest_joined') {
          return new Date(a.joinedAt).getTime() - new Date(b.joinedAt).getTime();
        }
        return b.stats.completedTasks - a.stats.completedTasks;
      })
      .map((m) => ({
        uid: m.uid,
        name: m.name,
        designation: m.designation,
        role: m.role,
        avatarUrl: m.avatarUrl,
        displayCredits: m.stats.totalCredits,
        lifetimeCredits: m.stats.totalCredits,
        completedTasks: m.stats.completedTasks,
        completionRate: m.stats.completionRate,
      }));
  }, [
    selectedSession,
    selectedSessionId,
    members,
    creditTransactions,
    tasks,
    legacyBaselineSessionId,
    lbConfig.tieBreaker,
  ]);

  if (!lbConfig.enabled) {
    return (
      <div className="portal-card p-10 text-center space-y-2">
        <Trophy className="mx-auto h-8 w-8 text-navy-400" />
        <h1 className="font-serif text-2xl font-bold text-navy-900">Leaderboard Paused</h1>
        <p className="text-sm text-slate-600">
          Public ranking display is currently hidden in the portal configuration.
        </p>
      </div>
    );
  }

  const topPodium = ranked.slice(0, lbConfig.podiumSize);

  return (
    <div className="space-y-6">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="font-serif text-3xl font-bold text-navy-900">Society Leaderboard</h1>
          {selectedSession && (
            <span className="rounded-full border border-beige-300 bg-beige-100 px-3 py-0.5 text-xs font-semibold text-navy-800">
              {selectedSession.label} {isArchivedSnapshot ? '• Archived Snapshot' : ''}
            </span>
          )}
        </div>
        <p className="text-sm text-slate-600">
          {selectedSessionId === 'all'
            ? 'Cumulative lifetime rankings across all SAMPRITI academic sessions.'
            : `Rankings for ${selectedSession?.label || selectedSessionId}, alongside preserved lifetime contribution totals.`}
        </p>
      </div>

      {/* Top Podium */}
      {topPodium.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {topPodium.map((m, idx) => (
            <Link
              key={m.uid}
              to={`/members/${m.uid}`}
              className={`portal-card p-6 transition hover:shadow-elevated ${
                idx === 0 ? 'bg-gradient-to-br from-navy-900 to-navy-800 text-white border-navy-900' : ''
              }`}
            >
              <div className="flex items-center justify-between">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                    idx === 0
                      ? 'bg-beige-200 text-navy-950'
                      : 'bg-beige-100 text-navy-900 border border-beige-300'
                  }`}
                >
                  <Trophy className="h-3.5 w-3.5" />
                  Rank #{idx + 1}
                </span>
                <span className="font-mono text-lg font-bold">
                  {m.displayCredits} cr
                </span>
              </div>

              <div className="mt-5 flex items-center gap-3">
                <MemberAvatar name={m.name} avatarUrl={m.avatarUrl} size="lg" />
                <div className="min-w-0">
                  <p className="font-serif text-xl font-bold truncate">{m.name}</p>
                  <p className={`text-xs truncate ${idx === 0 ? 'text-beige-200' : 'text-slate-500'}`}>
                    {m.designation}
                  </p>
                </div>
              </div>

              <div className={`mt-4 text-xs ${idx === 0 ? 'text-navy-100' : 'text-slate-600'}`}>
                {m.completedTasks} tasks approved
                {lbConfig.showCompletionRate ? ` • ${m.completionRate}% completion rate` : ''}
                {selectedSessionId !== 'all' ? ` • ${m.lifetimeCredits} lifetime cr` : ''}
              </div>
            </Link>
          ))}
        </div>
      )}

      {/* Full Rankings Table */}
      <div className="portal-card p-6">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-beige-200 text-xs uppercase tracking-wider text-slate-500">
                <th className="py-3 pr-4">Rank</th>
                <th className="py-3 pr-4">Member</th>
                <th className="py-3 pr-4">Role</th>
                <th className="py-3 pr-4 text-right">Completed</th>
                <th className="py-3 pr-4 text-right">Completion</th>
                <th className="py-3 pr-4 text-right">
                  {selectedSessionId === 'all' ? 'Lifetime Credits' : 'Session Credits'}
                </th>
                {selectedSessionId !== 'all' && (
                  <th className="py-3 text-right">Lifetime Total</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-beige-100">
              {ranked.map((m, idx) => {
                const isMe = m.uid === identity?.uid;
                return (
                  <tr key={m.uid} className={isMe ? 'bg-beige-100/70' : ''}>
                    <td className="py-3.5 pr-4 font-mono font-bold text-navy-800">#{idx + 1}</td>
                    <td className="py-3.5 pr-4">
                      <Link to={`/members/${m.uid}`} className="flex items-center gap-3 hover:underline">
                        <MemberAvatar name={m.name} avatarUrl={m.avatarUrl} size="sm" />
                        <div>
                          <p className="font-semibold text-navy-900">
                            {m.name} {isMe && <span className="text-xs text-navy-600">(You)</span>}
                          </p>
                          <p className="text-xs text-slate-500">{m.designation}</p>
                        </div>
                      </Link>
                    </td>
                    <td className="py-3.5 pr-4">
                      <RoleBadge role={m.role} />
                    </td>
                    <td className="py-3.5 pr-4 text-right font-mono">{m.completedTasks}</td>
                    <td className="py-3.5 pr-4 text-right font-mono">{m.completionRate}%</td>
                    <td className="py-3.5 pr-4 text-right font-mono font-bold text-navy-900">
                      {m.displayCredits}
                    </td>
                    {selectedSessionId !== 'all' && (
                      <td className="py-3.5 text-right font-mono text-slate-600">
                        {m.lifetimeCredits}
                      </td>
                    )}
                  </tr>
                );
              })}
              {ranked.length === 0 && (
                <tr>
                  <td colSpan={selectedSessionId !== 'all' ? 7 : 6} className="py-8 text-center text-slate-500">
                    No active members ranked for this view yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
