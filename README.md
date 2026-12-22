# Colour system

A colour system that is built to fail safely. It starts from one OKLCH hue, maps every shade into the sRGB gamut without moving its lightness, and then binds each interface role (body text, secondary text, buttons, alerts, focus rings) with a solver that refuses any pairing below its WCAG contrast target.

**Live page:** https://stephenomitoki.github.io/colour-system/

## What the live page does

- **Hue slider:** rebuilds the whole 10-step ramp and two signal colours from any hue, 0 to 359, and restyles the page with the result.
- **Gamut mapping:** binary-searches chroma down until each colour is a real sRGB colour, so lightness, and with it contrast, is never changed by browser clipping.
- **Role solver:** each role has a ranked list of candidate colours and a required ratio (4.5:1 for text, 3:1 for focus rings). The first candidate that passes is bound, and any substitution is logged on the page.
- **Model and measurement:** ratios are calculated from the OKLCH to sRGB maths, then checked against the pixels the browser actually paints on a canvas. The difference is shown in the table.
- **360-hue sweep:** runs the solver at every hue, with and without the gamut guard, and charts the worst ratio against the AA floor.
- **Export:** copies the resolved tokens as CSS custom properties and a Tailwind v4 `@theme` block.

## Token tools

Two console scripts for measuring the design tokens of a live website. Paste either one into the browser's DevTools console.

- `tools/design-token-ripper.js` lists a page's CSS custom properties, breakpoints, keyframes and the colours, fonts, sizes, radii and shadows actually rendered on screen.
- `tools/site-ripper-v2.js` adds a framework and build fingerprint, an asset inventory, WCAG contrast on real text and background pairs, the spacing scale, dark-mode token overrides, an SEO and accessibility check, a performance snapshot and a breakpoint probe.

I used these to measure real sites before redesigning them, and the same OKLCH ramp approach sets the palettes of my other front-end projects.

## Built with

HTML, CSS (OKLCH, `color-mix`, scroll-driven animation) and plain JavaScript. No build step or dependencies.
