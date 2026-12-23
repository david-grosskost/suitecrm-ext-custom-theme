import {NgModule} from '@angular/core';
import {CommonModule} from '@angular/common';
import {
    darkBlock, darkVariables, fetchScheme, isDark, markDocument, nextScheme, onSystemChange,
    readScheme, saveScheme, Scheme, SCHEME_ATTRIBUTE, SCHEME_ICONS, SCHEME_NAMES, SCHEME_WORDS, Tint, tintOf,
} from './dark';

// custom-theme: loaded by SuiteCRM 8 when the interface starts (module
// federation, declared by config/extension.php). It changes the frame around
// SuiteCRM's screens, never the screens themselves:
// - the horizontal menu bar becomes a vertical rail of icons on the left,
//   which opens on a click and lies over the content;
// - each module gets the icon SuiteCRM already ships
//   (themes/suite8/images/<Module>.svg), tinted with its own accent;
// - the colours chosen in Administration are written as CSS variables, which
//   is all SuiteCRM 8 needs to be re-tinted.
//
// All of that on a wide screen only. On a phone SuiteCRM draws a bar and a menu
// of its own, made for it: they stay, and only take the client's colours.
//
// Everything comes from one legacy entry point, open without login so the
// login screen is themed too. It serves only colours: nothing of the data,
// nothing of this instance.

const THEME_URL = 'legacy/index.php?entryPoint=customTheme';
const ICON_URL = (module: string): string => `legacy/themes/suite8/images/${module}.svg`;
// The client's logo, through SuiteCRM's own door: it serves the one uploaded
// in Administration, and its default when none was. Browsers keep it a long
// time: its version makes a new address for a new logo.
const LOGO_URL = 'legacy/index.php?entryPoint=getImage&themeName=suite8&imageName=company_logo.png';
// The file SuiteCRM writes when a logo is saved (Administration, logo.php of
// the core). Asked again on each load (a light request, mostly answered « not
// modified »): its validator is the version. Read here, not on the server,
// because the Module Loader's scanner refuses every file function in PHP.
const LOGO_FILE = 'legacy/custom/themes/default/images/company_logo.png';
let logoVersion = '';
const readLogoVersion = async (): Promise<string> => {
    try {
        const answer = await fetch(LOGO_FILE, {method: 'HEAD', cache: 'no-cache', credentials: 'same-origin'});

        return answer.ok ? (answer.headers.get('etag') ?? answer.headers.get('last-modified') ?? '') : '';
    } catch {
        return '';
    }
};
const logoUrl = (): string => logoVersion === '' ? LOGO_URL : `${LOGO_URL}&v=${encodeURIComponent(logoVersion)}`;

/**
 * SuiteCRM's own logo (login screen, its header) points at the file itself,
 * which browsers keep too: the same version is added to its address. Watched,
 * because Angular draws those images whenever the screen changes.
 */
const freshLogos = (): void => {
    if (logoVersion === '') {
        return;
    }
    for (const image of Array.from(document.querySelectorAll<HTMLImageElement>('img[src*="company_logo.png"]'))) {
        const source = image.getAttribute('src') ?? '';
        if (source.includes('entryPoint=getImage') || source.includes('v=')) {
            continue;
        }
        image.setAttribute('src', `${source}${source.includes('?') ? '&' : '?'}v=${encodeURIComponent(logoVersion)}`);
    }
};

// The grey SuiteCRM paints its module icons with. Replaced by the module's
// accent; the white inner detail is kept, which is what gives the icons their
// relief once they are coloured.
const ICON_GREY = /#778591/gi;

const STYLE_ID = 'custom-theme-style';
const ICON_STYLE_ID = 'custom-theme-icons';
const MARK = 'data-custom-theme';

/**
 * Where the rail and the bar have room. SuiteCRM switches to its mobile bar at
 * 768 pixels and below (onResize of its base-navbar component, 8.10.2): the
 * theme steps back at the very same width, or the two would overlap.
 */
const WIDE = '(min-width: 769px)';
const wide = (): boolean => window.matchMedia(WIDE).matches;

/** SuiteCRM's own bar on a narrow screen. */
const PHONE_BAR = 'ul.mobilenavbar';

interface Rail {
    width: number;
    open: number;
}

interface Payload {
    variables: Record<string, string>;
    accents: Record<string, string>;
    rail: Rail;
    legacy: Record<string, Swap>;
    angular: Record<string, Swap>;
    dark?: Dark;
}

/** The dark mode's values of the same variables, from the server. */
interface Dark {
    variables: Record<string, string>;
    legacy: Record<string, string>;
    angular: Record<string, string>;
}

/* ------------------------------------------------------ the dark mode ---- */

/** The choice shown now, and what applies it to the page and its frames. */
let shown: Scheme = readScheme();
let variables: {light: Record<string, string>; dark: Record<string, string>} = {light: {}, dark: {}};

const SCHEME_BUTTON = `[${MARK}-scheme]`;
const SCHEME_ENTRY = `[${MARK}-scheme-entry]`;

/**
 * Shows a choice: marks the page and every frame, and sets the colours the
 * Administration chose for that mode. Those are written on the root element
 * itself, which no stylesheet can outrank: the dark ones replace the light.
 */
const showScheme = (scheme: Scheme): void => {
    shown = scheme;
    markDocument(document, scheme);
    const chosen = isDark(scheme) ? variables.dark : variables.light;
    for (const [name, value] of Object.entries(chosen)) {
        document.documentElement.style.setProperty(name, value);
    }
    for (const frame of Array.from(document.querySelectorAll<HTMLIFrameElement>('iframe'))) {
        try {
            if (frame.contentDocument !== null) {
                markDocument(frame.contentDocument, scheme);
            }
        } catch {
            // A frame of another origin is none of our business.
        }
    }

    const button = document.querySelector<HTMLElement>(SCHEME_BUTTON);
    if (button !== null) {
        button.innerHTML = SCHEME_ICONS[scheme];
        button.title = SCHEME_WORDS[scheme];
        button.setAttribute('aria-label', SCHEME_WORDS[scheme]);
    }
    const entry = document.querySelector<HTMLElement>(SCHEME_ENTRY);
    if (entry !== null) {
        entry.innerHTML = `${SCHEME_ICONS[scheme]}<span>${SCHEME_NAMES[scheme]}</span>`;
    }
};

const turnScheme = (): void => {
    const next = nextScheme(shown);
    showScheme(next);
    void saveScheme(next);
};

/** The button of the top bar that goes round light, dark, as the computer. */
const schemeButton = (): HTMLElement => {
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute(`${MARK}-scheme`, '');
    button.addEventListener('click', turnScheme);

    return button;
};

/**
 * The same choice on a phone, where the bar has no room for one more button:
 * an entry of the user's menu, above the logout. Angular draws that menu
 * again when it wants, so the entry is put back when missing.
 */
const schemeEntry = (): void => {
    const menu = document.querySelector(`${PHONE_BAR} .global-links-dropdown`);
    if (menu === null || menu.querySelector(SCHEME_ENTRY) !== null) {
        return;
    }
    const entry = document.createElement('button');
    entry.type = 'button';
    entry.className = 'dropdown-item';
    entry.setAttribute(`${MARK}-scheme-entry`, '');
    // The menu closes on a click it hears of. It stays open here: the entry
    // says the choice just made.
    for (const kind of ['mousedown', 'mouseup', 'click']) {
        entry.addEventListener(kind, event => event.stopPropagation());
    }
    entry.addEventListener('click', turnScheme);
    menu.insertBefore(entry, menu.querySelector(':scope > scrm-logout-ui'));
    showScheme(shown);
};

/**
 * Paints the icons from the stylesheet rather than by hand.
 *
 * Angular redraws the whole menu at every change of screen — barely one
 * entry in thirty survives — so an icon added to an entry disappears with
 * it and comes back a moment later, which flickers. Nothing in the markup
 * names the module except the addresses of its submenu, and :has() can
 * reach those: one rule per module, written once, and the icon is there the
 * instant SuiteCRM draws the entry.
 */
