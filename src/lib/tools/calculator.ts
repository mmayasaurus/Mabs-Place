// Safe math parser, tip splitter, cooking converter, woodworking & yarn/sewing tools.

// ---------------------------------------------------------------------------
// 1. Safe Recursive-Descent Math Evaluator (zero eval / Function)
// ---------------------------------------------------------------------------

type Token =
  | { type: 'number'; value: number }
  | { type: 'op'; value: '+' | '-' | '*' | '/' }
  | { type: 'lparen' }
  | { type: 'rparen' }
  | { type: 'percent' };

function tokenizeMath(input: string): Token[] | null {
  const normalized = input
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/,/g, '');
  const tokens: Token[] = [];
  let i = 0;

  while (i < normalized.length) {
    const ch = normalized[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let raw = '';
      let dots = 0;
      while (i < normalized.length && /[0-9.]/.test(normalized[i])) {
        if (normalized[i] === '.') dots += 1;
        if (dots > 1) return null;
        raw += normalized[i];
        i += 1;
      }
      const value = Number(raw);
      if (!Number.isFinite(value)) return null;
      tokens.push({ type: 'number', value });
      continue;
    }
    if (ch === '+' || ch === '-' || ch === '*' || ch === '/') {
      tokens.push({ type: 'op', value: ch });
      i += 1;
      continue;
    }
    if (ch === '(') {
      tokens.push({ type: 'lparen' });
      i += 1;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen' });
      i += 1;
      continue;
    }
    if (ch === '%') {
      tokens.push({ type: 'percent' });
      i += 1;
      continue;
    }
    return null;
  }

  return tokens;
}

export function formatCleanNumber(value: number, maxDecimals = 6): string {
  if (!Number.isFinite(value)) return 'Error';
  const rounded =
    Math.abs(value) < 1e-12
      ? 0
      : Number(value.toFixed(maxDecimals));
  return rounded.toLocaleString('en-US', {
    maximumFractionDigits: maxDecimals,
  });
}

