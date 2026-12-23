import { createRoot } from 'react-dom/client';
import './styles/global.css';
import './styles/loader.css';
import App from './App';

const root = createRoot(document.getElementById('root'));

// The CMS (/admin) is its own app, loaded only there so visitors never download it.
if (/^\/admin(\/|$)/.test(window.location.pathname)) {
  // index.html locks scrolling (is-loading) until the site's intro loader opens; the CMS has no loader.
  document.documentElement.classList.remove('is-loading');
  import('./admin/Admin.jsx').then(({ default: Admin }) => root.render(<Admin />));
} else {
  root.render(<App />);
}
