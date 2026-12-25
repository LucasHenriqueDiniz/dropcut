import { ChevronRight, Copy, SquareArrowOutUpRight } from 'lucide-react';
import { mainPreset, type ClipPreset } from '../lib/presets';
import { useTranslation } from '../lib/locale';
import type { TranslateFn } from '../lib/i18n';

const Mark = () => <img src="/icons/32x32.png" alt="" draggable={false} />;

/** The first line of the real menu, word for word. See `context_menu.rs`. */
export function menuLine(preset: ClipPreset, t: TranslateFn) {
  return t(preset.id.startsWith('discord-') ? 'menu.discord' : 'menu.other', { size: preset.label });
}

/** How the right-click menu of Windows looks with the choices of this moment. */
export function WindowsMenu({ presets, mainId, on }: { presets: ClipPreset[]; mainId: string; on: boolean }) {
  const t = useTranslation();
  const main = mainPreset(presets, mainId);
  if (!main) return null;
  const others = presets.filter((preset) => preset.visible && preset.id !== main.id);
  const line = menuLine(main, t);
  return (
    <div className="menu" role="img" aria-label={on ? t('menu.aria', { line }) : t('menu.ariaOff')}>
      <figure>
        <img src="/bench/zombie.jpg" alt="" draggable={false} />
        <figcaption>{t('menu.file')}</figcaption>
      </figure>
      <ul>
        <li><SquareArrowOutUpRight size={17} />{t('menu.open')}</li>
        {on && <li className="ours"><Mark />{line}</li>}
        {on && (
          <li className="more">
            <Mark />DropCut<ChevronRight size={18} />
            <ul>
              {others.slice(0, 4).map((preset) => <li key={preset.id}>{preset.label}</li>)}
              <li>{t('menu.edit')}</li>
            </ul>
          </li>
        )}
        <li><Copy size={17} />{t('menu.copy')}</li>
      </ul>
    </div>
  );
}
