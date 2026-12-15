import { Link } from 'react-router';
import { EmptyState, Panel } from '../../components/ui.jsx';

export function NotFound() {
  return (
    <Panel>
      <EmptyState title="Page not available" action={<Link to="/" className="text-accent underline">Go to overview</Link>}>
        It does not exist, or your role does not include it.
      </EmptyState>
    </Panel>
  );
}
