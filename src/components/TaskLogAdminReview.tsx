import { useState } from 'react';
import { Save, Trash2, RotateCcw, CheckCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import type { TaskLog } from '@/lib/task-logs';

type Review = Pick<TaskLog, 'admin_notes' | 'reviewed' | 'removed_at'>;
export default function TaskLogAdminReview({ log, onUpdate }: { log: TaskLog; onUpdate: (changes: Partial<Review>) => Promise<void> }) {
  const [notes, setNotes] = useState(log.admin_notes);
  const [reviewed, setReviewed] = useState(log.reviewed);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmation, setConfirmation] = useState(false);
  async function update(changes: Partial<Review>) {
    setBusy(true); setError('');
    try { await onUpdate(changes); setConfirmation(false); } catch (err) { setError(err instanceof Error ? err.message : 'Unable to update review.'); } finally { setBusy(false); }
  }
  return <section className="mt-8 space-y-5 border-t border-border pt-7">
    <h3 className="flex items-center gap-2 text-lg font-semibold"><CheckCheck className="h-5 w-5 text-primary" />Administrator review</h3>
    <div className="flex items-center gap-3"><Checkbox id={`review-${log.id}`} checked={reviewed} disabled={busy} onCheckedChange={value => setReviewed(value === true)} /><Label htmlFor={`review-${log.id}`}>Marked as reviewed</Label></div>
    <div className="space-y-2"><Label htmlFor={`notes-${log.id}`}>Admin notes</Label><Textarea id={`notes-${log.id}`} value={notes} maxLength={10000} rows={4} disabled={busy} onChange={e => setNotes(e.target.value)} /></div>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <div className="flex flex-wrap gap-3"><Button variant="outline" disabled={busy} onClick={() => void update({ admin_notes: notes, reviewed })}><Save />Save review</Button>
      {log.removed_at ? <Button variant="outline" disabled={busy} onClick={() => void update({ removed_at: null })}><RotateCcw />Restore log</Button> : <Button variant="ghost" disabled={busy} onClick={() => setConfirmation(true)}><Trash2 />Remove log</Button>}
    </div>
    {confirmation && <div role="alert" className="space-y-3 border-l-2 border-destructive pl-4"><p className="text-sm">Remove this log from the weekly view? Its history will remain in the archive.</p><div className="flex gap-3"><Button variant="destructive" disabled={busy} onClick={() => void update({ removed_at: new Date().toISOString() })}>Confirm removal</Button><Button variant="outline" disabled={busy} onClick={() => setConfirmation(false)}>Cancel</Button></div></div>}
  </section>;
}