/**
 * Localization scaffold. UI chrome (tabs, settings, intro, key heralds) reads from these tables.
 * To localize a string: give it a key here and call `t('key')` at the call site. Unknown keys fall back to English.
 */
export type Lang = 'en' | 'es' | 'pt' | 'de';
export const LANGS: { id: Lang; name: string }[] = [{ id: 'en', name: 'English' }, { id: 'es', name: 'Español' }, { id: 'pt', name: 'Português' }, { id: 'de', name: 'Deutsch' }];

const en = {
  'tab.base': 'Dominion', 'tab.quests': 'Quests', 'tab.events': 'Events', 'tab.sublevel': 'Depths', 'dock.sublevel': 'Depths', 'dock.map': 'Trench', 'tab.heroes': 'Heroes', 'tab.barracks': 'Drydock',
  'tab.research': 'Archive', 'tab.map': 'Trench Map', 'tab.raids': 'Raids', 'tab.covenant': 'Covenant & Ranks', 'tab.store': 'Shop',
  'settings.title': 'Settings', 'settings.music': 'Ambient Audio', 'settings.notify': 'Timer notifications',
  'settings.notifyHelp': 'Builds, commissioning, repairs, full Oxygen, surges and raids. Fires while the game or installed app is open in the background.',
  'settings.lang': 'Language', 'settings.install': 'Install app', 'settings.installed': 'Installable from your browser menu (Add to Home Screen).',
  'intro.begin': 'Light the Magma Core', 'common.close': 'Close',
};
type Key = keyof typeof en;
const dict: Record<Lang, Partial<Record<Key, string>>> = {
  en,
  es: {
    'tab.base': 'Dominio', 'tab.quests': 'Misiones', 'tab.events': 'Eventos', 'tab.sublevel': 'Profundidades', 'dock.sublevel': 'Fondo', 'dock.map': 'Fosa', 'tab.heroes': 'Héroes', 'tab.barracks': 'Cuartel',
    'tab.research': 'Archivo', 'tab.map': 'Mapa de la fosa', 'tab.raids': 'Asaltos', 'tab.covenant': 'Pacto y rangos', 'tab.store': 'Tienda',
    'settings.title': 'Ajustes', 'settings.music': 'Audio ambiental', 'settings.notify': 'Avisos de temporizadores',
    'settings.notifyHelp': 'Construcciones, submarinos, reparaciones, reflector cargado, oleadas y asaltos.', 'settings.lang': 'Idioma', 'settings.install': 'Instalar app',
    'intro.begin': 'Encender el Núcleo de Magma', 'common.close': 'Cerrar',
  },
  pt: {
    'tab.base': 'Domínio', 'tab.quests': 'Missões', 'tab.events': 'Eventos', 'tab.sublevel': 'Profundezas', 'dock.sublevel': 'Fundo', 'dock.map': 'Fossa', 'tab.heroes': 'Heróis', 'tab.barracks': 'Quartel',
    'tab.research': 'Arquivo', 'tab.map': 'Mapa da fossa', 'tab.raids': 'Ataques', 'tab.covenant': 'Pacto e ranking', 'tab.store': 'Loja',
    'settings.title': 'Configurações', 'settings.music': 'Áudio ambiente', 'settings.notify': 'Notificações de tempo',
    'settings.lang': 'Idioma', 'settings.install': 'Instalar app', 'intro.begin': 'Acender o Núcleo de Magma', 'common.close': 'Fechar',
  },
  de: {
    'tab.base': 'Dominion', 'tab.quests': 'Aufträge', 'tab.events': 'Events', 'tab.sublevel': 'Tiefen', 'dock.sublevel': 'Tiefen', 'dock.map': 'Graben', 'tab.heroes': 'Helden', 'tab.barracks': 'Kaserne',
    'tab.research': 'Archiv', 'tab.map': 'Grabenkarte', 'tab.raids': 'Überfälle', 'tab.covenant': 'Bund & Ränge', 'tab.store': 'Shop',
    'settings.title': 'Einstellungen', 'settings.music': 'Umgebungsklang', 'settings.notify': 'Timer-Benachrichtigungen',
    'settings.lang': 'Sprache', 'settings.install': 'App installieren', 'intro.begin': 'Magma-Kern entzünden', 'common.close': 'Schließen',
  },
};

/**
 * Languages offered to players. German, Spanish and Portuguese are beta: the interface's buttons, tabs, headings,
 * settings and event names are translated (platform/translate.ts); longer descriptions are still in English. They
 * are labelled "beta" in Settings and are not auto-selected from the browser.
 */
export const READY_LANGS: Lang[] = ['en', 'de', 'es', 'pt'];
export const BETA_LANGS: Lang[] = ['de', 'es', 'pt'];
const KEY = 'abysmal-dominion.lang';
let lang: Lang = 'en';
try {
  const saved = localStorage.getItem(KEY) as Lang | null;
  const nav = (typeof navigator !== 'undefined' ? navigator.language : 'en').slice(0, 2) as Lang;
  const ok = (l: Lang | null): l is Lang => !!l && !!dict[l] && READY_LANGS.includes(l);
  lang = ok(saved) ? saved : ok(nav) && !BETA_LANGS.includes(nav) ? nav : 'en';
} catch { /* ignore */ }

export const getLang = () => lang;
export function setLang(l: Lang) { lang = l; try { localStorage.setItem(KEY, l); } catch { /* ignore */ } document.documentElement.lang = l; }
export const t = (k: Key): string => dict[lang][k] ?? en[k];
export const missingKeys = (l: Lang) => (Object.keys(en) as Key[]).filter((k) => !dict[l][k]);
