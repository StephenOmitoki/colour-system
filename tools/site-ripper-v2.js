/* ============================================================
   SITE RIPPER v2  —  full front-end teardown from the console
   ------------------------------------------------------------
   Paste into DevTools Console on any page.

   Usage:
     const t = await rip();        // full teardown
     copy(t);                      // JSON to clipboard
     swatches(t);                  // paint colors in console
     await probeBreakpoints();     // resize + re-measure (desktop only)

   v2 adds over v1:
     - framework / build fingerprint
     - asset + stylesheet inventory (CDNs, bundlers, fonts)
     - WCAG contrast on REAL rendered text/background pairs
     - spacing scale, z-index map, layout mode census
     - font-loading strategy (document.fonts)
     - dark-mode token diff via @media (prefers-color-scheme)
     - SEO / meta / structured-data layer
     - accessibility spot-checks (alt, labels, heading order)
     - live breakpoint probe by resizing the window
   ============================================================ */

(() => {
'use strict';

/* ------------------------------------------------------------
   SECTION 0 — helpers
   ------------------------------------------------------------ */

function toHex(v) {
  if (!v) return null;
  const m = v.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/);
  if (!m) return v.trim();
  const a = m[4] === undefined ? 1 : parseFloat(m[4]);
  if (a === 0) return null;
  const hex = '#' + [m[1], m[2], m[3]]
    .map(n => (+n).toString(16).padStart(2, '0')).join('');
  return a < 1 ? `${hex} @${a}` : hex;
}

function toRgb(v) {
  if (!v) return null;
  const m = v.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  return m ? [ +m[1], +m[2], +m[3] ] : null;
}

function bump(map, key) {
  if (!key) return;
  map.set(key, (map.get(key) || 0) + 1);
}

function ranked(map, limit) {
  return [...map.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([value, count]) => ({ value, count }));
}

/* WCAG 2.1 relative luminance + contrast ratio */
function luminance(rgb) {
  const [r, g, b] = rgb.map(c => {
    c /= 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(fg, bg) {
  if (!fg || !bg) return null;
  const L1 = luminance(fg), L2 = luminance(bg);
  const hi = Math.max(L1, L2), lo = Math.min(L1, L2);
  return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
}

/* walk up the tree to find the first non-transparent background */
function effectiveBg(el) {
  let node = el;
  while (node && node !== document.documentElement) {
    const bg = getComputedStyle(node).backgroundColor;
    const m = bg.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/);
    if (m && (m[4] === undefined || parseFloat(m[4]) > 0.5)) {
      return [ +m[1], +m[2], +m[3] ];
    }
    node = node.parentElement;
  }
  return [255, 255, 255];
}

function pxNum(v) { const n = parseFloat(v); return isNaN(n) ? null : n; }


/* ------------------------------------------------------------
   SECTION 1 — framework & build fingerprint
   ------------------------------------------------------------ */

function fingerprint() {
  const hits = [];
  const html = document.documentElement.outerHTML;

  /* runtime globals */
  const globals = {
    React:            !!(window.React || document.querySelector('[data-reactroot]')),
    ReactDevHook:     !!window.__REACT_DEVTOOLS_GLOBAL_HOOK__,
    Next:             !!window.__NEXT_DATA__ || !!document.getElementById('__next'),
    Nuxt:             !!window.__NUXT__ || !!document.getElementById('__nuxt'),
    Vue:              !!window.__VUE__ || !!window.Vue || !!document.querySelector('[data-v-app]'),
    Svelte:           !!window.__svelte || /svelte-[a-z0-9]{6}/.test(html),
    SvelteKit:        !!document.querySelector('[data-sveltekit-preload-data]'),
    Angular:          !!window.ng || !!document.querySelector('[ng-version]'),
    Astro:            !!document.querySelector('astro-island, [astro-island]'),
    Remix:            !!window.__remixContext,
    Gatsby:           !!window.___gatsby,
    jQuery:           !!window.jQuery,
    Alpine:           !!window.Alpine,
    htmx:             !!window.htmx,
    GSAP:             !!window.gsap,
    Framer:           !!window.__framer_events || /framer-motion/.test(html),
    Lenis:            !!window.Lenis,
    ThreeJS:          !!window.THREE,
    WordPress:        /wp-content|wp-includes|wp-json/.test(html),
    Shopify:          !!window.Shopify,
    Webflow:          !!window.Webflow,
    Squarespace:      !!window.Static && !!window.Static.SQUARESPACE_CONTEXT
  };
  for (const [k, v] of Object.entries(globals)) if (v) hits.push(k);

  /* React version if reachable */
  let reactVersion = null;
  try {
    const hook = window.__REACT_DEVTOOLS_GLOBAL_HOOK__;
    if (hook && hook.renderers) {
      for (const r of hook.renderers.values()) {
        if (r.version) { reactVersion = r.version; break; }
      }
    }
  } catch (e) { /* sealed */ }

  /* Angular version */
  const ngEl = document.querySelector('[ng-version]');
  const ngVersion = ngEl ? ngEl.getAttribute('ng-version') : null;

  /* CSS framework signals — class-name archaeology */
  const classBag = new Set();
  document.querySelectorAll('body *').forEach(el => {
    if (typeof el.className === 'string') {
      el.className.split(/\s+/).forEach(c => c && classBag.add(c));
    }
  });
  const classes = [...classBag];
  const cssFrameworks = {
    Tailwind:      classes.filter(c => /^(sm|md|lg|xl|2xl):|^(flex|grid|hidden|text-|bg-|p[xytrbl]?-|m[xytrbl]?-|gap-|rounded|shadow|w-|h-|border-)/.test(c)).length,
    Bootstrap:     classes.filter(c => /^(col-|row$|container(-fluid)?$|btn(-|$)|navbar|card$|d-(flex|none|block))/.test(c)).length,
    Bulma:         classes.filter(c => /^(is-|has-|column$|hero$|navbar-)/.test(c)).length,
    CSSModules:    classes.filter(c => /^[A-Za-z][\w-]*_[\w-]+__[\w-]{5}/.test(c)).length,
    StyledComp:    classes.filter(c => /^sc-[a-zA-Z0-9]{6,}/.test(c)).length,
    Emotion:       classes.filter(c => /^css-[a-z0-9]{6,}/.test(c)).length,
    BEM:           classes.filter(c => /^[a-z][\w-]*__[a-z][\w-]*(--[a-z][\w-]*)?$/.test(c)).length
  };

  /* bundler / build signals from script filenames */
  const scriptSrcs = [...document.querySelectorAll('script[src]')].map(s => s.src);
  const build = {
    viteHashedAssets:  scriptSrcs.some(s => /\/assets\/[\w.-]+-[A-Za-z0-9_-]{8}\.js/.test(s)),
    viteClient:        scriptSrcs.some(s => /@vite\/client/.test(s)),
    nextChunks:        scriptSrcs.some(s => /\/_next\/static\//.test(s)),
    webpackChunks:     scriptSrcs.some(s => /chunk|runtime~|main\.[a-f0-9]{8}\.js/.test(s)) || !!window.webpackChunk,
    esModules:         [...document.querySelectorAll('script[type="module"]')].length,
    importMap:         !!document.querySelector('script[type="importmap"]'),
    inlineScripts:     [...document.querySelectorAll('script:not([src])')].length
  };

  /* rendering strategy — is content in the served HTML, or painted by JS? */
  const rendering = {
    hasNoscriptFallback: !!document.querySelector('noscript'),
    hydrationMarkers:    /<!--\$-->|<!--\/\$-->|<!--\[-->/.test(html),
    ssrDataBlob:         !!(window.__NEXT_DATA__ || window.__NUXT__ || window.__remixContext ||
                            document.querySelector('script[type="application/json"][id]'))
  };

  return {
    detected: hits,
    reactVersion,
    ngVersion,
    cssFrameworkScores: cssFrameworks,
    build,
    rendering,
    uniqueClassNames: classes.length,
    generatorMeta: (document.querySelector('meta[name="generator"]') || {}).content || null
  };
}


/* ------------------------------------------------------------
   SECTION 2 — asset & stylesheet inventory
   ------------------------------------------------------------ */

function assets() {
  const sheets = [...document.styleSheets].map(s => {
    let ruleCount = null, blocked = false;
    try { ruleCount = s.cssRules.length; } catch (e) { blocked = true; }
    return {
      href: s.href || '(inline style element)',
      media: s.media && s.media.mediaText ? s.media.mediaText : 'all',
      ruleCount,
      corsBlocked: blocked
    };
  });

  const scripts = [...document.querySelectorAll('script[src]')].map(s => ({
    src: s.src,
    module: s.type === 'module',
    async: s.async,
    defer: s.defer
  }));

  /* third-party origins — everything not on this host */
  const origins = new Map();
  [...sheets, ...scripts].forEach(a => {
    const url = a.href || a.src;
    try {
      const o = new URL(url, location.href).origin;
      if (o !== location.origin) bump(origins, o);
    } catch (e) { /* inline */ }
  });

  /* preload / preconnect strategy */
  const hints = [...document.querySelectorAll('link[rel]')]
    .filter(l => /preload|preconnect|prefetch|dns-prefetch|modulepreload/.test(l.rel))
    .map(l => ({ rel: l.rel, as: l.as || null, href: l.href }));

  /* image inventory — format mix and lazy-loading discipline */
  const imgs = [...document.images];
  const formats = new Map();
  let lazy = 0, missingDims = 0, oversized = 0;
  imgs.forEach(img => {
    const ext = (img.currentSrc || img.src).split('?')[0].split('.').pop().toLowerCase();
    bump(formats, ext.length <= 5 ? ext : '(data/blob)');
    if (img.loading === 'lazy') lazy++;
    if (!img.getAttribute('width') || !img.getAttribute('height')) missingDims++;
    if (img.naturalWidth > img.clientWidth * 2.5 && img.clientWidth > 0) oversized++;
  });

  return {
    stylesheets: sheets,
    scripts,
    thirdPartyOrigins: ranked(origins, 20),
    resourceHints: hints,
    images: {
      total: imgs.length,
      formats: ranked(formats, 10),
      lazyLoaded: lazy,
      missingWidthHeight: missingDims,
      servedOversized: oversized
    }
  };
}


/* ------------------------------------------------------------
   SECTION 3 — CSS rule walk: tokens, breakpoints, keyframes
   ------------------------------------------------------------ */

function walkCss() {
  const vars = {};
  const darkVars = {};
  const breakpoints = new Map();
  const keyframes = new Set();
  const fontFaces = [];
  const containerQueries = new Set();
  const supports = new Set();
  let blocked = 0, totalRules = 0;

  function walk(rules, inDark) {
    for (const rule of rules) {
      totalRules++;

      if (rule.type === CSSRule.MEDIA_RULE) {
        const cond = rule.conditionText || rule.media.mediaText;
        bump(breakpoints, cond);
        const dark = inDark || /prefers-color-scheme:\s*dark/.test(cond);
        if (rule.cssRules) walk(rule.cssRules, dark);
        continue;
      }
      if (rule.type === CSSRule.SUPPORTS_RULE) {
        supports.add(rule.conditionText);
      }
      if (rule.type === CSSRule.KEYFRAMES_RULE) {
        keyframes.add(rule.name);
      }
      if (rule.type === CSSRule.FONT_FACE_RULE) {
        fontFaces.push({
          family:  rule.style.getPropertyValue('font-family').trim(),
          weight:  rule.style.getPropertyValue('font-weight').trim(),
          display: rule.style.getPropertyValue('font-display').trim() || '(auto)',
          src:     rule.style.getPropertyValue('src').slice(0, 120)
        });
      }
      if (rule.cssText && /@container/.test(rule.cssText.slice(0, 60))) {
        containerQueries.add(rule.cssText.slice(0, 80));
      }

      if (rule.style) {
        for (const prop of rule.style) {
          if (prop.startsWith('--')) {
            const val = rule.style.getPropertyValue(prop).trim();
            if (inDark) darkVars[prop] = val; else vars[prop] = val;
          }
        }
      }
      if (rule.cssRules) walk(rule.cssRules, inDark);
    }
  }

  for (const sheet of document.styleSheets) {
    try { walk(sheet.cssRules, false); } catch (e) { blocked++; }
  }

  /* diff: which tokens actually change in dark mode */
  const darkOverrides = {};
  for (const [k, v] of Object.entries(darkVars)) {
    if (vars[k] !== v) darkOverrides[k] = { light: vars[k] || '(unset)', dark: v };
  }

  /* sort breakpoints numerically where possible */
  const bpList = [...breakpoints.entries()]
    .map(([cond, count]) => {
      const n = cond.match(/(\d+(?:\.\d+)?)px/);
      return { condition: cond, px: n ? parseFloat(n[1]) : null, rulesUnder: count };
    })
    .sort((a, b) => (a.px ?? 1e9) - (b.px ?? 1e9));

  return {
    customProperties: vars,
    darkModeOverrides: darkOverrides,
    hasDarkMode: Object.keys(darkOverrides).length > 0,
    breakpoints: bpList,
    keyframes: [...keyframes],
    fontFaces,
    containerQueries: [...containerQueries],
    supportsQueries: [...supports],
    totalRulesParsed: totalRules,
    corsBlockedStylesheets: blocked
  };
}


/* ------------------------------------------------------------
   SECTION 4 — computed-style census (what is ACTUALLY painted)
   ------------------------------------------------------------ */

function census() {
  const text = new Map(), backgrounds = new Map(), borders = new Map();
  const fonts = new Map(), sizes = new Map(), weights = new Map();
  const lineHeights = new Map(), letterSpacing = new Map();
  const radii = new Map(), shadows = new Map(), transitions = new Map();
  const spacing = new Map(), zIndex = new Map(), display = new Map();
  const filters = new Map(), backdrops = new Map();

  const nodes = document.querySelectorAll('body *');
  let visible = 0;

  for (const el of nodes) {
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) continue;
    visible++;
    const cs = getComputedStyle(el);

    bump(text, toHex(cs.color));
    bump(backgrounds, toHex(cs.backgroundColor));
    if (parseFloat(cs.borderTopWidth) > 0) bump(borders, toHex(cs.borderTopColor));

    bump(fonts, cs.fontFamily.split(',')[0].replace(/["']/g, '').trim());
    bump(sizes, cs.fontSize);
    bump(weights, cs.fontWeight);
    bump(lineHeights, cs.lineHeight);
    if (cs.letterSpacing !== 'normal') bump(letterSpacing, cs.letterSpacing);

    if (cs.borderRadius !== '0px') bump(radii, cs.borderRadius);
    if (cs.boxShadow !== 'none') bump(shadows, cs.boxShadow);
    if (cs.transition && cs.transition !== 'all 0s ease 0s') bump(transitions, cs.transition);
    if (cs.filter !== 'none') bump(filters, cs.filter);
    if (cs.backdropFilter && cs.backdropFilter !== 'none') bump(backdrops, cs.backdropFilter);

    bump(display, cs.display);
    if (cs.zIndex !== 'auto') bump(zIndex, cs.zIndex);

    /* spacing scale — every non-zero padding/margin/gap value */
    ['paddingTop','paddingRight','paddingBottom','paddingLeft',
     'marginTop','marginRight','marginBottom','marginLeft',
     'rowGap','columnGap'].forEach(p => {
      const v = cs[p];
      const n = pxNum(v);
      if (n && n > 0) bump(spacing, v);
    });
  }

  /* spacing sorted numerically — reveals the base unit (4px? 8px?) */
  const spacingScale = [...spacing.entries()]
    .map(([value, count]) => ({ value, px: pxNum(value), count }))
    .sort((a, b) => a.px - b.px);

  const baseUnit = (() => {
    const top = spacingScale.filter(s => s.count > 2).map(s => s.px);
    if (!top.length) return null;
    for (const u of [4, 8, 5, 6, 10, 16]) {
      const fit = top.filter(v => Math.abs(v % u) < 0.01).length / top.length;
      if (fit > 0.8) return u + 'px (' + Math.round(fit * 100) + '% of values align)';
    }
    return 'irregular — no consistent base unit';
  })();

  return {
    elementsScanned: nodes.length,
    visibleElements: visible,
    textColors: ranked(text, 15),
    backgroundColors: ranked(backgrounds, 15),
    borderColors: ranked(borders, 10),
    fontFamilies: ranked(fonts, 10),
    typeScale: ranked(sizes, 18),
    fontWeights: ranked(weights, 8),
    lineHeights: ranked(lineHeights, 10),
    letterSpacing: ranked(letterSpacing, 8),
    borderRadii: ranked(radii, 10),
    boxShadows: ranked(shadows, 8),
    transitions: ranked(transitions, 8),
    filters: ranked(filters, 6),
    backdropFilters: ranked(backdrops, 6),
    layoutModes: ranked(display, 10),
    zIndexLayers: ranked(zIndex, 15),
    spacingScale,
    inferredBaseUnit: baseUnit
  };
}


/* ------------------------------------------------------------
   SECTION 5 — WCAG contrast on real text nodes
   ------------------------------------------------------------ */

function contrastAudit() {
  const pairs = new Map();

  document.querySelectorAll('body *').forEach(el => {
    /* only elements with their own direct text */
    const own = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim().length > 1);
    if (!own) return;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.opacity === '0') return;

    const fg = toRgb(cs.color);
    const bg = effectiveBg(el);
    const ratio = contrast(fg, bg);
    if (!ratio) return;

    const size = pxNum(cs.fontSize);
    const weight = parseInt(cs.fontWeight, 10) || 400;
    /* WCAG "large text": >=24px, or >=18.66px when bold */
    const isLarge = size >= 24 || (size >= 18.66 && weight >= 700);
    const aaFloor = isLarge ? 3 : 4.5;
    const aaaFloor = isLarge ? 4.5 : 7;

    const key = `${toHex(cs.color)} on ${toHex('rgb(' + bg.join(', ') + ')')}`;
    if (!pairs.has(key)) {
      pairs.set(key, {
        pair: key, ratio, fontSize: cs.fontSize, weight: cs.fontWeight,
        largeText: isLarge,
        AA:  ratio >= aaFloor  ? 'pass' : 'fail (needs ' + aaFloor + ')',
        AAA: ratio >= aaaFloor ? 'pass' : 'fail (needs ' + aaaFloor + ')',
        occurrences: 1,
        sample: el.textContent.trim().slice(0, 45)
      });
    } else {
      pairs.get(key).occurrences++;
    }
  });

  const all = [...pairs.values()].sort((a, b) => a.ratio - b.ratio);
  return {
    pairsTested: all.length,
    failingAA: all.filter(p => p.AA !== 'pass'),
    allPairs: all
  };
}


/* ------------------------------------------------------------
   SECTION 6 — font loading strategy
   ------------------------------------------------------------ */

async function fontAudit() {
  const loaded = [];
  try {
    await document.fonts.ready;
    document.fonts.forEach(f => loaded.push({
      family: f.family, weight: f.weight, style: f.style,
      display: f.display, status: f.status, unicodeRange: f.unicodeRange
    }));
  } catch (e) { /* unsupported */ }

  const swapSafe = loaded.filter(f => f.display === 'swap' || f.display === 'optional').length;
  return {
    faceCount: loaded.length,
    faces: loaded.slice(0, 40),
    fontDisplaySwapOrOptional: swapSafe,
    fdApiSupported: !!document.fonts
  };
}


/* ------------------------------------------------------------
   SECTION 7 — SEO / meta / structured data
   ------------------------------------------------------------ */

function seoLayer() {
  const metas = {};
  document.querySelectorAll('meta[name], meta[property]').forEach(m => {
    const k = m.getAttribute('name') || m.getAttribute('property');
    metas[k] = m.getAttribute('content');
  });

  const jsonld = [...document.querySelectorAll('script[type="application/ld+json"]')]
    .map(s => {
      try {
        const parsed = JSON.parse(s.textContent);
        const types = Array.isArray(parsed)
          ? parsed.map(p => p['@type'])
          : [parsed['@type']];
        return { types: types.flat().filter(Boolean), bytes: s.textContent.length };
      } catch (e) { return { types: ['(malformed JSON-LD)'], bytes: s.textContent.length }; }
    });

  const headings = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')]
    .map(h => ({ level: +h.tagName[1], text: h.textContent.trim().slice(0, 70) }));

  /* heading-order violations: a jump of more than one level */
  const skips = [];
  for (let i = 1; i < headings.length; i++) {
    if (headings[i].level - headings[i - 1].level > 1) {
      skips.push(`h${headings[i-1].level} -> h${headings[i].level}: "${headings[i].text}"`);
    }
  }

  const canonicals = [...document.querySelectorAll('link[rel="canonical"]')].map(l => l.href);

  return {
    title: document.title,
    titleLength: document.title.length,
    metaTags: metas,
    descriptionLength: (metas.description || '').length,
    canonicals,
    canonicalCount: canonicals.length,
    hreflang: [...document.querySelectorAll('link[rel="alternate"][hreflang]')]
                .map(l => ({ lang: l.hreflang, href: l.href })),
    structuredData: jsonld,
    h1Count: headings.filter(h => h.level === 1).length,
    headingOutline: headings,
    headingLevelSkips: skips,
    lang: document.documentElement.lang || '(not set)',
    htmlComments: (document.documentElement.outerHTML.match(/<!--(?!\[if|\$|\/\$|\[)[\s\S]{20,}?-->/g) || [])
                    .slice(0, 10).map(c => c.slice(0, 160))
  };
}


/* ------------------------------------------------------------
   SECTION 8 — accessibility spot-checks
   ------------------------------------------------------------ */

function a11yAudit() {
  const imgsNoAlt = [...document.images]
    .filter(i => !i.hasAttribute('alt'))
    .map(i => (i.currentSrc || i.src).slice(-70));

  const unlabeled = [...document.querySelectorAll('input,select,textarea')]
    .filter(el => {
      if (el.type === 'hidden') return false;
      if (el.getAttribute('aria-label') || el.getAttribute('aria-labelledby')) return false;
      if (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`)) return false;
      if (el.closest('label')) return false;
      return true;
    })
    .map(el => `${el.tagName.toLowerCase()}[type=${el.type || 'n/a'}] name=${el.name || '(none)'}`);

  const emptyLinks = [...document.querySelectorAll('a[href]')]
    .filter(a => !a.textContent.trim() && !a.getAttribute('aria-label') && !a.querySelector('img[alt]:not([alt=""])'))
    .length;

  const buttonsNoName = [...document.querySelectorAll('button')]
    .filter(b => !b.textContent.trim() && !b.getAttribute('aria-label')).length;

  /* is a visible focus ring suppressed anywhere? */
  let outlineNone = 0;
  document.querySelectorAll('a,button,input,select,textarea,[tabindex]').forEach(el => {
    const cs = getComputedStyle(el);
    if (cs.outlineStyle === 'none' && cs.boxShadow === 'none') outlineNone++;
  });

  return {
    imagesMissingAlt: imgsNoAlt.length,
    imagesMissingAltSamples: imgsNoAlt.slice(0, 10),
    unlabeledFormControls: unlabeled.length,
    unlabeledSamples: unlabeled.slice(0, 10),
    emptyLinks,
    buttonsWithoutAccessibleName: buttonsNoName,
    focusableWithNoVisibleFocusStyle: outlineNone,
    landmarks: {
      header: document.querySelectorAll('header, [role=banner]').length,
      nav:    document.querySelectorAll('nav, [role=navigation]').length,
      main:   document.querySelectorAll('main, [role=main]').length,
      footer: document.querySelectorAll('footer, [role=contentinfo]').length
    },
    skipLink: !!document.querySelector('a[href^="#"]:first-of-type'),
    prefersReducedMotionHonored:
      [...document.styleSheets].some(s => {
        try { return [...s.cssRules].some(r => /prefers-reduced-motion/.test(r.conditionText || '')); }
        catch (e) { return false; }
      })
  };
}


/* ------------------------------------------------------------
   SECTION 9 — performance snapshot
   ------------------------------------------------------------ */

function perfSnapshot() {
  const nav = performance.getEntriesByType('navigation')[0] || {};
  const res = performance.getEntriesByType('resource');

  const byType = new Map();
  let totalBytes = 0;
  res.forEach(r => {
    const size = r.transferSize || 0;
    totalBytes += size;
    const t = r.initiatorType || 'other';
    byType.set(t, (byType.get(t) || 0) + size);
  });

  const heaviest = res
    .filter(r => r.transferSize)
    .sort((a, b) => b.transferSize - a.transferSize)
    .slice(0, 12)
    .map(r => ({ kb: Math.round(r.transferSize / 1024), type: r.initiatorType, url: r.name.slice(-90) }));

  return {
    ttfbMs:      nav.responseStart ? Math.round(nav.responseStart) : null,
    domContentLoadedMs: nav.domContentLoadedEventEnd ? Math.round(nav.domContentLoadedEventEnd) : null,
    loadMs:      nav.loadEventEnd ? Math.round(nav.loadEventEnd) : null,
    transferKb:  Math.round(totalBytes / 1024),
    requestCount: res.length,
    bytesByType: [...byType.entries()]
      .map(([type, b]) => ({ type, kb: Math.round(b / 1024) }))
      .sort((a, b) => b.kb - a.kb),
    heaviestResources: heaviest,
    domNodes: document.querySelectorAll('*').length,
    protocol: nav.nextHopProtocol || null
  };
}


/* ------------------------------------------------------------
   SECTION 10 — assemble + print
   ------------------------------------------------------------ */

async function rip() {
  const result = {
    url: location.href,
    rippedAt: new Date().toISOString(),
    viewport: { width: innerWidth, height: innerHeight, dpr: devicePixelRatio },
    colorScheme: matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
    framework: fingerprint(),
    assets: assets(),
    css: walkCss(),
    computed: census(),
    contrast: contrastAudit(),
    fonts: await fontAudit(),
    seo: seoLayer(),
    a11y: a11yAudit(),
    performance: perfSnapshot()
  };

  const H = 'background:#111;color:#fff;padding:2px 8px;font-weight:600';
  const S = 'background:#333;color:#fff;padding:1px 6px';

  console.log('%c SITE RIPPER v2 — ' + location.hostname + ' ', H);

  console.log('%c Framework ', S);
  console.log('Detected:', result.framework.detected.join(', ') || '(none matched)');
  console.table(result.framework.cssFrameworkScores);
  console.table(result.framework.build);

  console.log('%c Design tokens ', S);
  const varCount = Object.keys(result.css.customProperties).length;
  console.log('Custom properties:', varCount);
  if (varCount) console.table(result.css.customProperties);
  if (result.css.hasDarkMode) {
    console.log('%c Dark-mode overrides ', S);
    console.table(result.css.darkModeOverrides);
  } else {
    console.log('No dark-mode token overrides found.');
  }

  console.log('%c Color census ', S);
  console.table(result.computed.backgroundColors);
  console.table(result.computed.textColors);

  console.log('%c Type ', S);
  console.table(result.computed.fontFamilies);
  console.table(result.computed.typeScale);
  console.table(result.fonts.faces.slice(0, 15));

  console.log('%c Spacing ', S);
  console.log('Inferred base unit:', result.computed.inferredBaseUnit);
  console.table(result.computed.spacingScale.slice(0, 20));

  console.log('%c Breakpoints ', S);
  console.table(result.css.breakpoints);

  console.log('%c Contrast failures (WCAG AA) ', S);
  if (result.contrast.failingAA.length) {
    console.table(result.contrast.failingAA);
  } else {
    console.log('None — every tested text pair clears AA.');
  }

  console.log('%c SEO ', S);
  console.log('Title (' + result.seo.titleLength + ' chars):', result.seo.title);
  console.log('H1 count:', result.seo.h1Count, '| canonicals:', result.seo.canonicalCount);
  if (result.seo.headingLevelSkips.length) {
    console.warn('Heading level skips:', result.seo.headingLevelSkips);
  }
  console.log('Structured data:', result.seo.structuredData);
  if (result.seo.htmlComments.length) {
    console.warn('Comments shipped to production:', result.seo.htmlComments);
  }

  console.log('%c Accessibility ', S);
  console.table(result.a11y);

  console.log('%c Performance ', S);
  console.table(result.performance.bytesByType);
  console.table(result.performance.heaviestResources);

  if (result.css.corsBlockedStylesheets) {
    console.warn(result.css.corsBlockedStylesheets + ' stylesheet(s) CORS-blocked — ' +
      'token layer may be partial, but the computed-style census is complete.');
  }

  console.log('%c Done. `copy(tokens)` to grab the JSON. ', H);
  return result;
}


/* ------------------------------------------------------------
   SECTION 11 — swatch painter
   ------------------------------------------------------------ */

function swatches(t) {
  const seen = new Set();
  const list = t.computed
    ? t.computed.backgroundColors.concat(t.computed.textColors, t.computed.borderColors)
    : t.backgroundColors.concat(t.textColors);

  list.forEach(({ value, count }) => {
    if (!value || !value.startsWith('#')) return;
    const hex = value.split(' ')[0];
    if (seen.has(hex)) return;
    seen.add(hex);
    const rgb = [1, 3, 5].map(i => parseInt(hex.substr(i, 2), 16));
    const onWhite = contrast(rgb, [255, 255, 255]);
    const onBlack = contrast(rgb, [0, 0, 0]);
    console.log(
      '%c          %c ' + hex + '  (' + count + ' uses)  vs white ' + onWhite + ':1  vs black ' + onBlack + ':1',
      'background:' + hex + ';padding:8px;border:1px solid #8888',
      'background:none'
    );
  });
}


/* ------------------------------------------------------------
   SECTION 12 — live breakpoint probe (desktop browsers only)
   ------------------------------------------------------------ */

async function probeBreakpoints(widths) {
  const targets = widths || [320, 375, 414, 640, 768, 1024, 1280, 1440, 1920];
  const original = { w: outerWidth, h: outerHeight };
  const out = [];

  for (const w of targets) {
    try { window.resizeTo(w, original.h); } catch (e) { /* blocked outside popups */ }
    await new Promise(r => setTimeout(r, 400));

    const nav = document.querySelector('nav, header nav, [role=navigation]');
    const main = document.querySelector('main') || document.body;
    const cs = getComputedStyle(main);

    out.push({
      requested: w,
      actualInnerWidth: innerWidth,
      bodyFontSize: getComputedStyle(document.body).fontSize,
      mainDisplay: cs.display,
      mainColumns: cs.gridTemplateColumns !== 'none'
        ? cs.gridTemplateColumns.split(' ').length : null,
      navVisible: nav ? getComputedStyle(nav).display !== 'none' : null,
      horizontalOverflow: document.documentElement.scrollWidth > innerWidth + 1,
      h1Size: document.querySelector('h1')
        ? getComputedStyle(document.querySelector('h1')).fontSize : null
    });
  }

  try { window.resizeTo(original.w, original.h); } catch (e) { /* noop */ }
  console.table(out);
  if (out.every(r => r.actualInnerWidth === out[0].actualInnerWidth)) {
    console.warn('resizeTo() was blocked by the browser. Use DevTools device toolbar ' +
                 '(Ctrl+Shift+M) and re-run rip() at each width instead.');
  }
  return out;
}


/* ------------------------------------------------------------
   SECTION 13 — export + autorun
   ------------------------------------------------------------ */

window.rip = rip;
window.swatches = swatches;
window.probeBreakpoints = probeBreakpoints;
window.contrastOf = contrast;

rip().then(t => {
  window.tokens = t;
  swatches(t);
  console.log('%c Globals ready: tokens, rip(), swatches(t), probeBreakpoints() ',
    'background:#0a5;color:#fff;padding:2px 8px');
});

})();
