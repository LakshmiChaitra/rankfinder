import { pageSession } from '@/lib/session';
import KeySettings from './settings';

export const dynamic = 'force-dynamic';

export default async function ApiKeysPage() {
  await pageSession();
  return <KeySettings />;
}
