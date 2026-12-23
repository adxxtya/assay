import { PageHead } from '../components/PageHead.tsx';
import { Link } from '../lib/router.tsx';

export function NotFoundPage({ message = 'There is no page here.' }: { message?: string }) {
  return (
    <PageHead name="Not found" title={message}>
      <p>
        <Link to="/">Start an analysis</Link> or <Link to="/analyses">open a past one</Link>.
      </p>
    </PageHead>
  );
}
