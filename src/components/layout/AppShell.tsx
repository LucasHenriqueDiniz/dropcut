import type { PropsWithChildren } from 'react';
import { TopBar } from './TopBar';
import { UpdateBanner } from './UpdateBanner';
import { OnboardingModal } from '../onboarding/OnboardingModal';
import { WhatsNewModal } from '../onboarding/WhatsNewModal';
import { useAppIntro } from '../../lib/useAppIntro';

export function AppShell({ children }: PropsWithChildren) {
  const { showOnboarding, completeOnboarding, whatsNewNotes, dismissWhatsNew } = useAppIntro();

  return (
    <div className="bench">
      <TopBar />
      <UpdateBanner />
      {children}
      <OnboardingModal open={showOnboarding} onComplete={completeOnboarding} />
      <WhatsNewModal open={whatsNewNotes.length > 0} notes={whatsNewNotes} onClose={dismissWhatsNew} />
    </div>
  );
}
