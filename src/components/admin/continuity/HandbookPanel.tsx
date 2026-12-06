import React, { useMemo, useState } from 'react';
import { BookOpen, Info, Search } from 'lucide-react';
import { ADMINISTRATOR_HANDBOOK_ARTICLES, type HandbookArticle } from '@/config/handbookData';

interface HandbookPanelProps {
  initialTopicId?: string;
  onNavigateSection: (section: HandbookArticle['studioSection']) => void;
}

export const HandbookPanel: React.FC<HandbookPanelProps> = ({
  initialTopicId,
  onNavigateSection,
}) => {
  const [queryText, setQueryText] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | HandbookArticle['category']>('all');
  const [selectedId, setSelectedId] = useState<string>(initialTopicId || ADMINISTRATOR_HANDBOOK_ARTICLES[0].id);

  const filtered = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return ADMINISTRATOR_HANDBOOK_ARTICLES.filter((a) => {
      if (categoryFilter !== 'all' && a.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        a.title.toLowerCase().includes(q) ||
        a.summary.toLowerCase().includes(q) ||
        a.steps.some((s) => s.toLowerCase().includes(q)) ||
        a.cautions.some((c) => c.toLowerCase().includes(q))
      );
    });
  }, [queryText, categoryFilter]);

  const activeArticle =
    filtered.find((a) => a.id === selectedId) ||
    ADMINISTRATOR_HANDBOOK_ARTICLES.find((a) => a.id === selectedId) ||
    filtered[0] ||
    ADMINISTRATOR_HANDBOOK_ARTICLES[0];

  const categories: Array<'all' | HandbookArticle['category']> = [
    'all',
    'Portal Operations',
    'Governance & Continuity',
    'Events, Competitions & Credits',
    'Website CMS & Media',
    'Maintenance & Limitations',
  ];

  return (
    <div className="space-y-4">
      <div className="portal-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-serif text-xl font-bold text-navy-900 flex items-center gap-2">
              <BookOpen className="h-5 w-5 text-navy-800" />
              SAMPRITI Built-In Administrator Handbook (17 Topics)
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              Plain-language step-by-step operations manual for current and future Secretaries.
            </p>
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
            <input
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder="Search handbook topics..."
              className="input-field pl-9 text-xs"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5 text-xs">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`rounded-full px-3 py-1 font-semibold border transition ${
                categoryFilter === cat
                  ? 'bg-navy-900 text-white border-navy-900'
                  : 'bg-white text-navy-800 border-beige-300 hover:bg-beige-100'
              }`}
            >
              {cat === 'all' ? 'All Topics' : cat}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-4 space-y-1.5 max-h-[540px] overflow-y-auto pr-1">
            {filtered.map((art) => (
              <button
                key={art.id}
                type="button"
                onClick={() => setSelectedId(art.id)}
                className={`w-full text-left rounded-xl border p-3 text-xs transition ${
                  activeArticle.id === art.id
                    ? 'border-navy-800 bg-navy-900 text-white'
                    : 'border-beige-200 bg-beige-50/70 text-navy-900 hover:bg-beige-100'
                }`}
              >
                <p className="font-bold">{art.title}</p>
                <p className={`text-[11px] mt-0.5 line-clamp-2 ${activeArticle.id === art.id ? 'text-beige-200' : 'text-slate-600'}`}>
                  {art.summary}
                </p>
              </button>
            ))}
            {filtered.length === 0 && (
              <p className="text-xs text-slate-500 p-4">No handbook topics matched "{queryText}".</p>
            )}
          </div>

          <div className="lg:col-span-8 rounded-2xl border border-beige-300 bg-white p-6 space-y-4 text-xs">
            <div className="flex flex-wrap items-start justify-between gap-2 border-b border-beige-200 pb-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-navy-600">
                  {activeArticle.category}
                </p>
                <h4 className="font-serif text-2xl font-bold text-navy-900 mt-0.5">
                  {activeArticle.title}
                </h4>
                <p className="text-slate-600 mt-1 text-sm">{activeArticle.summary}</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateSection(activeArticle.studioSection)}
                className="btn-secondary py-1.5 px-3 text-xs shrink-0"
              >
                Open Related Studio Tab
              </button>
            </div>

            <div className="space-y-2">
              <p className="font-bold text-navy-900 uppercase tracking-wider text-[11px]">
                How to Operate
              </p>
              <ol className="list-decimal pl-5 space-y-1.5 text-slate-700 leading-relaxed text-xs">
                {activeArticle.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </div>

            <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-4 space-y-1.5">
              <p className="font-bold text-amber-950 flex items-center gap-1.5">
                <Info className="h-4 w-4 shrink-0" /> Important Safeguards &amp; Current Limitations
              </p>
              <ul className="list-disc pl-5 space-y-1 text-amber-950/90 leading-relaxed">
                {activeArticle.cautions.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
