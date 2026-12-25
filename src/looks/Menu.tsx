// How the right-click menu of Windows looks with the choices of this moment.
import { ChevronRight, Copy, SquareArrowOutUpRight } from 'lucide-react';
import { VIDEO, media, useStudio } from './studio';

const Mark = () => <img src="./icons/32x32.png" alt="" />;

export function Menu() {
  const { sizes, settings } = useStudio();
  const [first, ...others] = sizes;
  const inside = others.filter((item) => item.menu);
  return (
    <div className={`menu ${settings.menu ? '' : 'without'}`} role="img" aria-label={settings.menu ? `Menu do Windows com “Comprimir para o Discord (${first.mib} MB)”` : 'Menu do Windows sem o DropCut'}>
      <figure><img src={media(VIDEO.thumb)} alt="" /><figcaption>{VIDEO.name}</figcaption></figure>
      <ul>
        <li><SquareArrowOutUpRight size={17} />Abrir</li>
        {settings.menu && <li className="ours"><Mark />Comprimir para o Discord ({first.mib} MB)</li>}
        {settings.menu && (
          <li className="more"><Mark />DropCut<ChevronRight size={18} />
            <ul>{inside.map((item) => <li key={item.mib}>{item.mib} MB</li>)}<li>Abrir no editor</li></ul>
          </li>
        )}
        <li><Copy size={17} />Copiar</li>
      </ul>
    </div>
  );
}
