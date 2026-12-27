import { useState } from 'react';
import { Modal } from '../ui/Modal';
import { Switch } from '../ui/Switch';
import { WindowsMenu } from '../WindowsMenu';
import { useTranslation } from '../../lib/locale';
import { usePresets } from '../../lib/PresetProvider';
import { useSettings } from '../../lib/SettingsProvider';
import { setContextMenu } from '../../lib/tauri';
import type { TranslationKey } from '../../lib/i18n';

const steps = [
  { titleKey: 'onboarding.simpleTitle', bodyKey: 'onboarding.simpleBody' },
  { titleKey: 'onboarding.contextMenuTitle', bodyKey: 'onboarding.contextMenuBody' },
  { titleKey: 'onboarding.nerdTitle', bodyKey: 'onboarding.nerdBody' },
] satisfies { titleKey: TranslationKey; bodyKey: TranslationKey }[];

const CONTEXT_MENU_STEP = 1;

type Props = {
  open: boolean;
  onComplete: () => void;
};

/** What each step talks about, drawn with the pieces of the app itself. */
function Picture({ step, hasMenu }: { step: number; hasMenu: boolean }) {
  const { presets } = usePresets();
  const { settings } = useSettings();
  if (step === CONTEXT_MENU_STEP) return <WindowsMenu presets={presets} mainId={settings.menu_preset_id} on={hasMenu} />;
  if (step === 0) {
    return (
      <div className="tour drop" aria-hidden>
        <div className="pile"><img src="/bench/cat.svg" alt="" /><img src="/bench/zombie.jpg" alt="" /><img src="/bench/capybara.jpg" alt="" /></div>
        <p><s>409 MB</s><b>20 MB</b></p>
      </div>
    );
  }
  return (
    <div className="tour cut" aria-hidden>
      <div className="shots">{Array.from({ length: 6 }, (_, index) => <i key={index} style={{ backgroundImage: 'url(/bench/zombie.jpg)' }} />)}</div>
      <div className="off" /><div className="off end" /><div className="range" /><div className="grip" /><div className="grip end" />
    </div>
  );
}

export function OnboardingModal({ open, onComplete }: Props) {
  const t = useTranslation();
  const [stepIndex, setStepIndex] = useState(0);
  const [wantsContextMenu, setWantsContextMenu] = useState(true);

  const step = steps[stepIndex];
  const isLastStep = stepIndex === steps.length - 1;

  const finish = () => {
    setContextMenu(wantsContextMenu).catch(console.error);
    onComplete();
  };

  return (
    <Modal open={open} label={t(step.titleKey)} describedBy="tour-words" className="wide">
      <Picture step={stepIndex} hasMenu={wantsContextMenu} />

      <div id="tour-words" aria-live="polite">
        <p className="step">{t('onboarding.stepCounter', { current: stepIndex + 1, total: steps.length })}</p>
        <h2>{t(step.titleKey)}</h2>
        <p>{t(step.bodyKey)}</p>
      </div>

      {stepIndex === CONTEXT_MENU_STEP && (
        <Switch label={t('onboarding.contextMenuToggle')} note={t('onboarding.contextMenuHint')} checked={wantsContextMenu} onChange={setWantsContextMenu} />
      )}

      <div className="row">
        <div className="dots" aria-hidden>{steps.map((item, index) => <i key={item.titleKey} className={index === stepIndex ? 'on' : ''} />)}</div>
        {stepIndex > 0
          ? <button type="button" className="second" onClick={() => setStepIndex((current) => current - 1)}>{t('onboarding.back')}</button>
          : <button type="button" className="second" onClick={finish}>{t('onboarding.skip')}</button>}
        <button type="button" className="main" onClick={() => (isLastStep ? finish() : setStepIndex((current) => current + 1))}>{isLastStep ? t('onboarding.finish') : t('onboarding.next')}</button>
      </div>
    </Modal>
  );
}
