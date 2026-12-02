import { requireShellContext } from '@/shared/shell-data';
import { AppShell } from '@/shared/components/AppShell';
import { listSigningHistory } from '@/modules/signatures/signature.service';
import { SignaturesView } from '@/modules/signatures/components/SignaturesView';

export const dynamic = 'force-dynamic';

export default async function SignaturesPage() {
  const shell = await requireShellContext();
  const records = await listSigningHistory(shell.actor);

  return (
    <AppShell
      actor={shell.actor}
      notifications={shell.notifications}
      unreadCount={shell.unreadCount}
    >
      <SignaturesView
        records={records.map((r) => ({
          id: r.id,
          signerRole: r.signerRole,
          signerName: r.signerName,
          signatureImage: r.signatureImage,
          documentHash: r.documentHash,
          verificationCode: r.verificationCode,
          ipAddress: r.ipAddress,
          userAgent: r.userAgent,
          signedAt: r.signedAt.toISOString(),
          contract: r.contract,
        }))}
      />
    </AppShell>
  );
}
