import * as THREE from 'three';
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js';

export const CANONICAL_SVG_UNIT_SCALE = 100; // 100 SVG units = 1.0 meter

export const SVG_GROUPING_MODES = [
  {
    id: 'smart',
    label: 'Smart Layers',
    icon: 'layers',
    description: 'Preserves SVG painter order while merging adjacent same-color shapes into clean 3D parts'
  },
  {
    id: 'color',
    label: 'By Color',
    icon: 'palette',
    description: 'Groups all shapes sharing the same fill/stroke color into unified color layers'
  },
  {
    id: 'element',
    label: 'Every Path',
    icon: 'category',
    description: 'Keeps every individual SVG shape/stroke as its own separate 3D object'
  }
];

export const SVG_RELIEF_STYLES = [
  {
    id: 'layered',
    label: 'Layered Relief',
    icon: 'stacked_bar_chart',
    description: 'Each SVG layer steps forward in Z with tapered foreground depth so no detail is buried'
  },
  {
    id: 'plaque',
    label: 'Embossed Plaque',
    icon: 'workspace_premium',
    description: 'Base layer acts as a solid backing plate while foreground artwork rises out of the front face'
  },
  {
    id: 'floating',
    label: 'Floating Parallax',
    icon: 'filter_none',
    description: 'Separates layers along Z with crisp air gaps for dramatic 3D/AR parallax depth'
  },
  {
    id: 'doubleSided',
    label: '360° Double-Sided',
    icon: 'flip',
    description: 'Foreground details step symmetrically out of both front and back faces for 360° viewing'
  },
  {
    id: 'flat',
    label: 'Flush Multi-Color',
    icon: 'crop_square',
    description: 'All color layers align nearly flush with micro anti-z-fighting offsets'
  }
];

export const COMPLEX_SVG_PRESETS = [
  {
    id: 'cyber-emblem',
    name: 'Cyber Emblem',
    icon: 'verified',
    isComplex: true,
    code: `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="shieldGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#1e293b"/>
      <stop offset="100%" stop-color="#0f172a"/>
    </linearGradient>
    <linearGradient id="neonCyan" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#38bdf8"/>
      <stop offset="100%" stop-color="#6366f1"/>
    </linearGradient>
  </defs>
  <path id="Shield Base" d="M60 8 L104 26 C104 72 60 112 60 112 C60 112 16 72 16 26 Z" fill="url(#shieldGrad)"/>
  <path id="Outer Rim" d="M60 15 L97 30 C97 69 60 104 60 104 C60 104 23 69 23 30 Z" fill="none" stroke="url(#neonCyan)" stroke-width="5"/>
  <circle id="Core Ring" cx="60" cy="56" r="22" fill="#0ea5e9"/>
  <polygon id="Center Star" points="60,37 65,50 79,50 68,58 72,71 60,63 48,71 52,58 41,50 55,50" fill="#fbbf24"/>
  <circle id="Top Gem" cx="60" cy="24" r="5" fill="#f43f5e"/>
</svg>`
  },
  {
    id: 'retro-sunset',
    name: 'Retro Sunset',
    icon: 'wb_twilight',
    isComplex: true,
    code: `<svg viewBox="0 0 140 120" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="sunGrad" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#fde047"/>
      <stop offset="50%" stop-color="#fb923c"/>
      <stop offset="100%" stop-color="#f43f5e"/>
    </linearGradient>
  </defs>
  <circle id="Sky Disc" cx="70" cy="60" r="54" fill="#1e1b4b"/>
  <circle id="Retro Sun" cx="70" cy="52" r="34" fill="url(#sunGrad)"/>
  <rect id="Sun Stripe 1" x="32" y="54" width="76" height="4.5" fill="#1e1b4b"/>
  <rect id="Sun Stripe 2" x="34" y="64" width="72" height="5.5" fill="#1e1b4b"/>
  <polygon id="Back Mountain" points="20,92 52,52 84,92" fill="#4c1d95"/>
  <polygon id="Front Mountain" points="54,94 92,46 122,94" fill="#7c3aed"/>
  <polygon id="Snow Peak" points="82,58 92,46 101,58 95,55 92,60 88,55" fill="#f8fafc"/>
  <rect id="Horizon Bar" x="18" y="90" width="104" height="6" rx="3" fill="#ec4899"/>
  <circle id="Outer Halo" cx="70" cy="60" r="54" fill="none" stroke="#38bdf8" stroke-width="4"/>
</svg>`
  },
  {
    id: 'space-rocket',
    name: 'Space Rocket',
    icon: 'rocket_launch',
    isComplex: true,
    code: `<svg viewBox="0 0 120 140" xmlns="http://www.w3.org/2000/svg">
  <polygon id="Left Fin" points="38,76 18,108 42,102" fill="#ef4444"/>
  <polygon id="Right Fin" points="82,76 102,108 78,102" fill="#ef4444"/>
  <path id="Exhaust Outer" d="M46 106 L60 134 L74 106 Z" fill="#f97316"/>
  <path id="Exhaust Core" d="M52 106 L60 124 L68 106 Z" fill="#fde047"/>
  <path id="Rocket Hull" d="M60 10 C78 28 84 60 80 102 L40 102 C36 60 42 28 60 10 Z" fill="#e2e8f0"/>
  <path id="Nose Cone" d="M60 10 C70 20 75 30 77 38 L43 38 C45 30 50 20 60 10 Z" fill="#ef4444"/>
  <rect id="Thruster Collar" x="42" y="96" width="36" height="10" rx="3" fill="#475569"/>
  <circle id="Window Frame" cx="60" cy="62" r="14" fill="#334155"/>
  <circle id="Window Glass" cx="60" cy="62" r="9.5" fill="#38bdf8"/>
  <circle id="Window Glint" cx="56" cy="58" r="3" fill="#ffffff"/>
</svg>`
  },
  {
    id: 'botanical-crest',
    name: 'Botanical Crest',
    icon: 'eco',
    isComplex: true,
    code: `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg">
  <circle id="Medallion Base" cx="60" cy="60" r="52" fill="#064e3b"/>
  <circle id="Gold Ring" cx="60" cy="60" r="46" fill="none" stroke="#f59e0b" stroke-width="4"/>
  <path id="Left Leaf" d="M60 86 C34 80 24 58 34 38 C52 44 60 62 60 86 Z" fill="#10b981"/>
  <path id="Right Leaf" d="M60 86 C86 80 96 58 86 38 C68 44 60 62 60 86 Z" fill="#34d399"/>
  <path id="Center Petal" d="M60 22 C74 42 74 68 60 86 C46 68 46 42 60 22 Z" fill="#a7f3d0"/>
  <path id="Stem" d="M60 36 L60 98" fill="none" stroke="#fef08a" stroke-width="4"/>
  <circle id="Blossom Core" cx="60" cy="52" r="7" fill="#fbbf24"/>
</svg>`
  }
];

