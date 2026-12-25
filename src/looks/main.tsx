import React from 'react';
import ReactDOM from 'react-dom/client';
import { StudioProvider } from './studio';
import { One } from './one/One';
import { OneMini } from './one/OneMini';
import { Two } from './two/Two';
import { TwoMini } from './two/TwoMini';
import { Small } from './small/Small';
import './fonts.css';

// ?d=1 or 2 picks the direction, ?w=mini shows the first small windows of the
// right-click menu and ?w=small&v=a or b the two versions that came after.
const query = new URLSearchParams(location.search);
const second = query.get('d') === '2';
const mini = query.get('w') === 'mini' || query.get('w') === 'small';
document.documentElement.className = `${second ? 'two' : 'one'} ${mini ? 'mini' : ''}`;

ReactDOM.createRoot(document.getElementById('look')!).render(
  <React.StrictMode>
    {query.get('w') === 'small' ? <Small /> : mini ? (second ? <TwoMini /> : <OneMini />) : <StudioProvider>{second ? <Two /> : <One />}</StudioProvider>}
  </React.StrictMode>,
);
