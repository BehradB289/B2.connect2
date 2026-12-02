import type { Point2D, WhiteboardElement } from './types';

/**
 * Simplifies raw freehand points using minimum distance threshold to keep WebSocket payloads compact.
 */
export function simplifyPoints(points: Point2D[], minDistance = 2.5): Point2D[] {
  if (points.length <= 2) return points;
  const result: Point2D[] = [points[0]];
  let last = points[0];
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i];
    if (Math.hypot(p.x - last.x, p.y - last.y) >= minDistance) {
      result.push(p);
      last = p;
    }
  }
  result.push(points[points.length - 1]);
  return result;
}

/**
 * Computes quadratic Bezier midpoint segments for silky smooth freehand rendering.
 */
export function computeSmoothSegments(
  points: Point2D[]
): Array<{ cp: Point2D; end: Point2D }> {
  if (points.length < 2) return [];
  const segments: Array<{ cp: Point2D; end: Point2D }> = [];
  for (let i = 1; i < points.length - 1; i++) {
    const mid: Point2D = {
      x: (points[i].x + points[i + 1].x) / 2,
      y: (points[i].y + points[i + 1].y) / 2,
    };
    segments.push({ cp: points[i], end: mid });
  }
  const last = points[points.length - 1];
  segments.push({ cp: last, end: last });
  return segments;
}

function pointToSegmentDist(p: Point2D, a: Point2D, b: Point2D): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/**
 * Hit-tests a whiteboard element for the object-level eraser.
 */
export function hitTestElement(
  el: WhiteboardElement,
  pt: Point2D,
  tolerance = 14
): boolean {
  if (!el.points.length) return false;
  if (el.tool === 'text') {
    const origin = el.points[0];
    const estWidth = Math.max(60, (el.text?.length ?? 4) * ((el.fontSize ?? 20) * 0.65));
    const estHeight = (el.fontSize ?? 20) * 1.4;
    return (
      pt.x >= origin.x - tolerance &&
      pt.x <= origin.x + estWidth + tolerance &&
      pt.y >= origin.y - estHeight - tolerance &&
      pt.y <= origin.y + tolerance
    );
  }

  if (el.tool === 'rect' || el.tool === 'circle' || el.tool === 'triangle' || el.tool === 'axis') {
    const a = el.points[0];
    const b = el.points[el.points.length - 1] ?? a;
    const minX = Math.min(a.x, b.x) - tolerance;
    const maxX = Math.max(a.x, b.x) + tolerance;
    const minY = Math.min(a.y, b.y) - tolerance;
    const maxY = Math.max(a.y, b.y) + tolerance;
    return pt.x >= minX && pt.x <= maxX && pt.y >= minY && pt.y <= maxY;
  }

  if (el.points.length === 1) {
    return Math.hypot(pt.x - el.points[0].x, pt.y - el.points[0].y) <= tolerance + el.width;
  }

  for (let i = 0; i < el.points.length - 1; i++) {
    if (pointToSegmentDist(pt, el.points[i], el.points[i + 1]) <= tolerance + el.width * 0.6) {
      return true;
    }
  }
  return false;
}

/**
 * Pure, XSS-safe LaTeX expression formatter turning common LaTeX tokens into crisp Unicode math.
 */
export function formatLatexToUnicode(expr: string): string {
  if (!expr) return '';
  const symbolMap: Record<string, string> = {
    '\\alpha': 'α',
    '\\beta': 'β',
    '\\gamma': 'γ',
    '\\delta': 'δ',
    '\\Delta': 'Δ',
    '\\theta': 'θ',
    '\\lambda': 'λ',
    '\\mu': 'μ',
    '\\pi': 'π',
    '\\sigma': 'σ',
    '\\Sigma': 'Σ',
    '\\omega': 'ω',
    '\\Omega': 'Ω',
    '\\infty': '∞',
    '\\pm': '±',
    '\\times': '×',
    '\\div': '÷',
    '\\cdot': '·',
    '\\leq': '≤',
    '\\geq': '≥',
    '\\neq': '≠',
    '\\approx': '≈',
    '\\rightarrow': '→',
    '\\Rightarrow': '⇒',
    '\\int': '∫',
    '\\sum': '∑',
    '\\prod': '∏',
    '\\partial': '∂',
    '\\forall': '∀',
    '\\exists': '∃',
    '\\in': '∈',
  };

  let out = expr;
  // Convert \frac{a}{b} -> (a)/(b)
  out = out.replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, '($1) / ($2)');
  // Convert \sqrt{x} -> √(x)
  out = out.replace(/\\sqrt\{([^{}]+)\}/g, '√($1)');

  for (const [k, v] of Object.entries(symbolMap)) {
    out = out.split(k).join(v);
  }

  // Superscripts ^2, ^3, ^n, ^{...}
  const supMap: Record<string, string> = {
    '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴',
    '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹',
    '+': '⁺', '-': '⁻', 'n': 'ⁿ', 'i': 'ⁱ',
  };
  out = out.replace(/\^\{([^{}]+)\}/g, (_, g: string) =>
    g.split('').map((c) => supMap[c] ?? c).join('')
  );
  out = out.replace(/\^([0-9ni+-])/g, (_, c: string) => supMap[c] ?? `^${c}`);

  // Subscripts _0.._9
  const subMap: Record<string, string> = {
    '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄',
    '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉',
  };
  out = out.replace(/_\{([^{}]+)\}/g, (_, g: string) =>
    g.split('').map((c) => subMap[c] ?? c).join('')
  );
  out = out.replace(/_([0-9])/g, (_, c: string) => subMap[c] ?? `_${c}`);

  return out;
}

export interface CodeToken {
  type: 'keyword' | 'string' | 'number' | 'comment' | 'plain';
  text: string;
}

const CODE_KEYWORDS = new Set([
  'function', 'const', 'let', 'var', 'return', 'if', 'else', 'for', 'while',
  'class', 'import', 'export', 'from', 'async', 'await', 'def', 'print',
  'in', 'range', 'true', 'false', 'null', 'None', 'int', 'void', 'include',
]);

/**
 * Pure XSS-safe syntax tokenizer for the collaborative Code Pad (renders as React spans, never innerHTML).
 */
export function tokenizeCodeLine(line: string): CodeToken[] {
  const tokens: CodeToken[] = [];
  const regex = /(\/\/.*$|#.*$|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\b\d+(?:\.\d+)?\b|\b[A-Za-z_]\w*\b)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'plain', text: line.slice(lastIndex, match.index) });
    }
    const word = match[0];
    if (word.startsWith('//') || word.startsWith('#')) {
      tokens.push({ type: 'comment', text: word });
    } else if (word.startsWith('"') || word.startsWith("'")) {
      tokens.push({ type: 'string', text: word });
    } else if (/^\d/.test(word)) {
      tokens.push({ type: 'number', text: word });
    } else if (CODE_KEYWORDS.has(word)) {
      tokens.push({ type: 'keyword', text: word });
    } else {
      tokens.push({ type: 'plain', text: word });
    }
    lastIndex = regex.lastIndex;
  }
  if (lastIndex < line.length) {
    tokens.push({ type: 'plain', text: line.slice(lastIndex) });
  }
  return tokens;
}
