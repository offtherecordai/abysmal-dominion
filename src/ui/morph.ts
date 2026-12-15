/**
 * Patch the live page to match freshly rendered markup, touching only what changed.
 *
 * The game draws each screen as an HTML string. Swapping that string in wholesale (innerHTML) re-created every node
 * on every render: pictures decoded again and showed blank for a frame (the HUD "flashing" while the map refreshed),
 * open overlays vanished for a frame (Trench Engineering showing the dome behind it), and every scroll box and sideways
 * tab strip jumped back to its start (the Covenant menus). Morphing keeps each node that is still there: an unchanged
 * picture is never reloaded, a scroll box keeps its position, an open panel never leaves the screen.
 *
 * Children are matched in order by a key: an explicit data-key, else the tag, first class, data-act and data-v. A
 * live child the fresh markup no longer has is removed, unless JavaScript owns it (KEEP: canvases and scenes that
 * screens mount themselves after the render). Elements in OWN keep whatever children their own code put in them.
 */
const KEEP = new Set(['pd-host', 'kc-stage']);
const OWN = new Set(['city-swim']);
/** How far ahead a fresh child may find its live match; past that it is inserted as new (keeps the walk linear). */
const LOOKAHEAD = 12;

const firstClass = (el: Element) => { const c = el.getAttribute('class'); if (!c) return ''; const i = c.indexOf(' '); return i < 0 ? c : c.slice(0, i); };
export function keyOf(n: Node): string {
  if (n.nodeType !== 1) return `#${n.nodeType}`;
  const el = n as Element;
  const k = el.getAttribute('data-key') ?? el.id;
  if (k) return `${el.tagName}#${k}`;
  return `${el.tagName}.${firstClass(el)}|${el.getAttribute('data-act') ?? ''}|${el.getAttribute('data-v') ?? ''}`;
}
const keptByCode = (n: Node) => n.nodeType === 1 && KEEP.has(firstClass(n as Element));

function syncAttrs(live: Element, fresh: Element) {
  for (const a of [...live.attributes]) if (!fresh.hasAttribute(a.name)) live.removeAttribute(a.name);
  for (const a of [...fresh.attributes]) if (live.getAttribute(a.name) !== a.value) live.setAttribute(a.name, a.value);
  // Form fields: the value the player is typing wins while the field has focus.
  if (live instanceof HTMLInputElement || live instanceof HTMLTextAreaElement || live instanceof HTMLSelectElement) {
    const v = (fresh as HTMLInputElement).value;
    if (document.activeElement !== live && live.value !== v) live.value = v;
    if (live instanceof HTMLInputElement) live.checked = (fresh as HTMLInputElement).checked;
  }
}

/** Make `live` look like `fresh` (same tag), keeping the node itself. */
export function morphNode(live: Node, fresh: Node) {
  if (live.nodeType !== 1) { if (live.nodeValue !== fresh.nodeValue) live.nodeValue = fresh.nodeValue; return; }
  if (live.isEqualNode(fresh)) return;
  const a = live as Element, b = fresh as Element;
  syncAttrs(a, b);
  if (a.tagName === 'CANVAS' || a.tagName === 'VIDEO' || OWN.has(firstClass(a))) return;
  morphRun(a, [...a.childNodes], [...b.childNodes], null);
}

/**
 * Patch a run of children: `live` (consecutive children of `parent`, ending before `end`) to match `fresh`. Fresh
 * nodes that find no live match are moved into the page as they are.
 */
export function morphRun(parent: Node, live: ChildNode[], fresh: ChildNode[], end: ChildNode | null) {
  let i = 0;
  for (const f of fresh) {
    const k = keyOf(f);
    let j = i;
    while (j < live.length && j - i <= LOOKAHEAD && (keyOf(live[j]) !== k || keptByCode(live[j]))) j++;
    if (j < live.length && j - i <= LOOKAHEAD) {
      for (; i < j; i++) if (!keptByCode(live[i])) live[i].remove();
      morphNode(live[i], f);
      i++;
    } else {
      // Insert before the next live node still in the page.
      let before: ChildNode | null = end;
      for (let m = i; m < live.length; m++) if (live[m].parentNode === parent) { before = live[m]; break; }
      parent.insertBefore(f, before);
    }
  }
  for (; i < live.length; i++) if (!keptByCode(live[i])) live[i].remove();
}

/** Morph a container's children to the markup `html`, prepared first by `prep` (the same passes the live tree had). */
export function morphHtml(root: Element, html: string, prep?: (frag: DocumentFragment) => void) {
  const t = document.createElement('template');
  t.innerHTML = html;
  prep?.(t.content);
  morphRun(root, [...root.childNodes], [...t.content.childNodes], null);
}
