// PowerPoint to PDF on the web: a .pptx (a ZIP of XML) drawn as HTML, one absolutely positioned box per shape, at the
// slide's own size, so the browser can print it to a PDF with real text. Read here: the slide size and order, the
// theme's colours and fonts, backgrounds (colour, gradient, picture; from the slide, its layout or master),
// placeholders (position, text styles and text box settings inherited from the layout and master), text (size,
// bold / italic / underline / strike, colour, font, alignment, bullets and numbering, spacing, shrink to fit,
// vertical anchor), pictures (cropped), shapes (rectangle, rounded, ellipse, others as rectangles; fill, outline,
// theme style), lines, groups and tables. Not drawn: charts, SmartArt, video, EMF / WMF pictures, 3-D and effects.
// Nothing is uploaded.

const EMU_PX = 9525; // 914400 EMU per inch at 96 px per inch
const px = (emu: number) => emu / EMU_PX;
const ptPx = (pt: number) => (pt * 96) / 72;

type Files = Map<string, () => Promise<Blob>>;
type Theme = { colors: Record<string, string>; major: string; minor: string };
type Part = { path: string; doc: Document; rels: Record<string, string> };
type Ctx = {
  files: Files;
  theme: Theme;
  clrMap: Record<string, string>;
  slide: Part;
  layout?: Part;
  master?: Part;
  urls: string[];
  media: Map<string, string>;
  html: Document;
  /** the presentation's default text style (for shapes that aren't placeholders) */
  defaultText?: Element;
};

export type DrawnDeck = { width: number; height: number; slides: number; skipped: number; urls: string[] };

// ---------- XML helpers (by local name, so namespaces don't matter) ----------
const kids = (el: Element | null | undefined, name?: string): Element[] => (el ? Array.from(el.children).filter((c) => !name || c.localName === name) : []);
const kid = (el: Element | null | undefined, name: string): Element | undefined => kids(el, name)[0];
const path = (el: Element | null | undefined, ...names: string[]): Element | undefined => names.reduce<Element | undefined>((e, n) => kid(e, n), el ?? undefined);
const num = (el: Element | undefined, attr: string, dflt = 0) => {
  const v = el?.getAttribute(attr);
  return v == null || v === '' ? dflt : Number(v);
};
const attrOf = (el: Element | undefined, attr: string) => el?.getAttribute(attr) ?? undefined;
const relAttr = (el: Element | undefined, local: string) => {
  if (!el) return undefined;
  for (const a of Array.from(el.attributes)) if (a.localName === local && a.prefix === 'r') return a.value;
  return undefined;
};

function resolve(base: string, target: string): string {
  if (target.startsWith('/')) return target.slice(1);
  const parts = base.split('/').slice(0, -1);
  for (const p of target.split('/')) {
    if (p === '..') parts.pop();
    else if (p !== '.') parts.push(p);
  }
  return parts.join('/');
}

async function readXml(files: Files, p: string): Promise<Document | null> {
  const get = files.get(p);
  if (!get) return null;
  const text = await (await get()).text();
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  return doc.getElementsByTagName('parsererror').length ? null : doc;
}

async function readRels(files: Files, p: string): Promise<Record<string, string>> {
  const dir = p.split('/').slice(0, -1).join('/');
  const name = p.split('/').pop();
  const doc = await readXml(files, `${dir}/_rels/${name}.rels`);
  const out: Record<string, string> = {};
  if (!doc) return out;
  for (const r of Array.from(doc.getElementsByTagName('*')).filter((e) => e.localName === 'Relationship')) {
    if (r.getAttribute('TargetMode') === 'External') continue;
    out[r.getAttribute('Id') ?? ''] = resolve(p, r.getAttribute('Target') ?? '');
  }
  return out;
}

async function readPart(files: Files, p: string | undefined): Promise<Part | undefined> {
  if (!p) return undefined;
  const doc = await readXml(files, p);
  return doc ? { path: p, doc, rels: await readRels(files, p) } : undefined;
}

const relOfType = (part: Part | undefined, kind: string) => (part ? Object.values(part.rels).find((t) => t.includes(`/${kind}`) || t.includes(`${kind}s/`)) : undefined);

// ---------- colours ----------
function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '').padEnd(6, '0');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
function rgbToHsl([r, g, b]: [number, number, number]): [number, number, number] {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
}
function hslToRgb([h, s, l]: [number, number, number]): [number, number, number] {
  if (!s) return [l * 255, l * 255, l * 255];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const f = (t: number) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p;
  };
  return [f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255];
}

