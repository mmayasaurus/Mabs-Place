'use client';

import { useMemo, useState } from 'react';
import { Calculator, Copy, Check } from '@/components/icons';
import { ToolBackHeader } from '@/components/tools/tool-back-header';
import {
  calculateBoardFeet,
  calculateFabricRequirement,
  calculateTip,
  classifyWpi,
  convertCookingMeasurement,
  convertWoodLength,
  convertYarnLength,
  COOKING_INGREDIENTS,
  COOKING_UNIT_LABELS,
  estimateSkeinYardage,
  evaluateMathExpression,
  formatCleanNumber,
  formatFriendlyFraction,
  type CookingUnit,
  type WoodUnit,
} from '@/lib/tools/calculator';

export type CalcTab = 'math' | 'tip' | 'cooking' | 'wood' | 'yarn';

const TABS: ReadonlyArray<{ id: CalcTab; label: string }> = [
  { id: 'math', label: 'Math' },
  { id: 'tip', label: 'Tip' },
  { id: 'cooking', label: 'Cooking' },
  { id: 'wood', label: 'Wood' },
  { id: 'yarn', label: 'Yarn & Sew' },
];

const KEYPAD_KEYS = [
  ['(', ')', '%', '÷'],
  ['7', '8', '9', '×'],
  ['4', '5', '6', '−'],
  ['1', '2', '3', '+'],
  ['0', '.', 'C', '='],
] as const;

const COOKING_UNITS: CookingUnit[] = [
  'cup',
  'tbsp',
  'tsp',
  'fl_oz',
  'ml',
  'l',
  'g',
  'oz',
  'lb',
];

function CopyChip({ value, label }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Ignore clipboard errors in restricted contexts.
    }
  }

  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      aria-label={`Copy ${label ?? value}`}
      className="inline-flex h-8 items-center gap-1 rounded-full border border-border-subtle bg-canvas px-2.5 text-[11px] font-semibold text-ink-muted transition hover:bg-surface-muted hover:text-ink"
    >
      {copied ? (
        <>
          <Check className="h-3.5 w-3.5" aria-hidden="true" />
          Copied
        </>
      ) : (
        <>
          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
          Copy
        </>
      )}
    </button>
  );
}