const paintIcons = async (accents: Record<string, string>): Promise<string[]> => {
    const rules: string[] = [];
    const painted: string[] = [];
    for (const [module, accent] of Object.entries(accents)) {
        const found = `nav.navbar li.top-nav:has(a[href*="return_module=${module}&"])`;
        rules.push(`${found} a.top-nav-link { --ct-accent: ${accent}; }`);

        const svg = await iconFor(module);
        if (svg === null) {
            continue;
        }
        const drawn = encodeURIComponent(svg.replace(ICON_GREY, accent))
            .replace(/'/g, '%27')
            .replace(/"/g, '%22');
        rules.push(`${found} a.top-nav-link::after { background-image: url("data:image/svg+xml,${drawn}"); }`);
        painted.push(module);
    }

    let sheet = document.getElementById(ICON_STYLE_ID);
    if (sheet === null) {
        sheet = document.createElement('style');
        sheet.id = ICON_STYLE_ID;
        document.head.append(sheet);
    }
    sheet.textContent = rules.join('\n');

    return painted;
};

/**
 * The login screen: no menu, so no rail — and nothing else around the form
 * either. The logo already stands in the middle of it, so SuiteCRM's bar and
 * its footer have nothing to say there.
 */
const bareScreen = (): string => `
nav.navbar, scrm-footer-ui, footer { display: none !important; }
body { background: var(--st-surface, #f1f5f9); }
`;

/**
 * The dark mode of what this module draws itself (the rail, the bar, the
 * button that switches), and that button in either mode. SuiteCRM's own
 * screens get theirs from the overlay: see darkBlock.
 */
const DARK = `html[${SCHEME_ATTRIBUTE}="dark"]`;
const darkLayout = (): string => `
[${MARK}-scheme] {
  display: inline-flex; align-items: center; justify-content: center;
  width: 34px; height: 34px; margin: 0 6px; padding: 0;
  border: 0; border-radius: 8px; background: none; color: #fff; cursor: pointer;
}
[${MARK}-scheme]:hover, [${MARK}-scheme]:focus-visible { background: rgba(255, 255, 255, .16); }
${DARK} body { background: var(--st-surface, #151c23); }
${DARK} nav.navbar { border-right-color: rgba(255, 255, 255, .08) !important; }
${DARK} [${MARK}-pin] { color: #94a3b8; border-bottom-color: rgba(255, 255, 255, .08); }
${DARK} [${MARK}-pin]:hover, ${DARK} nav.navbar [${MARK}-item]:hover { background: rgba(255, 255, 255, .06); }
${DARK} nav.navbar [${MARK}-item], ${DARK} nav.navbar li.top-nav .dropdown-menu a { color: #cbd5e1 !important; }
${DARK} nav.navbar li.top-nav .dropdown-menu a:hover, ${DARK} nav.navbar li.top-nav .dropdown-menu a:focus-visible { background: rgba(255, 255, 255, .06); color: #f1f5f9 !important; }
${DARK} nav.navbar li.top-nav .dropdown-menu a svg, ${DARK} nav.navbar li.top-nav .dropdown-menu a svg * { fill: #94a3b8 !important; }
${DARK} nav.navbar li.top-nav .dropdown-menu { border-color: rgba(255, 255, 255, .1); box-shadow: 0 8px 24px rgba(0, 0, 0, .5); }
${DARK} [${MARK}-bar] .dropdown-menu, ${DARK} [${MARK}-bar] .dropdown-menu a { color: #e2e8f0 !important; }
${DARK} [${MARK}-bar] .dropdown-menu svg, ${DARK} [${MARK}-bar] .dropdown-menu svg * { fill: #94a3b8; }
`;

/** The stylesheet of the theme, created once and rewritten when needed. */
const styleSheet = (): HTMLStyleElement => {
    let style = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
    if (!style) {
        style = document.createElement('style');
        style.id = STYLE_ID;
        document.head.appendChild(style);
    }

    return style;
};

/**
 * The layout: the navbar leaves the flow and becomes a rail against the left
 * edge, the content moves aside by its width. Written against SuiteCRM's
 * component names (scrm-…), which are stable, rather than against generated
 * class names, which are not.
 */
const layout = (rail: Rail): string => `
/* The rail is wider than a row is tall: an icon centred in it then keeps
   clear of the three dots standing against the right edge. */
:root {
  --ct-row: ${rail.width}px;
  --ct-rail: ${rail.width + 10}px;
  --ct-rail-open: ${rail.open}px;
  --ct-bar: ${rail.width}px;
}
body { background: var(--st-surface, #f1f5f9); }

@media ${WIDE} {
/* The bar leaves the flow and stands against the left edge. !important all
   the way: SuiteCRM's own rules are more specific than ours. */
nav.navbar {
  position: fixed !important; top: var(--ct-bar) !important; left: 0 !important; bottom: 0 !important;
  width: var(--ct-rail) !important; height: calc(100vh - var(--ct-bar)) !important;
  flex-direction: column !important; align-items: stretch !important;
  justify-content: flex-start !important; flex-wrap: nowrap !important;
  padding: 0 !important; overflow: visible !important;
  background: var(--st-rail, #fff) !important;
  border-right: 1px solid rgba(15, 23, 42, .08);
  z-index: 1040; transition: width .15s ease;
}
/* The rail opens on a click, never on the pointer passing by: a menu that
   unfolds by itself gets in the way of the screen behind it. */

/* Every module is in the rail, so the list is longer than the screen and the
   rail scrolls. A box that scrolls clips what sticks out of it, which is why
   the submenus are taken out of the flow below. */
nav.navbar { overflow-y: auto !important; overflow-x: hidden !important; }
/* Closed, the rail is 56 pixels wide: a scrollbar would take a fifth of them
   and crush the icons against the edge. It scrolls with the wheel instead,
   and shows a thin bar once there is room for it. */
html:not([${MARK}-pinned]) nav.navbar { scrollbar-width: none; -ms-overflow-style: none; }
html:not([${MARK}-pinned]) nav.navbar::-webkit-scrollbar { width: 0; height: 0; }
html[${MARK}-pinned] nav.navbar { scrollbar-width: thin; }

/* Closed, an entry is its icon alone, centred: the label is taken out of the
   flow rather than merely faded, or the centring would still count it. */
html:not([${MARK}-pinned]) nav.navbar [${MARK}-item],
html:not([${MARK}-pinned]) nav.navbar [${MARK}-pin] { padding: 0 !important; justify-content: center; }
/* Closed, no name shows — and the rule reaches the entries SuiteCRM has
   just redrawn, before this extension has dressed them: otherwise the names
   flash across the rail at every change of screen. */
html:not([${MARK}-pinned]) nav.navbar a.top-nav-link > span:not([${MARK}-icon]):not([${MARK}-letter]):not([${MARK}-more]),
html:not([${MARK}-pinned]) nav.navbar a.home-nav-link > span:not([${MARK}-icon]):not([${MARK}-letter]):not([${MARK}-more]) {
  display: none !important;
}


/* Pinned open: the rail keeps its full width and the content stands beside
   it rather than under it, so nothing is hidden. */
html[${MARK}-pinned] nav.navbar { width: var(--ct-rail-open) !important; box-shadow: 0 0 24px rgba(15, 23, 42, .12); }
html[${MARK}-pinned] app-root { padding-left: var(--ct-rail-open); }

[${MARK}-pin] {
  flex: 0 0 auto; height: var(--ct-row); width: 100%;
  display: flex; align-items: center; gap: 12px; padding: 0 13px;
  border: 0; background: none; cursor: pointer; color: #64748b;
  border-bottom: 1px solid rgba(15, 23, 42, .06);
}
[${MARK}-pin]:hover { background: rgba(15, 23, 42, .04); }
[${MARK}-pin] span {
  flex: 0 0 30px; display: flex; flex-direction: column; align-items: center;
  justify-content: center; gap: 4px; height: 30px;
}
[${MARK}-pin] i {
  display: block; width: 18px; height: 2px; border-radius: 2px; background: currentColor;
  transition: transform .15s ease, opacity .15s ease;
}
/* Open, the three lines fold into a cross. */
html[${MARK}-pinned] [${MARK}-pin] i:first-child { transform: translateY(6px) rotate(45deg); }
html[${MARK}-pinned] [${MARK}-pin] i:nth-child(2) { opacity: 0; }
html[${MARK}-pinned] [${MARK}-pin] i:last-child { transform: translateY(-6px) rotate(-45deg); }

nav.navbar .navbar-collapse { display: block !important; width: 100% !important; flex-basis: auto !important; }
nav.navbar ul.navbar-nav { flex-direction: column !important; width: 100% !important; margin: 0 !important; padding: 0 !important; }
nav.navbar li.top-nav, nav.navbar li.nav-item { width: 100% !important; position: relative !important; }
nav.navbar .menu-item-wrapper { width: 100% !important; }

/* One row per module: the tinted icon, then the label, which only shows
   once the rail is open. */
nav.navbar a.top-nav-link, nav.navbar a.home-nav-link {
  display: flex !important; align-items: center; gap: 12px;
  height: var(--ct-row); padding: 0 13px; margin: 0 !important;
  white-space: nowrap; overflow: hidden; position: relative;
}
/* Bootstrap draws a caret on ::after; that space becomes the icon instead,
   painted by the rules written for each module. */
nav.navbar a.top-nav-link::after {
  content: '' !important; display: block; order: -1; flex: 0 0 30px;
  width: 30px; height: 30px; border: 0 !important; margin: 0 !important;
  background-repeat: no-repeat; background-position: center; background-size: 30px 30px;
}
/* A module SuiteCRM ships no icon for keeps the letter tile added to it. */
nav.navbar a.top-nav-link:has([${MARK}-letter])::after { display: none; }

nav.navbar a.top-nav-link::before, nav.navbar a.home-nav-link::before {
  content: ''; position: absolute; left: 0; top: 0; width: 3px; height: 100%;
  background: var(--ct-accent, transparent);
}
nav.navbar [${MARK}-icon] { flex: 0 0 30px; width: 30px; height: 30px; display: block; }
nav.navbar [${MARK}-icon] svg { width: 30px; height: 30px; display: block; }

/* Home keeps the icon SuiteCRM draws for it, which is white and invisible on
   a light rail: it takes the entry's colour. */
nav.navbar a.home-nav-link scrm-image svg,
nav.navbar a.home-nav-link scrm-image svg * { fill: var(--ct-accent, #64748b) !important; }
nav.navbar a.home-nav-link scrm-image { flex: 0 0 30px; display: flex; justify-content: center; }
nav.navbar [${MARK}-letter] {
  flex: 0 0 30px; width: 30px; height: 30px; border-radius: 8px;
  display: flex; align-items: center; justify-content: center;
  font-weight: 700; font-size: 13px; color: #fff;
}
nav.navbar [${MARK}-item], nav.navbar [${MARK}-item]:hover {
  color: #334155 !important; text-decoration: none !important;
}
/* The entry stays where it is under the pointer: SuiteCRM's own hover adds a
   margin at the top, which makes the row jump away. It grows instead. */
nav.navbar [${MARK}-item]:hover { background: rgba(15, 23, 42, .06); }
nav.navbar [${MARK}-item]:hover [${MARK}-icon],
nav.navbar [${MARK}-item]:hover [${MARK}-letter] { transform: scale(1.14); }
nav.navbar [${MARK}-item]:hover > span:not([${MARK}-icon]):not([${MARK}-letter]):not([${MARK}-more]) { font-weight: 600; }
nav.navbar [${MARK}-icon], nav.navbar [${MARK}-letter] { transition: transform .12s ease; }

/* Three dots on the right say an entry has a submenu, in place of the caret
   wiped when the entry is dressed. They show once the rail is open. */
/* The name of a module, shown beside its icon while the rail is closed.
   The browser's own tooltip is slow to appear and cannot be styled. */
[${MARK}-tip] {
  position: fixed; z-index: 1060; transform: translateY(-50%);
  background: #1d283a; color: #fff; font-size: 12px; line-height: 1;
  padding: 7px 10px; border-radius: 6px; white-space: nowrap;
  opacity: 0; pointer-events: none; transition: opacity .1s ease;
  box-shadow: 0 4px 14px rgba(15, 23, 42, .25);
}
[${MARK}-tip][${MARK}-shown] { opacity: 1; }
html[${MARK}-pinned] [${MARK}-tip] { display: none; }

/* The dots take the whole height of the row: a target of a few pixels is
   one you fight with. They show on the row's hover even when the rail is
   closed, where they stand in a column for want of width. */
nav.navbar [${MARK}-more] {
  position: absolute; right: 0; top: 0; height: 100%; width: 18px;
  display: flex; align-items: center; justify-content: center; gap: 3px;
  margin: 0; opacity: 0; transition: opacity .12s ease; cursor: pointer;
}
html:not([${MARK}-pinned]) nav.navbar [${MARK}-more] { flex-direction: column; width: 14px; }
html[${MARK}-pinned] nav.navbar [${MARK}-more] { right: 6px; width: 18px; opacity: .45; }
nav.navbar [${MARK}-item]:hover [${MARK}-more] { opacity: .95; }
nav.navbar [${MARK}-more] i { width: 3px; height: 3px; border-radius: 50%; background: currentColor; flex: 0 0 3px; }
/* The label of an entry: Angular's own span for a module, ours for Home.
   It is never replaced, only dressed around — Angular keeps it right when
   it reuses an entry for another module. */
nav.navbar [${MARK}-item] > span:not([${MARK}-icon]):not([${MARK}-letter]):not([${MARK}-more]) {
  font-size: 13px; font-weight: 500; opacity: 0; transition: opacity .12s ease;
}
/* The icon is added at the end of the link, so that Angular's own label is
   left untouched: it is put back in front here. */
nav.navbar [${MARK}-icon], nav.navbar [${MARK}-letter] { order: -1; }
html[${MARK}-pinned] nav.navbar [${MARK}-item] > span:not([${MARK}-icon]):not([${MARK}-letter]):not([${MARK}-more]) {
  opacity: 1;
}

/* The submenu of an entry opens beside the rail. Fixed rather than absolute:
   the rail scrolls, and a box that scrolls clips what sticks out of it, so an
   absolute submenu would be cut off at the rail's edge. The code sets top and
   left as the pointer arrives.

   Every dropdown of an entry, not only those SuiteCRM marks "submenu":
   Administration carries "main mobile-admin-dropdown" instead, and matching
   the class alone left its fifty-eight entries clipped inside the rail. The
   entry it hangs from is what makes it a submenu here, not the name SuiteCRM
   gave it. */
nav.navbar li.top-nav .dropdown-menu {
  display: none !important;
  position: fixed !important; left: var(--ct-rail) !important; margin: 0 !important;
  border: 1px solid rgba(15, 23, 42, .1); border-radius: 8px;
  box-shadow: 0 8px 24px rgba(15, 23, 42, .12);
}
html[${MARK}-pinned] nav.navbar li.top-nav .dropdown-menu { left: var(--ct-rail-open) !important; }
/* Opened by the three dots alone, never by the row: clicking a module should
   go to the module, not unfold a menu under the pointer. */
nav.navbar li.top-nav .dropdown-menu[${MARK}-open] { display: block !important; }

/* The rule above reaches every dropdown of the entry, nested ones included,
   and only the outer one is ever marked open -- which left the second level
   of Administration unreachable: its eight first entries are the names of
   groups, which lead nowhere by design, and the fifty-one screens behind
   them could not be opened at all. A group opens its own on hover, beside
   it rather than over it, as SuiteCRM does in its horizontal bar. */
nav.navbar li.top-nav li.dropdown-submenu:hover .dropdown-menu,
nav.navbar li.top-nav li.dropdown-submenu:focus-within .dropdown-menu,
nav.navbar li.top-nav li.dropdown-submenu[${MARK}-unfolded] .dropdown-menu {
  display: flex !important; flex-direction: column !important;
  position: absolute !important; top: 0 !important; left: 100% !important;
}

/* The submenu says which module it belongs to: opened from the dots of a
   closed rail, nothing else would tell. */
nav.navbar li.top-nav .dropdown-menu::before {
  content: attr(${MARK}-of); display: block;
  padding: 10px 16px 7px; font-size: 11px; font-weight: 700;
  letter-spacing: .04em; text-transform: uppercase; color: #94a3b8;
}
nav.navbar li.top-nav .dropdown-menu:not([${MARK}-of])::before { display: none; }
/* SuiteCRM writes its menu in white, for its dark bar: on the rail's light
   panel, the entries of a submenu read like the rail's own. */
nav.navbar li.top-nav .dropdown-menu a {
  color: #334155 !important;
}
nav.navbar li.top-nav .dropdown-menu a:hover, nav.navbar li.top-nav .dropdown-menu a:focus-visible {
  background: rgba(15, 23, 42, .06); color: #0f172a !important;
}
/* Their icons are white too, and the recently viewed entry has the dark
   band of SuiteCRM's bar. */
nav.navbar li.top-nav .dropdown-menu a svg, nav.navbar li.top-nav .dropdown-menu a svg * { fill: #64748b !important; }
nav.navbar li.top-nav .dropdown-menu .submenu { background: transparent !important; }

/* SuiteCRM keeps a folded copy of the menu for the modules that do not fit
   its horizontal bar. The limit is lifted (config/services), so every module
   is a full entry with its submenu and that copy only repeats them. */
nav.navbar scrm-menu-items-list { display: none !important; }

/* What the rail has no room for. */
/* The bar across the top carries what is not a module and what the rail is
   too narrow for: the search, the quick actions, the user's menu. */
[${MARK}-bar] {
  position: fixed; top: 0; left: 0; right: 0; height: var(--ct-bar);
  display: flex; align-items: center; gap: 8px; padding: 0 14px;
  background: linear-gradient(to right top, var(--st-header-from, #0369a0), var(--st-header-to, #3abff8));
  color: #fff; z-index: 1050;
}
[${MARK}-bar] [${MARK}-gap] { flex: 1 1 auto; }

/* The client's logo, served by SuiteCRM itself: the one uploaded in
   Administration when there is one. */
[${MARK}-bar] [${MARK}-logo] {
  flex: 0 0 auto; display: flex; align-items: center;
  width: calc(var(--ct-rail) * 3); max-width: 190px;
}
[${MARK}-bar] [${MARK}-logo] img { max-height: 34px; max-width: 100%; object-fit: contain; display: block; }

/* The search sits in the middle of the window whatever stands on either
   side of it, so it is taken out of the row rather than squeezed between. */
[${MARK}-bar] scrm-search-bar {
  position: absolute; left: 50%; transform: translateX(-50%);
}

/* The controls keep their behaviour; only their colours change, so they can
   be read on the gradient. */
/* The quick actions and the user's menu were stacked in a column, as the
   rail asked of them: in a bar they stand in a row. */
[${MARK}-bar] .action-group, [${MARK}-bar] .global-links {
  display: flex !important; align-items: center; gap: 2px; height: 40px;
}
/* Each control gets the same square, so they read as one row of buttons
   rather than a line of odds and ends. */
[${MARK}-bar] .action-group > div:not(.dropdown-menu),
[${MARK}-bar] .global-links > *:not(.dropdown-menu) {
  flex: 0 0 40px !important; width: 40px !important; height: 40px;
  display: flex !important; align-items: center; justify-content: center;
}
[${MARK}-bar] .action-link, [${MARK}-bar] .dropdown-toggle {
  width: 40px; height: 40px !important; display: flex !important; align-items: center;
  justify-content: center; padding: 0 !important;
}
/* The icons sat on the text baseline inside their wrapper, which left them
   hanging at the bottom of the bar however well the wrapper was centred. */
[${MARK}-bar] scrm-image, [${MARK}-bar] .action-btn-icon, [${MARK}-bar] .sicon {
  display: flex !important; align-items: center; justify-content: center; line-height: 0;
}
[${MARK}-bar] svg { display: block; }
/* SuiteCRM leaves a margin to the right of an icon, for the words that
   usually follow it. Alone in its square, that margin pushes it off centre. */
[${MARK}-bar] svg { margin: 0 !important; }
[${MARK}-bar] .sicon, [${MARK}-bar] svg-icon { width: auto !important; }
/* The shortcut to the search on a narrow screen: the bar carries the search
   itself, and an empty square would sit in the row. */
[${MARK}-bar] .search-mobile-view { display: none !important; }
[${MARK}-bar] .action-group > div:has(.search-mobile-view) { display: none !important; }
[${MARK}-bar] ul.navbar-nav {
  flex-direction: row !important; align-items: center; height: 40px;
  margin: 0 !important; padding: 0 !important;
}
[${MARK}-bar] li { display: flex; align-items: center; }
/* Their own menus hang under the bar, not beside it — and they keep their
   own layout: the rules that put the controls in a row must not reach
   inside them, or the user's menu comes out as a strip across the bar. */
[${MARK}-bar] .dropdown-menu {
  position: absolute !important; top: 100% !important;
  flex-direction: column !important; align-items: stretch !important;
  min-width: 190px !important; width: auto !important; height: auto !important;
  /* SuiteCRM pushes the notifications panel down by forty-two pixels of its
     own, and nudges the others up by five: they all hang from the same line
     here. */
  transform: none !important; margin: 0 !important;
}
/* The controls stand against the right edge of the bar: their menus open
   leftwards from it, or the user's menu runs off the screen. */
[${MARK}-bar] .action-group .dropdown-menu, [${MARK}-bar] .global-links .dropdown-menu {
  left: auto !important; right: 0 !important;
}
[${MARK}-bar] .dropdown-menu > *, [${MARK}-bar] .dropdown-menu ul, [${MARK}-bar] .dropdown-menu li {
  width: 100% !important; height: auto !important; flex: 0 0 auto !important;
}
[${MARK}-bar] .dropdown-menu ul { flex-direction: column !important; align-items: stretch !important; }
[${MARK}-bar] .dropdown-menu li { display: block !important; }
[${MARK}-bar] .dropdown-menu a {
  width: auto !important; height: auto !important;
  justify-content: flex-start !important; padding: 8px 16px !important;
}
/* Notifications and the like are plain text in the menu rather than links,
   and would sit against its edges. */
[${MARK}-bar] .dropdown-menu { padding: 6px 0 !important; }
[${MARK}-bar] .dropdown-menu .dropdown-item { padding-left: 16px !important; padding-right: 16px !important; }

[${MARK}-bar] a, [${MARK}-bar] button, [${MARK}-bar] .action-link { color: #fff !important; }
[${MARK}-bar] svg, [${MARK}-bar] svg * { fill: currentColor; }
/* The half circle of « auto » is an outline and a filled half: its outline
   stays empty, or the whole comes out as a solid dot. */
[${MARK}-bar] [${MARK}-scheme] svg [fill="none"] { fill: none; }
[${MARK}-bar] .dropdown-menu, [${MARK}-bar] .dropdown-menu a { color: #1d283a !important; }
[${MARK}-bar] .dropdown-menu svg, [${MARK}-bar] .dropdown-menu svg * { fill: #64748b; }
/* The search comes from a bar of its own, two lines tall and carrying
   SuiteCRM's grey. Here it is a single pill, the height of the bandeau's
   row: field and button side by side, nothing wrapping. */
[${MARK}-bar] scrm-search-bar { display: flex !important; align-items: center; height: 36px; }
[${MARK}-bar] form.search-bar { display: flex; align-items: center; height: 36px; margin: 0; }
[${MARK}-bar] .input-group {
  flex-wrap: nowrap !important; width: auto !important; height: 36px !important;
  background: rgba(255, 255, 255, .16) !important; border-radius: 8px; overflow: hidden;
}
[${MARK}-bar] .search-bar-term {
  background: none !important; border: 0 !important; box-shadow: none !important;
  color: #fff; width: 220px !important; min-width: 0 !important;
  padding: 0 14px 0 18px !important;
  /* The field was four pixels taller than the pill and hung out of its
     bottom, which read as a word sitting too low. */
  height: 36px !important; min-height: 0 !important; max-height: 36px !important;
  line-height: 36px !important; align-self: center;
}
[${MARK}-bar] .search-bar-term::placeholder { color: rgba(255, 255, 255, .75); }
[${MARK}-bar] .input-group-append { height: 36px; }
[${MARK}-bar] .search-button {
  height: 36px !important; border: 0 !important; background: none !important;
  display: flex; align-items: center; padding: 0 10px;
}

/* The rail has no room for these: they live in the bar now. */
nav.navbar .navbar-toggler, nav.navbar .search-mobile-view { display: none !important; }

/* The content moves aside by the closed width: the rail opens over it, so
   nothing reflows when it does. Padding on app-root rather than a margin on
   each child, because SuiteCRM adds children as it goes. */
app-root { display: block; padding-left: var(--ct-rail); padding-top: var(--ct-bar); }
/* SuiteCRM leaves room at the top of a view for the bar it used to carry
   there. The bandeau holds that room now, so the title of a screen no longer
   needs another forty-eight pixels above it. */
app-root .list-view, app-root .record-view, app-root iframe { padding-top: 8px !important; }
}

/* A wide screen without a pointer: a tablet, a phone lying down. Nothing
   shows on hover there, so the dots are always seen, with room for a finger;
   the submenu scrolls when it is taller than the screen, and its groups
   unfold in place rather than beside it. */
@media ${WIDE} and (hover: none) {
nav.navbar [${MARK}-more],
html:not([${MARK}-pinned]) nav.navbar [${MARK}-more] { width: 22px; opacity: .7; }
html[${MARK}-pinned] nav.navbar [${MARK}-more] { right: 0; width: 48px; opacity: .7; }
nav.navbar li.top-nav .dropdown-menu[${MARK}-open] {
  max-height: calc(100vh - var(--ct-bar) - 12px); overflow-y: auto; overscroll-behavior: contain;
}
nav.navbar li.top-nav li.dropdown-submenu .dropdown-menu { display: none !important; }
nav.navbar li.top-nav li.dropdown-submenu[${MARK}-unfolded] .dropdown-menu {
  display: flex !important; position: static !important; width: auto !important;
  max-height: none !important; border: 0; box-shadow: none; padding-left: 12px;
}
}
`;

/**
 * A narrow screen: SuiteCRM's own bar and menu, in the client's colours. Flat
 * rather than the header's gradient, whose light end cannot carry a text: the
 * server gives the colour that reads on it (Palette, --st-header-text).
 */
const phoneLayout = (): string => `
@media not all and ${WIDE} {
[${MARK}-bar], [${MARK}-tip] { display: none !important; }
${PHONE_BAR}, .p-sidebar, .p-sidebar .p-sidebar-header, .p-sidebar .sidebar-container {
  background: var(--st-header-from, #0369a0) !important; color: var(--st-header-text, #fff) !important;
}
/* The submenu of the module on screen hangs from the bar and is written for a
   dark panel, unlike the other menus of the bar. */
${PHONE_BAR} .mobile-navbar-active-module .dropdown-menu, ${PHONE_BAR} .mobile-navbar-active-module .submenu {
  background: var(--st-header-from, #0369a0) !important;
}
${PHONE_BAR} .mobile-navbar-active-module .dropdown-menu a, ${PHONE_BAR} .mobile-navbar-active-module .dropdown-menu a *,
${PHONE_BAR} a:not(.dropdown-menu *), ${PHONE_BAR} a:not(.dropdown-menu *) *, .sidebar-container li, .sidebar-container li a { color: var(--st-header-text, #fff) !important; }
${PHONE_BAR} .mobile-navbar-active-module .dropdown-menu svg, ${PHONE_BAR} .mobile-navbar-active-module .dropdown-menu svg *,
${PHONE_BAR} svg:not(.dropdown-menu *), ${PHONE_BAR} svg:not(.dropdown-menu *) *,
.p-sidebar .sidebar-container .mobile-menu-items li svg, .p-sidebar .sidebar-container .mobile-menu-items li svg * { fill: var(--st-header-text, #fff) !important; }
${PHONE_BAR} .navbar-toggler svg path, .p-sidebar-header .navbar-toggler svg path { stroke: var(--st-header-text, #fff) !important; }
${PHONE_BAR} a.dropdown-toggle::after { border-top-color: var(--st-header-text, #fff) !important; }
/* SuiteCRM greys what is touched or open: its grey is not the client's. */
${PHONE_BAR} .dropdown.show, ${PHONE_BAR} .top-nav, ${PHONE_BAR} .top-nav a,
${PHONE_BAR} .navbar-toggler, .p-sidebar-header .navbar-toggler,
${PHONE_BAR} .global-links, ${PHONE_BAR} .global-link-item, ${PHONE_BAR} .primary-global-link { background: none !important; }
${PHONE_BAR} .search-bar .input-group, .p-sidebar-header .search-bar .input-group { background: var(--st-surface, #f1f5f9) !important; }
${PHONE_BAR} .search-bar .input-group *, .p-sidebar-header .search-bar .input-group * {
  background: none !important; color: #1d283a !important; fill: #1d283a !important;
}
${PHONE_BAR} .search-bar input::placeholder, .p-sidebar-header .search-bar input::placeholder { color: #475569 !important; opacity: 1; }
.sidebar-container li { border-top-color: rgba(127, 127, 127, .4) !important; }
/* The titles of the menus take the client's main colour, which is not chosen
   to be read on white. */
html:not([${SCHEME_ATTRIBUTE}="dark"]) ${PHONE_BAR} .dropdown-menu .new-list-item-header *,
html:not([${SCHEME_ATTRIBUTE}="dark"]) ${PHONE_BAR} .dropdown-menu .global-user-name { color: #1d283a !important; }
[${MARK}-scheme-entry] { display: flex !important; align-items: center; gap: 8px; min-height: 40px; letter-spacing: normal; }
${PHONE_BAR} [${MARK}-scheme-entry] svg { flex: none; margin: 0; }
${PHONE_BAR} [${MARK}-scheme-entry] svg [fill="currentColor"] { fill: currentColor !important; }
${PHONE_BAR} [${MARK}-scheme-entry] svg [fill="none"] { fill: none !important; }
${DARK} ${PHONE_BAR} .search-bar .input-group *, ${DARK} .p-sidebar-header .search-bar .input-group * { color: #e2e8f0 !important; fill: #e2e8f0 !important; }
${DARK} ${PHONE_BAR} .search-bar input::placeholder, ${DARK} .p-sidebar-header .search-bar input::placeholder { color: #cbd5e1 !important; }
}
`;

/** The icons already fetched, so a menu of fifteen modules asks once each. */
const icons = new Map<string, Promise<string | null>>();

const iconFor = (module: string): Promise<string | null> => {
    const known = icons.get(module);
    if (known) {
        return known;
    }
    const asked = fetch(ICON_URL(module))
        .then(answer => (answer.ok ? answer.text() : null))
        .then(text => (text && text.includes('<svg') ? text : null))
        .catch(() => null);
    icons.set(module, asked);

    return asked;
};

/**
 * What the bar across the top carries, in the order it shows them. These are
 * SuiteCRM's own elements: they are moved, never copied, so they keep their
 * behaviour and their bindings.
 */
const BAR_PARTS = [
    'scrm-search-bar',
    `[${MARK}-gap]`,
    'div.action-group.navbar-action-group',
    SCHEME_BUTTON,
    'div.global-links',
];

/** The bar across the top, created once. */
const topBar = (): HTMLElement => {
    const known = document.querySelector<HTMLElement>(`[${MARK}-bar]`);
    if (known) {
        return known;
    }

    const bar = document.createElement('header');
    bar.setAttribute(`${MARK}-bar`, '');

    const logo = document.createElement('span');
    logo.setAttribute(`${MARK}-logo`, '');
    const image = document.createElement('img');
    image.src = logoUrl();
    image.alt = '';
    // An instance without a logo of its own should show nothing rather than
    // a broken image.
    image.addEventListener('error', () => logo.remove());
    logo.append(image);
    bar.append(logo);

    const gap = document.createElement('span');
    gap.setAttribute(`${MARK}-gap`, '');
    bar.append(gap);
    bar.append(schemeButton());
    document.body.prepend(bar);
    showScheme(shown);

    return bar;
};

/** The navbar the controls of the bar were taken from. */
let filledFrom: Element | null = null;

/**
 * Puts the controls that are not modules into the bar. Angular redraws the
 * navbar as the menu changes, so a moved control can come back where it was:
 * when any of them has strayed, all are set down again, in order.
 *
 * On a narrow screen there is no bar. Angular throws its navbar away there
 * (a phone turned, a window made smaller) and draws another one when the room
 * comes back: the controls of the old one no longer answer, and must go.
 */
const fillBar = (navbar: Element | null): void => {
    if (!wide()) {
        document.querySelector(`[${MARK}-bar]`)?.remove();
        filledFrom = null;

        return;
    }

    const bar = topBar();
    if (navbar !== null && navbar !== filledFrom) {
        for (const old of Array.from(bar.children)) {
            if (![`[${MARK}-logo]`, `[${MARK}-gap]`, SCHEME_BUTTON].some(ours => old.matches(ours))) {
                old.remove();
            }
        }
        filledFrom = navbar;
    }
    const strayed = BAR_PARTS.some(selector => {
        const part = document.querySelector(selector);

        return part !== null && part.parentElement !== bar;
    });
    if (!strayed) {
        return;
    }

    for (const selector of BAR_PARTS) {
        const part = document.querySelector(selector);
        if (part) {
            bar.append(part);
        }
    }
};

/**
 * Opens a module's submenu beside its entry, and only from the three dots:
 * clicking a module should go to the module, not unfold a menu under the
 * pointer. The rail scrolls, so the submenu is fixed rather than absolute,
 * and only the code knows how far down the entry has ended up.
 *
 * One listener on the document rather than one per entry: Angular replaces
 * the entries as the menu changes, and a listener set on an entry goes with
 * it.
 */
let following = false;
const followThePointer = (): void => {
    if (following) {
        return;
    }
    following = true;

    let finger = false;
    let closing = 0;
    const closeAll = (): void => {
        for (const mark of [`${MARK}-open`, `${MARK}-unfolded`]) {
            for (const open of Array.from(document.querySelectorAll(`[${mark}]`))) {
                open.removeAttribute(mark);
            }
        }
    };
    const openFrom = (dots: Element): void => {
        const entry = dots.closest('li.top-nav');
        const link = entry?.querySelector<HTMLElement>(`[${MARK}-item]`);
        const submenu = entry?.querySelector<HTMLElement>('.dropdown-menu');
        if (!link || !submenu) {
            return;
        }

        closeAll();
        submenu.setAttribute(`${MARK}-open`, '');
        const box = link.getBoundingClientRect();
        // Against the bottom of the window the submenu rises rather than
        // running off the screen.
        const highest = finger ? (document.querySelector(`[${MARK}-bar]`)?.clientHeight ?? 0) + 4 : 0;
        const top = Math.min(box.top, Math.max(highest, window.innerHeight - submenu.offsetHeight - 8));
        submenu.style.top = `${top}px`;
        // Taller than the screen of a phone lying down, it scrolls.
        submenu.style.maxHeight = finger ? `${window.innerHeight - top - 8}px` : '';
    };

    // A finger has no hover: the browser makes up a mouseover on each tap,
    // which must open nothing by itself. The taps have their own rules below.
    for (const kind of ['pointerover', 'pointerdown'] as const) {
        document.addEventListener(kind, event => {
            finger = event.pointerType !== 'mouse';
        }, {capture: true, passive: true});
    }
    document.addEventListener('click', event => {
        const on = event.target;
        if (!finger || !(on instanceof Element) || !wide()) {
            return;
        }
        const taken = (): void => {
            event.preventDefault();
            event.stopPropagation();
        };

        const dots = on.closest(`[${MARK}-more]`);
        if (dots !== null) {
            taken();
            if (dots.closest('li.top-nav')?.querySelector(`.dropdown-menu[${MARK}-open]`)) {
                closeAll();
            } else {
                openFrom(dots);
            }

            return;
        }

        // A group of a submenu unfolds: its name leads nowhere.
        const link = on.closest('nav.navbar li.top-nav .dropdown-menu a');
        const group = link?.closest('li.dropdown-submenu') ?? null;
        if (link && group !== null && link.closest('.dropdown-menu') !== group.querySelector('.dropdown-menu')) {
            taken();
            const unfolded = group.hasAttribute(`${MARK}-unfolded`);
            for (const other of Array.from(document.querySelectorAll(`[${MARK}-unfolded]`))) {
                other.removeAttribute(`${MARK}-unfolded`);
            }
            group.toggleAttribute(`${MARK}-unfolded`, !unfolded);

            return;
        }

        closeAll();
    }, {capture: true});
    // SuiteCRM opens the submenu of a module that is touched, instead of the
    // module. Here the dots do that: not told of the touch, it takes the click
    // that follows for one of the mouse, and goes to the module.
    for (const kind of ['touchstart', 'touchend'] as const) {
        document.addEventListener(kind, event => {
            if (wide() && event.target instanceof Element && event.target.closest('nav.navbar a.top-nav-link') !== null) {
                event.stopPropagation();
            }
        }, {capture: true, passive: true});
    }

    document.addEventListener('mouseover', event => {
        const over = event.target;
        if (finger || !(over instanceof Element)) {
            return;
        }

        // The name of the entry under the pointer, while the rail is closed.
        // The three dots sit inside the row, so the pointer is on both at
        // once. The name and the submenu never show together: where the
        // submenu is about to open, or is already open under the pointer, it
        // says the module better than a label repeating its row.
        const dots = over.closest(`[${MARK}-more]`);
        const inMenu = over.closest('.dropdown-menu') !== null;

        const tip = tooltip();
        const row = over.closest<HTMLElement>(`[${MARK}-item]`);
        const name = row?.getAttribute(`${MARK}-name`) ?? '';
        if (row !== null && name !== '' && dots === null && !inMenu
            && !document.documentElement.hasAttribute(`${MARK}-pinned`)) {
            const place = row.getBoundingClientRect();
            tip.textContent = name;
            tip.style.top = `${Math.round(place.top + place.height / 2)}px`;
            tip.style.left = `${Math.round(place.right + 8)}px`;
            tip.setAttribute(`${MARK}-shown`, '');
        } else {
            tip.removeAttribute(`${MARK}-shown`);
        }

        // Walking onto the submenu keeps it open: the pointer has to cross
        // the gap between the dots and it.
        if (inMenu) {
            window.clearTimeout(closing);

            return;
        }

        if (!dots) {
            closing = window.setTimeout(closeAll, 250);

            return;
        }

        window.clearTimeout(closing);
        openFrom(dots);
    });
};

/** The box that shows a module's name beside its icon, created once. */
const tooltip = (): HTMLElement => {
    const known = document.querySelector<HTMLElement>(`[${MARK}-tip]`);
    if (known !== null) {
        return known;
    }

    const tip = document.createElement('div');
    tip.setAttribute(`${MARK}-tip`, '');
    document.body.append(tip);

    return tip;
};

/** The three dots that say an entry opens a submenu. */
const moreDots = (): HTMLElement => {
    const dots = document.createElement('span');
    dots.setAttribute(`${MARK}-more`, '');
    dots.setAttribute('aria-hidden', 'true');
    for (let drawn = 0; drawn < 3; drawn++) {
        dots.append(document.createElement('i'));
    }

    return dots;
};

/**
 * How long the rail waits for a menu once someone is logged in, before giving
 * up and showing whatever SuiteCRM drew. Generous: a slow instance must not
 * lose its rail.
 */
const PATIENCE = 20_000;

/** Whether the login form is on screen: there, no menu is expected yet. */
const loginShowing = (): boolean => document.querySelector('scrm-login-ui, #login-form, form[name=login]') !== null;

/**
 * Waits for SuiteCRM to have drawn its menu: the entries of its navbar, or on a
 * narrow screen its mobile bar, which has none of them. On the login screen it waits
 * however long the person takes. Once they are through it, it waits PATIENCE
 * at most, then stops.
 *
 * The bare screen hides the navbar while this waits, so waiting for ever is
 * not a neutral choice: when the menu never comes — a back end that fails to
 * answer, say — it would leave the person with no navigation at all and no
 * way back. The caller lays the rail out either way; a menuless navbar is
 * poor, an invisible one is a dead end.
 */
const menuDrawn = async (): Promise<boolean> => {
    let waited = 0;
    while (document.querySelector(`nav.navbar li.top-nav a.top-nav-link, ${PHONE_BAR}`) === null) {
        if (!loginShowing()) {
            if (waited >= PATIENCE) {
                return false;
            }
            waited += 300;
        }
        await new Promise(resolve => window.setTimeout(resolve, 300));
    }

    return true;
};

/**
 * Whether the rail is held open. Kept per browser, because it is a habit of
 * the person sitting there, not a setting of the instance.
 */
const PIN_KEY = 'custom-theme.pinned';

const readPin = (): boolean => {
    try {
        return window.localStorage.getItem(PIN_KEY) === 'yes';
    } catch {
        return false;
    }
};

const writePin = (pinned: boolean): void => {
    try {
        window.localStorage.setItem(PIN_KEY, pinned ? 'yes' : 'no');
    } catch {
        // A browser that refuses storage still gets a working rail, it just
        // forgets the choice between visits.
    }
};

const applyPin = (pinned: boolean): void => {
    if (pinned) {
        document.documentElement.setAttribute(`${MARK}-pinned`, '');
    } else {
        document.documentElement.removeAttribute(`${MARK}-pinned`);
    }
};

/** The button at the top of the rail: three lines, a cross once open. */
const pinButton = (): HTMLElement => {
    const button = document.createElement('button');
    button.setAttribute(`${MARK}-pin`, '');
    button.type = 'button';

    const lines = document.createElement('span');
    for (let drawn = 0; drawn < 3; drawn++) {
        lines.append(document.createElement('i'));
    }
    button.append(lines);

    const says = (pinned: boolean): void => {
        const words = pinned ? 'Replier le menu' : 'Ouvrir le menu';
        button.title = words;
        button.setAttribute('aria-label', words);
    };
    says(document.documentElement.hasAttribute(`${MARK}-pinned`));

    button.addEventListener('click', () => {
        const pinned = !document.documentElement.hasAttribute(`${MARK}-pinned`);
        applyPin(pinned);
        writePin(pinned);
        says(pinned);
    });

    return button;
};

/**
 * The module a menu entry points at, spelled as SuiteCRM spells it. Read from
 * the links of its submenu, which carry return_module=Accounts: the entry's
 * own address only gives the lowercase route.
 */
const moduleOf = (link: Element, accents: Record<string, string>): string | null => {
    const entry = link.closest('li.top-nav, li.nav-item') ?? link.parentElement;
    const hrefs = entry ? Array.from(entry.querySelectorAll('a[href]')).map(a => a.getAttribute('href') ?? '') : [];
    for (const href of hrefs) {
        const named = /return_module=([A-Za-z0-9_]+)/.exec(href);
        if (named) {
            const match = Object.keys(accents).find(name => name.toLowerCase() === named[1].toLowerCase());
            if (match) {
                return match;
            }
        }
    }

    const own = (link.getAttribute('href') ?? '').split(/[#/?]/).filter(Boolean).pop() ?? '';

    return own ? Object.keys(accents).find(name => name.toLowerCase() === own.toLowerCase()) ?? null : null;
};

/** A tile with the first letter, for a module SuiteCRM ships no icon for. */
const letterTile = (label: string, accent: string): HTMLElement => {
    const tile = document.createElement('span');
    tile.setAttribute(`${MARK}-letter`, '');
    tile.style.background = accent;
    tile.textContent = (label.trim()[0] ?? '?').toUpperCase();

    return tile;
};

@NgModule({
    declarations: [],
    imports: [CommonModule],
})
export class ExtensionModule {
    // SuiteCRM 8.10.2 creates the module (createNgModule) but never calls
    // init(): the work starts here, when it is loaded at start.
    constructor() {
        this.apply().catch(error => console.warn('custom-theme : non appliqué', error));
    }

    init(): void {
    }

    private async apply(): Promise<void> {
        const [answer, version] = await Promise.all([fetch(THEME_URL, {credentials: 'same-origin'}), readLogoVersion()]);
        if (!answer.ok) {
            throw new Error(`entryPoint customTheme: ${answer.status}`);
        }
        const theme = await answer.json() as Payload;
        logoVersion = version;
        freshLogos();
        new MutationObserver(freshLogos).observe(document.body, {childList: true, subtree: true});

        // The light colours, then the user's choice: the one remembered in
        // this browser at once, the one kept in their preferences once
        // someone is logged in (see below).
        variables = {light: theme.variables ?? {}, dark: theme.dark?.variables ?? theme.variables ?? {}};
        showScheme(shown);
        onSystemChange(() => showScheme(shown));
        const keptChoice = (): void => {
            void fetchScheme().then(kept => {
                if (kept !== null && kept !== shown) {
                    showScheme(kept);
                    void saveScheme(kept);
                }
            });
        };
        const tint = tintOf(theme.dark?.variables?.['--st-surface'], {...theme.dark?.angular, ...theme.dark?.legacy});
        // The colours are set at once, so the login screen is themed too,
        // and that screen is stripped of what it does not need. The rail
        // waits for the menu: see menuDrawn.
        styleSheet().textContent = bareScreen() + darkLayout();
        // SuiteCRM's own screens at once too: the login screen is one, and
        // it never draws the menu the rest waits for.
        void dressTheApplication(theme.angular ?? {}, theme.dark?.angular ?? {}, tint);
        const painted = await paintIcons(theme.accents ?? {});
        // The layout goes on whether or not the menu came: see menuDrawn.
        const drawn = await menuDrawn();
        // Someone is logged in, the menu says so: their choice can be asked
        // now. Never before: the entry point is for logged-in users, and
        // asked from the login screen SuiteCRM answers by sending the browser
        // back to it, again and again (a reload loop, which the WAF of the
        // server ends up taking for an attack).
        if (drawn && !loginShowing()) {
            keptChoice();
        }

        styleSheet().textContent = layout(theme.rail ?? {width: 56, open: 240}) + phoneLayout() + darkLayout();
        applyPin(readPin());

        // The screens SuiteCRM draws itself come in an iframe, which the
        // stylesheet above does not reach: they get their own.
        dressLegacyScreens(theme.legacy ?? {}, theme.dark?.legacy ?? {}, tint);

        // The navbar is drawn by Angular after this module is loaded, and
        // redrawn whenever the menu changes: watching is the only way to
        // decorate it without touching SuiteCRM's components.
        //
        // Watching costs care. Angular's first render fires mutations by the
        // thousand, so the work is held back until they stop, and one pass
        // never starts while another is still running: without that, hundreds
        // of passes overlap inside Angular's own rendering.
        let waiting = false;
        let running = false;
        const pass = async (): Promise<void> => {
            if (running) {
                return;
            }
            running = true;
            try {
                await this.decorate(theme.accents ?? {}, painted);
            } finally {
                running = false;
            }
        };
        const later = (): void => {
            if (waiting) {
                return;
            }
            waiting = true;
            window.setTimeout(() => {
                waiting = false;
                void pass();
            }, 50);
        };

        later();
        new MutationObserver(later).observe(document.body, {childList: true, subtree: true});
        // A phone turned or a window resized goes from one layout to the other.
        window.matchMedia(WIDE).addEventListener('change', later);
    }

    private async decorate(accents: Record<string, string>, painted: string[]): Promise<void> {
        // The modules sit in li.top-nav, Home in the separate component next
        // to them. The link to dress is the one at the top of the entry, not
        // those of the submenu underneath.
        const bar = document.querySelector<HTMLElement>('nav.navbar');
        fillBar(bar);
        schemeEntry();
        if (bar) {
            followThePointer();
        }
        if (bar && !bar.querySelector(`[${MARK}-pin]`)) {
            bar.prepend(pinButton());
        }

        const entries = document.querySelectorAll(
            'nav.navbar li.top-nav a.top-nav-link, nav.navbar a.home-nav-link'
        );
        for (const link of Array.from(entries) as HTMLElement[]) {
            const home = link.matches('a.home-nav-link');
            const module = home ? 'Home' : moduleOf(link, accents);

            // Angular reuses the same elements for other modules as the menu
            // changes, so an entry dressed once can later point elsewhere.
            // The module it stands for is written on it and checked each
            // pass: unchanged, there is nothing to do.
            const known = link.getAttribute(`${MARK}-module`);
            if (known === (module ?? '')) {
                continue;
            }

            const label = home ? 'Accueil' : (link.textContent ?? '').trim();
            if (!home && !label) {
                continue;
            }

            const accent = (module !== null && accents[module] !== undefined) ? accents[module] : '#64748b';
            link.setAttribute(`${MARK}-module`, module ?? '');
            link.setAttribute(`${MARK}-item`, '');
            // Closed, the rail shows icons alone: the name is kept here for
            // the tooltip drawn beside it.
            link.setAttribute(`${MARK}-name`, label);
            link.setAttribute('aria-label', label);
            link.style.setProperty('--ct-accent', accent);

            // Only what this extension added is taken away: the label is
            // Angular's own and it keeps it up to date by itself.
            const ours = `[${MARK}-icon], [${MARK}-letter], [${MARK}-more], [${MARK}-label]`;
            for (const past of Array.from(link.querySelectorAll(ours))) {
                past.remove();
            }

            if (home) {
                // Home carries an icon and no words at all, so it is given
                // its name; the stylesheet colours the icon SuiteCRM drew.
                const text = document.createElement('span');
                text.setAttribute(`${MARK}-label`, '');
                text.textContent = label;
                link.append(text);
            } else {
                // The icon itself is painted by the stylesheet, so it is
                // there the instant SuiteCRM draws the entry. Only a module
                // without an icon still needs a tile added to it.
                if (module === null || !painted.includes(module)) {
                    link.append(letterTile(label, accent));
                }
            }

            const submenu = link.closest('li.top-nav')?.querySelector('.dropdown-menu');
            if (submenu) {
                submenu.setAttribute(`${MARK}-of`, label);
                link.append(moreDots());
            }
        }
    }
}

/* ------------------------------------------------------------------ */

/** What the server says a colour of SuiteCRM becomes. */
interface Swap {
    variable: string;
    value: string;
}

/** The stylesheet laid over SuiteCRM's inside a legacy screen. */
const LEGACY_STYLE_ID = 'custom-theme-legacy';

/**
 * The rules of a stylesheet that carry one of the given colours, with those
 * colours handed over to CSS variables and everything else dropped.
 *
 * Dawn is seven hundred kilobytes and the client's colours touch some five
 * hundred rules of it, so the overlay is a tenth of the size. A rule nested
 * in an @media keeps its wrapper: taken out of it, a rule meant for one
 * screen width would apply to every one, and wrappers left empty are dropped
 * whole.
 *
 * Each colour becomes var(--name, #original), so a variable that never
 * arrives leaves the screen exactly as SuiteCRM drew it.
 */
const colouredRules = (css: string, swaps: Record<string, Swap>, tint: Tint, found: Map<string, string>): string => {
    const colours = Object.keys(swaps);
    let kept = '';
    let at = 0;

    while (at < css.length) {
        const opens = css.indexOf('{', at);
        if (opens === -1) {
            break;
        }
        // An at-statement (@charset, @import) ends before any block.
        const ends = css.indexOf(';', at);
        if (ends !== -1 && ends < opens) {
            at = ends + 1;
            continue;
        }

        const prelude = css.slice(at, opens).trim();
        const closes = matchingBrace(css, opens);
        const body = css.slice(opens + 1, closes);
        at = closes + 1;

        // A block holding blocks is a wrapper: @media, @supports.
        if (prelude.startsWith('@') && body.includes('{')) {
            const inside = colouredRules(body, swaps, tint, found);
            if (inside !== '') {
                kept += `${prelude}{${inside}}`;
            }
            continue;
        }

        // The client's colours first, then the greys of the dark mode in
        // what is left: a rule is kept when either changed it.
        const lowered = body.toLowerCase();
        const coloured = colours.some(colour => lowered.includes(colour));
        const handed = coloured ? handOver(body, swaps) : body;
        const dark = prelude.startsWith('@') ? null : darkBlock(handed, tint, found);
        if (coloured || dark !== null) {
            kept += `${prelude}{${dark ?? handed}}`;
        }
    }

    return kept;
};

/** The colours of a declaration block, handed over to their variables. */
const handOver = (body: string, swaps: Record<string, Swap>): string => {
    let handed = body;
    for (const [colour, swap] of Object.entries(swaps)) {
        handed = handed.replace(
            new RegExp(colour + '\\b', 'gi'),
            `var(${swap.variable}, ${colour})`,
        );
    }

    return handed;
};

/** Where the block opened at `opens` closes. */
const matchingBrace = (css: string, opens: number): number => {
    let depth = 0;
    for (let at = opens; at < css.length; at++) {
        if (css[at] === '{') {
            depth++;
        } else if (css[at] === '}') {
            depth--;
            if (depth === 0) {
                return at;
            }
        }
    }

    return css.length;
};

/** The declarations that give the variables their colours, for either layer. */
const overlayVariables = (swaps: Record<string, Swap>): string => {
    const declarations = Object.values(swaps)
        .map(swap => `${swap.variable}:${swap.value};`)
        .join('');

    return `:root{${declarations}}`;
};

/**
 * The overlay, built once per page from the stylesheet the legacy screen
 * loaded. Built once: Dawn is seven hundred kilobytes, and the screen is
 * drawn again at every change of module.
 */
const builtOverlay = (() => {
    const building = new Map<string, Promise<string>>();

    return (href: string, swaps: Record<string, Swap>, dark: Record<string, string>, tint: Tint): Promise<string> => {
        const already = building.get(href);
        if (already !== undefined) {
            return already;
        }

        const build = fetch(href, {credentials: 'same-origin'})
            .then(answer => (answer.ok ? answer.text() : ''))
            .then(css => (css === ''
                ? ''
                // Comments go first: none is wanted in the overlay, and one
                // holding a brace would throw the reading of the blocks off.
                : withVariables(css.replace(/\/\*[\s\S]*?\*\//g, ''), swaps, dark, tint, href)))
            .catch(() => '');
        building.set(href, build);

        return build;
    };
})();

/**
 * The stylesheet's relative url() made absolute: the overlay is laid in the
 * page, whose address is not the stylesheet's, and an image or a font kept
 * in a rewritten rule would otherwise be looked for in the wrong place.
 */
const absoluteUrls = (css: string, base: string): string =>
    css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (written: string, quote: string, address: string) => {
        if (/^(?:[a-z][a-z0-9+.-]*:|\/|#)/i.test(address)) {
            return written;
        }
        try {
            return `url(${quote}${new URL(address, base).href}${quote})`;
        } catch {
            return written;
        }
    });

/**
 * The overlay of one stylesheet: the light variables, the dark ones (shown
 * only when the root says dark), and the rules that read them.
 */
const withVariables = (css: string, swaps: Record<string, Swap>, dark: Record<string, string>, tint: Tint, base?: string): string => {
    const found = new Map<string, string>();
    const rules = colouredRules(base === undefined ? css : absoluteUrls(css, base), swaps, tint, found);

    return overlayVariables(swaps) + darkVariables(found, dark) + rules;
};

/**
 * Lays the client's colours over the screens SuiteCRM draws itself.
 *
 * Those screens come in an iframe, a document of its own: the stylesheet of
 * the page around it does not reach them, and neither do its variables. The
 * overlay is therefore put inside, next to Dawn, where the same selectors
 * coming later win.
 *
 * It is laid again at every change of module, SuiteCRM loading a new document
 * in the frame each time, and it is never laid twice in the same one.
 */
const dressLegacyScreens = (swaps: Record<string, Swap>, darkValues: Record<string, string>, tint: Tint): void => {

    const dress = async (frame: HTMLIFrameElement): Promise<void> => {
        let paper: Document | null = null;
        try {
            // A frame of another origin is none of our business, and reading
            // it throws rather than answering.
            paper = frame.contentDocument;
        } catch {
            return;
        }
        if (paper === null || paper.head === null || paper.getElementById(LEGACY_STYLE_ID) !== null) {
            return;
        }

        const dawn = Array.from(paper.querySelectorAll<HTMLLinkElement>('link[rel=stylesheet]'))
            .find(sheet => sheet.href.includes('/Dawn/'));
        if (dawn === undefined) {
            return;
        }

        markDocument(paper, shown);
        const overlay = await builtOverlay(dawn.href, swaps, darkValues, tint);
        // Awaited, so the frame may have been drawn again meanwhile.
        if (overlay === '' || paper.head === null || paper.getElementById(LEGACY_STYLE_ID) !== null) {
            return;
        }

        const style = paper.createElement('style');
        style.id = LEGACY_STYLE_ID;
        style.textContent = overlay;
        paper.head.appendChild(style);

        void darkenTheRest(paper, dawn.href, darkValues, tint);
    };

    const watch = (frame: HTMLIFrameElement): void => {
        if (frame.hasAttribute(`${MARK}-watched`)) {
            return;
        }
        frame.setAttribute(`${MARK}-watched`, '');
        frame.addEventListener('load', () => void dress(frame));
        void dress(frame);
    };

    const sweep = (): void => {
        Array.from(document.querySelectorAll<HTMLIFrameElement>('iframe')).forEach(watch);
    };

    sweep();
    if (document.body !== null) {
        new MutationObserver(sweep).observe(document.body, {childList: true, subtree: true});
    }
};

/**
 * What YUI writes on its tables itself, in the element's own style rather
 * than in a stylesheet: the grey band of a scrolling table's header, and
 * the border that stands for its scroll bar.
 */
const YUI_DARK = `:root[${SCHEME_ATTRIBUTE}="dark"] .yui-dt-hd { background-color: transparent !important; }
:root[${SCHEME_ATTRIBUTE}="dark"] .yui-dt-hd th { border-right-color: transparent !important; }`;

/**
 * The dark mode of a legacy screen's other stylesheets: those of its widgets
 * (tables, trees, calendars), and the blocks of style a page writes itself,
 * such as the administration pages of the extensions. Only their greys are
 * handed over: the client's colours are Dawn's business.
 */
const darkenTheRest = async (paper: Document, dawn: string, darkValues: Record<string, string>, tint: Tint): Promise<void> => {
    // First the blocks of style written in the page, which need no download:
    // each comes after the head, so its dark version goes right after it, or
    // the block would win.
    for (const block of Array.from(paper.querySelectorAll<HTMLStyleElement>('style:not([id^="custom-theme"])'))) {
        if (block.hasAttribute(`${MARK}-darkened`)) {
            continue;
        }
        block.setAttribute(`${MARK}-darkened`, '');
        const dark = withVariables((block.textContent ?? '').replace(/\/\*[\s\S]*?\*\//g, ''), {}, darkValues, tint);
        if (dark.includes('--ct-dk-')) {
            const after = paper.createElement('style');
            after.id = 'custom-theme-dark-block';
            after.textContent = dark;
            block.after(after);
        }
    }

    const sheets = Array.from(paper.querySelectorAll<HTMLLinkElement>('link[rel=stylesheet]'))
        .filter(sheet => sheet.href !== dawn && sheet.href.startsWith(window.location.origin));
    const overlays = await Promise.all(sheets.map(sheet => builtOverlay(sheet.href, {}, darkValues, tint)));
    const written = overlays.filter(overlay => overlay.includes('--ct-dk-')).join('') + YUI_DARK;
    if (written !== '' && paper.head !== null && paper.getElementById(`${LEGACY_STYLE_ID}-rest`) === null) {
        const style = paper.createElement('style');
        style.id = `${LEGACY_STYLE_ID}-rest`;
        style.textContent = written;
        paper.head.appendChild(style);
    }
};

const APP_STYLE_ID = 'custom-theme-app';

/**
 * Lays the client's colours over the screens SuiteCRM's own application
 * draws: the lists, the record views, the administration.
 *
 * Same method as for the screens it draws itself, one floor up: its
 * stylesheet is read, the rules carrying one of its colours are kept, and
 * the copy is put back in the page. Measured on 8.10.2, everything that
 * paints is in that one stylesheet -- four hundred colours in it, and the
 * only other sheet merely declares Bootstrap's variables, which almost
 * nothing reads.
 *
 * The copy goes before the module's own rules, so those keep the last word,
 * and after SuiteCRM's, so the same selectors coming later win. It is laid
 * once: the application changes its screens without changing its stylesheet.
 */
const dressTheApplication = async (swaps: Record<string, Swap>, darkValues: Record<string, string>, tint: Tint): Promise<void> => {
    if (document.getElementById(APP_STYLE_ID) !== null) {
        return;
    }

    const sheet = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel=stylesheet]'))
        .find(link => /\/styles\.[0-9a-f]+\.css$/.test(new URL(link.href).pathname));
    if (sheet === undefined) {
        return;
    }

    const overlay = await builtOverlay(sheet.href, swaps, darkValues, tint);
    // Awaited, so another call may have laid it meanwhile.
    if (overlay === '' || document.getElementById(APP_STYLE_ID) !== null) {
        return;
    }

    const style = document.createElement('style');
    style.id = APP_STYLE_ID;
    style.textContent = overlay;

    const ours = document.getElementById(STYLE_ID);
    if (ours === null) {
        document.head.appendChild(style);
    } else {
        document.head.insertBefore(style, ours);
    }
};
