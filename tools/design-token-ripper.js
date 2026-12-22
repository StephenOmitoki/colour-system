/* ============================================================
   DESIGN TOKEN RIPPER
   Paste into DevTools Console on any page. Returns an object
   and prints tables. Works on rexulti.com (same-origin CSS).

   Usage:  const t = await ripTokens();   copy(t);
   ============================================================ */

async function ripTokens() {

  /* ---------- helpers ---------- */

  // rgb(15, 76, 129) -> #0f4c81 ; leaves rgba/none/etc readable
  function toHex(v) {
    if (!v) return null;
    const m = v.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/);
    if (!m) return v.trim();
    const a = m[4] === undefined ? 1 : parseFloat(m[4]);
    if (a === 0) return null;                       // fully transparent, ignore
    const hex = '#' + [m[1], m[2], m[3]]
      .map(n => (+n).toString(16).padStart(2, '0')).join('');
    return a < 1 ? `${hex} @${a}` : hex;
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

  /* ---------- 1. CSS custom properties (the real token layer) ---------- */

  const vars = {};
  const breakpoints = new Set();
  const keyframes = new Set();
  let blockedSheets = 0;

  function walkRules(rules) {
    for (const rule of rules) {
      // @media -> collect the condition text as a breakpoint
      if (rule.media) {
        breakpoints.add(rule.conditionText || rule.media.mediaText);
      }
      if (rule.name && rule.type === CSSRule.KEYFRAMES_RULE) {
        keyframes.add(rule.name);
      }
      // --custom-props live on the style declaration of normal rules
      if (rule.style) {
        for (const prop of rule.style) {
          if (prop.startsWith('--')) {
            vars[prop] = rule.style.getPropertyValue(prop).trim();
          }
        }
      }
      if (rule.cssRules) walkRules(rule.cssRules);   // recurse into @media/@supports
    }
  }

  for (const sheet of document.styleSheets) {
    try {
      walkRules(sheet.cssRules);
    } catch (e) {
      blockedSheets++;                               // cross-origin, CORS-blocked
    }
  }

  /* ---------- 2. Computed-style pass (what is ACTUALLY on screen) ---------- */

  const text = new Map();
  const backgrounds = new Map();
  const borders = new Map();
  const fonts = new Map();
  const sizes = new Map();
  const weights = new Map();
  const radii = new Map();
  const shadows = new Map();

  const nodes = document.querySelectorAll('body *');

  for (const el of nodes) {
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) continue;       // skip invisible nodes
    const cs = getComputedStyle(el);

    bump(text, toHex(cs.color));
    bump(backgrounds, toHex(cs.backgroundColor));
    if (parseFloat(cs.borderTopWidth) > 0) bump(borders, toHex(cs.borderTopColor));

    bump(fonts, cs.fontFamily.split(',')[0].replace(/["']/g, '').trim());
    bump(sizes, cs.fontSize);
    bump(weights, cs.fontWeight);

    if (cs.borderRadius !== '0px') bump(radii, cs.borderRadius);
    if (cs.boxShadow !== 'none') bump(shadows, cs.boxShadow);
  }

  /* ---------- 3. Assemble ---------- */

  const result = {
    url: location.href,
    customProperties: vars,
    breakpoints: [...breakpoints].sort(),
    animations: [...keyframes],
    textColors: ranked(text, 15),
    backgroundColors: ranked(backgrounds, 15),
    borderColors: ranked(borders, 10),
    fontFamilies: ranked(fonts, 10),
    typeScale: ranked(sizes, 15),
    fontWeights: ranked(weights, 8),
    borderRadii: ranked(radii, 10),
    boxShadows: ranked(shadows, 8),
    elementsScanned: nodes.length,
    corsBlockedStylesheets: blockedSheets
  };

  /* ---------- 4. Print ---------- */

  console.log('%c DESIGN TOKENS ', 'background:#111;color:#fff;padding:2px 6px');
  console.log('Custom properties found:', Object.keys(vars).length);
  if (Object.keys(vars).length) console.table(vars);

  console.log('%c Backgrounds ', 'background:#333;color:#fff');
  console.table(result.backgroundColors);
  console.log('%c Text colors ', 'background:#333;color:#fff');
  console.table(result.textColors);
  console.log('%c Type ', 'background:#333;color:#fff');
  console.table(result.fontFamilies);
  console.table(result.typeScale);
  console.log('%c Breakpoints ', 'background:#333;color:#fff');
  console.log(result.breakpoints);

  if (blockedSheets) {
    console.warn(blockedSheets + ' stylesheet(s) CORS-blocked — ' +
      'computed-style results are still complete.');
  }

  return result;
}

/* Swatch preview — paints every background color into the console */
function swatches(tokens) {
  tokens.backgroundColors.concat(tokens.textColors).forEach(({ value, count }) => {
    if (!value.startsWith('#')) return;
    console.log('%c        %c ' + value + '  (' + count + ' uses)',
      'background:' + value.split(' ')[0] + ';padding:6px', 'background:none');
  });
}

// Auto-run
ripTokens().then(t => { window.tokens = t; swatches(t); });
