import { pageSession } from '@/lib/session';
import { signOut } from './login/actions';
import Tracker from './tracker';

export const dynamic = 'force-dynamic';

export default async function Page() {
  await pageSession();
  return <Tracker signOut={signOut} />;
}
