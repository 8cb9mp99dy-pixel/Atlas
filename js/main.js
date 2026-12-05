import { startRouter } from './modules/router.js';
import { applyTheme, watchSystemTheme } from './modules/theme.js';
import { show, wireEvents } from './modules/shell.js';

applyTheme();
watchSystemTheme();
wireEvents();
startRouter((route) => {
  show(route);
  document.getElementById('main').focus({ preventScroll: true });
});