/** A colour element (srgbClr, schemeClr, sysClr, prstClr) with its modifiers, as CSS; undefined when there is none. */
function color(el: Element | undefined, ctx: Ctx, placeholderColor?: string): string | undefined {
  if (!el) return undefined;
  let hex: string | undefined;
  switch (el.localName) {
    case 'srgbClr':
      hex = attrOf(el, 'val');
      break;
    case 'sysClr':
      hex = attrOf(el, 'lastClr') ?? (attrOf(el, 'val') === 'window' ? 'FFFFFF' : '000000');
      break;
    case 'scrgbClr':
      hex = ['r', 'g', 'b'].map((k) => Math.round((num(el, k) / 100000) * 255).toString(16).padStart(2, '0')).join('');
      break;
    case 'prstClr': {
      const names: Record<string, string> = { black: '000000', white: 'FFFFFF', red: 'FF0000', green: '008000', blue: '0000FF', yellow: 'FFFF00', gray: '808080' };
      hex = names[attrOf(el, 'val') ?? ''] ?? '000000';
      break;
    }
    case 'schemeClr': {
      let v = attrOf(el, 'val') ?? '';
      if (v === 'phClr') {
        if (!placeholderColor) return undefined;
        hex = placeholderColor.replace('#', '');
        break;
      }
      v = ctx.clrMap[v] ?? v;
      hex = ctx.theme.colors[v];
      break;
    }
    default: {
      // a fill element: take its colour child
      const c = kids(el).find((k) => /Clr$/.test(k.localName));
      return c ? color(c, ctx, placeholderColor) : undefined;
    }
  }
  if (!hex) return undefined;
  let rgb = hexToRgb(hex);
  let alpha = 1;
  for (const m of kids(el)) {
    const v = num(m, 'val') / 100000;
    if (m.localName === 'alpha') alpha = v;
    else if (m.localName === 'lumMod' || m.localName === 'lumOff') {
      const hsl = rgbToHsl(rgb);
      hsl[2] = m.localName === 'lumMod' ? hsl[2] * v : Math.min(1, hsl[2] + v);
      rgb = hslToRgb(hsl);
    } else if (m.localName === 'tint') rgb = rgb.map((c) => c + (255 - c) * (1 - v)) as typeof rgb;
    else if (m.localName === 'shade') rgb = rgb.map((c) => c * v) as typeof rgb;
  }
  const [r, g, b] = rgb.map((c) => Math.round(Math.max(0, Math.min(255, c))));
  return alpha < 1 ? `rgba(${r},${g},${b},${alpha.toFixed(3)})` : `rgb(${r},${g},${b})`;
}

async function imageUrl(ctx: Ctx, part: Part, rid: string | undefined): Promise<string | undefined> {
  const p = rid ? part.rels[rid] : undefined;
  if (!p || !/\.(png|jpe?g|gif|bmp|svg|webp|tiff?)$/i.test(p)) return undefined;
  const cached = ctx.media.get(p);
  if (cached) return cached;
  const get = ctx.files.get(p);
  if (!get) return undefined;
  let blob = await get();
  if (/\.svg$/i.test(p)) blob = new Blob([blob], { type: 'image/svg+xml' });
  const url = URL.createObjectURL(blob);
  ctx.urls.push(url);
  ctx.media.set(p, url);
  return url;
}

/** A fill (solidFill / gradFill / blipFill / noFill) as a CSS background; null = no fill, undefined = not given. */
async function fill(spPr: Element | undefined, ctx: Ctx, part: Part, phColor?: string): Promise<string | null | undefined> {
  for (const f of kids(spPr)) {
    if (f.localName === 'noFill') return null;
    if (f.localName === 'solidFill') return color(f, ctx, phColor) ?? null;
    if (f.localName === 'gradFill') {
      const stops = kids(kid(f, 'gsLst'), 'gs').map((gs) => `${color(gs, ctx, phColor) ?? 'transparent'} ${num(gs, 'pos') / 1000}%`);
      const ang = num(kid(f, 'lin'), 'ang', 5400000) / 60000;
      return stops.length ? `linear-gradient(${ang + 90}deg, ${stops.join(', ')})` : undefined;
    }
    if (f.localName === 'blipFill') {
      const url = await imageUrl(ctx, part, relAttr(kid(f, 'blip'), 'embed'));
      return url ? `center / 100% 100% no-repeat url("${url}")` : undefined;
    }
  }
  return undefined;
}

// ---------- placeholders ----------
type Ph = { type: string; idx?: string };
const phOf = (sp: Element): Ph | undefined => {
  const ph = kids(sp).map((k) => kid(k, 'nvPr')).find(Boolean);
  const p = kid(ph, 'ph');
  return p ? { type: attrOf(p, 'type') ?? 'body', idx: attrOf(p, 'idx') } : undefined;
};
const sameKind = (a: string, b: string) => {
  const norm = (t: string) => (t === 'ctrTitle' ? 'title' : t === 'subTitle' ? 'body' : t);
  return norm(a) === norm(b);
};
/** The matching placeholder shape on a layout or master (by idx, then by type). */
function findPh(part: Part | undefined, ph: Ph): Element | undefined {
  if (!part) return undefined;
  const shapes = Array.from(part.doc.getElementsByTagName('*')).filter((e) => e.localName === 'sp');
  const withPh = shapes.map((s) => ({ s, p: phOf(s) })).filter((x) => x.p);
  return (
    (ph.idx != null ? withPh.find((x) => x.p!.idx === ph.idx && (ph.type === 'body' || sameKind(x.p!.type, ph.type))) : undefined) ??
    withPh.find((x) => x.p!.type === ph.type) ??
    withPh.find((x) => sameKind(x.p!.type, ph.type))
  )?.s;
}

// ---------- text ----------
type Level = Element[]; // lvlNpPr elements, most specific first

function levelChain(ctx: Ctx, sp: Element, ph: Ph | undefined, lvl: number, chain: Element[]): Level {
  const name = `lvl${lvl + 1}pPr`;
  const out: Element[] = [];
  for (const body of chain) {
    const e = kid(kid(body, 'lstStyle'), name);
    if (e) out.push(e);
  }
  const tx = path(ctx.master?.doc.documentElement, 'txStyles');
  const style = ph ? (ph.type === 'title' || ph.type === 'ctrTitle' ? 'titleStyle' : ['body', 'subTitle', 'obj'].includes(ph.type) ? 'bodyStyle' : 'otherStyle') : 'otherStyle';
  const e = kid(kid(tx, style), name);
  if (e) out.push(e);
  // shapes that aren't placeholders also take the presentation's default text style
  const def = ctx.defaultText ? kid(ctx.defaultText, name) : undefined;
  if (def) out.push(def);
  void sp;
  return out;
}

