import { redirect } from 'next/navigation';
import { getCurrentActor } from '@/core/security/auth';
import { listPrimaryDemoAccounts } from '@/modules/auth/auth.service';
import { LoginView } from '@/modules/auth/components/LoginView';

export const dynamic = 'force-dynamic';

export default async function LoginPage() {
  const actor = await getCurrentActor();
  if (actor) {
    redirect('/');
  }

  const demoAccounts = await listPrimaryDemoAccounts();
  return <LoginView demoAccounts={demoAccounts} />;
}