export function CalculatorTool({
  initialTab = 'math',
}: {
  initialTab?: CalcTab;
} = {}) {
  const [tab, setTab] = useState<CalcTab>(initialTab);

  // Math state
  const [expr, setExpr] = useState('');
  const [mathResult, setMathResult] = useState<string>('');
  const [mathError, setMathError] = useState<string | null>(null);
  const [history, setHistory] = useState<Array<{ expr: string; result: string }>>([]);

  // Tip state
  const [billRaw, setBillRaw] = useState('48.50');
  const [tipPct, setTipPct] = useState(20);
  const [splitCount, setSplitCount] = useState(2);
  const [roundUp, setRoundUp] = useState(false);

  // Cooking state
  const [cookAmount, setCookAmount] = useState('1.5');
  const [cookFrom, setCookFrom] = useState<CookingUnit>('cup');
  const [cookTo, setCookTo] = useState<CookingUnit>('g');
  const [cookIngredient, setCookIngredient] = useState('ap_flour');
  const [cookScale, setCookScale] = useState(1);

  // Woodworking state
  const [woodRaw, setWoodRaw] = useState('1 13/16');
  const [woodFrom, setWoodFrom] = useState<WoodUnit>('in');
  const [bfThick, setBfThick] = useState('1');
  const [bfWidth, setBfWidth] = useState('6');
  const [bfLength, setBfLength] = useState('8');
  const [bfQty, setBfQty] = useState('1');
  const [bfPrice, setBfPrice] = useState('6.50');

  // Yarn & Sewing state
  const [yarnLen, setYarnLen] = useState('220');
  const [yarnUnit, setYarnUnit] = useState<'yd' | 'm'>('yd');
  const [wpiRaw, setWpiRaw] = useState('11');
  const [skeinWeightG, setSkeinWeightG] = useState('100');
  const [sampleLenYd, setSampleLenYd] = useState('10');
  const [sampleWeightG, setSampleWeightG] = useState('4.2');
  const [fabPieceW, setFabPieceW] = useState('12');
  const [fabPieceH, setFabPieceH] = useState('14');
  const [fabSeam, setFabSeam] = useState('0.5');
  const [fabCount, setFabCount] = useState('4');
  const [fabBoltW, setFabBoltW] = useState('44');

  function runMath() {
    const res = evaluateMathExpression(expr);
    if (!res.ok) {
      setMathError(res.error);
      setMathResult('');
      return;
    }
    setMathError(null);
    setMathResult(res.formatted);
    setHistory((prev) => [{ expr, result: res.formatted }, ...prev].slice(0, 6));
  }

  function handleKey(key: string) {
    setMathError(null);
    if (key === 'C') {
      setExpr('');
      setMathResult('');
      return;
    }
    if (key === '=') {
      runMath();
      return;
    }
    setExpr((prev) => `${prev}${key}`);
  }

  const tipResult = useMemo(
    () => calculateTip(Number(billRaw), tipPct, splitCount, roundUp),
    [billRaw, tipPct, splitCount, roundUp]
  );

  const cookingOutput = useMemo(
    () =>
      convertCookingMeasurement({
        amount: Number(cookAmount),
        fromUnit: cookFrom,
        toUnit: cookTo,
        ingredientId: cookIngredient,
        scale: cookScale,
      }),
    [cookAmount, cookFrom, cookTo, cookIngredient, cookScale]
  );

  const woodResult = useMemo(
    () => convertWoodLength({ raw: woodRaw, fromUnit: woodFrom }),
    [woodRaw, woodFrom]
  );

  const boardFeetResult = useMemo(
    () =>
      calculateBoardFeet({
        thicknessIn: Number(bfThick),
        widthIn: Number(bfWidth),
        lengthFt: Number(bfLength),
        quantity: Number(bfQty),
        pricePerBf: Number(bfPrice),
      }),
    [bfThick, bfWidth, bfLength, bfQty, bfPrice]
  );

  const yarnLenResult = useMemo(
    () => convertYarnLength(Number(yarnLen), yarnUnit),
    [yarnLen, yarnUnit]
  );

  const wpiInfo = useMemo(
    () => classifyWpi(Math.max(1, Number(wpiRaw) || 1)),
    [wpiRaw]
  );

  const skeinEstimate = useMemo(
    () =>
      estimateSkeinYardage({
        totalWeightGrams: Number(skeinWeightG),
        sampleLengthYards: Number(sampleLenYd),
        sampleWeightGrams: Number(sampleWeightG),
      }),
    [skeinWeightG, sampleLenYd, sampleWeightG]
  );

  const fabricResult = useMemo(
    () =>
      calculateFabricRequirement({
        pieceWidthIn: Number(fabPieceW),
        pieceHeightIn: Number(fabPieceH),
        seamAllowanceIn: Number(fabSeam),
        pieceCount: Number(fabCount),
        fabricWidthIn: Number(fabBoltW),
      }),
    [fabPieceW, fabPieceH, fabSeam, fabCount, fabBoltW]
  );

  const inputClass =
    'w-full rounded-2xl border border-border-control bg-canvas px-3.5 py-2.5 text-sm font-medium text-ink focus-visible:border-sage focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage/40';

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <ToolBackHeader
        title="Calculator & Converter"
        subtitle="Math, tips, cooking, woodworking, sewing & yarn — works offline"
        icon={<Calculator className="h-6 w-6" aria-hidden="true" />}
      />

      <div
        role="tablist"
        aria-label="Calculator modes"
        className="flex min-w-0 items-center gap-2 overflow-x-auto pb-1"
      >
        {TABS.map(({ id, label }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(id)}
              className={`min-h-10 shrink-0 rounded-full border px-4 text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage ${
                active
                  ? 'border-sage bg-sage-soft text-sage-ink'
                  : 'border-border-subtle bg-surface text-ink-muted hover:bg-surface-muted hover:text-ink'
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      {/* MATH TAB */}
      {tab === 'math' && (
        <section className="vine-box flex flex-col gap-3 rounded-3xl bg-surface p-4 shadow-xs sm:p-5">
          <div className="rounded-2xl border border-border-subtle bg-canvas p-3.5 text-right">
            <input
              type="text"
              aria-label="Math expression"
              value={expr}
              onChange={(e) => {
                setMathError(null);
                setExpr(e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  runMath();
                }
              }}
              placeholder="e.g. (12.5 + 3.25) × 4"
              className="w-full bg-transparent text-right text-base font-medium text-ink-muted placeholder:text-ink-muted/60 focus:outline-none"
            />
            <div className="mt-1 flex items-center justify-between gap-2">
              <button
                type="button"
                aria-label="Backspace"
                onClick={() => setExpr((prev) => prev.slice(0, -1))}
                className="inline-flex min-h-9 min-w-10 items-center justify-center rounded-full bg-surface-muted px-2.5 py-1 text-xs font-semibold text-ink-muted hover:text-ink"
              >
                ⌫
              </button>
              <p
                aria-live="polite"
                className="truncate text-2xl font-bold tracking-tight text-ink sm:text-3xl"
              >
                {mathError ? (
                  <span className="text-sm font-semibold text-ink-muted">
                    {mathError}
                  </span>
                ) : (
                  mathResult || '0'
                )}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-2">
            {KEYPAD_KEYS.flat().map((key) => {
              const isEquals = key === '=';
              const isClear = key === 'C';
              const isOp = ['÷', '×', '−', '+', '(', ')', '%'].includes(key);
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleKey(key)}
                  className={`min-h-12 rounded-2xl border text-base font-bold transition active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage ${
                    isEquals
                      ? 'border-sage-ink bg-sage-ink text-white dark:border-sage dark:bg-sage dark:text-canvas'
                      : isClear
                        ? 'border-blush/50 bg-blush-soft text-ink'
                        : isOp
                          ? 'border-border-subtle bg-sage-soft/55 text-sage-ink'
                          : 'border-border-subtle bg-canvas text-ink hover:bg-surface-muted'
                  }`}
                >
                  {key}
                </button>
              );
            })}
          </div>

          {history.length > 0 && (
            <div className="border-t border-border-subtle pt-3">
              <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                Recent
              </p>
              <ul className="flex flex-col gap-1.5">
                {history.map((item, idx) => (
                  <li key={`${item.expr}-${idx}`}>
                    <button
                      type="button"
                      onClick={() => {
                        setExpr(item.result.replace(/,/g, ''));
                        setMathResult(item.result);
                      }}
                      className="flex w-full items-center justify-between rounded-xl bg-canvas px-3 py-1.5 text-xs hover:bg-surface-muted"
                    >
                      <span className="truncate text-ink-muted">{item.expr}</span>
                      <span className="ml-2 shrink-0 font-bold text-ink">
                        = {item.result}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {/* TIP TAB */}
      {tab === 'tip' && (
        <section className="vine-box flex flex-col gap-4 rounded-3xl bg-surface p-4 shadow-xs sm:p-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
              Bill amount ($)
              <input
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={billRaw}
                onChange={(e) => setBillRaw(e.target.value)}
                className={inputClass}
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
              Split between (people)
              <input
                type="number"
                inputMode="numeric"
                min="1"
                max="50"
                value={splitCount}
                onChange={(e) =>
                  setSplitCount(Math.max(1, Number(e.target.value) || 1))
                }
                className={inputClass}
              />
            </label>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs font-semibold text-ink">
              <span>Tip percent</span>
              <span className="text-sage-ink">{tipPct}%</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {[15, 18, 20, 22, 25].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => setTipPct(pct)}
                  className={`rounded-full border px-3.5 py-1.5 text-xs font-bold transition ${
                    tipPct === pct
                      ? 'border-sage bg-sage-soft text-sage-ink'
                      : 'border-border-subtle bg-canvas text-ink-muted hover:text-ink'
                  }`}
                >
                  {pct}%
                </button>
              ))}
            </div>
            <input
              type="range"
              aria-label="Custom tip percent"
              min="0"
              max="40"
              value={tipPct}
              onChange={(e) => setTipPct(Number(e.target.value))}
              className="mt-1 accent-sage"
            />
            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-ink">
              <input
                type="checkbox"
                checked={roundUp}
                onChange={(e) => setRoundUp(e.target.checked)}
                className="h-4 w-4 rounded accent-sage"
              />
              Round each person up to the nearest dollar
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            <div className="rounded-2xl border border-border-subtle bg-canvas p-3">
              <p className="text-[11px] font-semibold text-ink-muted">Tip</p>
              <p className="mt-0.5 text-lg font-bold text-ink">
                ${tipResult.tipAmount.toFixed(2)}
              </p>
            </div>
            <div className="rounded-2xl border border-border-subtle bg-canvas p-3">
              <p className="text-[11px] font-semibold text-ink-muted">Total</p>
              <p className="mt-0.5 text-lg font-bold text-ink">
                ${tipResult.totalAmount.toFixed(2)}
              </p>
            </div>
            <div className="col-span-2 rounded-2xl border border-sage/35 bg-sage-soft/50 p-3 sm:col-span-1">
              <p className="text-[11px] font-semibold text-sage-ink">
                Per person
              </p>
              <p className="mt-0.5 text-xl font-bold text-ink">
                ${tipResult.perPerson.toFixed(2)}
              </p>
            </div>
          </div>
        </section>
      )}

      {/* COOKING TAB */}
      {tab === 'cooking' && (
        <section className="vine-box flex flex-col gap-4 rounded-3xl bg-surface p-4 shadow-xs sm:p-5">
          <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
            Ingredient (for accurate cup ↔ gram conversion)
            <select
              value={cookIngredient}
              onChange={(e) => setCookIngredient(e.target.value)}
              className={inputClass}
            >
              {COOKING_INGREDIENTS.map((ing) => (
                <option key={ing.id} value={ing.id}>
                  {ing.label} ({ing.gramsPerCup} g/cup)
                </option>
              ))}
            </select>
          </label>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
              Amount
              <input
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                value={cookAmount}
                onChange={(e) => setCookAmount(e.target.value)}
                className={inputClass}
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
              From
              <select
                value={cookFrom}
                onChange={(e) => setCookFrom(e.target.value as CookingUnit)}
                className={inputClass}
              >
                {COOKING_UNITS.map((unit) => (
                  <option key={unit} value={unit}>
                    {COOKING_UNIT_LABELS[unit]}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
              To
              <select
                value={cookTo}
                onChange={(e) => setCookTo(e.target.value as CookingUnit)}
                className={inputClass}
              >
                {COOKING_UNITS.map((unit) => (
                  <option key={unit} value={unit}>
                    {COOKING_UNIT_LABELS[unit]}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-ink-muted">
              Recipe scale:
            </span>
            {[0.5, 1, 1.5, 2, 3].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setCookScale(s)}
                className={`rounded-full border px-3 py-1 text-xs font-bold transition ${
                  cookScale === s
                    ? 'border-sage bg-sage-soft text-sage-ink'
                    : 'border-border-subtle bg-canvas text-ink-muted hover:text-ink'
                }`}
              >
                {s}×
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sage/35 bg-sage-soft/50 p-4">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-sage-ink">
                Converted result
              </p>
              <p className="mt-0.5 text-2xl font-bold text-ink">
                {formatCleanNumber(cookingOutput, 2)} {COOKING_UNIT_LABELS[cookTo]}
              </p>
              {['cup', 'tbsp', 'tsp'].includes(cookTo) && (
                <p className="text-xs text-ink-muted">
                  ≈ {formatFriendlyFraction(cookingOutput, 8)}{' '}
                  {COOKING_UNIT_LABELS[cookTo]}
                </p>
              )}
            </div>
            <CopyChip
              value={`${formatCleanNumber(cookingOutput, 2)} ${COOKING_UNIT_LABELS[cookTo]}`}
              label="cooking result"
            />
          </div>
        </section>
      )}

      {/* WOODWORKING TAB */}
      {tab === 'wood' && (
        <div className="flex flex-col gap-4">
          <section className="vine-box flex flex-col gap-3 rounded-3xl bg-surface p-4 shadow-xs sm:p-5">
            <h2 className="text-base font-bold text-ink">
              Fractional Inch ↔ Metric Converter
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink sm:col-span-2">
                Measurement (try 1 13/16, 3/8, 2.75)
                <input
                  type="text"
                  value={woodRaw}
                  onChange={(e) => setWoodRaw(e.target.value)}
                  className={inputClass}
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                Unit
                <select
                  value={woodFrom}
                  onChange={(e) => setWoodFrom(e.target.value as WoodUnit)}
                  className={inputClass}
                >
                  <option value="in">Inches (in)</option>
                  <option value="ft">Feet (ft)</option>
                  <option value="mm">Millimeters (mm)</option>
                  <option value="cm">Centimeters (cm)</option>
                </select>
              </label>
            </div>

            {woodResult ? (
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                <div className="rounded-2xl border border-sage/35 bg-sage-soft/50 p-3">
                  <p className="text-[11px] font-semibold text-sage-ink">
                    Nearest 1/16&quot;
                  </p>
                  <p className="text-lg font-bold text-ink">{woodResult.frac16}</p>
                </div>
                <div className="rounded-2xl border border-border-subtle bg-canvas p-3">
                  <p className="text-[11px] font-semibold text-ink-muted">
                    Nearest 1/32&quot;
                  </p>
                  <p className="text-lg font-bold text-ink">{woodResult.frac32}</p>
                </div>
                <div className="rounded-2xl border border-border-subtle bg-canvas p-3">
                  <p className="text-[11px] font-semibold text-ink-muted">
                    Decimal in
                  </p>
                  <p className="text-lg font-bold text-ink">
                    {formatCleanNumber(woodResult.decimalInches, 4)}&quot;
                  </p>
                </div>
                <div className="rounded-2xl border border-border-subtle bg-canvas p-3">
                  <p className="text-[11px] font-semibold text-ink-muted">
                    Millimeters
                  </p>
                  <p className="text-lg font-bold text-ink">
                    {formatCleanNumber(woodResult.mm, 2)} mm
                  </p>
                </div>
                <div className="rounded-2xl border border-border-subtle bg-canvas p-3">
                  <p className="text-[11px] font-semibold text-ink-muted">
                    Centimeters
                  </p>
                  <p className="text-lg font-bold text-ink">
                    {formatCleanNumber(woodResult.cm, 2)} cm
                  </p>
                </div>
                <div className="rounded-2xl border border-border-subtle bg-canvas p-3">
                  <p className="text-[11px] font-semibold text-ink-muted">
                    Feet &amp; in
                  </p>
                  <p className="text-lg font-bold text-ink">
                    {woodResult.feetAndInches}
                  </p>
                </div>
              </div>
            ) : (
              <p className="text-xs text-ink-muted">
                Enter a valid non-negative number or fraction like 13/16 or 1 3/8.
              </p>
            )}
          </section>

          <section className="vine-box flex flex-col gap-3 rounded-3xl bg-surface p-4 shadow-xs sm:p-5">
            <h2 className="text-base font-bold text-ink">
              Board Feet Calculator
            </h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                Thick (in)
                <input
                  type="number"
                  inputMode="decimal"
                  value={bfThick}
                  onChange={(e) => setBfThick(e.target.value)}
                  className={inputClass}
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                Width (in)
                <input
                  type="number"
                  inputMode="decimal"
                  value={bfWidth}
                  onChange={(e) => setBfWidth(e.target.value)}
                  className={inputClass}
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                Length (ft)
                <input
                  type="number"
                  inputMode="decimal"
                  value={bfLength}
                  onChange={(e) => setBfLength(e.target.value)}
                  className={inputClass}
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                Qty
                <input
                  type="number"
                  inputMode="numeric"
                  min="1"
                  value={bfQty}
                  onChange={(e) => setBfQty(e.target.value)}
                  className={inputClass}
                />
              </label>
              <label className="col-span-2 flex flex-col gap-1 text-xs font-semibold text-ink sm:col-span-1">
                $/BF
                <input
                  type="number"
                  inputMode="decimal"
                  value={bfPrice}
                  onChange={(e) => setBfPrice(e.target.value)}
                  className={inputClass}
                />
              </label>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-sage/35 bg-sage-soft/50 px-4 py-3">
              <p className="text-lg font-bold text-ink">
                {formatCleanNumber(boardFeetResult.boardFeet, 2)} bd ft
              </p>
              <p className="text-sm font-semibold text-sage-ink">
                Est. ${boardFeetResult.totalCost.toFixed(2)}
              </p>
            </div>
          </section>
        </div>
      )}

      {/* YARN & SEWING TAB */}
      {tab === 'yarn' && (
        <div className="flex flex-col gap-4">
          <section className="vine-box flex flex-col gap-3 rounded-3xl bg-surface p-4 shadow-xs sm:p-5">
            <h2 className="text-base font-bold text-ink">
              Yarn Length &amp; WPI Weight Finder
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                Length
                <input
                  type="number"
                  inputMode="decimal"
                  value={yarnLen}
                  onChange={(e) => setYarnLen(e.target.value)}
                  className={inputClass}
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                Unit
                <select
                  value={yarnUnit}
                  onChange={(e) => setYarnUnit(e.target.value as 'yd' | 'm')}
                  className={inputClass}
                >
                  <option value="yd">Yards (yd)</option>
                  <option value="m">Meters (m)</option>
                </select>
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                Wraps per inch (WPI)
                <input
                  type="number"
                  inputMode="decimal"
                  min="1"
                  value={wpiRaw}
                  onChange={(e) => setWpiRaw(e.target.value)}
                  className={inputClass}
                />
              </label>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="rounded-2xl border border-border-subtle bg-canvas p-3">
                <p className="text-[11px] font-semibold text-ink-muted">
                  Converted length
                </p>
                <p className="mt-0.5 text-base font-bold text-ink">
                  {formatCleanNumber(yarnLenResult.yards, 1)} yd ·{' '}
                  {formatCleanNumber(yarnLenResult.meters, 1)} m
                </p>
              </div>
              <div className="rounded-2xl border border-sage/35 bg-sage-soft/50 p-3">
                <p className="text-[11px] font-semibold text-sage-ink">
                  WPI yarn weight
                </p>
                <p className="mt-0.5 text-base font-bold text-ink">
                  {wpiInfo.weight}
                </p>
                <p className="text-[11px] text-ink-muted">
                  Needles: {wpiInfo.needleRange}
                </p>
              </div>
            </div>
          </section>

          <section className="vine-box flex flex-col gap-3 rounded-3xl bg-surface p-4 shadow-xs sm:p-5">
            <h2 className="text-base font-bold text-ink">
              Handspun Skein Yardage &amp; Grist (YPP)
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                Total skein weight (g)
                <input
                  type="number"
                  inputMode="decimal"
                  value={skeinWeightG}
                  onChange={(e) => setSkeinWeightG(e.target.value)}
                  className={inputClass}
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                Sample length (yd)
                <input
                  type="number"
                  inputMode="decimal"
                  value={sampleLenYd}
                  onChange={(e) => setSampleLenYd(e.target.value)}
                  className={inputClass}
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                Sample weight (g)
                <input
                  type="number"
                  inputMode="decimal"
                  value={sampleWeightG}
                  onChange={(e) => setSampleWeightG(e.target.value)}
                  className={inputClass}
                />
              </label>
            </div>
            {skeinEstimate && (
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                <div className="rounded-2xl border border-sage/35 bg-sage-soft/50 p-3">
                  <p className="text-[11px] font-semibold text-sage-ink">
                    Est. skein length
                  </p>
                  <p className="text-base font-bold text-ink">
                    {formatCleanNumber(skeinEstimate.totalYards, 0)} yd /{' '}
                    {formatCleanNumber(skeinEstimate.totalMeters, 0)} m
                  </p>
                </div>
                <div className="rounded-2xl border border-border-subtle bg-canvas p-3">
                  <p className="text-[11px] font-semibold text-ink-muted">
                    Grist (YPP)
                  </p>
                  <p className="text-base font-bold text-ink">
                    {formatCleanNumber(skeinEstimate.yardsPerPound, 0)} yd/lb
                  </p>
                </div>
                <div className="col-span-2 rounded-2xl border border-border-subtle bg-canvas p-3 sm:col-span-1">
                  <p className="text-[11px] font-semibold text-ink-muted">
                    m / 100g
                  </p>
                  <p className="text-base font-bold text-ink">
                    {formatCleanNumber(skeinEstimate.metersPer100Grams, 0)} m
                  </p>
                </div>
              </div>
            )}
          </section>

          <section className="vine-box flex flex-col gap-3 rounded-3xl bg-surface p-4 shadow-xs sm:p-5">
            <h2 className="text-base font-bold text-ink">
              Sewing Fabric &amp; Seam Allowance
            </h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                Piece W (in)
                <input
                  type="number"
                  inputMode="decimal"
                  value={fabPieceW}
                  onChange={(e) => setFabPieceW(e.target.value)}
                  className={inputClass}
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                Piece H (in)
                <input
                  type="number"
                  inputMode="decimal"
                  value={fabPieceH}
                  onChange={(e) => setFabPieceH(e.target.value)}
                  className={inputClass}
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                Seam (in)
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.125"
                  value={fabSeam}
                  onChange={(e) => setFabSeam(e.target.value)}
                  className={inputClass}
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
                Pieces
                <input
                  type="number"
                  inputMode="numeric"
                  min="1"
                  value={fabCount}
                  onChange={(e) => setFabCount(e.target.value)}
                  className={inputClass}
                />
              </label>
              <label className="col-span-2 flex flex-col gap-1 text-xs font-semibold text-ink sm:col-span-1">
                Bolt W (in)
                <input
                  type="number"
                  inputMode="decimal"
                  value={fabBoltW}
                  onChange={(e) => setFabBoltW(e.target.value)}
                  className={inputClass}
                />
              </label>
            </div>
            {fabricResult ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-sage/35 bg-sage-soft/50 px-4 py-3 text-sm">
                <span className="font-semibold text-ink">
                  Cut {formatCleanNumber(fabricResult.cutWidthIn, 2)}&quot; ×{' '}
                  {formatCleanNumber(fabricResult.cutHeightIn, 2)}&quot; (
                  {fabricResult.piecesPerRow}/row)
                </span>
                <span className="font-bold text-sage-ink">
                  {formatCleanNumber(fabricResult.totalLengthIn, 1)}&quot; ·{' '}
                  {formatCleanNumber(fabricResult.totalYards, 2)} yd
                </span>
              </div>
            ) : (
              <p className="text-xs text-ink-muted">
                Check that piece width (including seam allowances) fits inside the bolt width.
              </p>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
