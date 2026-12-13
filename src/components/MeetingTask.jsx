import { useMemo } from 'react';
import TaskForm from './tasks/TaskForm.jsx';
import { useToast } from './Toast.jsx';

/** Give a task from the side panel, with the meeting still in view: the same form as on the Tasks page. */
export default function MeetingTask({ invited, assignee, onClose }) {
  const toast = useToast();
  // People in the meeting first.
  const here = useMemo(() => new Set(invited.map((p) => p.id)), [invited]);
  return (
    <div data-scroll-panel="" className="min-h-0 flex-1 overflow-y-auto">
      <TaskForm compact forId={assignee} first={here} onCancel={onClose}
        onDone={({ summary, failed }) => { (failed ? toast.error : toast.success)(summary); onClose(); }} />
    </div>
  );
}