// =========================================================================
// COLOR & CSS HELPERS
// =========================================================================

function normalizeHexColor(rawColor, fallback = '#38bdf8') {
  if (!rawColor || typeof rawColor !== 'string') return fallback;
  const trimmed = rawColor.trim();
  if (!trimmed || trimmed === 'none' || trimmed === 'transparent') return null;
  try {
    const c = new THREE.Color(trimmed);
    return `#${c.getHexString()}`;
  } catch {
    return fallback;
  }
}

function parseInlineStyleString(styleStr) {
  const out = {};
  if (!styleStr || typeof styleStr !== 'string') return out;
  styleStr.split(';').forEach((pair) => {
    const idx = pair.indexOf(':');
    if (idx === -1) return;
    const k = pair.slice(0, idx).trim().toLowerCase();
    const v = pair.slice(idx + 1).trim();
    if (k && v) out[k] = v;
  });
  return out;
}

function serializeStyleMap(map) {
  return Object.entries(map)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${k}:${v}`)
    .join(';');
}

function parseCssRulesFromStyleBlocks(cssText) {
  const rules = [];
  if (!cssText) return rules;
  const cleaned = cssText.replace(/\/\*[\s\S]*?\*\//g, '');
  const regex = /([^{}]+)\{([^{}]+)\}/g;
  let match;
  while ((match = regex.exec(cleaned)) !== null) {
    const selectors = match[1]
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const decls = parseInlineStyleString(match[2]);
    if (selectors.length > 0 && Object.keys(decls).length > 0) {
      rules.push({ selectors, decls });
    }
  }
  return rules;
}

function resolveGradientPalette(svgDoc) {
  const gradMap = new Map();
  if (!svgDoc) return gradMap;

  const gradEls = Array.from(svgDoc.querySelectorAll('linearGradient, radialGradient'));
  const rawDefs = new Map();

  gradEls.forEach((el) => {
    const id = el.getAttribute('id');
    if (!id) return;
    const href = (el.getAttribute('href') || el.getAttribute('xlink:href') || '').replace(/^#/, '').trim();
    const stops = Array.from(el.querySelectorAll('stop')).map((st) => {
      const stStyle = parseInlineStyleString(st.getAttribute('style') || '');
      const stopColor = st.getAttribute('stop-color') || stStyle['stop-color'] || '#ffffff';
      const stopOpacityRaw = st.getAttribute('stop-opacity') || stStyle['stop-opacity'];
      const stopOpacity = stopOpacityRaw !== undefined && stopOpacityRaw !== '' ? parseFloat(stopOpacityRaw) : 1;
      const offsetRaw = (st.getAttribute('offset') || '0').trim();
      const offset = offsetRaw.endsWith('%') ? parseFloat(offsetRaw) / 100 : parseFloat(offsetRaw);
      return {
        color: normalizeHexColor(stopColor, '#ffffff') || '#ffffff',
        opacity: Number.isFinite(stopOpacity) ? stopOpacity : 1,
        offset: Number.isFinite(offset) ? offset : 0
      };
    });
    rawDefs.set(id, { href, stops });
  });

  const getStopsRecursive = (id, depth = 0) => {
    if (depth > 8 || !rawDefs.has(id)) return [];
    const entry = rawDefs.get(id);
    if (entry.stops.length > 0) return entry.stops;
    if (entry.href) return getStopsRecursive(entry.href, depth + 1);
    return [];
  };

  rawDefs.forEach((_, id) => {
    const stops = getStopsRecursive(id);
    if (stops.length === 0) return;

    // Pick a rich blended representative color (favoring vivid middle/dominant stops over washed-out endpoints)
    let r = 0;
    let g = 0;
    let b = 0;
    let totalW = 0;
    let avgOp = 0;
    const tmp = new THREE.Color();

    stops.forEach((st, idx) => {
      try {
        tmp.set(st.color);
      } catch {
        tmp.set('#38bdf8');
      }
      const w = stops.length === 1 ? 1 : (idx === Math.floor(stops.length / 2) ? 1.5 : 1.0);
      r += tmp.r * w;
      g += tmp.g * w;
      b += tmp.b * w;
      avgOp += st.opacity * w;
      totalW += w;
    });

    const finalColor = new THREE.Color(r / totalW, g / totalW, b / totalW);
    gradMap.set(id, {
      color: `#${finalColor.getHexString()}`,
      opacity: Math.max(0.05, Math.min(1, avgOp / totalW))
    });
  });

  return gradMap;
}

/**
 * Normalizes and pre-processes raw SVG markup so complex SVGs from Figma, Illustrator, Inkscape,
 * Canva, or icon packs preserve all CSS colors, gradients, <use> clones, and never extrude hidden
 * <clipPath>/<mask>/<defs>/display:none elements into giant solid blocks.
 */
