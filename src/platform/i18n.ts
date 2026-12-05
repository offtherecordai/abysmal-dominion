/**
 * Localization scaffold. UI chrome (tabs, settings, intro, key banners) reads from these tables.
 * To localize a string: give it a key here and call `t('key')` at the call site. Unknown keys fall back to English.
 */
export type Lang = 'en' | 'es' | 'pt' | 'de';
export const LANGS: { id: Lang; name: string }[] = [{ id: 'en', name: 'English' }, { id: 'es', name: 'Español' }, { id: 'pt', name: 'Português' }, { id: 'de', name: 'Deutsch' }];

const en = {
  'tab.base': 'Dominion', 'tab.quests': 'Quests', 'tab.events': 'Events', 'tab.expedition': 'Expedition', 'tab.heroes': 'Heroes', 'tab.barracks': 'Drydock',
  'tab.research': 'Archive', 'tab.map': 'Trench Map', 'tab.raids': 'Raids', 'tab.covenant': 'Covenant & Ranks', 'tab.store': 'Store',
  'settings.title': 'Settings', 'settings.sfx': 'Sound effects', 'settings.music': 'Ambient abyss drone', 'settings.notify': 'Timer notifications',
  'settings.notifyHelp': 'Builds, commissioning, repairs, a full Searchlight, surges and raids. Fires while the game or installed app is open in the background.',
  'settings.lang': 'Language', 'settings.install': 'Install app', 'settings.installed': 'Installable from your browser menu (Add to Home Screen).',
  'intro.begin': 'Light the Magma Core', 'common.close': 'Close',
};
type Key = keyof typeof en;
const dict: Record<Lang, Partial<Record<Key, string>>> = {
  en,
  es: {
    'tab.base': 'Dominio', 'tab.quests': 'Misiones', 'tab.events': 'Eventos', 'tab.expedition': 'Expedición', 'tab.heroes': 'Héroes', 'tab.barracks': 'Cuartel',
    'tab.research': 'Archivo', 'tab.map': 'Mapa de la fosa', 'tab.raids': 'Asaltos', 'tab.covenant': 'Pacto y rangos', 'tab.store': 'Tienda',
    'settings.title': 'Ajustes', 'settings.sfx': 'Efectos de sonido', 'settings.music': 'Ambiente abisal', 'settings.notify': 'Avisos de temporizadores',
    'settings.notifyHelp': 'Construcciones, submarinos, reparaciones, reflector cargado, oleadas y asaltos.', 'settings.lang': 'Idioma', 'settings.install': 'Instalar app',
    'intro.begin': 'Encender el Obelisco', 'common.close': 'Cerrar',
  },
  pt: {
    'tab.base': 'Domínio', 'tab.quests': 'Missões', 'tab.events': 'Eventos', 'tab.expedition': 'Expedição', 'tab.heroes': 'Heróis', 'tab.barracks': 'Quartel',
    'tab.research': 'Arquivo', 'tab.map': 'Mapa da fossa', 'tab.raids': 'Ataques', 'tab.covenant': 'Pacto e ranking', 'tab.store': 'Loja',
    'settings.title': 'Configurações', 'settings.sfx': 'Efeitos sonoros', 'settings.music': 'Ambiente abissal', 'settings.notify': 'Notificações de tempo',
    'settings.lang': 'Idioma', 'settings.install': 'Instalar app', 'intro.begin': 'Acender o Obelisco', 'common.close': 'Fechar',
  },
  de: {
    'tab.base': 'Dominion', 'tab.quests': 'Aufträge', 'tab.events': 'Events', 'tab.expedition': 'Expedition', 'tab.heroes': 'Helden', 'tab.barracks': 'Kaserne',
    'tab.research': 'Archiv', 'tab.map': 'Grabenkarte', 'tab.raids': 'Überfälle', 'tab.covenant': 'Bund & Ränge', 'tab.store': 'Shop',
    'settings.title': 'Einstellungen', 'settings.sfx': 'Soundeffekte', 'settings.music': 'Tiefsee-Ambiente', 'settings.notify': 'Timer-Benachrichtigungen',
    'settings.lang': 'Sprache', 'settings.install': 'App installieren', 'intro.begin': 'Magma-Kern entzünden', 'common.close': 'Schließen',
  },
};

/**
 * Languages complete enough to offer to players. The others translate only the dock and a few Settings lines, so
 * they are not auto-selected from the browser and appear in Settings only with the dev tools on.
 */
export const READY_LANGS: Lang[] = ['en'];
const KEY = 'abysmal-dominion.lang';
let lang: Lang = 'en';
try {
  const saved = localStorage.getItem(KEY) as Lang | null;
  const nav = (typeof navigator !== 'undefined' ? navigator.language : 'en').slice(0, 2) as Lang;
  const ok = (l: Lang | null): l is Lang => !!l && !!dict[l] && READY_LANGS.includes(l);
  lang = ok(saved) ? saved : ok(nav) ? nav : 'en';
} catch { /* ignore */ }

export const getLang = () => lang;
export function setLang(l: Lang) { lang = l; try { localStorage.setItem(KEY, l); } catch { /* ignore */ } document.documentElement.lang = l; }
export const t = (k: Key): string => dict[lang][k] ?? en[k];
export const missingKeys = (l: Lang) => (Object.keys(en) as Key[]).filter((k) => !dict[l][k]);
