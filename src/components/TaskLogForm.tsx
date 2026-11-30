import { useId, useState } from 'react';
import { Save, CalendarDays, Clock, GraduationCap, ClipboardList, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Duties, dutiesSchema, TASK_TARGETS } from '@/lib/task-logs';

interface Props { initial: Duties; readOnly?: boolean; onSave: (duties: Duties) => Promise<void> }
const fields = [
  { key: 'events', label: 'Event', target: TASK_TARGETS.events, icon: CalendarDays },
  { key: 'hours', label: 'Hours', target: TASK_TARGETS.hours, icon: Clock },
  { key: 'trainings', label: 'Trainings', target: TASK_TARGETS.trainings, icon: GraduationCap },
  { key: 'officer_reports', label: 'Officer reports count', icon: ClipboardList },
  { key: 'mass_patrols', label: 'Mass patrols count', icon: Users },
] as const;

export default function TaskLogForm({ initial, readOnly = false, onSave }: Props) {
  const id = useId();
  const [draft, setDraft] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const change = (value: Partial<Duties>) => { setDraft(current => ({ ...current, ...value })); setSaved(false); setError(''); };
  async function save(e: React.FormEvent) {
    e.preventDefault(); const result = dutiesSchema.safeParse(draft);
    if (!result.success) { setError(result.error.issues[0]?.message || 'Check your duty values.'); return; }
    setBusy(true); setError('');
    try { await onSave({ ...draft }); setSaved(true); } catch (err) { setError(err instanceof Error ? err.message : 'Unable to save log.'); } finally { setBusy(false); }
  }
  return <form onSubmit={save} className="space-y-7">
    <fieldset disabled={readOnly || busy} className="space-y-6">
      <legend className="mb-4 border-b border-border pb-3 text-lg font-semibold">Main duties</legend>
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {fields.map(field => <div key={field.key} className="space-y-2">
          <Label htmlFor={`${id}-${field.key}`} className="flex min-h-6 items-center gap-2"><field.icon className="h-4 w-4 text-muted-foreground" />{field.label}</Label>
          <div className="flex items-center gap-3"><Input id={`${id}-${field.key}`} type="number" min={0} max={field.key === 'hours' ? 999999.99 : 1000000} step={field.key === 'hours' ? 0.01 : 1} required value={Number.isNaN(draft[field.key]) ? '' : draft[field.key]} onChange={e => change({ [field.key]: e.target.valueAsNumber })} />{'target' in field && <span className="shrink-0 text-sm text-muted-foreground">/ {field.target}</span>}</div>
        </div>)}
        <div className="space-y-3"><Label htmlFor={`${id}-promotions`}>Promotions</Label><div className="flex h-10 items-center gap-3"><Checkbox id={`${id}-promotions`} checked={draft.promotions} onCheckedChange={value => change({ promotions: value === true })} /><Label htmlFor={`${id}-promotions`}>{draft.promotions ? 'Yes' : 'No'}</Label></div></div>
      </div>
      <div className="space-y-3 border-t border-border pt-6"><Label htmlFor={`${id}-other`} className="text-base font-semibold">Other parts of the duties</Label><Textarea id={`${id}-other`} value={draft.other_duties} onChange={e => change({ other_duties: e.target.value })} maxLength={10000} rows={6} /></div>
    </fieldset>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {!readOnly && <div className="flex flex-wrap items-center gap-4"><Button type="submit" disabled={busy}><Save />{busy ? 'Saving…' : 'Save task log'}</Button>{saved && <p role="status" className="text-sm text-primary">Task log saved.</p>}</div>}
  </form>;
}