/*
  border-beam 1.6.0, aspect « glow » des types md, sm et line, sans React.
  https://github.com/Jakubantalik/Libraries.dev (packages/border-beam),
  commit 9194b0e215390773abbc753da506b35a081ad501
  MIT, (c) 2026 Jakub Antalik : voir ui/vendor/border-beam.LICENSE.txt.

  Portage à la main de src/styles.ts et src/BorderBeam.tsx (pas de compilation
  esbuild : l'effet n'est que du CSS, généré ici sans React). Les palettes et
  réglages par thème sont recopiés tels quels depuis styles.ts ; les dégradés,
  masques et keyframes suivent generateSmallVariantCSS, generateBorderVariantCSS
  et generateLineVariantCSS. Différences avec l'original :
  - un calque <span> posé dans l'élément remplace l'enveloppe <div> et ses
    pseudo-éléments ; propriétés @property et keyframes partagées par toutes
    les instances, au lieu d'une feuille par instance ;
  - le rayon suit celui de l'élément, même nul (l'original prenait alors 16 px) ;
  - « réduire les animations » fige le faisceau en un arc fixe et discret ;
  - le thème suit <html data-theme>, comme le reste d'Atelier.
  Non repris : l'aspect « dither », mood, done/success (le plugin de succès
  est réservé à Libraries Pro, payant), les types pulse-inner et
  pulse-outside, les variantes forest, candy, ice et gold.

  Utilisation :
    const beam = BorderBeam.attach(element, { size: "md", colorVariant: "colorful", strength: 1, active: true });
    beam.update({ active: false });   // s'éteint en fondu
    beam.destroy();
  ou, autour d'un élément :
    <atelier-beam size="sm" variant="ocean" strength="0.8" active="false"><button>…</button></atelier-beam>

  L'élément porteur doit pouvoir contenir un enfant : pour un <textarea> ou un
  <input>, poser le faisceau sur leur conteneur. S'il est en position static,
  il passe en position relative (sa taille ne change pas).
*/
(() => {
  "use strict";

  /* --- Données recopiées de styles.ts ------------------------------------ */

  /* Réglages par type et par thème (sizeThemePresets). */
  const THEME_PRESETS = {
    sm: {
      dark: {
        strokeOpacity: 0.46,
        innerOpacity: 0.24,
        bloomOpacity: 0.38,
        innerShadow: 'rgba(255, 255, 255, 0.3)',
        saturation: 1.2,
      },
      light: {
        strokeOpacity: 0.12,
        innerOpacity: 0.3,
        bloomOpacity: 0.16,
        innerShadow: 'rgba(0, 0, 0, 0.14)',
        saturation: 1.8,
      },
    },
    md: {
      dark: {
        strokeOpacity: 0.26,
        innerOpacity: 0.42,
        bloomOpacity: 0.24,
        innerShadow: 'rgba(255, 255, 255, 0.27)',
        saturation: 1.2,
      },
      light: {
        strokeOpacity: 0.12,
        innerOpacity: 0.26,
        bloomOpacity: 0.34,
        innerShadow: 'rgba(0, 0, 0, 0.14)',
        saturation: 1.5,
      },
    },
    line: {
      dark: {
        strokeOpacity: 1.14,
        innerOpacity: 0.7,
        bloomOpacity: 0.8,
        innerShadow: 'rgba(255, 255, 255, 0.1)',
        saturation: 1.2,
      },
      light: {
        strokeOpacity: 0.16,
        innerOpacity: 0.32,
        bloomOpacity: 0.3,
        innerShadow: 'rgba(0, 0, 0, 0.14)',
        saturation: 1.95,
      },
    },
  };

  /* Palettes du type md (colorPalettes) ; spike et spikeLt servent au type line. */
  const COLOR_PALETTES = {
    colorful: {
      border: [
        { color: 'rgb(255, 50, 100)', pos: '33% -7.4%', size: '70px 40px' },
        { color: 'rgb(40, 140, 255)', pos: '12% -5%', size: '60px 35px' },
        { color: 'rgb(50, 200, 80)', pos: '2.1% 68.3%', size: '40px 70px' },
        { color: 'rgb(30, 185, 170)', pos: '2.1% 68.3%', size: '20px 35px' },
        { color: 'rgb(100, 70, 255)', pos: '74.4% 100%', size: '180px 32px' },
        { color: 'rgb(40, 140, 255)', pos: '55% 100%', size: '85px 26px' },
        { color: 'rgb(255, 120, 40)', pos: '93.9% 0%', size: '74px 32px' },
        { color: 'rgb(240, 50, 180)', pos: '100% 27.1%', size: '26px 42px' },
        { color: 'rgb(180, 40, 240)', pos: '100% 27.1%', size: '52px 48px' },
      ],
      spike: { primary: 'rgb(255, 60, 80)', secondary: 'rgba(40, 190, 180, 0.98)' },
      spikeLt: { primary: 'rgb(200, 30, 60)', secondary: 'rgb(20, 150, 140)' },
    },
    mono: {
      border: [
        { color: 'rgb(180, 180, 180)', pos: '33% -7.4%', size: '70px 40px' },
        { color: 'rgb(140, 140, 140)', pos: '12% -5%', size: '60px 35px' },
        { color: 'rgb(160, 160, 160)', pos: '2.1% 68.3%', size: '40px 70px' },
        { color: 'rgb(130, 130, 130)', pos: '2.1% 68.3%', size: '20px 35px' },
        { color: 'rgb(170, 170, 170)', pos: '74.4% 100%', size: '180px 32px' },
        { color: 'rgb(150, 150, 150)', pos: '55% 100%', size: '85px 26px' },
        { color: 'rgb(190, 190, 190)', pos: '93.9% 0%', size: '74px 32px' },
        { color: 'rgb(145, 145, 145)', pos: '100% 27.1%', size: '26px 42px' },
        { color: 'rgb(165, 165, 165)', pos: '100% 27.1%', size: '52px 48px' },
      ],
      spike: { primary: 'rgb(200, 200, 200)', secondary: 'rgb(170, 170, 170)' },
      spikeLt: { primary: 'rgb(80, 80, 80)', secondary: 'rgb(120, 120, 120)' },
    },
    ocean: {
      border: [
        { color: 'rgb(100, 80, 220)', pos: '33% -7.4%', size: '70px 40px' },
        { color: 'rgb(60, 120, 255)', pos: '12% -5%', size: '60px 35px' },
        { color: 'rgb(80, 100, 200)', pos: '2.1% 68.3%', size: '40px 70px' },
        { color: 'rgb(50, 140, 220)', pos: '2.1% 68.3%', size: '20px 35px' },
        { color: 'rgb(120, 80, 255)', pos: '74.4% 100%', size: '180px 32px' },
        { color: 'rgb(70, 130, 255)', pos: '55% 100%', size: '85px 26px' },
        { color: 'rgb(140, 100, 240)', pos: '93.9% 0%', size: '74px 32px' },
        { color: 'rgb(90, 110, 230)', pos: '100% 27.1%', size: '26px 42px' },
        { color: 'rgb(130, 70, 255)', pos: '100% 27.1%', size: '52px 48px' },
      ],
      spike: { primary: 'rgb(100, 120, 255)', secondary: 'rgba(130, 100, 220, 0.98)' },
      spikeLt: { primary: 'rgb(60, 60, 180)', secondary: 'rgb(80, 100, 200)' },
    },
    sunset: {
      border: [
        { color: 'rgb(255, 80, 50)', pos: '33% -7.4%', size: '70px 40px' },
        { color: 'rgb(255, 160, 40)', pos: '12% -5%', size: '60px 35px' },
        { color: 'rgb(255, 120, 60)', pos: '2.1% 68.3%', size: '40px 70px' },
        { color: 'rgb(255, 200, 50)', pos: '2.1% 68.3%', size: '20px 35px' },
        { color: 'rgb(255, 100, 80)', pos: '74.4% 100%', size: '180px 32px' },
        { color: 'rgb(255, 180, 60)', pos: '55% 100%', size: '85px 26px' },
        { color: 'rgb(255, 60, 60)', pos: '93.9% 0%', size: '74px 32px' },
        { color: 'rgb(255, 140, 50)', pos: '100% 27.1%', size: '26px 42px' },
        { color: 'rgb(255, 90, 70)', pos: '100% 27.1%', size: '52px 48px' },
      ],
      spike: { primary: 'rgb(255, 140, 80)', secondary: 'rgba(255, 100, 60, 0.98)' },
      spikeLt: { primary: 'rgb(200, 80, 40)', secondary: 'rgb(220, 120, 30)' },
    },
  };

  /* Palettes du type sm (smallColorPalettes). */
  const SMALL_COLOR_PALETTES = {
    colorful: {
      border: [
        { color: 'rgb(50, 200, 80)', pos: '2% 68%', size: '9px 18px' },
        { color: 'rgb(30, 185, 170)', pos: '2% 68%', size: '4px 8px' },
        { color: 'rgb(255, 120, 40)', pos: '72% -3%', size: '59px 9px' },
        { color: 'rgb(100, 70, 255)', pos: '74% 100%', size: '42px 7px' },
        { color: 'rgb(240, 50, 180)', pos: '100% 27%', size: '10px 17px' },
        { color: 'rgb(180, 40, 240)', pos: '100% 27%', size: '10px 18px' },
        { color: 'rgb(40, 140, 255)', pos: '100% 27%', size: '5px 10px' },
        { color: 'rgb(255, 50, 100)', pos: '100% 27%', size: '11px 12px' },
      ],
      inner: [
        { color: 'rgba(50, 200, 80, 0.5)', pos: '2% 68%', size: '9px 18px' },
        { color: 'rgba(30, 185, 170, 0.45)', pos: '2% 68%', size: '4px 8px' },
        { color: 'rgba(255, 120, 40, 0.35)', pos: '72% -3%', size: '59px 9px' },
        { color: 'rgba(100, 70, 255, 0.35)', pos: '74% 100%', size: '42px 7px' },
        { color: 'rgba(240, 50, 180, 0.3)', pos: '100% 27%', size: '10px 17px' },
        { color: 'rgba(180, 40, 240, 0.4)', pos: '100% 27%', size: '10px 18px' },
        { color: 'rgba(40, 140, 255, 0.3)', pos: '100% 27%', size: '5px 10px' },
        { color: 'rgba(255, 50, 100, 0.3)', pos: '100% 27%', size: '11px 12px' },
      ],
    },
    mono: {
      border: [
        { color: 'rgb(160, 160, 160)', pos: '2% 68%', size: '9px 18px' },
        { color: 'rgb(140, 140, 140)', pos: '2% 68%', size: '4px 8px' },
        { color: 'rgb(180, 180, 180)', pos: '72% -3%', size: '59px 9px' },
        { color: 'rgb(150, 150, 150)', pos: '74% 100%', size: '42px 7px' },
        { color: 'rgb(170, 170, 170)', pos: '100% 27%', size: '10px 17px' },
        { color: 'rgb(155, 155, 155)', pos: '100% 27%', size: '10px 18px' },
        { color: 'rgb(145, 145, 145)', pos: '100% 27%', size: '5px 10px' },
        { color: 'rgb(165, 165, 165)', pos: '100% 27%', size: '11px 12px' },
      ],
      inner: [
        { color: 'rgba(160, 160, 160, 0.25)', pos: '2% 68%', size: '9px 18px' },
        { color: 'rgba(140, 140, 140, 0.22)', pos: '2% 68%', size: '4px 8px' },
        { color: 'rgba(180, 180, 180, 0.17)', pos: '72% -3%', size: '59px 9px' },
        { color: 'rgba(150, 150, 150, 0.17)', pos: '74% 100%', size: '42px 7px' },
        { color: 'rgba(170, 170, 170, 0.15)', pos: '100% 27%', size: '10px 17px' },
        { color: 'rgba(155, 155, 155, 0.20)', pos: '100% 27%', size: '10px 18px' },
        { color: 'rgba(145, 145, 145, 0.15)', pos: '100% 27%', size: '5px 10px' },
        { color: 'rgba(165, 165, 165, 0.15)', pos: '100% 27%', size: '11px 12px' },
      ],
    },
    ocean: {
      border: [
        { color: 'rgb(60, 140, 200)', pos: '2% 68%', size: '9px 18px' },
        { color: 'rgb(50, 120, 180)', pos: '2% 68%', size: '4px 8px' },
        { color: 'rgb(100, 80, 220)', pos: '72% -3%', size: '59px 9px' },
        { color: 'rgb(80, 100, 255)', pos: '74% 100%', size: '42px 7px' },
        { color: 'rgb(120, 70, 240)', pos: '100% 27%', size: '10px 17px' },
        { color: 'rgb(90, 80, 220)', pos: '100% 27%', size: '10px 18px' },
        { color: 'rgb(70, 110, 255)', pos: '100% 27%', size: '5px 10px' },
        { color: 'rgb(110, 90, 230)', pos: '100% 27%', size: '11px 12px' },
      ],
      inner: [
        { color: 'rgba(60, 140, 200, 0.5)', pos: '2% 68%', size: '9px 18px' },
        { color: 'rgba(50, 120, 180, 0.45)', pos: '2% 68%', size: '4px 8px' },
        { color: 'rgba(100, 80, 220, 0.35)', pos: '72% -3%', size: '59px 9px' },
        { color: 'rgba(80, 100, 255, 0.35)', pos: '74% 100%', size: '42px 7px' },
        { color: 'rgba(120, 70, 240, 0.3)', pos: '100% 27%', size: '10px 17px' },
        { color: 'rgba(90, 80, 220, 0.4)', pos: '100% 27%', size: '10px 18px' },
        { color: 'rgba(70, 110, 255, 0.3)', pos: '100% 27%', size: '5px 10px' },
        { color: 'rgba(110, 90, 230, 0.3)', pos: '100% 27%', size: '11px 12px' },
      ],
    },
    sunset: {
      border: [
        { color: 'rgb(255, 180, 50)', pos: '2% 68%', size: '9px 18px' },
        { color: 'rgb(255, 150, 40)', pos: '2% 68%', size: '4px 8px' },
        { color: 'rgb(255, 80, 60)', pos: '72% -3%', size: '59px 9px' },
        { color: 'rgb(255, 100, 80)', pos: '74% 100%', size: '42px 7px' },
        { color: 'rgb(255, 60, 80)', pos: '100% 27%', size: '10px 17px' },
        { color: 'rgb(255, 120, 60)', pos: '100% 27%', size: '10px 18px' },
        { color: 'rgb(255, 200, 50)', pos: '100% 27%', size: '5px 10px' },
        { color: 'rgb(255, 90, 70)', pos: '100% 27%', size: '11px 12px' },
      ],
      inner: [
        { color: 'rgba(255, 180, 50, 0.5)', pos: '2% 68%', size: '9px 18px' },
        { color: 'rgba(255, 150, 40, 0.45)', pos: '2% 68%', size: '4px 8px' },
        { color: 'rgba(255, 80, 60, 0.35)', pos: '72% -3%', size: '59px 9px' },
        { color: 'rgba(255, 100, 80, 0.35)', pos: '74% 100%', size: '42px 7px' },
        { color: 'rgba(255, 60, 80, 0.3)', pos: '100% 27%', size: '10px 17px' },
        { color: 'rgba(255, 120, 60, 0.4)', pos: '100% 27%', size: '10px 18px' },
        { color: 'rgba(255, 200, 50, 0.3)', pos: '100% 27%', size: '5px 10px' },
        { color: 'rgba(255, 90, 70, 0.3)', pos: '100% 27%', size: '11px 12px' },
      ],
    },
  };

  /* Palettes du type line (lineColorPalettes, lineInnerGradientData, lineBloomColors). */
  const LINE_COLOR_PALETTES = {
    colorful: {
      dark: [
        { color: 'rgb(255, 50, 100)', sizeW: 36, sizeH: 36, offsetX: 0, offsetY: 2 },
        { color: 'rgb(40, 180, 220)', sizeW: 30, sizeH: 32, offsetX: 39, offsetY: 0 },
        { color: 'rgb(50, 200, 80)', sizeW: 33, sizeH: 28, offsetX: -36, offsetY: 2 },
        { color: 'rgb(180, 40, 240)', sizeW: 29, sizeH: 34, offsetX: -54, offsetY: 0 },
        { color: 'rgb(255, 160, 30)', sizeW: 27, sizeH: 30, offsetX: 51, offsetY: -1 },
        { color: 'rgb(100, 70, 255)', sizeW: 36, sizeH: 24, offsetX: 21, offsetY: 1 },
        { color: 'rgb(40, 140, 255)', sizeW: 30, sizeH: 22, offsetX: -21, offsetY: 0 },
        { color: 'rgb(240, 50, 180)', sizeW: 25, sizeH: 28, offsetX: 66, offsetY: 1 },
        { color: 'rgb(30, 185, 170)', sizeW: 23, sizeH: 30, offsetX: -66, offsetY: -1 },
      ],
      light: [
        { color: 'rgb(255, 50, 100)', sizeW: 45, sizeH: 36, offsetX: 0, offsetY: 2 },
        { color: 'rgb(40, 140, 255)', sizeW: 35, sizeH: 32, offsetX: 65, offsetY: 0 },
        { color: 'rgb(50, 200, 80)', sizeW: 40, sizeH: 28, offsetX: -60, offsetY: 2 },
        { color: 'rgb(180, 40, 240)', sizeW: 35, sizeH: 34, offsetX: -90, offsetY: 0 },
        { color: 'rgb(30, 185, 170)', sizeW: 38, sizeH: 30, offsetX: 85, offsetY: -1 },
        { color: 'rgb(100, 70, 255)', sizeW: 50, sizeH: 24, offsetX: 35, offsetY: 1 },
        { color: 'rgb(40, 140, 255)', sizeW: 40, sizeH: 22, offsetX: -35, offsetY: 0 },
        { color: 'rgb(255, 120, 40)', sizeW: 35, sizeH: 28, offsetX: 110, offsetY: 1 },
        { color: 'rgb(240, 50, 180)', sizeW: 30, sizeH: 30, offsetX: -110, offsetY: -1 },
      ],
    },
    mono: {
      dark: [
        { color: 'rgb(200, 200, 200)', sizeW: 36, sizeH: 36, offsetX: 0, offsetY: 2 },
        { color: 'rgb(170, 170, 170)', sizeW: 30, sizeH: 32, offsetX: 39, offsetY: 0 },
        { color: 'rgb(155, 155, 155)', sizeW: 33, sizeH: 28, offsetX: -36, offsetY: 2 },
        { color: 'rgb(185, 185, 185)', sizeW: 29, sizeH: 34, offsetX: -54, offsetY: 0 },
        { color: 'rgb(165, 165, 165)', sizeW: 27, sizeH: 30, offsetX: 51, offsetY: -1 },
        { color: 'rgb(180, 180, 180)', sizeW: 36, sizeH: 24, offsetX: 21, offsetY: 1 },
        { color: 'rgb(160, 160, 160)', sizeW: 30, sizeH: 22, offsetX: -21, offsetY: 0 },
        { color: 'rgb(175, 175, 175)', sizeW: 25, sizeH: 28, offsetX: 66, offsetY: 1 },
        { color: 'rgb(190, 190, 190)', sizeW: 23, sizeH: 30, offsetX: -66, offsetY: -1 },
      ],
      light: [
        { color: 'rgb(100, 100, 100)', sizeW: 45, sizeH: 36, offsetX: 0, offsetY: 2 },
        { color: 'rgb(80, 80, 80)', sizeW: 35, sizeH: 32, offsetX: 65, offsetY: 0 },
        { color: 'rgb(90, 90, 90)', sizeW: 40, sizeH: 28, offsetX: -60, offsetY: 2 },
        { color: 'rgb(70, 70, 70)', sizeW: 35, sizeH: 34, offsetX: -90, offsetY: 0 },
        { color: 'rgb(85, 85, 85)', sizeW: 38, sizeH: 30, offsetX: 85, offsetY: -1 },
        { color: 'rgb(95, 95, 95)', sizeW: 50, sizeH: 24, offsetX: 35, offsetY: 1 },
        { color: 'rgb(75, 75, 75)', sizeW: 40, sizeH: 22, offsetX: -35, offsetY: 0 },
        { color: 'rgb(105, 105, 105)', sizeW: 35, sizeH: 28, offsetX: 110, offsetY: 1 },
        { color: 'rgb(65, 65, 65)', sizeW: 30, sizeH: 30, offsetX: -110, offsetY: -1 },
      ],
    },
    ocean: {
      dark: [
        { color: 'rgb(100, 80, 220)', sizeW: 36, sizeH: 36, offsetX: 0, offsetY: 2 },
        { color: 'rgb(60, 120, 255)', sizeW: 30, sizeH: 32, offsetX: 39, offsetY: 0 },
        { color: 'rgb(80, 100, 200)', sizeW: 33, sizeH: 28, offsetX: -36, offsetY: 2 },
        { color: 'rgb(130, 70, 255)', sizeW: 29, sizeH: 34, offsetX: -54, offsetY: 0 },
        { color: 'rgb(70, 130, 255)', sizeW: 27, sizeH: 30, offsetX: 51, offsetY: -1 },
        { color: 'rgb(120, 80, 255)', sizeW: 36, sizeH: 24, offsetX: 21, offsetY: 1 },
        { color: 'rgb(90, 110, 230)', sizeW: 30, sizeH: 22, offsetX: -21, offsetY: 0 },
        { color: 'rgb(110, 90, 240)', sizeW: 25, sizeH: 28, offsetX: 66, offsetY: 1 },
        { color: 'rgb(140, 100, 255)', sizeW: 23, sizeH: 30, offsetX: -66, offsetY: -1 },
      ],
      light: [
        { color: 'rgb(80, 60, 200)', sizeW: 45, sizeH: 36, offsetX: 0, offsetY: 2 },
        { color: 'rgb(50, 100, 220)', sizeW: 35, sizeH: 32, offsetX: 65, offsetY: 0 },
        { color: 'rgb(70, 90, 190)', sizeW: 40, sizeH: 28, offsetX: -60, offsetY: 2 },
        { color: 'rgb(110, 60, 220)', sizeW: 35, sizeH: 34, offsetX: -90, offsetY: 0 },
        { color: 'rgb(60, 110, 230)', sizeW: 38, sizeH: 30, offsetX: 85, offsetY: -1 },
        { color: 'rgb(100, 70, 240)', sizeW: 50, sizeH: 24, offsetX: 35, offsetY: 1 },
        { color: 'rgb(80, 100, 210)', sizeW: 40, sizeH: 22, offsetX: -35, offsetY: 0 },
        { color: 'rgb(90, 80, 225)', sizeW: 35, sizeH: 28, offsetX: 110, offsetY: 1 },
        { color: 'rgb(120, 90, 245)', sizeW: 30, sizeH: 30, offsetX: -110, offsetY: -1 },
      ],
    },
    sunset: {
      dark: [
        { color: 'rgb(255, 100, 60)', sizeW: 36, sizeH: 36, offsetX: 0, offsetY: 2 },
        { color: 'rgb(255, 180, 50)', sizeW: 30, sizeH: 32, offsetX: 39, offsetY: 0 },
        { color: 'rgb(255, 140, 70)', sizeW: 33, sizeH: 28, offsetX: -36, offsetY: 2 },
        { color: 'rgb(255, 80, 80)', sizeW: 29, sizeH: 34, offsetX: -54, offsetY: 0 },
        { color: 'rgb(255, 200, 60)', sizeW: 27, sizeH: 30, offsetX: 51, offsetY: -1 },
        { color: 'rgb(255, 120, 50)', sizeW: 36, sizeH: 24, offsetX: 21, offsetY: 1 },
        { color: 'rgb(255, 160, 80)', sizeW: 30, sizeH: 22, offsetX: -21, offsetY: 0 },
        { color: 'rgb(255, 90, 60)', sizeW: 25, sizeH: 28, offsetX: 66, offsetY: 1 },
        { color: 'rgb(255, 70, 70)', sizeW: 23, sizeH: 30, offsetX: -66, offsetY: -1 },
      ],
      light: [
        { color: 'rgb(220, 80, 40)', sizeW: 45, sizeH: 36, offsetX: 0, offsetY: 2 },
        { color: 'rgb(230, 150, 30)', sizeW: 35, sizeH: 32, offsetX: 65, offsetY: 0 },
        { color: 'rgb(210, 110, 50)', sizeW: 40, sizeH: 28, offsetX: -60, offsetY: 2 },
        { color: 'rgb(200, 60, 60)', sizeW: 35, sizeH: 34, offsetX: -90, offsetY: 0 },
        { color: 'rgb(220, 170, 40)', sizeW: 38, sizeH: 30, offsetX: 85, offsetY: -1 },
        { color: 'rgb(210, 100, 30)', sizeW: 50, sizeH: 24, offsetX: 35, offsetY: 1 },
        { color: 'rgb(230, 130, 60)', sizeW: 40, sizeH: 22, offsetX: -35, offsetY: 0 },
        { color: 'rgb(190, 70, 50)', sizeW: 35, sizeH: 28, offsetX: 110, offsetY: 1 },
        { color: 'rgb(180, 50, 50)', sizeW: 30, sizeH: 30, offsetX: -110, offsetY: -1 },
      ],
    },
  };

  const LINE_INNER_GRADIENT_DATA = {
    colorful: [
      { color: 'rgba(255, 50, 100, 0.48)', sizeW: 33, sizeH: 30, offsetX: 0, offsetY: 0 },
      { color: 'rgba(40, 180, 220, 0.42)', sizeW: 24, sizeH: 26, offsetX: 39, offsetY: -3 },
      { color: 'rgba(50, 200, 80, 0.48)', sizeW: 27, sizeH: 24, offsetX: -36, offsetY: 0 },
      { color: 'rgba(180, 40, 240, 0.42)', sizeW: 23, sizeH: 28, offsetX: -54, offsetY: -2 },
      { color: 'rgba(255, 160, 30, 0.50)', sizeW: 24, sizeH: 24, offsetX: 51, offsetY: -1 },
      { color: 'rgba(100, 70, 255, 0.45)', sizeW: 30, sizeH: 20, offsetX: 21, offsetY: 0 },
      { color: 'rgba(40, 140, 255, 0.40)', sizeW: 25, sizeH: 18, offsetX: -21, offsetY: -2 },
      { color: 'rgba(240, 50, 180, 0.45)', sizeW: 21, sizeH: 24, offsetX: 66, offsetY: 0 },
      { color: 'rgba(30, 185, 170, 0.52)', sizeW: 18, sizeH: 26, offsetX: -66, offsetY: -1 },
    ],
    mono: [
      { color: 'rgba(200, 200, 200, 0.48)', sizeW: 33, sizeH: 30, offsetX: 0, offsetY: 0 },
      { color: 'rgba(170, 170, 170, 0.42)', sizeW: 24, sizeH: 26, offsetX: 39, offsetY: -3 },
      { color: 'rgba(155, 155, 155, 0.48)', sizeW: 27, sizeH: 24, offsetX: -36, offsetY: 0 },
      { color: 'rgba(185, 185, 185, 0.42)', sizeW: 23, sizeH: 28, offsetX: -54, offsetY: -2 },
      { color: 'rgba(165, 165, 165, 0.50)', sizeW: 24, sizeH: 24, offsetX: 51, offsetY: -1 },
      { color: 'rgba(180, 180, 180, 0.45)', sizeW: 30, sizeH: 20, offsetX: 21, offsetY: 0 },
      { color: 'rgba(160, 160, 160, 0.40)', sizeW: 25, sizeH: 18, offsetX: -21, offsetY: -2 },
      { color: 'rgba(175, 175, 175, 0.45)', sizeW: 21, sizeH: 24, offsetX: 66, offsetY: 0 },
      { color: 'rgba(190, 190, 190, 0.52)', sizeW: 18, sizeH: 26, offsetX: -66, offsetY: -1 },
    ],
    ocean: [
      { color: 'rgba(100, 80, 220, 0.48)', sizeW: 33, sizeH: 30, offsetX: 0, offsetY: 0 },
      { color: 'rgba(60, 120, 255, 0.42)', sizeW: 24, sizeH: 26, offsetX: 39, offsetY: -3 },
      { color: 'rgba(80, 100, 200, 0.48)', sizeW: 27, sizeH: 24, offsetX: -36, offsetY: 0 },
      { color: 'rgba(130, 70, 255, 0.42)', sizeW: 23, sizeH: 28, offsetX: -54, offsetY: -2 },
      { color: 'rgba(70, 130, 255, 0.50)', sizeW: 24, sizeH: 24, offsetX: 51, offsetY: -1 },
      { color: 'rgba(120, 80, 255, 0.45)', sizeW: 30, sizeH: 20, offsetX: 21, offsetY: 0 },
      { color: 'rgba(90, 110, 230, 0.40)', sizeW: 25, sizeH: 18, offsetX: -21, offsetY: -2 },
      { color: 'rgba(110, 90, 240, 0.45)', sizeW: 21, sizeH: 24, offsetX: 66, offsetY: 0 },
      { color: 'rgba(140, 100, 255, 0.52)', sizeW: 18, sizeH: 26, offsetX: -66, offsetY: -1 },
    ],
    sunset: [
      { color: 'rgba(255, 100, 60, 0.48)', sizeW: 33, sizeH: 30, offsetX: 0, offsetY: 0 },
      { color: 'rgba(255, 180, 50, 0.42)', sizeW: 24, sizeH: 26, offsetX: 39, offsetY: -3 },
      { color: 'rgba(255, 140, 70, 0.48)', sizeW: 27, sizeH: 24, offsetX: -36, offsetY: 0 },
      { color: 'rgba(255, 80, 80, 0.42)', sizeW: 23, sizeH: 28, offsetX: -54, offsetY: -2 },
      { color: 'rgba(255, 200, 60, 0.50)', sizeW: 24, sizeH: 24, offsetX: 51, offsetY: -1 },
      { color: 'rgba(255, 120, 50, 0.45)', sizeW: 30, sizeH: 20, offsetX: 21, offsetY: 0 },
      { color: 'rgba(255, 160, 80, 0.40)', sizeW: 25, sizeH: 18, offsetX: -21, offsetY: -2 },
      { color: 'rgba(255, 90, 60, 0.45)', sizeW: 21, sizeH: 24, offsetX: 66, offsetY: 0 },
      { color: 'rgba(255, 70, 70, 0.52)', sizeW: 18, sizeH: 26, offsetX: -66, offsetY: -1 },
    ],
  };

  const LINE_BLOOM_COLORS = {
    colorful: {
      dark: {
        spikes: [
          { color1: 'rgb(100, 70, 255)', color2: 'rgba(100, 70, 255, 1)' },
          { color1: 'rgba(255, 170, 40, 0.59)', color2: 'rgba(255, 170, 40, 0.29)' },
          { color1: 'rgb(50, 200, 100)', color2: 'rgba(50, 200, 100, 1)' },
          { color1: 'rgba(200, 50, 240, 0.91)', color2: 'rgba(200, 50, 240, 0.45)' },
          { color1: 'rgb(40, 140, 255)', color2: 'rgba(40, 140, 255, 1)' },
        ],
      },
      light: {
        spikes: [
          { color1: 'rgb(80, 50, 200)', color2: 'rgba(80, 50, 200, 0.8)' },
          { color1: 'rgba(210, 130, 0, 0.7)', color2: 'rgba(210, 130, 0, 0.46)' },
          { color1: 'rgb(30, 160, 70)', color2: 'rgba(30, 160, 70, 0.82)' },
          { color1: 'rgb(160, 30, 190)', color2: 'rgba(160, 30, 190, 0.7)' },
          { color1: 'rgb(30, 100, 200)', color2: 'rgba(30, 100, 200, 0.78)' },
        ],
      },
    },
    mono: {
      dark: {
        spikes: [
          { color1: 'rgb(200, 200, 200)', color2: 'rgba(200, 200, 200, 1)' },
          { color1: 'rgba(180, 180, 180, 0.59)', color2: 'rgba(180, 180, 180, 0.29)' },
          { color1: 'rgb(190, 190, 190)', color2: 'rgba(190, 190, 190, 1)' },
          { color1: 'rgba(170, 170, 170, 0.91)', color2: 'rgba(170, 170, 170, 0.45)' },
          { color1: 'rgb(185, 185, 185)', color2: 'rgba(185, 185, 185, 1)' },
        ],
      },
      light: {
        spikes: [
          { color1: 'rgb(80, 80, 80)', color2: 'rgba(80, 80, 80, 0.8)' },
          { color1: 'rgba(100, 100, 100, 0.7)', color2: 'rgba(100, 100, 100, 0.46)' },
          { color1: 'rgb(70, 70, 70)', color2: 'rgba(70, 70, 70, 0.82)' },
          { color1: 'rgb(90, 90, 90)', color2: 'rgba(90, 90, 90, 0.7)' },
          { color1: 'rgb(85, 85, 85)', color2: 'rgba(85, 85, 85, 0.78)' },
        ],
      },
    },
    ocean: {
      dark: {
        spikes: [
          { color1: 'rgb(100, 80, 255)', color2: 'rgb(100, 80, 255)' },
          { color1: 'rgba(80, 130, 220, 0.59)', color2: 'rgba(80, 130, 220, 0.29)' },
          { color1: 'rgb(60, 100, 255)', color2: 'rgb(60, 100, 255)' },
          { color1: 'rgba(90, 120, 200, 0.91)', color2: 'rgba(90, 120, 200, 0.45)' },
          { color1: 'rgb(120, 90, 255)', color2: 'rgb(120, 90, 255)' },
        ],
      },
      light: {
        spikes: [
          { color1: 'rgb(50, 40, 180)', color2: 'rgba(50, 40, 180, 0.8)' },
          { color1: 'rgba(40, 80, 200, 0.7)', color2: 'rgba(40, 80, 200, 0.46)' },
          { color1: 'rgb(30, 50, 190)', color2: 'rgba(30, 50, 190, 0.82)' },
          { color1: 'rgb(60, 90, 180)', color2: 'rgba(60, 90, 180, 0.7)' },
          { color1: 'rgb(70, 60, 200)', color2: 'rgba(70, 60, 200, 0.78)' },
        ],
      },
    },
    sunset: {
      dark: {
        spikes: [
          { color1: 'rgb(255, 100, 80)', color2: 'rgb(255, 100, 80)' },
          { color1: 'rgba(255, 150, 80, 0.59)', color2: 'rgba(255, 150, 80, 0.29)' },
          { color1: 'rgb(255, 80, 60)', color2: 'rgb(255, 80, 60)' },
          { color1: 'rgba(255, 120, 50, 0.91)', color2: 'rgba(255, 120, 50, 0.45)' },
          { color1: 'rgb(255, 140, 70)', color2: 'rgb(255, 140, 70)' },
        ],
      },
      light: {
        spikes: [
          { color1: 'rgb(200, 60, 30)', color2: 'rgba(200, 60, 30, 0.8)' },
          { color1: 'rgba(220, 100, 20, 0.7)', color2: 'rgba(220, 100, 20, 0.46)' },
          { color1: 'rgb(180, 40, 20)', color2: 'rgba(180, 40, 20, 0.82)' },
          { color1: 'rgb(210, 80, 10)', color2: 'rgba(210, 80, 10, 0.7)' },
          { color1: 'rgb(190, 70, 30)', color2: 'rgba(190, 70, 30, 0.78)' },
        ],
      },
    },
  };

  /* --- Réglages ----------------------------------------------------------- */

  const SIZES = ["md", "sm", "line"];
  const COLOR_VARIANTS = ["colorful", "mono", "ocean", "sunset"];
  /* Durées d'un tour, en secondes, comme dans BorderBeam.tsx. */
  const DEFAULT_DURATION = { md: 1.96, sm: 1.96, line: 3.1 };
  const BRIGHTNESS = 1.3;
  const HUE_RANGE = 30;
  const LINE_HUE_RANGE = 13;
  /* Le flou du halo (scaleBlur(8, 1) dans l'original). */
  const BLOOM_BLUR = 8;
  /* Le faisceau repart un peu avant d'entrer à l'écran (comme l'original). */
  const VISIBILITY_MARGIN = "256px";
  /* Éléments qui ne peuvent pas recevoir le calque. */
  const CHILDLESS_TAGS = new Set([
    "INPUT", "TEXTAREA", "SELECT", "IMG", "VIDEO", "AUDIO", "CANVAS", "IFRAME",
    "EMBED", "OBJECT", "BR", "HR", "METER", "PROGRESS", "SVG",
  ]);
  const INSTANCE_KEY = Symbol("borderBeam");

  /* --- Petits outils de couleur (withAlpha, attenuateSpike) ---------------- */

  function withAlpha(color, alpha) {
    const rgba = color.match(/^rgba\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*[\d.]+\s*\)$/);
    if (rgba) return `rgba(${rgba[1]}, ${rgba[2]}, ${rgba[3]}, ${alpha})`;
    const rgb = color.match(/^rgb\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*\)$/);
    if (rgb) return `rgba(${rgb[1]}, ${rgb[2]}, ${rgb[3]}, ${alpha})`;
    return color;
  }

  function attenuateSpike(color, factor) {
    const rgba = color.match(/^rgba\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*\)$/);
    if (rgba) return `rgba(${rgba[1]}, ${rgba[2]}, ${rgba[3]}, ${(parseFloat(rgba[4]) * factor).toFixed(2)})`;
    const rgb = color.match(/^rgb\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*\)$/);
    if (rgb) return `rgba(${rgb[1]}, ${rgb[2]}, ${rgb[3]}, ${factor.toFixed(2)})`;
    return color;
  }

  /* --- Dégradés ------------------------------------------------------------ */

  function ellipses(list) {
    return list.map((c) => `radial-gradient(ellipse ${c.size} at ${c.pos}, ${c.color}, transparent)`).join(",\n    ");
  }

  /* Halo intérieur du type md : couleurs de la bordure, plus transparentes et 10 % plus petites. */
  function mdInnerGradients(variant) {
    const opacity = variant === "mono" ? 0.225 : 0.45;
    return COLOR_PALETTES[variant].border.map((c) => {
      const color = c.color.replace("rgb(", "rgba(").replace(")", `, ${opacity})`);
      const size = c.size.split(" ").map((s) => `${Math.round(parseInt(s, 10) * 0.9)}px`).join(" ");
      return `radial-gradient(ellipse ${size} at ${c.pos}, ${color}, transparent)`;
    }).join(",\n    ");
  }

  function offset(value, keepSign = true) {
    if (value === 0) return "";
    if (keepSign && value > 0) return ` + ${value}px`;
    return ` - ${Math.abs(value)}px`;
  }

  function lineColorGradients(variant, isDark) {
    return LINE_COLOR_PALETTES[variant][isDark ? "dark" : "light"].map((c) =>
      `radial-gradient(ellipse calc(${c.sizeW}px * var(--bb-w)) calc(${c.sizeH}px * var(--bb-h)) at calc(var(--bb-x) * 100%${offset(c.offsetX)}) calc(100%${offset(c.offsetY)}), ${c.color}, transparent)`
    ).join(",\n       ");
  }

  function lineInnerGradients(variant) {
    // Dans l'original, le décalage vertical est toujours soustrait.
    return LINE_INNER_GRADIENT_DATA[variant].map((c) =>
      `radial-gradient(ellipse calc(${c.sizeW}px * var(--bb-w)) calc(${c.sizeH}px * var(--bb-h)) at calc(var(--bb-x) * 100%${offset(c.offsetX)}) calc(100%${offset(c.offsetY, false)}), ${c.color}, transparent)`
    ).join(",\n    ");
  }

  function lineBloomGradients(variant, isDark) {
    const palette = COLOR_PALETTES[variant];
    const spikeColors = isDark ? palette.spike : palette.spikeLt;
    const bloom = LINE_BLOOM_COLORS[variant][isDark ? "dark" : "light"];
    const isMono = variant === "mono";

    // En mono, des traits fins et opaques feraient des barres dures : on les
    // atténue et on les élargit en halos doux.
    const att = isMono ? 0.14 : 1;
    const sc1 = isMono ? attenuateSpike(spikeColors.primary, 0.14) : spikeColors.primary;
    const sc1Mid = isMono ? attenuateSpike(spikeColors.primary, 0.09) : spikeColors.primary;
    const sc2 = isMono ? attenuateSpike(spikeColors.secondary, 0.12) : spikeColors.secondary;
    const sc2Mid = isMono ? withAlpha(spikeColors.secondary, 0.06) : withAlpha(spikeColors.secondary, 0.49);
    const spikes = bloom.spikes.map((s) => isMono
      ? { color1: attenuateSpike(s.color1, att), color2: attenuateSpike(s.color2, att * 0.7) }
      : s);

    const thinW1 = isMono ? "12px" : "0.8px";
    const thinW2 = isMono ? "14px" : "2px";
    const thinW3 = isMono ? "12px" : "1.2px";
    const thinW4 = isMono ? "10px" : "0.6px";
    const thinH1 = isMono ? "42px" : "92px";
    const thinH2 = isMono ? "38px" : "72px";
    const thinH3 = isMono ? "40px" : "85px";
    const thinH4 = isMono ? "32px" : "60px";
    const thinLW = isMono ? "12px" : "1px";

    const glowDotC = isMono ? "rgba(255, 255, 255, 0.5)" : "rgba(255, 255, 255, 1)";
    const glowDot20 = isMono ? "rgba(255, 255, 255, 0.45)" : "rgba(255, 255, 255, 0.9)";
    const glowDot50 = isMono ? "rgba(255, 255, 255, 0.25)" : "rgba(255, 255, 255, 0.5)";
    const glowAmbC = isMono ? "rgba(255, 255, 255, 0.15)" : "rgba(255, 255, 255, 0.3)";
    const glowAmb25 = isMono ? "rgba(255, 255, 255, 0.06)" : "rgba(255, 255, 255, 0.12)";
    const glowAmb55 = isMono ? "rgba(255, 255, 255, 0.015)" : "rgba(255, 255, 255, 0.03)";

    const sc1Second = isDark ? sc1Mid : (isMono ? attenuateSpike(spikeColors.primary, 0.11) : withAlpha(spikeColors.primary, 0.85));
    const sc2Second = isDark ? sc2Mid : (isMono ? attenuateSpike(spikeColors.secondary, 0.09) : withAlpha(spikeColors.secondary, 0.7));
    const lastW = isDark ? thinW4 : thinLW;
    const head = `radial-gradient(ellipse calc(${thinW1} * var(--bb-spike)) calc(${thinH1} * var(--bb-h)) at 8% calc(100% - 2px), ${sc1}, ${sc1Second} 30%, transparent 88%),
       radial-gradient(ellipse calc(10px * var(--bb-spike2)) calc(35px * var(--bb-h)) at 22% calc(100% - 4px), ${sc2}, ${sc2Second} 50%, transparent 95%),
       radial-gradient(ellipse calc(${thinW2} * (2 - var(--bb-spike))) calc(${thinH2} * var(--bb-h)) at 36% calc(100% - 3px), ${spikes[0].color1}, ${spikes[0].color2} 40%, transparent 90%),
       radial-gradient(ellipse calc(14px * var(--bb-spike2)) calc(28px * var(--bb-h)) at 50% calc(100% - 2px), ${spikes[1].color1}, ${spikes[1].color2} 55%, transparent 96%),
       radial-gradient(ellipse calc(${thinW3} * (2 - var(--bb-spike2))) calc(${thinH3} * var(--bb-h)) at 64% calc(100% - 4px), ${spikes[2].color1}, ${spikes[2].color2} 35%, transparent 89%),
       radial-gradient(ellipse calc(7px * var(--bb-spike)) calc(45px * var(--bb-h)) at 78% calc(100% - 2px), ${spikes[3].color1}, ${spikes[3].color2} 48%, transparent 94%),
       radial-gradient(ellipse calc(${lastW} * (2 - var(--bb-spike))) calc(${thinH4} * var(--bb-h)) at 92% calc(100% - 3px), ${spikes[4].color1}, ${spikes[4].color2} 42%, transparent 91%)`;
    if (isDark) {
      return `${head},
       radial-gradient(ellipse calc(21px * var(--bb-spike)) calc(15px * var(--bb-spike2)) at calc(var(--bb-x) * 100%) calc(100% + 1px), ${glowDotC} 0%, ${glowDot20} 20%, ${glowDot50} 50%, transparent 100%),
       radial-gradient(ellipse calc(42px * var(--bb-w)) calc(40px * var(--bb-h)) at calc(var(--bb-x) * 100%) 100%, ${glowAmbC} 0%, ${glowAmb25} 25%, ${glowAmb55} 55%, transparent 80%)`;
    }
    return `${head},
       radial-gradient(ellipse calc(50px * var(--bb-w)) calc(32px * var(--bb-h)) at calc(var(--bb-x) * 100%) calc(100%), rgba(0, 0, 0, 0.5) 0%, rgba(0, 0, 0, 0.18) 30%, rgba(0, 0, 0, 0.03) 60%, transparent 85%)`;
  }

  /* --- Feuille commune ----------------------------------------------------- */

  /* Masque du trait : un anneau de 1 px (content-box xor), coupé par le cône. */
  const RING_MASK = "linear-gradient(#fff 0 0) content-box,\n    linear-gradient(#fff 0 0)";
  const ROTATE_CONE = `conic-gradient(
      from var(--bb-angle),
      transparent 0%, transparent 30%,
      rgba(255, 255, 255, 0.1) 36%, rgba(255, 255, 255, 0.35) 44%,
      white 52%, white 80%,
      rgba(255, 255, 255, 0.35) 86%, rgba(255, 255, 255, 0.1) 92%,
      transparent 95%, transparent 100%
    )`;
  const LAYER = "[data-beam-layer]";

  const BASE_CSS = `
@property --bb-angle { syntax: "<angle>"; initial-value: 0deg; inherits: true; }
@property --bb-opacity { syntax: "<number>"; initial-value: 0; inherits: true; }
@property --bb-x { syntax: "<number>"; initial-value: 0; inherits: true; }
@property --bb-w { syntax: "<number>"; initial-value: 1; inherits: true; }
@property --bb-h { syntax: "<number>"; initial-value: 1; inherits: true; }
@property --bb-spike { syntax: "<number>"; initial-value: 1; inherits: true; }
@property --bb-spike2 { syntax: "<number>"; initial-value: 1; inherits: true; }
@property --bb-edge { syntax: "<number>"; initial-value: 1; inherits: true; }

atelier-beam { display: contents; }

${LAYER} {
  position: absolute;
  display: block;
  border-radius: var(--bb-radius, 0px);
  overflow: hidden;
  contain: layout paint style;
  pointer-events: none;
  z-index: 0;
}
${LAYER}:not([data-active]):not([data-fading]) { display: none; }
${LAYER} > [data-beam-bloom] { display: none; pointer-events: none; }

${LAYER}[data-paused],
${LAYER}[data-paused]::before,
${LAYER}[data-paused]::after,
${LAYER}[data-paused] > [data-beam-bloom] {
  animation-play-state: paused !important;
}

@keyframes bb-spin { to { --bb-angle: 360deg; } }
@keyframes bb-fade-in { to { --bb-opacity: 1; } }
@keyframes bb-fade-out { from { --bb-opacity: 1; } to { --bb-opacity: 0; } }

@keyframes bb-travel {
  0%   { --bb-x: 0.06; --bb-w: 0.5; }
  10%  { --bb-x: 0.15; --bb-w: 0.8; }
  20%  { --bb-x: 0.25; --bb-w: 1.1; }
  30%  { --bb-x: 0.35; --bb-w: 1.3; }
  40%  { --bb-x: 0.44; --bb-w: 1.45; }
  50%  { --bb-x: 0.5;  --bb-w: 1.5; }
  60%  { --bb-x: 0.56; --bb-w: 1.45; }
  70%  { --bb-x: 0.65; --bb-w: 1.3; }
  80%  { --bb-x: 0.75; --bb-w: 1.1; }
  90%  { --bb-x: 0.85; --bb-w: 0.8; }
  100% { --bb-x: 0.94; --bb-w: 0.5; }
}
@keyframes bb-edge-fade {
  0%    { --bb-edge: 0; }
  12.5% { --bb-edge: 0; }
  32.5% { --bb-edge: 1; }
  67.5% { --bb-edge: 1; }
  87.5% { --bb-edge: 0; }
  100%  { --bb-edge: 0; }
}
@keyframes bb-breathe {
  0%, 100% { --bb-h: 0.8; }
  25%      { --bb-h: 1.25; }
  55%      { --bb-h: 0.85; }
  80%      { --bb-h: 1.3; }
}
@keyframes bb-spike {
  0%   { --bb-spike: 0.8; }
  25%  { --bb-spike: 1.3; }
  50%  { --bb-spike: 0.9; }
  75%  { --bb-spike: 1.4; }
  100% { --bb-spike: 0.8; }
}
@keyframes bb-spike2 {
  0%   { --bb-spike2: 1.2; }
  25%  { --bb-spike2: 0.7; }
  50%  { --bb-spike2: 1.4; }
  75%  { --bb-spike2: 0.8; }
  100% { --bb-spike2: 1.2; }
}
`;

  /* --- Feuilles par combinaison (type, couleurs, thème) -------------------- */

  function hueKeyframes(name, range, filter, prefix = "") {
    return `
@keyframes ${name} {
  0% { filter: ${prefix}hue-rotate(${-range}deg) ${filter}; }
  50% { filter: ${prefix}hue-rotate(${range}deg) ${filter}; }
  100% { filter: ${prefix}hue-rotate(${-range}deg) ${filter}; }
}`;
  }

  /* Types md et sm : un cône qui tourne autour du bord (generateBorderVariantCSS, generateSmallVariantCSS). */
  function rotateCss(key, size, variant, theme) {
    const sel = `[data-beam-layer="${key}"]`;
    const preset = THEME_PRESETS[size][theme];
    const isDark = theme === "dark";
    const isSmall = size === "sm";
    const monoFactor = variant === "mono" ? 0.5 : 1;
    const stroke = (preset.strokeOpacity * monoFactor).toFixed(2);
    const inner = (preset.innerOpacity * monoFactor).toFixed(2);
    const bloom = (preset.bloomOpacity * monoFactor).toFixed(2);
    const filter = `brightness(${BRIGHTNESS.toFixed(2)}) saturate(${preset.saturation.toFixed(2)})`;
    const staticColors = variant === "mono";
    const hue = staticColors ? "" : `animation: bb-hue-${key} 12s ease-in-out infinite;`;

    const ink = isDark ? "255, 255, 255" : "0, 0, 0";
    const whiteGradient = isDark
      ? `conic-gradient(
        from var(--bb-angle),
        transparent 0%, transparent 54%,
        rgba(${ink}, 0.1) 57%, rgba(${ink}, 0.3) 60%, rgba(${ink}, 0.6) 63%,
        rgba(${ink}, 0.75) 66%,
        rgba(${ink}, 0.6) 69%, rgba(${ink}, 0.3) 72%, rgba(${ink}, 0.1) 75%,
        transparent 78%, transparent 100%
      )`
      : `conic-gradient(
        from var(--bb-angle),
        transparent 0%, transparent 54%,
        rgba(${ink}, 0.08) 57%, rgba(${ink}, 0.2) 60%, rgba(${ink}, 0.4) 63%,
        rgba(${ink}, 0.55) 66%,
        rgba(${ink}, 0.4) 69%, rgba(${ink}, 0.2) 72%, rgba(${ink}, 0.08) 75%,
        transparent 78%, transparent 100%
      )`;
    const bloomGradient = isDark
      ? `conic-gradient(
        from var(--bb-angle),
        transparent 0%, transparent 58%,
        rgba(${ink}, 0.03) 62%, rgba(${ink}, 0.08) 65%, rgba(${ink}, 0.2) 67%,
        rgba(${ink}, 0.45) 69%, rgba(${ink}, 0.85) 70%, rgba(${ink}, 0.85) 70.5%,
        rgba(${ink}, 0.45) 71.5%, rgba(${ink}, 0.2) 73%, rgba(${ink}, 0.08) 75%,
        rgba(${ink}, 0.03) 78%, transparent 82%
      )`
      : `conic-gradient(
        from var(--bb-angle),
        transparent 0%, transparent 58%,
        rgba(${ink}, 0.02) 62%, rgba(${ink}, 0.08) 65%, rgba(${ink}, 0.2) 67%,
        rgba(${ink}, 0.4) 69%, rgba(${ink}, 0.6) 70%, rgba(${ink}, 0.6) 70.5%,
        rgba(${ink}, 0.4) 71.5%, rgba(${ink}, 0.2) 73%, rgba(${ink}, 0.08) 75%,
        rgba(${ink}, 0.02) 78%, transparent 82%
      )`;
    const colorGradients = isSmall ? ellipses(SMALL_COLOR_PALETTES[variant].border) : ellipses(COLOR_PALETTES[variant].border);

    // Le halo intérieur : masque plus large pour sm, cône et bords pour md.
    const innerRule = isSmall
      ? `
  border-radius: var(--bb-radius);
  clip-path: inset(0 round var(--bb-radius));
  background: ${ellipses(SMALL_COLOR_PALETTES[variant].inner)};
  box-shadow: inset 0 0 5px 1px ${preset.innerShadow};
  -webkit-mask-image: conic-gradient(
    from var(--bb-angle),
    transparent 0%, transparent 22%,
    rgba(255, 255, 255, 0.12) 28%, rgba(255, 255, 255, 0.4) 36%,
    white 46%, white 82%,
    rgba(255, 255, 255, 0.4) 88%, rgba(255, 255, 255, 0.12) 94%,
    transparent 97%, transparent 100%
  );
  -webkit-mask-composite: source-over;
  mask-image: conic-gradient(
    from var(--bb-angle),
    transparent 0%, transparent 22%,
    rgba(255, 255, 255, 0.12) 28%, rgba(255, 255, 255, 0.4) 36%,
    white 46%, white 82%,
    rgba(255, 255, 255, 0.4) 88%, rgba(255, 255, 255, 0.12) 94%,
    transparent 97%, transparent 100%
  );
  mask-composite: add;`
      : `
  border-radius: var(--bb-radius);
  background: ${mdInnerGradients(variant)};
  box-shadow: inset 0 0 9px 1px ${preset.innerShadow};
  -webkit-mask-image:
    ${ROTATE_CONE},
    linear-gradient(white, transparent 28px, transparent calc(100% - 28px), white),
    linear-gradient(to right, white, transparent 28px, transparent calc(100% - 28px), white);
  -webkit-mask-composite: source-in, source-over;
  mask-image:
    ${ROTATE_CONE},
    linear-gradient(white, transparent 28px, transparent calc(100% - 28px), white),
    linear-gradient(to right, white, transparent 28px, transparent calc(100% - 28px), white);
  mask-composite: intersect, add;
  clip-path: inset(0 round var(--bb-radius));`;

    return `
${sel}[data-active] {
  animation: bb-spin var(--bb-duration) linear infinite, bb-fade-in 0.6s ease forwards;
}
${sel}[data-fading] {
  animation: bb-spin var(--bb-duration) linear infinite, bb-fade-out 0.5s ease forwards;
}
${sel}::after {
  content: "";
  position: absolute;
  inset: 0;
  border-radius: var(--bb-inner-radius);
  padding: 1px;
  clip-path: inset(0 round var(--bb-radius));
  background: ${whiteGradient},
    ${colorGradients};
  -webkit-mask: ${ROTATE_CONE},
    ${RING_MASK};
  -webkit-mask-composite: source-in, xor;
  mask: ${ROTATE_CONE},
    ${RING_MASK};
  mask-composite: intersect, exclude;
  pointer-events: none;
  z-index: 2;
  opacity: calc(var(--bb-opacity) * ${stroke} * var(--bb-strength, 1));
  ${hue}
}
${sel}::before {
  content: "";
  position: absolute;
  inset: 0;${innerRule}
  pointer-events: none;
  z-index: 1;
  opacity: calc(var(--bb-opacity) * ${inner} * var(--bb-strength, 1));
  ${hue}
}
${sel} > [data-beam-bloom] {
  display: block;
  position: absolute;
  inset: 0;
  border-radius: var(--bb-inner-radius);
  clip-path: inset(0 round var(--bb-radius));
  background: ${bloomGradient};
  -webkit-mask: ${RING_MASK};
  -webkit-mask-composite: xor;
  mask: ${RING_MASK};
  mask-composite: exclude;
  padding: 1px;
  filter: blur(${BLOOM_BLUR}px) ${filter};
  z-index: 3;
  opacity: calc(var(--bb-opacity) * ${bloom} * var(--bb-strength, 1));
}
${staticColors ? "" : hueKeyframes(`bb-hue-${key}`, HUE_RANGE, filter)}
@media (prefers-reduced-motion: reduce) {
  ${sel}[data-active], ${sel}[data-fading] {
    animation: none;
    --bb-opacity: 0.7;
    --bb-angle: 200deg;
  }
  ${sel}::before, ${sel}::after {
    animation: none;
    ${staticColors ? "" : `filter: ${filter};`}
  }
}
`;
  }

  /* Type line : une lueur qui glisse le long du bord bas (generateLineVariantCSS). */
  function lineCss(key, variant, theme) {
    const sel = `[data-beam-layer="${key}"]`;
    const preset = THEME_PRESETS.line[theme];
    const isDark = theme === "dark";
    const filter = `brightness(${BRIGHTNESS.toFixed(2)}) saturate(${preset.saturation.toFixed(2)})`;
    const staticColors = variant === "mono";
    const hue = staticColors ? "" : `animation: bb-hue-${key} 12s ease-in-out infinite;`;
    const hueBloom = staticColors ? "" : `animation: bb-hue-bloom-${key} 8s ease-in-out infinite;`;
    const stroke = preset.strokeOpacity.toFixed(2);
    const inner = preset.innerOpacity.toFixed(2);
    const bloom = preset.bloomOpacity.toFixed(2);

    const whiteHighlight = isDark
      ? `radial-gradient(
        ellipse calc(24px * var(--bb-w)) calc(28px * var(--bb-h)) at calc(var(--bb-x) * 100%) calc(100% + 2px),
        rgba(255, 255, 255, 0.38) 0%, rgba(255, 255, 255, 0.12) 30%, transparent 65%
      )`
      : `radial-gradient(
        ellipse calc(35px * var(--bb-w)) calc(28px * var(--bb-h)) at calc(var(--bb-x) * 100%) calc(100% + 2px),
        rgba(0, 0, 0, 0.6) 0%, rgba(0, 0, 0, 0.25) 35%, transparent 70%
      )`;
    const spot = `radial-gradient(
      ellipse calc(78px * var(--bb-w)) calc(60px * var(--bb-h)) at calc(var(--bb-x) * 100%) 100%,
      white 0%, rgba(255, 255, 255, 0.5) 45%, transparent 100%
    )`;
    const bloomSpot = `radial-gradient(
    ellipse calc(84px * var(--bb-w)) calc(110px * var(--bb-h)) at calc(var(--bb-x) * 100%) 100%,
    white 0%, rgba(255, 255, 255, 0.5) 35%, transparent 100%
  )`;
    const motion = "bb-travel var(--bb-duration) linear infinite, bb-edge-fade var(--bb-duration) linear infinite, bb-breathe var(--bb-breathe) ease-in-out infinite, bb-spike var(--bb-spike-period) ease-in-out infinite, bb-spike2 var(--bb-spike2-period) ease-in-out infinite";

    return `
${sel}[data-active] { animation: ${motion}, bb-fade-in 0.6s ease forwards; }
${sel}[data-fading] { animation: ${motion}, bb-fade-out 0.5s ease forwards; }
${sel}::after {
  content: "";
  position: absolute;
  inset: 0;
  border-radius: var(--bb-inner-radius);
  padding: 1px;
  clip-path: inset(0 round var(--bb-radius));
  background: ${whiteHighlight}, ${lineColorGradients(variant, isDark)};
  -webkit-mask: ${spot},
    ${RING_MASK};
  -webkit-mask-composite: source-in, xor;
  mask: ${spot},
    ${RING_MASK};
  mask-composite: intersect, exclude;
  pointer-events: none;
  z-index: 2;
  opacity: calc(var(--bb-opacity) * var(--bb-edge) * ${stroke} * var(--bb-strength, 1));
  ${hue}
}
${sel}::before {
  content: "";
  position: absolute;
  inset: 0;
  border-radius: var(--bb-radius);
  background: ${lineInnerGradients(variant)};
  box-shadow: inset 0 0 9px 1px ${preset.innerShadow};
  -webkit-mask-image:
    ${spot},
    linear-gradient(white, transparent 28px, transparent calc(100% - 28px), white),
    linear-gradient(to right, white, transparent 28px, transparent calc(100% - 28px), white);
  -webkit-mask-composite: source-in, source-over;
  mask-image:
    ${spot},
    linear-gradient(white, transparent 28px, transparent calc(100% - 28px), white),
    linear-gradient(to right, white, transparent 28px, transparent calc(100% - 28px), white);
  mask-composite: intersect, add;
  pointer-events: none;
  z-index: 1;
  opacity: calc(var(--bb-opacity) * var(--bb-edge) * ${inner} * var(--bb-strength, 1));
  clip-path: inset(0 round var(--bb-radius));
  ${hue}
}
${sel} > [data-beam-bloom] {
  display: block;
  position: absolute;
  inset: 0;
  border-radius: var(--bb-inner-radius);
  clip-path: inset(0 round var(--bb-radius));
  padding: 0;
  -webkit-mask: ${bloomSpot};
  -webkit-mask-composite: source-over;
  mask: ${bloomSpot};
  mask-composite: add;
  background: ${lineBloomGradients(variant, isDark)};
  ${variant === "mono" ? "filter: blur(6px);" : ""}
  z-index: 3;
  opacity: calc(var(--bb-opacity) * var(--bb-edge) * ${bloom} * var(--bb-strength, 1));
  ${hueBloom}
}
${staticColors ? "" : hueKeyframes(`bb-hue-${key}`, LINE_HUE_RANGE, filter)}
${staticColors ? "" : hueKeyframes(`bb-hue-bloom-${key}`, LINE_HUE_RANGE + 10, filter, `blur(${BLOOM_BLUR}px) `)}
@media (prefers-reduced-motion: reduce) {
  ${sel}[data-active], ${sel}[data-fading] {
    animation: none;
    --bb-opacity: 0.7;
    --bb-x: 0.5; --bb-w: 1.5; --bb-h: 1; --bb-edge: 1; --bb-spike: 1; --bb-spike2: 1;
  }
  ${sel}::before, ${sel}::after {
    animation: none;
    ${staticColors ? "" : `filter: ${filter};`}
  }
  ${sel} > [data-beam-bloom] {
    animation: none;
    ${staticColors ? "" : `filter: blur(${BLOOM_BLUR}px) ${filter};`}
  }
}
`;
  }

  /* Une seule balise <style> pour toutes les instances ; chaque combinaison
     n'y est écrite qu'une fois, à sa première utilisation. */
  let styleElement = null;
  const writtenCombos = new Set();

  function ensureCombo(size, variant, theme) {
    const key = `${size}-${variant}-${theme}`;
    if (!styleElement) {
      styleElement = document.createElement("style");
      styleElement.id = "atelier-border-beam";
      styleElement.textContent = BASE_CSS;
      (document.head || document.documentElement).appendChild(styleElement);
    }
    if (!writtenCombos.has(key)) {
      writtenCombos.add(key);
      styleElement.appendChild(document.createTextNode(size === "line" ? lineCss(key, variant, theme) : rotateCss(key, size, variant, theme)));
    }
    return key;
  }

  /* --- Observateurs partagés ----------------------------------------------- */

  const instances = new Set();
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

  function documentTheme() {
    // Même règle que le noyau (ui/core/theme.js) : sombre sauf data-theme="light".
    return document.documentElement.dataset.theme === "light" ? "light" : "dark";
  }

  let themeObserver = null;
  let visibilityObserver = null;
  let resizeObserver = null;

  function startObservers() {
    if (themeObserver) return;
    themeObserver = new MutationObserver(() => {
      for (const instance of instances) instance.render();
    });
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

    visibilityObserver = new IntersectionObserver((entries) => {
      for (const entry of entries) entry.target[INSTANCE_KEY]?.setVisible(entry.isIntersecting);
    }, { rootMargin: VISIBILITY_MARGIN });

    resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) entry.target[INSTANCE_KEY]?.measure();
    });

    // Animations réduites en plein fondu de sortie : le fondu ne finira
    // jamais (animation: none), le calque s'efface tout de suite.
    reducedMotion.addEventListener("change", () => {
      if (!reducedMotion.matches) return;
      for (const instance of instances) instance.settleFade();
    });
  }

  /* --- Mesure de l'élément ------------------------------------------------- */

  function cornerRadius(value, width, height) {
    // « 12px » ou « 50% » (le premier rayon horizontal suffit).
    const first = String(value).trim().split(/\s+/)[0];
    const number = parseFloat(first);
    if (!Number.isFinite(number)) return 0;
    return first.endsWith("%") ? (number / 100) * Math.min(width, height) : number;
  }

  function clampStrength(value) {
    const number = Number(value);
    return Number.isFinite(number) ? Math.max(0, Math.min(1, number)) : 1;
  }

  /* --- API ----------------------------------------------------------------- */

  const DEFAULTS = {
    size: "md",
    colorVariant: "colorful",
    strength: 1,
    active: true,
    theme: "auto",
    duration: null,
    borderRadius: null,
  };

  /**
   * Pose le faisceau sur un élément. Rend { update(options), destroy() }.
   * Options : size ("md" | "sm" | "line"), colorVariant ("colorful" | "mono" |
   * "ocean" | "sunset"), strength (0 à 1), active (booléen), et en plus :
   * theme ("auto" | "dark" | "light"), duration (secondes par tour),
   * borderRadius (px, sinon celui de l'élément).
   */
  function attach(host, options = {}) {
    if (!(host instanceof HTMLElement)) throw new TypeError("BorderBeam.attach : il faut un élément HTML.");
    if (CHILDLESS_TAGS.has(host.tagName.toUpperCase())) {
      throw new TypeError(`BorderBeam.attach : <${host.tagName.toLowerCase()}> ne peut pas contenir le calque ; poser le faisceau sur son conteneur.`);
    }
    if (host[INSTANCE_KEY]) {
      host[INSTANCE_KEY].update(options);
      return host[INSTANCE_KEY].handle;
    }
    startObservers();

    const state = { ...DEFAULTS };
    const layer = document.createElement("span");
    layer.setAttribute("aria-hidden", "true");
    layer.setAttribute("data-beam-layer", "");
    const bloom = document.createElement("span");
    bloom.setAttribute("data-beam-bloom", "");
    layer.appendChild(bloom);

    let previousPosition = null;
    if (getComputedStyle(host).position === "static") {
      previousPosition = host.style.position;
      host.style.position = "relative";
    }
    host.appendChild(layer);

    let visible = true;

    // Fin du fondu de sortie : le calque disparaît et plus rien ne s'anime.
    layer.addEventListener("animationend", (event) => {
      if (event.target === layer && event.animationName === "bb-fade-out") layer.removeAttribute("data-fading");
    });

    // Si le contenu de l'élément est réécrit (innerHTML), le calque revient.
    const childObserver = new MutationObserver(() => {
      if (layer.parentNode !== host) host.appendChild(layer);
    });
    childObserver.observe(host, { childList: true });

    const instance = {
      measure() {
        const style = getComputedStyle(host);
        const top = parseFloat(style.borderTopWidth) || 0;
        const right = parseFloat(style.borderRightWidth) || 0;
        const bottom = parseFloat(style.borderBottomWidth) || 0;
        const left = parseFloat(style.borderLeftWidth) || 0;
        const width = host.offsetWidth;
        const height = host.offsetHeight;
        let radius = state.borderRadius != null ? Number(state.borderRadius) || 0 : cornerRadius(style.borderTopLeftRadius, width, height);
        radius = Math.max(0, Math.min(radius, width / 2, height / 2));
        // Un élément qui rogne son contenu (overflow ≠ visible) coupe aussi le
        // calque au bord intérieur de sa bordure : le faisceau s'y pose alors.
        const clips = style.overflowX !== "visible" || style.overflowY !== "visible";
        if (clips) {
          layer.style.inset = "0px";
          radius = Math.max(0, radius - Math.max(top, left));
        } else {
          layer.style.inset = `${-top}px ${-right}px ${-bottom}px ${-left}px`;
        }
        layer.style.setProperty("--bb-radius", `${radius}px`);
        layer.style.setProperty("--bb-inner-radius", `${Math.max(0, radius - 1)}px`);
      },

      render() {
        const size = SIZES.includes(state.size) ? state.size : "md";
        const variant = COLOR_VARIANTS.includes(state.colorVariant) ? state.colorVariant : "colorful";
        const theme = state.theme === "light" || state.theme === "dark" ? state.theme : documentTheme();
        layer.setAttribute("data-beam-layer", ensureCombo(size, variant, theme));
        const duration = Number(state.duration) > 0 ? Number(state.duration) : DEFAULT_DURATION[size];
        layer.style.setProperty("--bb-duration", `${duration}s`);
        layer.style.setProperty("--bb-breathe", `${(duration * 1.3).toFixed(1)}s`);
        layer.style.setProperty("--bb-spike-period", `${(duration * 1.33).toFixed(1)}s`);
        layer.style.setProperty("--bb-spike2-period", `${(duration * 1.7).toFixed(1)}s`);
        layer.style.setProperty("--bb-strength", String(clampStrength(state.strength)));
        this.applyActive();
      },

      applyActive() {
        if (state.active) {
          layer.removeAttribute("data-fading");
          layer.setAttribute("data-active", "");
        } else if (layer.hasAttribute("data-active")) {
          layer.removeAttribute("data-active");
          // Sans animation (réduite ou hors de l'écran), pas de fondu à attendre.
          if (reducedMotion.matches || !visible) layer.removeAttribute("data-fading");
          else layer.setAttribute("data-fading", "");
        }
      },

      settleFade() {
        layer.removeAttribute("data-fading");
      },

      setVisible(isVisible) {
        visible = isVisible;
        layer.toggleAttribute("data-paused", !isVisible);
      },

      update(next = {}) {
        for (const name of Object.keys(DEFAULTS)) {
          if (next[name] !== undefined) state[name] = next[name];
        }
        this.measure();
        this.render();
      },

      destroy() {
        instances.delete(instance);
        visibilityObserver.unobserve(host);
        resizeObserver.unobserve(host);
        childObserver.disconnect();
        layer.remove();
        if (previousPosition !== null) host.style.position = previousPosition;
        delete host[INSTANCE_KEY];
      },
    };
    instance.handle = {
      update: (next) => instance.update(next),
      destroy: () => instance.destroy(),
    };

    host[INSTANCE_KEY] = instance;
    instances.add(instance);
    visibilityObserver.observe(host);
    resizeObserver.observe(host);
    instance.update(options);
    return instance.handle;
  }

  /* --- <atelier-beam> ------------------------------------------------------ */

  /*
    <atelier-beam size="md" variant="colorful" strength="1" active>
      <div class="card">…</div>
    </atelier-beam>
    Pose le faisceau sur son premier enfant ; la balise elle-même ne prend
    aucune place (display: contents). active="false" l'éteint en fondu.
  */
  class BeamElement extends HTMLElement {
    static get observedAttributes() { return ["size", "variant", "strength", "active", "theme", "duration"]; }

    options() {
      const active = this.getAttribute("active");
      return {
        size: this.getAttribute("size") || "md",
        colorVariant: this.getAttribute("variant") || "colorful",
        strength: this.hasAttribute("strength") ? this.getAttribute("strength") : 1,
        active: active === null || !["false", "off", "0"].includes(active),
        theme: this.getAttribute("theme") || "auto",
        duration: this.getAttribute("duration") || null,
      };
    }

    connectedCallback() {
      this.bind();
      if (!this.childWatch) {
        // L'enfant peut arriver après la balise (gabarit rendu en deux temps).
        this.childWatch = new MutationObserver(() => this.bind());
      }
      this.childWatch.observe(this, { childList: true });
    }

    disconnectedCallback() {
      this.childWatch?.disconnect();
      this.beam?.destroy();
      this.beam = null;
      this.target = null;
    }

    attributeChangedCallback() {
      this.beam?.update(this.options());
    }

    bind() {
      const target = this.firstElementChild;
      if (target === this.target) return;
      this.beam?.destroy();
      this.beam = null;
      this.target = target;
      if (target) this.beam = attach(target, this.options());
    }
  }

  if (!customElements.get("atelier-beam")) customElements.define("atelier-beam", BeamElement);

  window.BorderBeam = Object.freeze({
    attach,
    sizes: Object.freeze([...SIZES]),
    colorVariants: Object.freeze([...COLOR_VARIANTS]),
  });
})();
