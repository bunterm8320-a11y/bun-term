import React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { CvEducationItem, CvExperienceItem, CvResumeConfig } from '../types';

// In-place editor for the built-in resume document shown in the CV viewer (owner only).

export type CvDocumentDraft = Pick<
  CvResumeConfig,
  'designerTitle' | 'summary' | 'keySkills' | 'softwareProficiencies' | 'experiences' | 'education'
>;

interface CvDocumentEditorProps {
  draft: CvDocumentDraft;
  onChange: (draft: CvDocumentDraft) => void;
}

const inputClass =
  'w-full px-3 py-2 rounded-xl border border-zinc-200 bg-white text-sm outline-none focus:border-[var(--theme-primary,#EA580C)]';
const labelClass = 'block text-[11px] font-bold uppercase tracking-wider text-zinc-500 mb-1';
const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

const lines = (value: string) => value.split('\n').map((l) => l.trim()).filter(Boolean);

export const CvDocumentEditor: React.FC<CvDocumentEditorProps> = ({ draft, onChange }) => {
  const set = <K extends keyof CvDocumentDraft>(key: K, value: CvDocumentDraft[K]) => onChange({ ...draft, [key]: value });

  const updateExperience = (id: string, patch: Partial<CvExperienceItem>) =>
    set('experiences', draft.experiences.map((e) => (e.id === id ? { ...e, ...patch } : e)));
  const updateEducation = (id: string, patch: Partial<CvEducationItem>) =>
    set('education', draft.education.map((e) => (e.id === id ? { ...e, ...patch } : e)));

  return (
    <div className="bg-white rounded-2xl border-2 border-dashed p-6 sm:p-8 max-w-3xl mx-auto space-y-7" style={{ borderColor: 'var(--theme-border, #FED7AA)' }}>
      <div>
        <label className={labelClass}>Professional title</label>
        <input className={inputClass} value={draft.designerTitle} onChange={(e) => set('designerTitle', e.target.value)} />
      </div>

      <div>
        <label className={labelClass}>Executive profile</label>
        <textarea
          rows={4}
          className={`${inputClass} resize-y leading-relaxed`}
          value={draft.summary}
          onChange={(e) => set('summary', e.target.value)}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
        <div>
          <label className={labelClass}>Specializations (one per line)</label>
          <textarea
            rows={6}
            className={`${inputClass} resize-y`}
            defaultValue={draft.keySkills.join('\n')}
            onBlur={(e) => set('keySkills', lines(e.target.value))}
          />
        </div>
        <div>
          <label className={labelClass}>Tools &amp; software (one per line)</label>
          <textarea
            rows={6}
            className={`${inputClass} resize-y`}
            defaultValue={draft.softwareProficiencies.join('\n')}
            onBlur={(e) => set('softwareProficiencies', lines(e.target.value))}
          />
        </div>
      </div>

      {/* Experience */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold text-zinc-950 uppercase tracking-wider">Professional Experience</h3>
          <button
            type="button"
            onClick={() =>
              set('experiences', [
                ...draft.experiences,
                { id: newId('exp'), role: '', company: '', period: '', location: '', description: '' }
              ])
            }
            className="inline-flex items-center gap-1 text-xs font-bold"
            style={{ color: 'var(--theme-primary, #EA580C)' }}
          >
            <Plus className="w-3.5 h-3.5" /> Add role
          </button>
        </div>
        {draft.experiences.map((exp) => (
          <div key={exp.id} className="rounded-xl border border-zinc-200 bg-zinc-50/60 p-4 space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input className={inputClass} placeholder="Role" value={exp.role} onChange={(e) => updateExperience(exp.id, { role: e.target.value })} />
              <input className={inputClass} placeholder="Period (e.g. 2022 — Present)" value={exp.period} onChange={(e) => updateExperience(exp.id, { period: e.target.value })} />
              <input className={inputClass} placeholder="Company" value={exp.company} onChange={(e) => updateExperience(exp.id, { company: e.target.value })} />
              <input className={inputClass} placeholder="Location" value={exp.location ?? ''} onChange={(e) => updateExperience(exp.id, { location: e.target.value })} />
            </div>
            <textarea
              rows={2}
              className={`${inputClass} resize-y`}
              placeholder="Description"
              value={exp.description}
              onChange={(e) => updateExperience(exp.id, { description: e.target.value })}
            />
            <button
              type="button"
              onClick={() => set('experiences', draft.experiences.filter((e) => e.id !== exp.id))}
              className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-500 hover:text-red-600"
            >
              <Trash2 className="w-3.5 h-3.5" /> Remove
            </button>
          </div>
        ))}
      </div>

      {/* Education */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold text-zinc-950 uppercase tracking-wider">Education &amp; Credentials</h3>
          <button
            type="button"
            onClick={() =>
              set('education', [...draft.education, { id: newId('edu'), degree: '', institution: '', period: '', details: '' }])
            }
            className="inline-flex items-center gap-1 text-xs font-bold"
            style={{ color: 'var(--theme-primary, #EA580C)' }}
          >
            <Plus className="w-3.5 h-3.5" /> Add entry
          </button>
        </div>
        {draft.education.map((edu) => (
          <div key={edu.id} className="rounded-xl border border-zinc-200 bg-zinc-50/60 p-4 space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input className={inputClass} placeholder="Degree" value={edu.degree} onChange={(e) => updateEducation(edu.id, { degree: e.target.value })} />
              <input className={inputClass} placeholder="Period" value={edu.period} onChange={(e) => updateEducation(edu.id, { period: e.target.value })} />
            </div>
            <input className={inputClass} placeholder="Institution" value={edu.institution} onChange={(e) => updateEducation(edu.id, { institution: e.target.value })} />
            <input className={inputClass} placeholder="Details (optional)" value={edu.details ?? ''} onChange={(e) => updateEducation(edu.id, { details: e.target.value })} />
            <button
              type="button"
              onClick={() => set('education', draft.education.filter((e) => e.id !== edu.id))}
              className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-500 hover:text-red-600"
            >
              <Trash2 className="w-3.5 h-3.5" /> Remove
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};