/** The first value found: the run, then the paragraph's defRPr, then each level style's defRPr. */
function runProp<T>(rPr: Element | undefined, pPr: Element | undefined, lvl: Level, get: (e: Element) => T | undefined): T | undefined {
  for (const e of [rPr, kid(pPr, 'defRPr'), ...lvl.map((l) => kid(l, 'defRPr'))]) {
    if (!e) continue;
    const v = get(e);
    if (v !== undefined) return v;
  }
  return undefined;
}
function parProp<T>(pPr: Element | undefined, lvl: Level, get: (e: Element) => T | undefined): T | undefined {
  for (const e of [pPr, ...lvl]) {
    if (!e) continue;
    const v = get(e);
    if (v !== undefined) return v;
  }
  return undefined;
}

const fontName = (ctx: Ctx, f: string | undefined) => (f === '+mj-lt' ? ctx.theme.major : f === '+mn-lt' ? ctx.theme.minor : f);
const cssFont = (f: string | undefined) => (f ? `"${f.replace(/"/g, '')}", Calibri, Arial, sans-serif` : 'Calibri, Arial, sans-serif');

function spacing(el: Element | undefined, sizePx: number): number | undefined {
  if (!el) return undefined;
  const pct = kid(el, 'spcPct');
  if (pct) return (num(pct, 'val') / 100000) * sizePx * 1.2;
  const pts = kid(el, 'spcPts');
  if (pts) return ptPx(num(pts, 'val') / 100);
  return undefined;
}

type TextOpts = { chain: Element[]; ph?: Ph; fontScale: number; lnReduce: number; fontColor?: string; isTable?: boolean };

function drawText(ctx: Ctx, txBody: Element, sp: Element, box: HTMLElement, o: TextOpts) {
  const d = ctx.html;
  const autoNum = new Map<number, number>();
  for (const p of kids(txBody, 'p')) {
    const pPr = kid(p, 'pPr');
    const lvl = num(pPr, 'lvl');
    const chain = levelChain(ctx, sp, o.ph, lvl, o.chain);
    const para = d.createElement('p');
    para.style.margin = '0';
    const algn = parProp(pPr, chain, (e) => attrOf(e, 'algn'));
    para.style.textAlign = algn === 'ctr' ? 'center' : algn === 'r' ? 'right' : algn === 'just' || algn === 'dist' ? 'justify' : 'left';
    if (attrOf(pPr, 'rtl') === '1') para.dir = 'rtl';
    const marL = parProp(pPr, chain, (e) => (e.hasAttribute('marL') ? num(e, 'marL') : undefined)) ?? 0;
    const indent = parProp(pPr, chain, (e) => (e.hasAttribute('indent') ? num(e, 'indent') : undefined)) ?? 0;
    para.style.paddingLeft = `${px(marL)}px`;
    para.style.textIndent = `${px(indent)}px`;

    const runs = kids(p).filter((k) => ['r', 'br', 'fld'].includes(k.localName));
    const firstRPr = kid(runs.find((r) => r.localName !== 'br'), 'rPr') ?? kid(p, 'endParaRPr');
    const sizeOf = (rPr: Element | undefined) => ptPx((runProp(rPr, pPr, chain, (e) => (e.hasAttribute('sz') ? num(e, 'sz') : undefined)) ?? 1800) / 100) * o.fontScale;
    const baseSize = sizeOf(firstRPr);

    const ln = spacing(parProp(pPr, chain, (e) => kid(e, 'lnSpc')), baseSize);
    const pctLn = parProp(pPr, chain, (e) => kid(kid(e, 'lnSpc'), 'spcPct'));
    para.style.lineHeight = pctLn ? `${(num(pctLn, 'val') / 100000) * 1.2 * (1 - o.lnReduce)}` : ln ? `${ln}px` : `${1.2 * (1 - o.lnReduce)}`;
    const before = spacing(parProp(pPr, chain, (e) => kid(e, 'spcBef')), baseSize);
    const after = spacing(parProp(pPr, chain, (e) => kid(e, 'spcAft')), baseSize);
    if (before) para.style.marginTop = `${before * o.fontScale}px`;
    if (after) para.style.marginBottom = `${after * o.fontScale}px`;

    // bullets
    const hasText = runs.some((r) => r.localName !== 'br' && (kid(r, "t")?.textContent ?? '').length);
    const buNone = parProp(pPr, chain, (e) => (kid(e, 'buNone') ? true : kid(e, 'buChar') || kid(e, 'buAutoNum') ? false : undefined));
    if (hasText && buNone === false) {
      const ch = parProp(pPr, chain, (e) => kid(e, 'buChar'));
      const auto = parProp(pPr, chain, (e) => kid(e, 'buAutoNum'));
      let mark = '';
      if (ch && !(auto && kid(pPr, 'buAutoNum'))) mark = attrOf(ch, 'char') ?? '•';
      else if (auto) {
        const n = (autoNum.get(lvl) ?? num(auto, 'startAt', 1) - 1) + 1;
        autoNum.set(lvl, n);
        const type = attrOf(auto, 'type') ?? 'arabicPeriod';
        const letter = (i: number) => String.fromCharCode(96 + (((i - 1) % 26) + 1));
        const body = /alphaLc/.test(type) ? letter(n) : /alphaUc/.test(type) ? letter(n).toUpperCase() : /roman/i.test(type) ? roman(n, /romanUc/.test(type)) : String(n);
        mark = /ParenBoth/.test(type) ? `(${body})` : /ParenR/.test(type) ? `${body})` : `${body}.`;
      }
      if (mark) {
        const b = d.createElement('span');
        b.textContent = mark;
        b.style.display = 'inline-block';
        b.style.minWidth = `${Math.max(0, -px(indent))}px`;
        b.style.textIndent = '0';
        const buClr = parProp(pPr, chain, (e) => kid(e, 'buClr'));
        const bc = buClr ? color(kids(buClr)[0], ctx) : undefined;
        if (bc) b.style.color = bc;
        const buFont = parProp(pPr, chain, (e) => attrOf(kid(e, 'buFont'), 'typeface'));
        if (buFont && !/wingdings|symbol/i.test(buFont)) b.style.fontFamily = cssFont(buFont);
        if (/wingdings/i.test(buFont ?? '')) b.textContent = '•';
        const pct = parProp(pPr, chain, (e) => kid(e, 'buSzPct'));
        b.style.fontSize = `${baseSize * (pct ? num(pct, 'val') / 100000 : 1)}px`;
        para.appendChild(b);
      }
    } else if (!hasText) autoNum.delete(lvl);

    for (const r of runs) {
      if (r.localName === 'br') {
        para.appendChild(d.createElement('br'));
        continue;
      }
      const rPr = kid(r, 'rPr');
      const s = d.createElement('span');
      s.textContent = kid(r, "t")?.textContent ?? '';
      s.style.fontSize = `${sizeOf(rPr)}px`;
      const bold = runProp(rPr, pPr, chain, (e) => (e.hasAttribute('b') ? attrOf(e, 'b') === '1' || attrOf(e, 'b') === 'true' : undefined));
      if (bold) s.style.fontWeight = '700';
      const it = runProp(rPr, pPr, chain, (e) => (e.hasAttribute('i') ? attrOf(e, 'i') === '1' || attrOf(e, 'i') === 'true' : undefined));
      if (it) s.style.fontStyle = 'italic';
      const u = runProp(rPr, pPr, chain, (e) => attrOf(e, 'u'));
      const strike = runProp(rPr, pPr, chain, (e) => attrOf(e, 'strike'));
      const deco = [u && u !== 'none' ? 'underline' : '', strike && strike !== 'noStrike' ? 'line-through' : ''].filter(Boolean).join(' ');
      if (deco) s.style.textDecoration = deco;
      const caps = runProp(rPr, pPr, chain, (e) => attrOf(e, 'cap'));
      if (caps === 'all') s.style.textTransform = 'uppercase';
      else if (caps === 'small') s.style.fontVariant = 'small-caps';
      const base = runProp(rPr, pPr, chain, (e) => (e.hasAttribute('baseline') ? num(e, 'baseline') : undefined));
      if (base) {
        s.style.verticalAlign = base > 0 ? 'super' : 'sub';
        s.style.fontSize = `${sizeOf(rPr) * 0.7}px`;
      }
      const clr = runProp(rPr, pPr, chain, (e) => {
        const f = kid(e, 'solidFill');
        return f ? color(f, ctx) : undefined;
      });
      s.style.color = clr ?? o.fontColor ?? color(el('schemeClr', 'tx1'), ctx) ?? '#000';
      const font = runProp(rPr, pPr, chain, (e) => attrOf(kid(e, 'latin'), 'typeface') ?? attrOf(kid(e, 'cs'), 'typeface'));
      s.style.fontFamily = cssFont(fontName(ctx, font) ?? (o.ph && (o.ph.type === 'title' || o.ph.type === 'ctrTitle') ? ctx.theme.major : ctx.theme.minor));
      const hl = kid(rPr, 'highlight');
      if (hl) s.style.background = color(kids(hl)[0], ctx) ?? '';
      const link = relAttr(kid(rPr, 'hlinkClick'), 'id');
      if (link) s.style.textDecoration = 'underline';
      para.appendChild(s);
    }
    if (!runs.length || !hasText) {
      // an empty paragraph keeps its height
      const s = d.createElement('span');
      s.innerHTML = '&#8203;';
      s.style.fontSize = `${baseSize}px`;
      para.appendChild(s);
    }
    box.appendChild(para);
  }
}