export function preprocessSvgMarkup(rawSvgStr) {
  if (!rawSvgStr || typeof rawSvgStr !== 'string') return { xml: '', viewBox: null, elementMeta: [] };

  let clean = rawSvgStr
    .replace(/<\?xml[\s\S]*?\?>/gi, '')
    .replace(/<!DOCTYPE[\s\S]*?>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .trim();

  if (!clean) return { xml: '', viewBox: null, elementMeta: [] };

  const svgTagIdx = clean.toLowerCase().indexOf('<svg');
  if (svgTagIdx !== -1) {
    clean = clean.slice(svgTagIdx);
    const closeIdx = clean.toLowerCase().lastIndexOf('</svg>');
    if (closeIdx !== -1) {
      clean = clean.slice(0, closeIdx + 6);
    }
  }

  let xml = clean;
  if (!clean.toLowerCase().startsWith('<svg')) {
    if (clean.startsWith('<')) {
      xml = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000">${clean}</svg>`;
    } else {
      xml = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000"><path d="${clean}" /></svg>`;
    }
  }

  // Ensure xmlns exists so DOMParser parses as clean SVG XML
  if (!/xmlns\s*=/i.test(xml.slice(0, 260))) {
    xml = xml.replace(/<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }

  // If DOMParser is unavailable (e.g., Node.js headless tests), do safe regex sanitization
  if (typeof DOMParser === 'undefined' || typeof XMLSerializer === 'undefined') {
    const vbMatch = xml.match(/viewBox\s*=\s*["']([^"']+)["']/i);
    let viewBox = null;
    if (vbMatch) {
      const nums = vbMatch[1].trim().split(/[\s,]+/).map(Number);
      if (nums.length === 4 && nums.every(Number.isFinite)) {
        viewBox = { x: nums[0], y: nums[1], width: nums[2], height: nums[3] };
      }
    }
    // Extract gradients via regex for Node test parity
    const gradRegex = /<(?:linear|radial)Gradient[^>]*id=["']([^"']+)["'][^>]*>([\s\S]*?)<\/(?:linear|radial)Gradient>/gi;
    const gradColors = new Map();
    let gm;
    while ((gm = gradRegex.exec(xml)) !== null) {
      const stopMatch = gm[2].match(/stop-color\s*(?:=\s*["']|:\s*)([^"';]+)/i);
      if (stopMatch) {
        const hex = normalizeHexColor(stopMatch[1]);
        if (hex) gradColors.set(gm[1], hex);
      }
    }
    let stripped = xml
      .replace(/<defs[\s\S]*?<\/defs>/gi, '')
      .replace(/<clipPath[\s\S]*?<\/clipPath>/gi, '')
      .replace(/<mask[\s\S]*?<\/mask>/gi, '')
      .replace(/<filter[\s\S]*?<\/filter>/gi, '')
      .replace(/<style[\s\S]*?<\/style>/gi, '');
    gradColors.forEach((hex, id) => {
      const re = new RegExp(`url\\(\\s*#?${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\)`, 'gi');
      stripped = stripped.replace(re, hex);
    });
    return { xml: stripped, viewBox, elementMeta: [] };
  }

  try {
    const parser = new DOMParser();
    let doc = parser.parseFromString(xml, 'image/svg+xml');
    let svgEl = doc.querySelector('svg');
    if (!svgEl || doc.querySelector('parsererror')) {
      // Fallback HTML parser for loose SVGs (unquoted attrs, missing namespaces, etc.)
      doc = parser.parseFromString(xml, 'text/html');
      svgEl = doc.querySelector('svg');
    }
    if (!svgEl) return { xml, viewBox: null, elementMeta: [] };

    // 1. Parse viewBox / width / height
    let viewBox = null;
    const vbAttr = svgEl.getAttribute('viewBox') || svgEl.getAttribute('viewbox');
    if (vbAttr) {
      const nums = vbAttr.trim().split(/[\s,]+/).map(Number);
      if (nums.length === 4 && nums.every(Number.isFinite) && nums[2] > 0 && nums[3] > 0) {
        viewBox = { x: nums[0], y: nums[1], width: nums[2], height: nums[3] };
      }
    }
    if (!viewBox) {
      const w = parseFloat(svgEl.getAttribute('width') || '');
      const h = parseFloat(svgEl.getAttribute('height') || '');
      if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
        viewBox = { x: 0, y: 0, width: w, height: h };
      }
    }

    // 2. Inline <style> CSS rules onto elements before stripping <style>
    const styleEls = Array.from(svgEl.querySelectorAll('style'));
    const allCssRules = [];
    styleEls.forEach((stEl) => {
      allCssRules.push(...parseCssRulesFromStyleBlocks(stEl.textContent || ''));
    });

    if (allCssRules.length > 0) {
      allCssRules.forEach(({ selectors, decls }) => {
        selectors.forEach((sel) => {
          try {
            const matched = svgEl.querySelectorAll(sel);
            matched.forEach((el) => {
              const existingStyle = parseInlineStyleString(el.getAttribute('style') || '');
              // Inline styles take precedence over stylesheet rules
              const merged = { ...decls, ...existingStyle };
              el.setAttribute('style', serializeStyleMap(merged));
            });
          } catch {
            // Ignore unsupported CSS pseudo-selectors
          }
        });
      });
    }

    // 3. Resolve all <linearGradient> & <radialGradient> definitions BEFORE removing <defs>
    const gradMap = resolveGradientPalette(svgEl);

    // 4. Expand <use href="#id" /> clones before removing <defs>
    const useEls = Array.from(svgEl.querySelectorAll('use'));
    useEls.forEach((useEl) => {
      const refId = (useEl.getAttribute('href') || useEl.getAttribute('xlink:href') || '').replace(/^#/, '').trim();
      if (!refId) return;
      const safeId = (typeof CSS !== 'undefined' && typeof CSS.escape === 'function')
        ? CSS.escape(refId)
        : refId.replace(/["\\]/g, '');
      const target = svgEl.querySelector(`[id="${safeId}"]`);
      if (!target || target.tagName.toLowerCase() === 'use') return;
      const clone = target.cloneNode(true);
      clone.removeAttribute('id');
      const ux = parseFloat(useEl.getAttribute('x') || '0') || 0;
      const uy = parseFloat(useEl.getAttribute('y') || '0') || 0;
      const existingTf = useEl.getAttribute('transform') || '';
      const wrapper = doc.createElementNS('http://www.w3.org/2000/svg', 'g');
      const tfParts = [];
      if (existingTf) tfParts.push(existingTf);
      if (ux !== 0 || uy !== 0) tfParts.push(`translate(${ux} ${uy})`);
      if (tfParts.length > 0) wrapper.setAttribute('transform', tfParts.join(' '));
      ['fill', 'stroke', 'stroke-width', 'opacity', 'fill-opacity', 'stroke-opacity', 'style'].forEach((attr) => {
        const val = useEl.getAttribute(attr);
        if (val) wrapper.setAttribute(attr, val);
      });
      wrapper.appendChild(clone);
      if (useEl.parentNode) {
        useEl.parentNode.replaceChild(wrapper, useEl);
      }
    });

    // 5. Strip non-rendered containers (<defs>, <clipPath>, <mask>, <filter>, <pattern>, <style>, <title>, <desc>, <metadata>, <script>)
    const nonRenderedSelectors = 'defs, clipPath, clippath, mask, filter, pattern, style, title, desc, metadata, script, linearGradient, radialGradient, symbol';
    svgEl.querySelectorAll(nonRenderedSelectors).forEach((n) => n.remove());

    // 6. Resolve url(#grad) fills/strokes & prune invisible/display:none subtrees
    const allNodes = Array.from(svgEl.querySelectorAll('*'));
    allNodes.forEach((el) => {
      if (!el.parentNode) return;
      const styleMap = parseInlineStyleString(el.getAttribute('style') || '');
      const displayVal = (el.getAttribute('display') || styleMap.display || '').trim().toLowerCase();
      const visVal = (el.getAttribute('visibility') || styleMap.visibility || '').trim().toLowerCase();
      const opVal = el.getAttribute('opacity') ?? styleMap.opacity;
      if (displayVal === 'none' || visVal === 'hidden' || (opVal !== undefined && opVal !== '' && parseFloat(opVal) <= 0.001)) {
        el.remove();
        return;
      }

      // Resolve gradient references in fill & stroke
      const resolveUrlPaint = (val) => {
        if (!val || typeof val !== 'string') return null;
        const m = val.match(/url\(\s*['"]?#([^'")\s]+)['"]?\s*\)/i);
        if (!m) return null;
        return gradMap.get(m[1]) || { color: '#38bdf8', opacity: 1 };
      };

      const fillAttr = el.getAttribute('fill');
      const fillStyle = styleMap.fill;
      const resolvedFill = resolveUrlPaint(fillStyle || fillAttr);
      if (resolvedFill) {
        el.setAttribute('fill', resolvedFill.color);
        if (styleMap.fill) {
          styleMap.fill = resolvedFill.color;
        }
        if (resolvedFill.opacity < 0.99 && !el.getAttribute('fill-opacity') && !styleMap['fill-opacity']) {
          el.setAttribute('fill-opacity', String(Number(resolvedFill.opacity.toFixed(3))));
        }
      }

      const strokeAttr = el.getAttribute('stroke');
      const strokeStyle = styleMap.stroke;
      const resolvedStroke = resolveUrlPaint(strokeStyle || strokeAttr);
      if (resolvedStroke) {
        el.setAttribute('stroke', resolvedStroke.color);
        if (styleMap.stroke) {
          styleMap.stroke = resolvedStroke.color;
        }
      }

      // Also sync style fill/stroke/stroke-width into attributes so SVGLoader always sees them cleanly
      ['fill', 'stroke', 'stroke-width', 'fill-opacity', 'stroke-opacity', 'opacity', 'fill-rule'].forEach((prop) => {
        if (styleMap[prop] && !el.getAttribute(prop)) {
          el.setAttribute(prop, styleMap[prop]);
        }
      });

      if (Object.keys(styleMap).length > 0) {
        el.setAttribute('style', serializeStyleMap(styleMap));
      }
    });

    // Ensure root <svg> has standard SVG namespace before serializing
    svgEl.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    const serializer = new XMLSerializer();
    const outXml = serializer.serializeToString(svgEl);
    return { xml: outXml, viewBox, elementMeta: [] };
  } catch (err) {
    console.warn('[svg3DComposer] preprocessSvgMarkup fallback:', err);
    return { xml, viewBox: null, elementMeta: [] };
  }
}

// =========================================================================
// STROKE-TO-SHAPE POLYGON BUILDER (Converts open/closed SVG strokes to 3D!)
// =========================================================================

function buildStrokeShapesFromSubPaths(subPaths, strokeWidth = 2, curveSegments = 16) {
  const shapes = [];
  const halfW = Math.max(0.25, Number(strokeWidth) * 0.5);
  if (!Array.isArray(subPaths) || subPaths.length === 0) return shapes;

  subPaths.forEach((sp) => {
    const rawPts = sp.getPoints(Math.max(8, Math.min(40, curveSegments)));
    if (!rawPts || rawPts.length < 2) return;

    // Deduplicate consecutive near-identical vertices
    const pts = [];
    for (let i = 0; i < rawPts.length; i++) {
      const p = rawPts[i];
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
      if (pts.length === 0 || Math.hypot(p.x - pts[pts.length - 1].x, p.y - pts[pts.length - 1].y) > 1e-4) {
        pts.push(new THREE.Vector2(p.x, p.y));
      }
    }
    if (pts.length < 2) return;

    const isClosed =
      pts.length >= 3 &&
      Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y) < Math.max(0.5, halfW * 0.35);

    const ringPts = isClosed ? pts.slice(0, pts.length - 1) : pts;
    if (ringPts.length < 2) return;

    const n = ringPts.length;
    const leftPts = [];
    const rightPts = [];

    for (let i = 0; i < n; i++) {
      const pPrev = isClosed ? ringPts[(i - 1 + n) % n] : (i > 0 ? ringPts[i - 1] : null);
      const pCurr = ringPts[i];
      const pNext = isClosed ? ringPts[(i + 1) % n] : (i < n - 1 ? ringPts[i + 1] : null);

      let n1 = null;
      let n2 = null;
      if (pPrev) {
        const dx = pCurr.x - pPrev.x;
        const dy = pCurr.y - pPrev.y;
        const len = Math.hypot(dx, dy) || 1;
        n1 = new THREE.Vector2(-dy / len, dx / len);
      }
      if (pNext) {
        const dx = pNext.x - pCurr.x;
        const dy = pNext.y - pCurr.y;
        const len = Math.hypot(dx, dy) || 1;
        n2 = new THREE.Vector2(-dy / len, dx / len);
      }

      let offsetDir;
      let miterLen = halfW;
      if (n1 && n2) {
        const avg = new THREE.Vector2(n1.x + n2.x, n1.y + n2.y);
        const avgLen = avg.length();
        if (avgLen < 1e-4) {
          offsetDir = n2.clone();
        } else {
          offsetDir = avg.divideScalar(avgLen);
          const dot = Math.max(0.35, offsetDir.dot(n1));
          miterLen = Math.min(halfW * 2.2, halfW / dot);
        }
      } else {
        offsetDir = (n2 || n1 || new THREE.Vector2(0, 1)).clone();
      }

      leftPts.push(new THREE.Vector2(pCurr.x + offsetDir.x * miterLen, pCurr.y + offsetDir.y * miterLen));
      rightPts.push(new THREE.Vector2(pCurr.x - offsetDir.x * miterLen, pCurr.y - offsetDir.y * miterLen));
    }

    if (isClosed && n >= 3) {
      // Closed ring: outer boundary + inner hole so ExtrudeGeometry produces a clean hollow ring!
      const areaLeft = Math.abs(THREE.ShapeUtils.area(leftPts));
      const areaRight = Math.abs(THREE.ShapeUtils.area(rightPts));
      const outer = areaLeft >= areaRight ? leftPts : rightPts;
      const inner = areaLeft >= areaRight ? rightPts : leftPts;

      const shape = new THREE.Shape();
      shape.moveTo(outer[0].x, outer[0].y);
      for (let i = 1; i < outer.length; i++) shape.lineTo(outer[i].x, outer[i].y);
      shape.closePath();

      if (areaLeft > 1e-4 && areaRight > 1e-4 && Math.min(areaLeft, areaRight) > 1e-4) {
        const hole = new THREE.Path();
        hole.moveTo(inner[0].x, inner[0].y);
        for (let i = 1; i < inner.length; i++) hole.lineTo(inner[i].x, inner[i].y);
        hole.closePath();
        shape.holes.push(hole);
      }
      shapes.push(shape);
    } else {
      // Open path: single closed ribbon polygon (left edge forward + right edge backward)
      const shape = new THREE.Shape();
      shape.moveTo(leftPts[0].x, leftPts[0].y);
      for (let i = 1; i < leftPts.length; i++) shape.lineTo(leftPts[i].x, leftPts[i].y);
      for (let i = rightPts.length - 1; i >= 0; i--) shape.lineTo(rightPts[i].x, rightPts[i].y);
      shape.closePath();
      shapes.push(shape);
    }
  });

  return shapes;
}

// =========================================================================
// SHAPE SERIALIZATION INTO CANONICAL CENTERED SVG XML
// =========================================================================

function computeShapesBounds(shapes, curveDivisions = 18) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let totalArea = 0;

  shapes.forEach((sh) => {
    const pts = sh.getPoints(curveDivisions);
    if (pts.length >= 3) {
      totalArea += Math.abs(THREE.ShapeUtils.area(pts));
    }
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    if (Array.isArray(sh.holes)) {
      sh.holes.forEach((h) => {
        const hPts = h.getPoints(Math.max(8, Math.floor(curveDivisions * 0.7)));
        for (let i = 0; i < hPts.length; i++) {
          const p = hPts[i];
          if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
          if (p.x < minX) minX = p.x;
          if (p.y < minY) minY = p.y;
          if (p.x > maxX) maxX = p.x;
          if (p.y > maxY) maxY = p.y;
        }
      });
    }
  });

  if (!Number.isFinite(minX) || !Number.isFinite(maxX)) {
    return null;
  }

  return {
    minX,
    minY,
    maxX,
    maxY,
    width: Math.max(0, maxX - minX),
    height: Math.max(0, maxY - minY),
    centerX: (minX + maxX) * 0.5,
    centerY: (minY + maxY) * 0.5,
    area: totalArea
  };
}

function serializeCurvePathToD(curvePath, centerX, centerY, svgToCanonicalScale) {
  const fmt = (n) => Number(n.toFixed(3));
  const tx = (x) => fmt((x - centerX) * svgToCanonicalScale);
  const ty = (y) => fmt((y - centerY) * svgToCanonicalScale);

  const curves = curvePath?.curves || [];
  if (curves.length === 0) {
    const pts = curvePath?.getPoints ? curvePath.getPoints(16) : [];
    if (pts.length < 3) return '';
    let d = `M ${tx(pts[0].x)} ${ty(pts[0].y)}`;
    for (let i = 1; i < pts.length; i++) {
      d += ` L ${tx(pts[i].x)} ${ty(pts[i].y)}`;
    }
    return `${d} Z`;
  }

  let d = '';
  let started = false;
  for (let i = 0; i < curves.length; i++) {
    const c = curves[i];
    if (c.isLineCurve) {
      if (!started) {
        d += `M ${tx(c.v1.x)} ${ty(c.v1.y)}`;
        started = true;
      }
      d += ` L ${tx(c.v2.x)} ${ty(c.v2.y)}`;
    } else if (c.isCubicBezierCurve) {
      if (!started) {
        d += `M ${tx(c.v0.x)} ${ty(c.v0.y)}`;
        started = true;
      }
      d += ` C ${tx(c.v1.x)} ${ty(c.v1.y)} ${tx(c.v2.x)} ${ty(c.v2.y)} ${tx(c.v3.x)} ${ty(c.v3.y)}`;
    } else if (c.isQuadraticBezierCurve) {
      if (!started) {
        d += `M ${tx(c.v0.x)} ${ty(c.v0.y)}`;
        started = true;
      }
      d += ` Q ${tx(c.v1.x)} ${ty(c.v1.y)} ${tx(c.v2.x)} ${ty(c.v2.y)}`;
    } else {
      const sampled = c.getPoints(12);
      if (sampled.length > 0) {
        if (!started) {
          d += `M ${tx(sampled[0].x)} ${ty(sampled[0].y)}`;
          started = true;
        }
        for (let k = 1; k < sampled.length; k++) {
          d += ` L ${tx(sampled[k].x)} ${ty(sampled[k].y)}`;
        }
      }
    }
  }
  return started ? `${d} Z` : '';
}

function serializeShapesToCanonicalSvg(shapes, bounds, globalScale, fillColor = '#38bdf8') {
  // 100 canonical SVG units = 1.0 meter
  const svgToCanonical = globalScale * CANONICAL_SVG_UNIT_SCALE;
  const pathParts = [];

  shapes.forEach((sh) => {
    const outerD = serializeCurvePathToD(sh, bounds.centerX, bounds.centerY, svgToCanonical);
    if (!outerD) return;
    let combinedD = outerD;
    if (Array.isArray(sh.holes) && sh.holes.length > 0) {
      sh.holes.forEach((hole) => {
        const holeD = serializeCurvePathToD(hole, bounds.centerX, bounds.centerY, svgToCanonical);
        if (holeD) combinedD += ` ${holeD}`;
      });
    }
    pathParts.push(`<path d="${combinedD}" fill="${fillColor}" fill-rule="evenodd"/>`);
  });

  const w = Math.max(1, Number((bounds.width * svgToCanonical).toFixed(2)));
  const h = Math.max(1, Number((bounds.height * svgToCanonical).toFixed(2)));
  const halfW = Number((w * 0.5).toFixed(2));
  const halfH = Number((h * 0.5).toFixed(2));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-halfW} ${-halfH} ${w} ${h}">${pathParts.join('')}</svg>`;
}

function extractReadableElementName(pathNode, index, kind) {
  if (!pathNode) return `${kind === 'stroke' ? 'Outline' : 'Layer'} ${index + 1}`;

  const directId =
    pathNode.getAttribute?.('id') ||
    pathNode.getAttribute?.('data-name') ||
    pathNode.getAttribute?.('aria-label') ||
    '';
  if (directId && !/^path\d*$/i.test(directId) && !/^svg_\d+$/i.test(directId)) {
    return directId.replace(/[_-]+/g, ' ').trim();
  }

  // Check nearest parent <g id="...">
  let parent = pathNode.parentNode;
  let hops = 0;
  while (parent && hops < 3) {
    const tag = (parent.tagName || '').toLowerCase();
    if (tag === 'g') {
      const gId = parent.getAttribute?.('id') || parent.getAttribute?.('data-name') || '';
      if (gId && !/^g\d*$/i.test(gId)) {
        return gId.replace(/[_-]+/g, ' ').trim();
      }
    }
    parent = parent.parentNode;
    hops++;
  }

  const tag = (pathNode.tagName || 'shape').toLowerCase();
  const prettyTag =
    tag === 'circle' ? 'Circle'
      : tag === 'ellipse' ? 'Ellipse'
        : tag === 'rect' ? 'Panel'
          : tag === 'polygon' ? 'Polygon'
            : tag === 'polyline' || tag === 'line' ? 'Stroke'
              : kind === 'stroke' ? 'Outline' : 'Shape';
  return `${prettyTag} ${index + 1}`;
}

function extractGroupHint(pathNode) {
  let parent = pathNode?.parentNode;
  let hops = 0;
  while (parent && hops < 4) {
    if ((parent.tagName || '').toLowerCase() === 'g') {
      const gid = parent.getAttribute?.('id') || parent.getAttribute?.('data-name');
      if (gid) return gid;
    }
    parent = parent.parentNode;
    hops++;
  }
  return '';
}

// =========================================================================
// MAIN MULTI-LAYER 3D SVG DECOMPOSITION ENGINE
// =========================================================================

/**
 * Parses any 2D SVG (simple icon or complex multi-color/gradient/stroked illustration)
 * into properly ordered, colored, Z-stepped 3D layer descriptors ready for live preview
 * and grouped scene import.
 */
export function decomposeSvgTo3DLayers(rawSvgStr, options = {}) {
  const {
    targetSize = 1.0,
    baseDepth = 0.14,
    layerStepZ = 0.025,
    reliefStyle = 'layered', // 'layered' | 'plaque' | 'floating' | 'doubleSided' | 'flat'
    groupingMode = 'smart', // 'smart' | 'color' | 'element'
    includeStrokes = true,
    skipBackground = false,
    invertY = true,
    bevelEnabled = true,
    bevelThickness = 0.015,
    bevelSize = 0.012,
    bevelSegments = 3,
    curveSegments = 20,
    maxLayers = 24,
    fallbackColor = '#38bdf8'
  } = options;

  const emptyResult = (error) => ({
    isValid: false,
    error,
    layers: [],
    totalRawPaths: 0,
    totalShapes: 0,
    hasBackgroundRect: false,
    isMultiLayer: false,
    globalWidth: 0,
    globalHeight: 0,
    globalScale: 1
  });

  if (!rawSvgStr || typeof rawSvgStr !== 'string' || !rawSvgStr.trim()) {
    return emptyResult('SVG code is empty.');
  }

  try {
    const { xml, viewBox } = preprocessSvgMarkup(rawSvgStr);
    if (!xml) return emptyResult('Could not extract valid SVG markup.');

    const loader = new SVGLoader();
    const svgData = loader.parse(xml);
    if (!svgData || !Array.isArray(svgData.paths) || svgData.paths.length === 0) {
      return emptyResult('No vector paths or shapes found in SVG.');
    }

    const rawEntries = [];
    let rawIdx = 0;

    svgData.paths.forEach((p) => {
      const style = p.userData?.style || {};
      const node = p.userData?.node || null;
      const baseOpacity = style.opacity !== undefined ? Number(style.opacity) : 1.0;
      if (baseOpacity <= 0.005) return;

      const fillStr = style.fill !== undefined ? String(style.fill).trim().toLowerCase() : '';
      const fillOpacity = (style.fillOpacity !== undefined ? Number(style.fillOpacity) : 1.0) * baseOpacity;
      const strokeStr = style.stroke !== undefined ? String(style.stroke).trim().toLowerCase() : 'none';
      const strokeOpacity = (style.strokeOpacity !== undefined ? Number(style.strokeOpacity) : 1.0) * baseOpacity;
      const strokeWidth = Number(style.strokeWidth ?? 1);

      const hasFill = fillStr !== 'none' && fillStr !== 'transparent' && fillOpacity > 0.01;
      const hasStroke = includeStrokes && strokeStr && strokeStr !== 'none' && strokeStr !== 'transparent' && strokeOpacity > 0.01 && strokeWidth > 0;

      const groupHint = extractGroupHint(node);
      const tagName = (node?.tagName || '').toLowerCase();

      // 1. Fill Geometry
      if (hasFill) {
        let fillShapes = [];
        try {
          fillShapes = SVGLoader.createShapes(p) || [];
        } catch {
          fillShapes = [];
        }
        // Fallback for closed polygons where createShapes returned empty
        if (fillShapes.length === 0 && !hasStroke && Array.isArray(p.subPaths)) {
          p.subPaths.forEach((sp) => {
            const pts = sp.getPoints(16);
            if (pts.length >= 3) {
              const sh = new THREE.Shape();
              sh.moveTo(pts[0].x, pts[0].y);
              for (let k = 1; k < pts.length; k++) sh.lineTo(pts[k].x, pts[k].y);
              sh.closePath();
              fillShapes.push(sh);
            }
          });
        }

        if (fillShapes.length > 0) {
          const bounds = computeShapesBounds(fillShapes);
          if (bounds && (bounds.width > 1e-4 || bounds.height > 1e-4)) {
            const hexColor =
              normalizeHexColor(style.fill) ||
              (p.color ? `#${p.color.getHexString()}` : fallbackColor);
            rawEntries.push({
              order: rawIdx++,
              kind: 'fill',
              tagName,
              groupHint,
              name: extractReadableElementName(node, rawEntries.length, 'fill'),
              color: hexColor,
              opacity: Math.max(0.05, Math.min(1, fillOpacity)),
              shapes: fillShapes,
              bounds
            });
          }
        }
      }

      // 2. Stroke Geometry (turns outline paths, rings, borders & line-art into real 3D ribbons!)
      if (hasStroke && Array.isArray(p.subPaths) && p.subPaths.length > 0) {
        const strokeShapes = buildStrokeShapesFromSubPaths(p.subPaths, strokeWidth, curveSegments);
        if (strokeShapes.length > 0) {
          const bounds = computeShapesBounds(strokeShapes);
          if (bounds && (bounds.width > 1e-4 || bounds.height > 1e-4)) {
            const strokeHex = normalizeHexColor(style.stroke, fallbackColor) || fallbackColor;
            rawEntries.push({
              order: rawIdx++,
              kind: 'stroke',
              tagName,
              groupHint,
              name: `${extractReadableElementName(node, rawEntries.length, 'stroke')}${hasFill ? ' Outline' : ''}`,
              color: strokeHex,
              opacity: Math.max(0.05, Math.min(1, strokeOpacity)),
              shapes: strokeShapes,
              bounds
            });
          }
        }
      }
    });

    if (rawEntries.length === 0) {
      return emptyResult('Could not resolve any visible filled or stroked shapes from SVG.');
    }

    // Compute overall global bounding box across all visible entries
    let gMinX = Infinity;
    let gMinY = Infinity;
    let gMaxX = -Infinity;
    let gMaxY = -Infinity;
    rawEntries.forEach((e) => {
      if (e.bounds.minX < gMinX) gMinX = e.bounds.minX;
      if (e.bounds.minY < gMinY) gMinY = e.bounds.minY;
      if (e.bounds.maxX > gMaxX) gMaxX = e.bounds.maxX;
      if (e.bounds.maxY > gMaxY) gMaxY = e.bounds.maxY;
    });

    const globalW = Math.max(1e-4, gMaxX - gMinX);
    const globalH = Math.max(1e-4, gMaxY - gMinY);
    const globalArea = globalW * globalH;
    const vbArea = viewBox ? viewBox.width * viewBox.height : globalArea;

    // Detect full-canvas background rectangle (first element covering >= 90% of canvas)
    let hasBackgroundRect = false;
    if (rawEntries.length > 1) {
      const first = rawEntries[0];
      const covGlobal = (first.bounds.width * first.bounds.height) / globalArea;
      const covVb = (first.bounds.width * first.bounds.height) / Math.max(1e-4, vbArea);
      if (
        first.kind === 'fill' &&
        (first.tagName === 'rect' || first.tagName === 'path') &&
        (covGlobal >= 0.92 || covVb >= 0.92) &&
        first.bounds.area / Math.max(1e-4, first.bounds.width * first.bounds.height) >= 0.9
      ) {
        first.isBackground = true;
        if (!first.name || /^Panel 1$/i.test(first.name)) {
          first.name = 'Background Plate';
        }
        hasBackgroundRect = true;
      }
    }

    const filteredEntries = skipBackground
      ? rawEntries.filter((e) => !e.isBackground)
      : rawEntries;

    const workingEntries = filteredEntries.length > 0 ? filteredEntries : rawEntries;

    // Recompute tight global bounds after optional background skip
    gMinX = Infinity;
    gMinY = Infinity;
    gMaxX = -Infinity;
    gMaxY = -Infinity;
    workingEntries.forEach((e) => {
      if (e.bounds.minX < gMinX) gMinX = e.bounds.minX;
      if (e.bounds.minY < gMinY) gMinY = e.bounds.minY;
      if (e.bounds.maxX > gMaxX) gMaxX = e.bounds.maxX;
      if (e.bounds.maxY > gMaxY) gMaxY = e.bounds.maxY;
    });
    const effW = Math.max(1e-4, gMaxX - gMinX);
    const effH = Math.max(1e-4, gMaxY - gMinY);
    const effCenterX = (gMinX + gMaxX) * 0.5;
    const effCenterY = (gMinY + gMaxY) * 0.5;
    const globalScale = Math.max(0.0001, Number(targetSize || 1.0) / Math.max(effW, effH));

    // Group entries according to requested groupingMode
    let groupedLayers = [];

    if (groupingMode === 'element') {
      groupedLayers = workingEntries.map((e) => ({
        name: e.name,
        color: e.color,
        opacity: e.opacity,
        kind: e.kind,
        isBackground: Boolean(e.isBackground),
        order: e.order,
        shapes: [...e.shapes]
      }));
    } else if (groupingMode === 'color') {
      const byColor = new Map();
      workingEntries.forEach((e) => {
        const key = `${e.color.toLowerCase()}_${e.opacity.toFixed(2)}_${e.isBackground ? 'bg' : 'fg'}`;
        if (!byColor.has(key)) {
          byColor.set(key, {
            name: e.isBackground ? 'Background Plate' : e.name,
            color: e.color,
            opacity: e.opacity,
            kind: e.kind,
            isBackground: Boolean(e.isBackground),
            orderSum: e.order,
            count: 1,
            firstOrder: e.order,
            shapes: [...e.shapes]
          });
        } else {
          const bucket = byColor.get(key);
          bucket.shapes.push(...e.shapes);
          bucket.orderSum += e.order;
          bucket.count += 1;
        }
      });
      groupedLayers = Array.from(byColor.values())
        .sort((a, b) => {
          if (a.isBackground !== b.isBackground) return a.isBackground ? -1 : 1;
          return (a.orderSum / a.count) - (b.orderSum / b.count);
        })
        .map((b) => ({
          name: b.count > 1 ? `${b.name} (${b.count})` : b.name,
          color: b.color,
          opacity: b.opacity,
          kind: b.kind,
          isBackground: b.isBackground,
          order: b.firstOrder,
          shapes: b.shapes
        }));
    } else {
      // 'smart': Merge consecutive entries that share the exact same color + opacity + kind (preserving exact painter's order!)
      // Also merges same-color entries in the same <g> when they don't overlap an intervening different-colored shape.
      workingEntries.forEach((e) => {
        const prev = groupedLayers[groupedLayers.length - 1];
        const canMergeWithPrev =
          prev &&
          !e.isBackground &&
          !prev.isBackground &&
          prev.color.toLowerCase() === e.color.toLowerCase() &&
          Math.abs(prev.opacity - e.opacity) < 0.05 &&
          prev.kind === e.kind &&
          (prev.groupHint === e.groupHint || (!prev.groupHint && !e.groupHint));

        if (canMergeWithPrev) {
          prev.shapes.push(...e.shapes);
          prev.mergedCount = (prev.mergedCount || 1) + 1;
        } else {
          groupedLayers.push({
            name: e.name,
            color: e.color,
            opacity: e.opacity,
            kind: e.kind,
            groupHint: e.groupHint,
            isBackground: Boolean(e.isBackground),
            order: e.order,
            mergedCount: 1,
            shapes: [...e.shapes]
          });
        }
      });

      // If an ultra-complex illustration still exceeds maxLayers, consolidate by color palette cleanly
      const cap = Math.max(4, Math.min(48, Number(maxLayers) || 24));
      if (groupedLayers.length > cap) {
        const consolidated = new Map();
        groupedLayers.forEach((l) => {
          const key = `${l.color.toLowerCase()}_${l.isBackground ? 'bg' : 'fg'}`;
          if (!consolidated.has(key)) {
            consolidated.set(key, { ...l, shapes: [...l.shapes], orderSum: l.order, cnt: 1 });
          } else {
            const c = consolidated.get(key);
            c.shapes.push(...l.shapes);
            c.orderSum += l.order;
            c.cnt += 1;
          }
        });
        groupedLayers = Array.from(consolidated.values())
          .sort((a, b) => (a.isBackground !== b.isBackground ? (a.isBackground ? -1 : 1) : (a.orderSum / a.cnt) - (b.orderSum / b.cnt)))
          .slice(0, cap);
      }
    }

    // Build final 3D Layer descriptors with exact shared-frame XY positions & relief Z-stepping
    const layerCount = groupedLayers.length;
    const stepZ = Math.max(0.002, Number(layerStepZ ?? 0.025));
    const safeBaseDepth = Math.max(0.01, Number(baseDepth ?? 0.14));
    const ySign = invertY ? -1 : 1;

    const finalLayers = [];
    let totalShapes = 0;

    groupedLayers.forEach((layer, idx) => {
      const bounds = computeShapesBounds(layer.shapes);
      if (!bounds || (bounds.width < 1e-5 && bounds.height < 1e-5)) return;

      totalShapes += layer.shapes.length;
      const tNorm = layerCount > 1 ? idx / (layerCount - 1) : 0;

      // Compute layer-specific Z position & extrusion depth based on reliefStyle
      let layerDepth = safeBaseDepth;
      let relPosZ = 0;

      if (layerCount === 1) {
        layerDepth = safeBaseDepth;
        relPosZ = 0;
      } else if (reliefStyle === 'plaque') {
        if (idx === 0) {
          layerDepth = safeBaseDepth;
          relPosZ = 0;
        } else {
          // Subsequent layers rise proudly out of the front face (+Z) of the plaque base
          layerDepth = Math.max(0.015, safeBaseDepth * (0.45 - 0.18 * tNorm));
          const frontFaceBase = safeBaseDepth * 0.5;
          relPosZ = frontFaceBase + (idx - 1) * stepZ + layerDepth * 0.35;
        }
      } else if (reliefStyle === 'floating') {
        layerDepth = Math.max(0.015, safeBaseDepth * 0.45);
        const totalSpan = (layerCount - 1) * (layerDepth + stepZ * 1.6);
        relPosZ = idx * (layerDepth + stepZ * 1.6) - totalSpan * 0.5;
      } else if (reliefStyle === 'doubleSided') {
        // Symmetric extrusion: base sits in the middle, each subsequent layer grows slightly thicker in Z so it protrudes on BOTH front & back!
        layerDepth = safeBaseDepth + idx * stepZ * 1.5;
        relPosZ = 0;
      } else if (reliefStyle === 'flat') {
        layerDepth = safeBaseDepth;
        relPosZ = idx * 0.003;
      } else {
        // 'layered' (default): Base layers are solid; foreground details step cleanly forward along +Z with tapered crisp thickness
        const isBase = layer.isBackground || idx === 0;
        layerDepth = isBase
          ? safeBaseDepth
          : Math.max(0.018, safeBaseDepth * (0.72 - 0.32 * tNorm));
        // Align front face progressively forward by stepZ per layer so every detail is unmistakably proud in 3D!
        const baseFront = safeBaseDepth * 0.5;
        const desiredFront = baseFront + idx * stepZ;
        relPosZ = desiredFront - layerDepth * 0.5;
      }

      const relPosX = (bounds.centerX - effCenterX) * globalScale;
      const relPosY = (bounds.centerY - effCenterY) * globalScale * ySign;

      // Clamp bevel safely to this layer's actual 3D meter dimensions so thin strokes/details never self-intersect
      const layerMeterW = bounds.width * globalScale;
      const layerMeterH = bounds.height * globalScale;
      const minLayerSpan = Math.max(0.004, Math.min(layerMeterW, layerMeterH));
      const safeBevelSize = bevelEnabled
        ? Math.min(Number(bevelSize) || 0.012, minLayerSpan * 0.18, layerDepth * 0.35)
        : 0;
      const safeBevelThickness = bevelEnabled
        ? Math.min(Number(bevelThickness) || 0.015, layerDepth * 0.4)
        : 0;

      const canonicalSvg = serializeShapesToCanonicalSvg(layer.shapes, bounds, globalScale, layer.color);

      finalLayers.push({
        id: `svglayer_${idx}`,
        index: idx,
        name: layer.name || `Layer ${idx + 1}`,
        kind: layer.kind,
        color: layer.color,
        opacity: layer.opacity,
        isBackground: Boolean(layer.isBackground),
        shapeCount: layer.shapes.length,
        enabled: true,
        canonicalSvg,
        scaleFactor: 1 / CANONICAL_SVG_UNIT_SCALE,
        relPosX: Number(relPosX.toFixed(4)),
        relPosY: Number(relPosY.toFixed(4)),
        relPosZ: Number(relPosZ.toFixed(4)),
        depth: Number(layerDepth.toFixed(4)),
        bevelEnabled: Boolean(bevelEnabled && safeBevelSize >= 0.001),
        bevelSize: Number(safeBevelSize.toFixed(4)),
        bevelThickness: Number(safeBevelThickness.toFixed(4)),
        bevelSegments: Math.max(1, Math.min(8, Number(bevelSegments) || 3)),
        widthMeters: Number(layerMeterW.toFixed(4)),
        heightMeters: Number(layerMeterH.toFixed(4))
      });
    });

    if (finalLayers.length === 0) {
      return emptyResult('No valid 3D layer geometry could be constructed.');
    }

    // Center Z-stack around 0 so the 3D SVG rotates cleanly around its middle!
    if (finalLayers.length > 1) {
      let minZ = Infinity;
      let maxZ = -Infinity;
      finalLayers.forEach((l) => {
        minZ = Math.min(minZ, l.relPosZ - l.depth * 0.5);
        maxZ = Math.max(maxZ, l.relPosZ + l.depth * 0.5);
      });
      const midZ = (minZ + maxZ) * 0.5;
      finalLayers.forEach((l) => {
        l.relPosZ = Number((l.relPosZ - midZ).toFixed(4));
      });
    }

    return {
      isValid: true,
      error: null,
      layers: finalLayers,
      totalRawPaths: svgData.paths.length,
      totalShapes,
      hasBackgroundRect,
      isMultiLayer: finalLayers.length > 1,
      globalWidth: Number((effW * globalScale).toFixed(4)),
      globalHeight: Number((effH * globalScale).toFixed(4)),
      globalScale,
      processedXml: xml
    };
  } catch (err) {
    return emptyResult(err?.message || 'SVG parse error.');
  }
}
