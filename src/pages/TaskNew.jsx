import { useNavigate, useSearchParams } from 'react-router-dom';
import TaskForm from '../components/tasks/TaskForm.jsx';

/** A manager gives a task to someone: what to do (text, links, files) and an optional due date. */
export default function TaskNew() {
  const navigate = useNavigate();
  const forId = useSearchParams()[0].get('for') || '';
  const back = forId ? `/tasks/for/${forId}` : '/tasks';
  return (
    <TaskForm forId={forId} onCancel={() => navigate(back)}
      onDone={({ created, summary, failed }) => navigate(created.length === 1 ? `/tasks/${created[0].id}` : back, { state: { toast: summary, error: failed } })} />
  );
}