/** A detached element, for colour lookups by scheme name. */
function el(name: string, val: string): Element {
  const e = document.implementation.createDocument(null, name, null).documentElement;
  e.setAttribute('val', val);
  return e;
}

function roman(n: number, upper: boolean): string {
  const map: [number, string][] = [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']];
  let out = '';
  for (const [v, s] of map) while (n >= v) { out += s; n -= v; }
  return upper ? out.toUpperCase() : out;
}

// ---------- shapes ----------
type Box = { x: number; y: number; w: number; h: number; rot: number; flipH: boolean; flipV: boolean };

function xfrmOf(spPr: Element | undefined): Box | undefined {
  const x = kid(spPr, 'xfrm');
  if (!x || !kid(x, 'off')) return undefined;
  return {
    x: num(kid(x, 'off'), 'x'),
    y: num(kid(x, 'off'), 'y'),
    w: num(kid(x, 'ext'), 'cx'),
    h: num(kid(x, 'ext'), 'cy'),
    rot: num(x, 'rot') / 60000,
    flipH: attrOf(x, 'flipH') === '1',
    flipV: attrOf(x, 'flipV') === '1',
  };
}

type Group = { ox: number; oy: number; sx: number; sy: number; cx: number; cy: number };
const place = (b: Box, g: Group) => ({ ...b, x: g.ox + (b.x - g.cx) * g.sx, y: g.oy + (b.y - g.cy) * g.sy, w: b.w * g.sx, h: b.h * g.sy });

function positioned(ctx: Ctx, b: Box): HTMLElement {
  const e = ctx.html.createElement('div');
  e.style.position = 'absolute';
  e.style.left = `${px(b.x)}px`;
  e.style.top = `${px(b.y)}px`;
  e.style.width = `${px(b.w)}px`;
  e.style.height = `${px(b.h)}px`;
  const t = [b.rot ? `rotate(${b.rot}deg)` : '', b.flipH ? 'scaleX(-1)' : '', b.flipV ? 'scaleY(-1)' : ''].filter(Boolean).join(' ');
  if (t) e.style.transform = t;
  e.style.boxSizing = 'border-box';
  return e;
}

/** Outline (a:ln) as CSS border width and colour. */
function outline(ln: Element | undefined, ctx: Ctx, styleColor?: string): { w: number; c: string; dash?: string } | null {
  if (ln && kid(ln, 'noFill')) return null;
  const c = (ln ? color(kid(ln, 'solidFill'), ctx) : undefined) ?? styleColor;
  if (!c) return null;
  const w = Math.max(0.75, px(num(ln, 'w', 9525)));
  const dash = attrOf(kid(ln, 'prstDash'), 'val');
  return { w, c, dash: dash && dash !== 'solid' ? 'dashed' : undefined };
}

async function drawShape(ctx: Ctx, sp: Element, parent: HTMLElement, g: Group, part: Part) {
  const spPr = kid(sp, 'spPr');
  const ph = part === ctx.slide ? phOf(sp) : undefined;
  const layoutPh = ph ? findPh(ctx.layout, ph) : undefined;
  const masterPh = ph ? findPh(ctx.master, ph) : undefined;
  // a placeholder with no text on the slide is the "Click to add" prompt: not printed
  const txBody = kid(sp, 'txBody');
  if (ph && !(txBody && kids(txBody, 'p').some((p) => kids(p).some((r) => r.localName === 'r' && (kid(r, "t")?.textContent ?? '').trim()))) && !kids(spPr).some((k) => /Fill$/.test(k.localName) && k.localName !== 'noFill')) return;
  const box0 = xfrmOf(spPr) ?? xfrmOf(kid(layoutPh, 'spPr')) ?? xfrmOf(kid(masterPh, 'spPr'));
  if (!box0) return;
  const b = place(box0, g);
  const e = positioned(ctx, b);

  // theme style (p:style): fill, line and font colours used when the shape gives none
  const style = kid(sp, 'style');
  const styleFill = color(kids(kid(style, 'fillRef'))[0], ctx);
  const styleLine = color(kids(kid(style, 'lnRef'))[0], ctx);
  const styleFont = color(kids(kid(style, 'fontRef'))[0], ctx);
  const fillRefIdx = num(kid(style, 'fillRef'), 'idx');

  const f = (await fill(spPr, ctx, part, styleFill)) ?? (layoutPh ? await fill(kid(layoutPh, 'spPr'), ctx, ctx.layout!) : undefined);
  const bg = f === undefined ? (fillRefIdx > 0 ? styleFill : undefined) : f ?? undefined;
  if (bg) e.style.background = bg;
  const ln = kid(spPr, 'ln');
  const o = outline(ln, ctx, num(kid(style, 'lnRef'), 'idx') > 0 ? styleLine : undefined);

  const geom = attrOf(kid(spPr, 'prstGeom'), 'prst') ?? (kid(spPr, 'custGeom') ? 'rect' : 'rect');
  if (geom === 'line' || geom === 'straightConnector1' || sp.localName === 'cxnSp') {
    // a line: drawn with SVG from corner to corner
    const svg = ctx.html.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', String(Math.max(1, px(b.w))));
    svg.setAttribute('height', String(Math.max(1, px(b.h))));
    svg.style.overflow = 'visible';
    const l = ctx.html.createElementNS('http://www.w3.org/2000/svg', 'line');
    l.setAttribute('x1', '0');
    l.setAttribute('y1', '0');
    l.setAttribute('x2', String(px(b.w)));
    l.setAttribute('y2', String(px(b.h)));
    l.setAttribute('stroke', o?.c ?? styleLine ?? '#000');
    l.setAttribute('stroke-width', String(o?.w ?? 1));
    if (o?.dash) l.setAttribute('stroke-dasharray', `${(o.w ?? 1) * 4} ${(o.w ?? 1) * 3}`);
    svg.appendChild(l);
    e.style.background = '';
    e.appendChild(svg);
    parent.appendChild(e);
    return;
  }
  if (o) e.style.border = `${o.w}px ${o.dash ?? 'solid'} ${o.c}`;
  if (geom === 'ellipse') e.style.borderRadius = '50%';
  else if (geom === 'roundRect') {
    const adj = kids(kid(kid(spPr, 'prstGeom'), 'avLst'), 'gd').find((x) => attrOf(x, 'name') === 'adj');
    const pct = adj ? Number((attrOf(adj, 'fmla') ?? 'val 16667').split(' ')[1]) / 100000 : 0.16667;
    e.style.borderRadius = `${Math.min(px(b.w), px(b.h)) * pct}px`;
  } else if (geom === 'triangle') e.style.clipPath = 'polygon(50% 0, 100% 100%, 0 100%)';
  else if (geom === 'rtTriangle') e.style.clipPath = 'polygon(0 0, 100% 100%, 0 100%)';
  else if (geom === 'diamond') e.style.clipPath = 'polygon(50% 0, 100% 50%, 50% 100%, 0 50%)';
  else if (geom === 'rightArrow') e.style.clipPath = 'polygon(0 25%, 70% 25%, 70% 0, 100% 50%, 70% 100%, 70% 75%, 0 75%)';
  else if (geom === 'leftArrow') e.style.clipPath = 'polygon(100% 25%, 30% 25%, 30% 0, 0 50%, 30% 100%, 30% 75%, 100% 75%)';
  else if (geom === 'chevron') e.style.clipPath = 'polygon(0 0, 75% 0, 100% 50%, 75% 100%, 0 100%, 25% 50%)';
  else if (geom === 'pentagon' || geom === 'homePlate') e.style.clipPath = 'polygon(0 0, 80% 0, 100% 50%, 80% 100%, 0 100%)';
  else if (geom === 'hexagon') e.style.clipPath = 'polygon(25% 0, 75% 0, 100% 50%, 75% 100%, 25% 100%, 0 50%)';

  if (txBody) {
    // text box settings: the shape's, then the layout's and master's placeholder
    const bodies = [txBody, kid(layoutPh, 'txBody'), kid(masterPh, 'txBody')].filter(Boolean) as Element[];
    const bp = (attr: string) => {
      for (const t of bodies) {
        const v = attrOf(kid(t, 'bodyPr'), attr);
        if (v != null) return v;
      }
      return undefined;
    };
    const ins = (attr: string, d: number) => px(Number(bp(attr) ?? d));
    const inner = ctx.html.createElement('div');
    inner.style.position = 'absolute';
    inner.style.inset = '0';
    inner.style.display = 'flex';
    inner.style.flexDirection = 'column';
    const anchor = bp('anchor') ?? "t";
    inner.style.justifyContent = anchor === 'ctr' ? 'center' : anchor === 'b' ? 'flex-end' : 'flex-start';
    inner.style.padding = `${ins('tIns', 45720)}px ${ins('rIns', 91440)}px ${ins('bIns', 45720)}px ${ins('lIns', 91440)}px`;
    inner.style.overflow = 'visible';
    inner.style.wordWrap = 'break-word';
    if (bp('wrap') === 'none') inner.style.whiteSpace = 'pre';
    else inner.style.whiteSpace = 'pre-wrap';
    const vert = bp('vert');
    if (vert === 'vert' || vert === 'eaVert') inner.style.writingMode = 'vertical-rl';
    else if (vert === 'vert270') {
      inner.style.writingMode = 'vertical-rl';
      inner.style.transform = 'rotate(180deg)';
    }
    if (o) inner.style.inset = `-${o.w}px`;
    const fit = kid(kid(txBody, 'bodyPr'), 'normAutofit');
    const content = ctx.html.createElement('div');
    if (b.flipH || b.flipV) content.style.transform = [b.flipH ? 'scaleX(-1)' : '', b.flipV ? 'scaleY(-1)' : ''].join(' ');
    drawText(ctx, txBody, sp, content, {
      chain: bodies,
      ph,
      fontScale: num(fit, 'fontScale', 100000) / 100000,
      lnReduce: num(fit, 'lnSpcReduction', 0) / 100000,
      fontColor: styleFont,
    });
    inner.appendChild(content);
    e.appendChild(inner);
    // clip-path shapes clip their text too: keep text outside the clip
    if (e.style.clipPath) {
      const wrap = positioned(ctx, b);
      const bgEl = positioned(ctx, { ...b, x: 0, y: 0, rot: 0, flipH: false, flipV: false });
      bgEl.style.background = e.style.background;
      bgEl.style.clipPath = e.style.clipPath;
      wrap.appendChild(bgEl);
      wrap.appendChild(inner);
      parent.appendChild(wrap);
      return;
    }
  }
  parent.appendChild(e);
}

async function drawPicture(ctx: Ctx, pic: Element, parent: HTMLElement, g: Group, part: Part) {
  const b0 = xfrmOf(kid(pic, 'spPr'));
  if (!b0) return;
  const b = place(b0, g);
  const blipFill = kid(pic, 'blipFill');
  const url = await imageUrl(ctx, part, relAttr(kid(blipFill, 'blip'), 'embed'));
  if (!url) return;
  const e = positioned(ctx, b);
  e.style.overflow = 'hidden';
  const geom = attrOf(kid(kid(pic, 'spPr'), 'prstGeom'), 'prst');
  if (geom === 'ellipse') e.style.borderRadius = '50%';
  else if (geom === 'roundRect') e.style.borderRadius = `${Math.min(px(b.w), px(b.h)) * 0.16667}px`;
  const img = ctx.html.createElement('img');
  img.src = url;
  img.alt = '';
  img.style.position = 'absolute';
  // cropping (srcRect, in thousandths of a percent per side)
  const src = kid(blipFill, 'srcRect');
  const l = num(src, 'l') / 100000, t = num(src, "t") / 100000, r = num(src, 'r') / 100000, bt = num(src, 'b') / 100000;
  const w = 1 - l - r, h = 1 - t - bt;
  img.style.width = `${100 / (w || 1)}%`;
  img.style.height = `${100 / (h || 1)}%`;
  img.style.left = `${(-l / (w || 1)) * 100}%`;
  img.style.top = `${(-t / (h || 1)) * 100}%`;
  img.style.maxWidth = 'none';
  const o = outline(kid(kid(pic, 'spPr'), 'ln'), ctx);
  if (o) e.style.border = `${o.w}px solid ${o.c}`;
  e.appendChild(img);
  parent.appendChild(e);
}

function drawTable(ctx: Ctx, frame: Element, parent: HTMLElement, g: Group) {
  const xf = kid(frame, 'xfrm');
  if (!xf) return;
  const b = place({ x: num(kid(xf, 'off'), 'x'), y: num(kid(xf, 'off'), 'y'), w: num(kid(xf, 'ext'), 'cx'), h: num(kid(xf, 'ext'), 'cy'), rot: 0, flipH: false, flipV: false }, g);
  const tbl = path(frame, 'graphic', 'graphicData', 'tbl');
  if (!tbl) return;
  const e = positioned(ctx, b);
  e.style.height = 'auto';
  const t = ctx.html.createElement('table');
  t.style.borderCollapse = 'collapse';
  t.style.tableLayout = 'fixed';
  t.style.width = `${px(b.w)}px`;
  const cols = kids(kid(tbl, 'tblGrid'), 'gridCol').map((c) => px(num(c, 'w')));
  const cg = ctx.html.createElement('colgroup');
  for (const w of cols) {
    const c = ctx.html.createElement('col');
    c.style.width = `${w}px`;
    cg.appendChild(c);
  }
  t.appendChild(cg);
  const tblPr = kid(tbl, 'tblPr');
  const firstRow = attrOf(tblPr, 'firstRow') === '1';
  const banded = attrOf(tblPr, 'bandRow') === '1';
  const accent = ctx.theme.colors.accent1 ? `#${ctx.theme.colors.accent1}` : '#4472C4';
  kids(tbl, 'tr').forEach((tr, ri) => {
    const row = ctx.html.createElement('tr');
    row.style.height = `${px(num(tr, 'h'))}px`;
    for (const tc of kids(tr, 'tc')) {
      if (attrOf(tc, 'hMerge') === '1' || attrOf(tc, 'vMerge') === '1') continue;
      const cell = ctx.html.createElement('td');
      const span = num(tc, 'gridSpan', 1);
      const rspan = num(tc, 'rowSpan', 1);
      if (span > 1) cell.colSpan = span;
      if (rspan > 1) cell.rowSpan = rspan;
      const tcPr = kid(tc, 'tcPr');
      const solid = color(kid(tcPr, 'solidFill'), ctx);
      const header = firstRow && ri === 0;
      cell.style.background = solid ?? (header ? accent : banded && ri % 2 === 1 ? 'rgba(0,0,0,0.04)' : 'transparent');
      cell.style.padding = `${px(num(tcPr, 'marT', 45720))}px ${px(num(tcPr, 'marR', 91440))}px ${px(num(tcPr, 'marB', 45720))}px ${px(num(tcPr, 'marL', 91440))}px`;
      cell.style.verticalAlign = attrOf(tcPr, 'anchor') === 'ctr' ? 'middle' : attrOf(tcPr, 'anchor') === 'b' ? 'bottom' : 'top';
      const lineColor = (n: string) => {
        const l = kid(tcPr, n);
        return l && !kid(l, 'noFill') ? `${Math.max(0.75, px(num(l, 'w', 12700)))}px solid ${color(kid(l, 'solidFill'), ctx) ?? '#000'}` : '1px solid rgba(0,0,0,0.25)';
      };
      cell.style.borderLeft = lineColor('lnL');
      cell.style.borderRight = lineColor('lnR');
      cell.style.borderTop = lineColor('lnT');
      cell.style.borderBottom = lineColor('lnB');
      cell.style.whiteSpace = 'pre-wrap';
      cell.style.wordWrap = 'break-word';
      const body = kid(tc, 'txBody');
      if (body) drawText(ctx, body, tc, cell, { chain: [body], fontScale: 1, lnReduce: 0, fontColor: header && !solid ? '#FFFFFF' : undefined, isTable: true });
      if (header) cell.style.fontWeight = '700';
      row.appendChild(cell);
    }
    t.appendChild(row);
  });
  e.appendChild(t);
  parent.appendChild(e);
}

async function drawTree(ctx: Ctx, tree: Element | undefined, parent: HTMLElement, g: Group, part: Part) {
  for (const c of kids(tree)) {
    try {
      if (c.localName === 'sp' || c.localName === 'cxnSp') await drawShape(ctx, c, parent, g, part);
      else if (c.localName === 'pic') await drawPicture(ctx, c, parent, g, part);
      else if (c.localName === 'graphicFrame') {
        if (path(c, 'graphic', 'graphicData', 'tbl')) drawTable(ctx, c, parent, g);
      } else if (c.localName === 'grpSp') {
        const x = kid(kid(c, 'grpSpPr'), 'xfrm');
        if (!x) {
          await drawTree(ctx, c, parent, g, part);
          continue;
        }
        const off = kid(x, 'off'), ext = kid(x, 'ext'), chOff = kid(x, 'chOff'), chExt = kid(x, 'chExt');
        const outer = place({ x: num(off, 'x'), y: num(off, 'y'), w: num(ext, 'cx'), h: num(ext, 'cy'), rot: 0, flipH: false, flipV: false }, g);
        const sx = num(chExt, 'cx') ? outer.w / num(chExt, 'cx') : 1;
        const sy = num(chExt, 'cy') ? outer.h / num(chExt, 'cy') : 1;
        await drawTree(ctx, c, parent, { ox: outer.x, oy: outer.y, sx, sy, cx: num(chOff, 'x'), cy: num(chOff, 'y') }, part);
      } else if (c.localName === 'AlternateContent') {
        // a newer feature with a fallback: draw the fallback
        const fb = kid(c, 'Fallback');
        if (fb) await drawTree(ctx, fb, parent, g, part);
      }
    } catch {
      // one shape that can't be read doesn't stop the slide
    }
  }
}

/** The slide's background: its own, else its layout's, else its master's. */
async function background(ctx: Ctx): Promise<string> {
  for (const part of [ctx.slide, ctx.layout, ctx.master]) {
    if (!part) continue;
    const bg = path(part.doc.documentElement, 'cSld', 'bg');
    if (!bg) continue;
    const pr = kid(bg, 'bgPr');
    if (pr) {
      const f = await fill(pr, ctx, part);
      if (f) return f;
      if (f === null) return '#FFFFFF';
    }
    const ref = kid(bg, 'bgRef');
    if (ref) return color(kids(ref)[0], ctx) ?? '#FFFFFF';
  }
  return '#FFFFFF';
}

// ---------- the deck ----------
async function readTheme(files: Files, master: Part | undefined): Promise<Theme> {
  const theme: Theme = { colors: {}, major: 'Calibri Light', minor: 'Calibri' };
  const p = relOfType(master, 'theme');
  const doc = p ? await readXml(files, p) : null;
  if (!doc) return theme;
  const all = Array.from(doc.getElementsByTagName('*'));
  const scheme = all.find((e) => e.localName === 'clrScheme');
  for (const c of kids(scheme)) {
    const v = kids(c)[0];
    if (!v) continue;
    theme.colors[c.localName] = v.localName === 'sysClr' ? attrOf(v, 'lastClr') ?? '000000' : attrOf(v, 'val') ?? '000000';
  }
  const fonts = all.find((e) => e.localName === 'fontScheme');
  theme.major = attrOf(path(fonts, 'majorFont', 'latin'), 'typeface') || theme.major;
  theme.minor = attrOf(path(fonts, 'minorFont', 'latin'), 'typeface') || theme.minor;
  return theme;
}

/**
 * Draws every slide of a .pptx into `into` (a document's body), one page per slide. Returns the slide size in px.
 * `withHidden`: also slides hidden in the show. Blob URLs made for pictures are in `urls` (revoke them later).
 */
export async function drawDeck(file: Blob, into: HTMLElement, withHidden = false): Promise<DrawnDeck> {
  const zip = await import('@zip.js/zip.js');
  zip.configure({ useWebWorkers: false });
  const reader = new zip.ZipReader(new zip.BlobReader(file));
  const files: Files = new Map();
  try {
    for (const entry of await reader.getEntries()) {
      if (entry.directory || !('getData' in entry) || !entry.getData) continue;
      const getData = entry.getData.bind(entry);
      files.set(entry.filename.replace(/^\/+/, ''), () => getData(new zip.BlobWriter()));
    }
    // read everything we need before closing the reader
    const pres = await readPart(files, 'ppt/presentation.xml');
    if (!pres) throw new Error('not a presentation');
    const root = pres.doc.documentElement;
    const sz = kid(root, 'sldSz');
    const width = px(num(sz, 'cx', 12192000));
    const height = px(num(sz, 'cy', 6858000));
    const order = kids(kid(root, 'sldIdLst'), 'sldId').map((s) => pres.rels[relAttr(s, 'id') ?? '']).filter(Boolean);
    const html = into.ownerDocument;
    const urls: string[] = [];
    const media = new Map<string, string>();
    const cache = new Map<string, Promise<Part | undefined>>();
    const part = (p: string | undefined) => {
      if (!p) return Promise.resolve(undefined);
      if (!cache.has(p)) cache.set(p, readPart(files, p));
      return cache.get(p)!;
    };
    let drawn = 0;
    let skipped = 0;
    for (const p of order) {
      const slide = await part(p);
      if (!slide) continue;
      if (attrOf(slide.doc.documentElement, 'show') === '0' && !withHidden) {
        skipped++;
        continue;
      }
      const layout = await part(relOfType(slide, 'slideLayout'));
      const master = await part(relOfType(layout, 'slideMaster'));
      const theme = await readTheme(files, master);
      const mapEl = kid(master?.doc.documentElement, 'clrMap');
      const clrMap: Record<string, string> = {};
      for (const a of Array.from(mapEl?.attributes ?? [])) clrMap[a.localName] = a.value;
      // a layout or slide may override the master's colour map
      const over = kid(kid(layout?.doc.documentElement, 'clrMapOvr'), 'overrideClrMapping');
      for (const a of Array.from(over?.attributes ?? [])) clrMap[a.localName] = a.value;
      const ctx: Ctx = { files, theme, clrMap, slide, layout, master, urls, media, html, defaultText: kid(root, 'defaultTextStyle') };

      const page = html.createElement('section');
      page.className = 'zz-slide';
      page.style.position = 'relative';
      page.style.width = `${width}px`;
      page.style.height = `${height}px`;
      page.style.overflow = 'hidden';
      page.style.background = await background(ctx);
      const g: Group = { ox: 0, oy: 0, sx: 1, sy: 1, cx: 0, cy: 0 };
      // master and layout pictures and shapes that aren't placeholders, unless the slide hides them
      const showMaster = (pt: Part | undefined) => attrOf(pt?.doc.documentElement, 'showMasterSp') !== '0';
      if (showMaster(slide) && showMaster(layout) && master) await drawTree(ctx, nonPh(path(master.doc.documentElement, 'cSld', 'spTree')), page, g, master);
      if (showMaster(slide) && layout) await drawTree(ctx, nonPh(path(layout.doc.documentElement, 'cSld', 'spTree')), page, g, layout);
      await drawTree(ctx, path(slide.doc.documentElement, 'cSld', 'spTree'), page, g, slide);
      into.appendChild(page);
      drawn++;
    }
    if (!drawn && !skipped) throw new Error('no slides');
    return { width, height, slides: drawn, skipped, urls };
  } finally {
    await reader.close().catch(() => {});
  }
}

/** A copy of a shape tree without its placeholders (layout and master placeholders are only for the slide's). */
function nonPh(tree: Element | undefined): Element | undefined {
  if (!tree) return undefined;
  const copy = tree.cloneNode(true) as Element;
  for (const c of kids(copy)) if ((c.localName === 'sp' && phOf(c)) || c.localName === 'nvGrpSpPr' || c.localName === 'grpSpPr') c.remove();
  return copy;
}