export function evaluateMathExpression(
  input: string
): { ok: true; value: number; formatted: string } | { ok: false; error: string } {
  const trimmed = input.trim();
  if (!trimmed) {
    return { ok: false, error: 'Enter a math expression.' };
  }
  const tokens = tokenizeMath(trimmed);
  if (!tokens || tokens.length === 0) {
    return { ok: false, error: 'Invalid expression.' };
  }

  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function parseExpression(): number {
    let left = parseTerm();
    while (peek()?.type === 'op' && (peek() as { value: string }).value.match(/[+-]/)) {
      const op = (consume() as { type: 'op'; value: '+' | '-' }).value;
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseTerm(): number {
    let left = parseUnary();
    while (peek()?.type === 'op' && (peek() as { value: string }).value.match(/[*/]/)) {
      const op = (consume() as { type: 'op'; value: '*' | '/' }).value;
      const right = parseUnary();
      if (op === '/') {
        if (right === 0) {
          throw new Error('Cannot divide by zero.');
        }
        left /= right;
      } else {
        left *= right;
      }
    }
    return left;
  }

  function parseUnary(): number {
    const next = peek();
    if (next?.type === 'op' && next.value === '-') {
      consume();
      return -parseUnary();
    }
    if (next?.type === 'op' && next.value === '+') {
      consume();
      return parseUnary();
    }
    return parsePostfix();
  }

  function parsePostfix(): number {
    let value = parsePrimary();
    while (peek()?.type === 'percent') {
      consume();
      value /= 100;
    }
    return value;
  }

  function parsePrimary(): number {
    const next = peek();
    if (!next) {
      throw new Error('Incomplete expression.');
    }
    if (next.type === 'number') {
      consume();
      return next.value;
    }
    if (next.type === 'lparen') {
      consume();
      const inner = parseExpression();
      if (peek()?.type !== 'rparen') {
        throw new Error('Missing closing parenthesis.');
      }
      consume();
      return inner;
    }
    throw new Error('Invalid expression.');
  }

  try {
    const value = parseExpression();
    if (pos !== tokens.length) {
      return { ok: false, error: 'Invalid expression.' };
    }
    if (!Number.isFinite(value)) {
      return { ok: false, error: 'Result is out of range.' };
    }
    return { ok: true, value, formatted: formatCleanNumber(value, 8) };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Invalid expression.',
    };
  }
}

// ---------------------------------------------------------------------------
// 2. Tip & Bill Split Calculator
// ---------------------------------------------------------------------------

export interface TipResult {
  tipAmount: number;
  totalAmount: number;
  perPerson: number;
  tipPerPerson: number;
}

export function calculateTip(
  bill: number,
  tipPercent: number,
  splitCount: number,
  roundUpPerPerson = false
): TipResult {
  const safeBill = Number.isFinite(bill) && bill > 0 ? bill : 0;
  const safeTipPct = Number.isFinite(tipPercent) && tipPercent >= 0 ? tipPercent : 0;
  const safeSplit =
    Number.isFinite(splitCount) && splitCount >= 1 ? Math.round(splitCount) : 1;

  const rawTip = safeBill * (safeTipPct / 100);
  const rawTotal = safeBill + rawTip;
  const rawPerPerson = rawTotal / safeSplit;
  const perPerson = roundUpPerPerson ? Math.ceil(rawPerPerson) : rawPerPerson;
  const totalAmount = roundUpPerPerson ? perPerson * safeSplit : rawTotal;
  const tipAmount = Math.max(0, totalAmount - safeBill);

  return {
    tipAmount,
    totalAmount,
    perPerson,
    tipPerPerson: tipAmount / safeSplit,
  };
}

// ---------------------------------------------------------------------------
// 3. Cooking & Baking Converter (ingredient-aware + recipe scaler)
// ---------------------------------------------------------------------------

export type CookingUnit =
  | 'cup'
  | 'tbsp'
  | 'tsp'
  | 'fl_oz'
  | 'ml'
  | 'l'
  | 'g'
  | 'oz'
  | 'lb';

export interface CookingIngredient {
  id: string;
  label: string;
  gramsPerCup: number;
}

export const COOKING_INGREDIENTS: readonly CookingIngredient[] = [
  { id: 'water', label: 'Water / Milk / Broth', gramsPerCup: 236.588 },
  { id: 'ap_flour', label: 'All-Purpose Flour', gramsPerCup: 120 },
  { id: 'bread_flour', label: 'Bread Flour', gramsPerCup: 127 },
  { id: 'sugar', label: 'Granulated Sugar', gramsPerCup: 200 },
  { id: 'brown_sugar', label: 'Brown Sugar (packed)', gramsPerCup: 213 },
  { id: 'butter', label: 'Butter', gramsPerCup: 227 },
  { id: 'rolled_oats', label: 'Rolled Oats', gramsPerCup: 90 },
  { id: 'honey', label: 'Honey / Maple Syrup', gramsPerCup: 340 },
  { id: 'olive_oil', label: 'Olive Oil', gramsPerCup: 216 },
  { id: 'rice', label: 'Uncooked Rice', gramsPerCup: 185 },
];

export const COOKING_UNIT_LABELS: Record<CookingUnit, string> = {
  cup: 'cup',
  tbsp: 'tbsp',
  tsp: 'tsp',
  fl_oz: 'fl oz',
  ml: 'mL',
  l: 'L',
  g: 'g',
  oz: 'oz (wt)',
  lb: 'lb',
};

const VOLUME_TO_ML: Partial<Record<CookingUnit, number>> = {
  cup: 236.588,
  tbsp: 14.7868,
  tsp: 4.92892,
  fl_oz: 29.5735,
  ml: 1,
  l: 1000,
};

const WEIGHT_TO_G: Partial<Record<CookingUnit, number>> = {
  g: 1,
  oz: 28.3495,
  lb: 453.592,
};

export function convertCookingMeasurement(input: {
  amount: number;
  fromUnit: CookingUnit;
  toUnit: CookingUnit;
  ingredientId: string;
  scale?: number;
}): number {
  const scaledAmount =
    (Number.isFinite(input.amount) ? input.amount : 0) *
    (Number.isFinite(input.scale) && (input.scale ?? 1) > 0
      ? (input.scale ?? 1)
      : 1);

  const ingredient =
    COOKING_INGREDIENTS.find((entry) => entry.id === input.ingredientId) ??
    COOKING_INGREDIENTS[0];
  const gramsPerMl = ingredient.gramsPerCup / 236.588;

  const fromMl = VOLUME_TO_ML[input.fromUnit];
  const toMl = VOLUME_TO_ML[input.toUnit];
  const fromG = WEIGHT_TO_G[input.fromUnit];
  const toG = WEIGHT_TO_G[input.toUnit];

  let grams: number;
  if (fromMl !== undefined) {
    grams = scaledAmount * fromMl * gramsPerMl;
  } else {
    grams = scaledAmount * (fromG ?? 1);
  }

  if (toMl !== undefined) {
    return grams / gramsPerMl / toMl;
  }
  return grams / (toG ?? 1);
}

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

export function formatFriendlyFraction(value: number, denominator = 8): string {
  if (!Number.isFinite(value)) return '0';
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  const whole = Math.floor(abs);
  const frac = abs - whole;
  const num = Math.round(frac * denominator);

  if (num === 0) return `${sign}${whole}`;
  if (num === denominator) return `${sign}${whole + 1}`;
  const d = gcd(num, denominator);
  const nReduced = num / d;
  const dReduced = denominator / d;
  return whole > 0
    ? `${sign}${whole} ${nReduced}/${dReduced}`
    : `${sign}${nReduced}/${dReduced}`;
}

// ---------------------------------------------------------------------------
// 4. Woodworking (fractional inches, metric, board feet)
// ---------------------------------------------------------------------------

export type WoodUnit = 'in' | 'ft' | 'mm' | 'cm';

export function parseFractionalInches(raw: string): number | null {
  const clean = raw
    .trim()
    .replace(/["”′’]/g, '')
    .replace(/\s+/g, ' ');
  if (!clean) return null;

  // Mixed fraction e.g. "1 13/16" or "-2 3/8"
  const mixed = /^(-?\d+)\s+(\d+)\s*\/\s*(\d+)$/.exec(clean);
  if (mixed) {
    const whole = Number(mixed[1]);
    const num = Number(mixed[2]);
    const den = Number(mixed[3]);
    if (!Number.isFinite(den) || den === 0) return null;
    const sign = whole < 0 || clean.startsWith('-') ? -1 : 1;
    return sign * (Math.abs(whole) + num / den);
  }

  // Simple fraction e.g. "13/16"
  const frac = /^(-?\d+)\s*\/\s*(\d+)$/.exec(clean);
  if (frac) {
    const num = Number(frac[1]);
    const den = Number(frac[2]);
    if (!Number.isFinite(den) || den === 0) return null;
    return num / den;
  }

  const decimal = Number(clean);
  return Number.isFinite(decimal) ? decimal : null;
}

export function formatFractionalInches(
  inches: number,
  denominator: 16 | 32 = 16
): string {
  return `${formatFriendlyFraction(inches, denominator)}"`;
}

export function convertWoodLength(input: {
  raw: string;
  fromUnit: WoodUnit;
}): {
  decimalInches: number;
  frac16: string;
  frac32: string;
  feetAndInches: string;
  mm: number;
  cm: number;
} | null {
  const parsed = parseFractionalInches(input.raw);
  if (parsed === null || parsed < 0) return null;

  let inches = parsed;
  if (input.fromUnit === 'ft') inches = parsed * 12;
  else if (input.fromUnit === 'mm') inches = parsed / 25.4;
  else if (input.fromUnit === 'cm') inches = parsed / 2.54;

  const totalSixteenths = Math.round(inches * 16);
  const feet = Math.floor(totalSixteenths / 192);
  const remIn = (totalSixteenths - feet * 192) / 16;

  return {
    decimalInches: inches,
    frac16: formatFractionalInches(inches, 16),
    frac32: formatFractionalInches(inches, 32),
    feetAndInches:
      feet > 0
        ? `${feet}' ${formatFractionalInches(remIn, 16)}`
        : formatFractionalInches(inches, 16),
    mm: inches * 25.4,
    cm: inches * 2.54,
  };
}

export function calculateBoardFeet(input: {
  thicknessIn: number;
  widthIn: number;
  lengthFt: number;
  quantity?: number;
  pricePerBf?: number;
}): { boardFeet: number; totalCost: number } {
  const t = Math.max(0, Number.isFinite(input.thicknessIn) ? input.thicknessIn : 0);
  const w = Math.max(0, Number.isFinite(input.widthIn) ? input.widthIn : 0);
  const l = Math.max(0, Number.isFinite(input.lengthFt) ? input.lengthFt : 0);
  const safeQty = Number.isFinite(input.quantity) ? (input.quantity ?? 1) : 1;
  const qty = Math.max(1, Math.round(safeQty));
  const price = Math.max(0, Number.isFinite(input.pricePerBf) ? (input.pricePerBf ?? 0) : 0);

  const boardFeet = ((t * w * l) / 12) * qty;
  return { boardFeet, totalCost: boardFeet * price };
}

// ---------------------------------------------------------------------------
// 5. Sewing & Yarn Spinning
// ---------------------------------------------------------------------------

export function convertYarnLength(
  value: number,
  fromUnit: 'yd' | 'm'
): { yards: number; meters: number; feet: number; inches: number } {
  const safe = Number.isFinite(value) && value >= 0 ? value : 0;
  const meters = fromUnit === 'm' ? safe : safe * 0.9144;
  const yards = meters / 0.9144;
  return {
    yards,
    meters,
    feet: yards * 3,
    inches: yards * 36,
  };
}

export interface WpiClassification {
  weight: string;
  needleRange: string;
  hookRange: string;
}

export function classifyWpi(wpi: number): WpiClassification {
  if (wpi >= 18) {
    return {
      weight: 'Lace / Thread',
      needleRange: 'US 000–1 (1.5–2.25 mm)',
      hookRange: 'B-1 (2.25 mm) or steel',
    };
  }
  if (wpi >= 14) {
    return {
      weight: 'Fingering / Sock',
      needleRange: 'US 1–3 (2.25–3.25 mm)',
      hookRange: 'B-1 to E-4 (2.25–3.5 mm)',
    };
  }
  if (wpi >= 12) {
    return {
      weight: 'Sport / Baby',
      needleRange: 'US 3–5 (3.25–3.75 mm)',
      hookRange: 'E-4 to 7 (3.5–4.5 mm)',
    };
  }
  if (wpi >= 11) {
    return {
      weight: 'DK / Light Worsted',
      needleRange: 'US 5–7 (3.75–4.5 mm)',
      hookRange: '7 to I-9 (4.5–5.5 mm)',
    };
  }
  if (wpi >= 9) {
    return {
      weight: 'Worsted / Aran',
      needleRange: 'US 7–9 (4.5–5.5 mm)',
      hookRange: 'I-9 to K-10.5 (5.5–6.5 mm)',
    };
  }
  if (wpi >= 6) {
    return {
      weight: 'Bulky / Chunky',
      needleRange: 'US 9–11 (5.5–8 mm)',
      hookRange: 'K-10.5 to M-13 (6.5–9 mm)',
    };
  }
  return {
    weight: 'Super Bulky / Jumbo',
    needleRange: 'US 11+ (8+ mm)',
    hookRange: 'M-13+ (9+ mm)',
  };
}

export function estimateSkeinYardage(input: {
  totalWeightGrams: number;
  sampleLengthYards: number;
  sampleWeightGrams: number;
}): {
  totalYards: number;
  totalMeters: number;
  yardsPerPound: number;
  metersPer100Grams: number;
} | null {
  const totalG = input.totalWeightGrams;
  const sampleYd = input.sampleLengthYards;
  const sampleG = input.sampleWeightGrams;
  if (
    !Number.isFinite(totalG) ||
    !Number.isFinite(sampleYd) ||
    !Number.isFinite(sampleG) ||
    totalG <= 0 ||
    sampleYd <= 0 ||
    sampleG <= 0
  ) {
    return null;
  }
  const yardsPerGram = sampleYd / sampleG;
  const totalYards = totalG * yardsPerGram;
  const totalMeters = totalYards * 0.9144;
  return {
    totalYards,
    totalMeters,
    yardsPerPound: yardsPerGram * 453.592,
    metersPer100Grams: yardsPerGram * 100 * 0.9144,
  };
}

export function calculateFabricRequirement(input: {
  pieceWidthIn: number;
  pieceHeightIn: number;
  seamAllowanceIn: number;
  pieceCount: number;
  fabricWidthIn: number;
}): {
  cutWidthIn: number;
  cutHeightIn: number;
  piecesPerRow: number;
  rows: number;
  totalLengthIn: number;
  totalYards: number;
} | null {
  if (
    !Number.isFinite(input.pieceWidthIn) ||
    !Number.isFinite(input.pieceHeightIn) ||
    !Number.isFinite(input.seamAllowanceIn) ||
    !Number.isFinite(input.pieceCount) ||
    !Number.isFinite(input.fabricWidthIn)
  ) {
    return null;
  }
  const seam = Math.max(0, input.seamAllowanceIn);
  const cutWidthIn = input.pieceWidthIn + seam * 2;
  const cutHeightIn = input.pieceHeightIn + seam * 2;
  const qty = Math.max(1, Math.round(input.pieceCount));
  const boltW = input.fabricWidthIn;

  if (
    cutWidthIn <= 0 ||
    cutHeightIn <= 0 ||
    boltW <= 0 ||
    cutWidthIn > boltW
  ) {
    return null;
  }

  const piecesPerRow = Math.max(1, Math.floor(boltW / cutWidthIn));
  const rows = Math.ceil(qty / piecesPerRow);
  const totalLengthIn = rows * cutHeightIn;
  return {
    cutWidthIn,
    cutHeightIn,
    piecesPerRow,
    rows,
    totalLengthIn,
    totalYards: totalLengthIn / 36,
  };
}
