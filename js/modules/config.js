// Where Atlas keeps its data: the Supabase project it shares with Trackr and Racine.
// Changing project = these two lines. The publishable key is made to be public: it opens
// nothing by itself (every Atlas function also needs the secret this device holds).
export const SUPABASE_URL = 'https://jdwidpnoailjoaorgglk.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_rzKxyr_wTvoA4uohuy6xDQ_XAfy1Ak7';

// Links to the other apps (Open in Trackr…).
export const APPS = {
  trackr: 'https://8cb9mp99dy-pixel.github.io/Trackr/',
  racine: 'https://8cb9mp99dy-pixel.github.io/Racine/',
  hybrid: '',
};

// Third-party files, pinned (jsDelivr). Loaded only when a part needs them.
export const LIBS = {
  leafletJs: 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js',
  leafletCss: 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css',
  temporal: 'https://cdn.jsdelivr.net/npm/temporal-polyfill@1.0.9/global.js',
  fullcalendar: 'https://cdn.jsdelivr.net/npm/fullcalendar@7.1.5/all/global.js',
  fullcalendarTheme: 'https://cdn.jsdelivr.net/npm/fullcalendar@7.1.5/themes/classic/global.js',
  fullcalendarCss: [
    'https://cdn.jsdelivr.net/npm/fullcalendar@7.1.5/skeleton.css',
    'https://cdn.jsdelivr.net/npm/fullcalendar@7.1.5/themes/classic/theme.css',
    'https://cdn.jsdelivr.net/npm/fullcalendar@7.1.5/themes/classic/palette.css',
  ],
};
