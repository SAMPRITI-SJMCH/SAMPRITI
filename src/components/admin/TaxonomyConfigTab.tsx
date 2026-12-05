import React, { useState } from 'react';
import { Info, Plus, Tags, Trash2 } from 'lucide-react';
import type { DraftPortalConfiguration } from '@/types/domain';

interface TaxonomyConfigTabProps {
  draft: DraftPortalConfiguration;
  onChangeDraft: (updater: (prev: DraftPortalConfiguration) => DraftPortalConfiguration, section: string) => void;
}

export const TaxonomyConfigTab: React.FC<TaxonomyConfigTabProps> = ({ draft, onChangeDraft }) => {
  const [newEvLabel, setNewEvLabel] = useState('');
  const [newAnnLabel, setNewAnnLabel] = useState('');
  const [newVenue, setNewVenue] = useState('');
  const [newDesig, setNewDesig] = useState('');

  const addEventCategory = () => {
    const label = newEvLabel.trim();
    if (!label) return;
    const id = label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
    if (!id || draft.taxonomy.eventCategories.some((c) => c.id === id)) return;
    onChangeDraft(
      (prev) => ({
        ...prev,
        taxonomy: {
          ...prev.taxonomy,
          eventCategories: [
            ...prev.taxonomy.eventCategories,
            { id, label, enabled: true, sortOrder: prev.taxonomy.eventCategories.length + 1 },
          ],
        },
      }),
      'taxonomy',
    );
    setNewEvLabel('');
  };

  const addAnnouncementCategory = () => {
    const label = newAnnLabel.trim();
    if (!label) return;
    const id = label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
    if (!id || draft.taxonomy.announcementCategories.some((c) => c.id === id)) return;
    onChangeDraft(
      (prev) => ({
        ...prev,
        taxonomy: {
          ...prev.taxonomy,
          announcementCategories: [
            ...prev.taxonomy.announcementCategories,
            {
              id,
              label,
              badgeTone: 'navy',
              enabled: true,
              sortOrder: prev.taxonomy.announcementCategories.length + 1,
            },
          ],
        },
      }),
      'taxonomy',
    );
    setNewAnnLabel('');
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-navy-200 bg-navy-50/70 p-4 flex items-start gap-3 text-xs text-navy-900">
        <Info className="h-4 w-4 shrink-0 mt-0.5 text-navy-700" />
        <p className="leading-relaxed">
          Manage the event types, notice categories, campus venues, and member designations shown
          across society forms. Multi-round competition templates and judging criteria will be
          introduced in a future update.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Event Categories */}
        <div className="portal-card p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Tags className="h-4 w-4 text-navy-800" />
            <h2 className="font-serif text-xl font-bold text-navy-900">Event Categories</h2>
          </div>
          <div className="space-y-2 text-xs">
            {draft.taxonomy.eventCategories.map((cat) => (
              <div
                key={cat.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-beige-200 bg-beige-50/70 px-3 py-2"
              >
                <input
                  value={cat.label}
                  onChange={(e) =>
                    onChangeDraft(
                      (prev) => ({
                        ...prev,
                        taxonomy: {
                          ...prev.taxonomy,
                          eventCategories: prev.taxonomy.eventCategories.map((c) =>
                            c.id === cat.id ? { ...c, label: e.target.value } : c,
                          ),
                        },
                      }),
                      'taxonomy',
                    )
                  }
                  className="input-field py-1 flex-1"
                />
                <label className="inline-flex items-center gap-1 font-semibold text-navy-800">
                  <input
                    type="checkbox"
                    checked={cat.enabled}
                    onChange={(e) =>
                      onChangeDraft(
                        (prev) => ({
                          ...prev,
                          taxonomy: {
                            ...prev.taxonomy,
                            eventCategories: prev.taxonomy.eventCategories.map((c) =>
                              c.id === cat.id ? { ...c, enabled: e.target.checked } : c,
                            ),
                          },
                        }),
                        'taxonomy',
                      )
                    }
                  />
                  Active
                </label>
              </div>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              value={newEvLabel}
              onChange={(e) => setNewEvLabel(e.target.value)}
              placeholder="New event category..."
              className="input-field text-xs"
            />
            <button type="button" onClick={addEventCategory} className="btn-secondary text-xs shrink-0">
              <Plus className="h-3.5 w-3.5" />
              Add
            </button>
          </div>
        </div>

        {/* Announcement Categories */}
        <div className="portal-card p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Tags className="h-4 w-4 text-navy-800" />
            <h2 className="font-serif text-xl font-bold text-navy-900">Announcement Categories</h2>
          </div>
          <div className="space-y-2 text-xs">
            {draft.taxonomy.announcementCategories.map((cat) => (
              <div
                key={cat.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-beige-200 bg-beige-50/70 px-3 py-2"
              >
                <input
                  value={cat.label}
                  onChange={(e) =>
                    onChangeDraft(
                      (prev) => ({
                        ...prev,
                        taxonomy: {
                          ...prev.taxonomy,
                          announcementCategories: prev.taxonomy.announcementCategories.map((c) =>
                            c.id === cat.id ? { ...c, label: e.target.value } : c,
                          ),
                        },
                      }),
                      'taxonomy',
                    )
                  }
                  className="input-field py-1 flex-1"
                />
                <label className="inline-flex items-center gap-1 font-semibold text-navy-800">
                  <input
                    type="checkbox"
                    checked={cat.enabled}
                    onChange={(e) =>
                      onChangeDraft(
                        (prev) => ({
                          ...prev,
                          taxonomy: {
                            ...prev.taxonomy,
                            announcementCategories: prev.taxonomy.announcementCategories.map((c) =>
                              c.id === cat.id ? { ...c, enabled: e.target.checked } : c,
                            ),
                          },
                        }),
                        'taxonomy',
                      )
                    }
                  />
                  Active
                </label>
              </div>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              value={newAnnLabel}
              onChange={(e) => setNewAnnLabel(e.target.value)}
              placeholder="New announcement category..."
              className="input-field text-xs"
            />
            <button
              type="button"
              onClick={addAnnouncementCategory}
              className="btn-secondary text-xs shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              Add
            </button>
          </div>
        </div>
      </div>

      {/* Default Venues & Designations */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="portal-card p-6 space-y-3 text-xs">
          <h2 className="font-serif text-xl font-bold text-navy-900">Default Campus Venues</h2>
          <div className="flex flex-wrap gap-2">
            {draft.taxonomy.defaultVenues.map((v) => (
              <span
                key={v}
                className="inline-flex items-center gap-1.5 rounded-full border border-beige-300 bg-beige-100 px-3 py-1 font-medium text-navy-900"
              >
                {v}
                <button
                  type="button"
                  onClick={() =>
                    onChangeDraft(
                      (prev) => ({
                        ...prev,
                        taxonomy: {
                          ...prev.taxonomy,
                          defaultVenues: prev.taxonomy.defaultVenues.filter((x) => x !== v),
                        },
                      }),
                      'taxonomy',
                    )
                  }
                  className="text-slate-400 hover:text-rose-700"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              value={newVenue}
              onChange={(e) => setNewVenue(e.target.value)}
              placeholder="Add default venue..."
              className="input-field"
            />
            <button
              type="button"
              onClick={() => {
                const v = newVenue.trim();
                if (!v || draft.taxonomy.defaultVenues.includes(v)) return;
                onChangeDraft(
                  (prev) => ({
                    ...prev,
                    taxonomy: {
                      ...prev.taxonomy,
                      defaultVenues: [...prev.taxonomy.defaultVenues, v],
                    },
                  }),
                  'taxonomy',
                );
                setNewVenue('');
              }}
              className="btn-secondary shrink-0"
            >
              Add
            </button>
          </div>
        </div>

        <div className="portal-card p-6 space-y-3 text-xs">
          <h2 className="font-serif text-xl font-bold text-navy-900">Default Member Designations</h2>
          <div className="flex flex-wrap gap-2">
            {draft.taxonomy.defaultDesignations.map((d) => (
              <span
                key={d}
                className="inline-flex items-center gap-1.5 rounded-full border border-beige-300 bg-beige-100 px-3 py-1 font-medium text-navy-900"
              >
                {d}
                <button
                  type="button"
                  onClick={() =>
                    onChangeDraft(
                      (prev) => ({
                        ...prev,
                        taxonomy: {
                          ...prev.taxonomy,
                          defaultDesignations: prev.taxonomy.defaultDesignations.filter((x) => x !== d),
                        },
                      }),
                      'taxonomy',
                    )
                  }
                  className="text-slate-400 hover:text-rose-700"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              value={newDesig}
              onChange={(e) => setNewDesig(e.target.value)}
              placeholder="Add default designation..."
              className="input-field"
            />
            <button
              type="button"
              onClick={() => {
                const d = newDesig.trim();
                if (!d || draft.taxonomy.defaultDesignations.includes(d)) return;
                onChangeDraft(
                  (prev) => ({
                    ...prev,
                    taxonomy: {
                      ...prev.taxonomy,
                      defaultDesignations: [...prev.taxonomy.defaultDesignations, d],
                    },
                  }),
                  'taxonomy',
                );
                setNewDesig('');
              }}
              className="btn-secondary shrink-0"
            >
              Add
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
