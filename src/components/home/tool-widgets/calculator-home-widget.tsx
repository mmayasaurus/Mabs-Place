'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Calculator } from '@/components/icons';
import { WidgetTitle } from '@/components/home/widget-title';
import { useLayoutStyle } from '@/components/layout/authenticated-shell';
import {
  COOKING_INGREDIENTS,
  COOKING_UNIT_LABELS,
  calculateTip,
  convertCookingMeasurement,
  convertWoodLength,
  convertYarnLength,
  evaluateMathExpression,
  formatCleanNumber,
  type CookingUnit,
} from '@/lib/tools/calculator';
import type { HomeWidgetSize } from '@/lib/types/domain';

type CalcWidgetMode = 'math' | 'tip' | 'cook' | 'craft';

const TIP_PRESETS = [15, 18, 20, 25] as const;
const COOK_UNITS: readonly CookingUnit[] = ['cup', 'tbsp', 'tsp', 'g', 'oz', 'ml'];
const KEYPAD_KEYS = [
  '7', '8', '9', '÷',
  '4', '5', '6', '×',
  '1', '2', '3', '-',
  '0', '.', '%', '+',
] as const;

export interface CalculatorHomeWidgetProps {
  size: HomeWidgetSize;
}

export function CalculatorHomeWidget({ size }: CalculatorHomeWidgetProps) {
  const { layoutStyle } = useLayoutStyle();
  const isBento = layoutStyle === 'bento';
  const [mode, setMode] = useState<CalcWidgetMode>('math');
  const [expr, setExpr] = useState('12 × 4');
  const [bill, setBill] = useState('48');
  const [tipPct, setTipPct] = useState(20);
  const [split, setSplit] = useState(2);
  const [roundUp, setRoundUp] = useState(false);

  const [cookAmount, setCookAmount] = useState('1.5');
  const [cookUnit, setCookUnit] = useState<CookingUnit>('cup');
  const [ingredientId, setIngredientId] = useState(COOKING_INGREDIENTS[0].id);

  const [woodInput, setWoodInput] = useState('3/4');
  const [yarnInput, setYarnInput] = useState('220');

  const mathResult = useMemo(() => evaluateMathExpression(expr), [expr]);
  const tipResult = useMemo(
    () => calculateTip(Number(bill), tipPct, split, roundUp),
    [bill, tipPct, split, roundUp]
  );

  const cookConversions = useMemo(() => {
    const amount = Number(cookAmount) || 0;
    return {
      grams: convertCookingMeasurement({
        amount,
        fromUnit: cookUnit,
        toUnit: 'g',
        ingredientId,
      }),
      cups: convertCookingMeasurement({
        amount,
        fromUnit: cookUnit,
        toUnit: 'cup',
        ingredientId,
      }),
      tbsp: convertCookingMeasurement({
        amount,
        fromUnit: cookUnit,
        toUnit: 'tbsp',
        ingredientId,
      }),
      ml: convertCookingMeasurement({
        amount,
        fromUnit: cookUnit,
        toUnit: 'ml',
        ingredientId,
      }),
    };
  }, [cookAmount, cookUnit, ingredientId]);

  const woodResult = useMemo(
    () => convertWoodLength({ raw: woodInput, fromUnit: 'in' }),
    [woodInput]
  );
  const yarnResult = useMemo(
    () => convertYarnLength(Number(yarnInput) || 0, 'yd'),
    [yarnInput]
  );

  const activeMode: CalcWidgetMode =
    size === 'md' && mode !== 'math' && mode !== 'tip' ? 'math' : mode;

  if (size === 'xs') {
    return (
      <Link
        href="/tools/calculator"
        className="vine-box-sm flex h-full min-h-[92px] min-w-0 items-center gap-2.5 rounded-3xl bg-surface p-2.5 shadow-xs transition hover:-translate-y-0.5 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-sage-soft text-sage-ink">
          <Calculator className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <WidgetTitle as="h3" className="text-xs font-bold text-ink">
            Calculator
          </WidgetTitle>
          <p className="truncate text-[10px] font-medium text-ink-muted">
            Math · Tips · Cook
          </p>
        </div>
      </Link>
    );
  }

  if (size === 'sm') {
    const shortcuts = [
      { label: 'Math', href: '/tools/calculator?tab=math' },
      { label: 'Tip', href: '/tools/calculator?tab=tip' },
      { label: 'Cook', href: '/tools/calculator?tab=cooking' },
      { label: 'Wood', href: '/tools/calculator?tab=wood' },
    ] as const;

    return (
      <article
        className={`vine-box-sm flex h-full min-w-0 flex-col justify-between rounded-3xl bg-surface shadow-xs ${
          isBento ? 'min-h-[138px] p-2.5' : 'min-h-[172px] p-3.5'
        }`}
      >
        <Link
          href="/tools/calculator"
          className="flex items-center gap-2 transition hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
        >
          <span
            className={`flex shrink-0 items-center justify-center bg-sage-soft text-sage-ink ${
              isBento ? 'h-7 w-7 rounded-xl' : 'h-9 w-9 rounded-2xl'
            }`}
          >
            <Calculator className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <WidgetTitle as="h3" className="text-sm font-bold text-ink">
              Calculator
            </WidgetTitle>
            {!isBento && (
              <p className="truncate text-[10px] font-medium text-ink-muted">
                Math · Tips · Cook · Craft
              </p>
            )}
          </div>
        </Link>

        <div className="mt-2 grid grid-cols-2 gap-1.5">
          {shortcuts.map((item) => (
            <Link
              key={item.label}
              href={item.href}
              className="rounded-xl bg-canvas px-2 py-1.5 text-center text-[11px] font-semibold text-ink transition hover:bg-sage-soft hover:text-sage-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
            >
              {item.label}
            </Link>
          ))}
        </div>
      </article>
    );
  }

  if (size === 'tall') {
    return (
      <article className="vine-box-sm flex h-full min-h-[260px] min-w-0 flex-col justify-between gap-2 rounded-3xl bg-surface p-2.5 shadow-xs">
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-sage-soft text-sage-ink">
              <Calculator className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <WidgetTitle as="h3" className="text-sm font-bold text-ink">
              Calc
            </WidgetTitle>
          </div>
          <Link
            href="/tools/calculator"
            className="shrink-0 text-[11px] font-semibold text-sage-ink hover:underline"
          >
            Open
          </Link>
        </div>

        <div className="flex flex-col gap-1 rounded-2xl border border-border-subtle bg-canvas px-2.5 py-2">
          <input
            type="text"
            value={expr}
            onChange={(event) => setExpr(event.target.value)}
            aria-label="Widget math expression"
            placeholder="12 × 4"
            className="min-w-0 bg-transparent text-xs font-medium text-ink focus:outline-none"
          />
          <p
            aria-live="polite"
            className="truncate text-right text-base font-extrabold leading-none text-sage-ink"
          >
            {mathResult.ok ? mathResult.formatted : '—'}
          </p>
        </div>

        <div className="grid grid-cols-4 gap-1">
          {KEYPAD_KEYS.map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setExpr((prev) => `${prev}${key}`)}
              className="rounded-lg bg-surface-muted py-1.5 text-xs font-bold text-ink transition hover:bg-sage-soft hover:text-sage-ink"
            >
              {key}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-1">
          <button
            type="button"
            onClick={() => setExpr('')}
            className="rounded-lg bg-blush-soft py-1.5 text-[11px] font-bold text-ink transition hover:opacity-90"
          >
            C
          </button>
          <button
            type="button"
            onClick={() => {
              if (mathResult.ok) setExpr(String(mathResult.value));
            }}
            className="rounded-lg bg-sage-ink py-1.5 text-[11px] font-bold text-white transition hover:opacity-90 dark:bg-sage dark:text-canvas"
          >
            =
          </button>
        </div>
      </article>
    );
  }

  const availableModes: ReadonlyArray<{ id: CalcWidgetMode; label: string }> =
    size === 'lg'
      ? [
          { id: 'math', label: 'Math' },
          { id: 'tip', label: 'Tip' },
          { id: 'cook', label: 'Cook' },
          { id: 'craft', label: 'Craft' },
        ]
      : [
          { id: 'math', label: 'Math' },
          { id: 'tip', label: 'Tip' },
        ];

  return (
    <article
      className={`vine-box flex h-full min-w-0 flex-col rounded-3xl bg-surface shadow-xs ${
        isBento ? 'p-3' : 'p-4 sm:p-5'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-sage-soft text-sage-ink">
            <Calculator className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <WidgetTitle as="h3" className="text-base font-bold text-ink">
              Calculator
            </WidgetTitle>
            <p className="truncate text-[11px] font-medium text-ink-muted">
              {size === 'lg' ? 'Math, tips, cooking & craft' : 'Quick math & tip split'}
            </p>
          </div>
        </div>

        <Link
          href="/tools/calculator"
          className="inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-semibold text-sage-ink transition hover:bg-sage-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
        >
          Full tool
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      <div
        role="tablist"
        aria-label="Calculator widget modes"
        className="mt-3 flex flex-wrap gap-1.5"
      >
        {availableModes.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeMode === tab.id}
            onClick={() => setMode(tab.id)}
            className={`rounded-full px-3 py-1 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage ${
              activeMode === tab.id
                ? 'bg-sage-ink text-white dark:bg-sage dark:text-canvas'
                : 'bg-canvas text-ink-muted hover:bg-sage-soft hover:text-sage-ink'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeMode === 'math' && (
        <div className="mt-3 flex flex-col gap-2.5">
          <div className="flex items-center gap-2 rounded-2xl border border-border-subtle bg-canvas px-3 py-2">
            <input
              type="text"
              value={expr}
              onChange={(event) => setExpr(event.target.value)}
              aria-label="Widget math expression"
              placeholder="e.g. (12 + 8) × 3"
              className="min-w-0 flex-1 bg-transparent text-sm font-medium text-ink focus:outline-none"
            />
            <span
              aria-live="polite"
              className="shrink-0 rounded-xl bg-sage-soft px-2.5 py-1 text-sm font-bold text-sage-ink"
            >
              {mathResult.ok ? mathResult.formatted : '—'}
            </span>
          </div>

          {size === 'md' ? (
            <div className="grid grid-cols-6 gap-1.5">
              {(['+', '-', '×', '÷', '%', 'C'] as const).map((op) => (
                <button
                  key={op}
                  type="button"
                  onClick={() =>
                    setExpr((prev) => (op === 'C' ? '' : `${prev}${op}`))
                  }
                  aria-label={op === 'C' ? 'Clear expression' : `Insert ${op}`}
                  className={`rounded-xl py-1.5 text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage ${
                    op === 'C'
                      ? 'bg-blush-soft text-ink hover:opacity-90'
                      : 'bg-surface-muted text-ink hover:bg-sage-soft hover:text-sage-ink'
                  }`}
                >
                  {op}
                </button>
              ))}
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              <div className="grid grid-cols-4 gap-1.5">
                {KEYPAD_KEYS.map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setExpr((prev) => `${prev}${key}`)}
                    className="rounded-xl bg-surface-muted py-2 text-sm font-bold text-ink transition hover:bg-sage-soft hover:text-sage-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                  >
                    {key}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setExpr('')}
                  className="rounded-xl bg-blush-soft py-1.5 text-xs font-bold text-ink transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                >
                  Clear
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (mathResult.ok) setExpr(String(mathResult.value));
                  }}
                  className="rounded-xl bg-sage-ink py-1.5 text-xs font-bold text-white transition hover:opacity-90 dark:bg-sage dark:text-canvas focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                >
                  = Use Result
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {activeMode === 'tip' && (
        <div className="mt-3 flex flex-col gap-2.5">
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-[11px] font-semibold text-ink-muted">
              Bill ($)
              <input
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={bill}
                onChange={(event) => setBill(event.target.value)}
                aria-label="Bill amount"
                className="min-w-0 rounded-xl border border-border-subtle bg-canvas px-3 py-1.5 text-sm font-semibold text-ink focus:border-sage focus:outline-none"
              />
            </label>
            <div className="flex flex-col gap-1 text-[11px] font-semibold text-ink-muted">
              Split
              <div className="flex items-center justify-between rounded-xl border border-border-subtle bg-canvas px-2 py-1">
                <button
                  type="button"
                  aria-label="Decrease split"
                  onClick={() => setSplit((prev) => Math.max(1, prev - 1))}
                  className="h-6 w-6 rounded-full bg-surface-muted text-sm font-bold text-ink hover:bg-sage-soft"
                >
                  −
                </button>
                <span className="text-sm font-bold text-ink">{split}</span>
                <button
                  type="button"
                  aria-label="Increase split"
                  onClick={() => setSplit((prev) => Math.min(20, prev + 1))}
                  className="h-6 w-6 rounded-full bg-surface-muted text-sm font-bold text-ink hover:bg-sage-soft"
                >
                  +
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {TIP_PRESETS.map((pct) => (
              <button
                key={pct}
                type="button"
                onClick={() => setTipPct(pct)}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                  tipPct === pct
                    ? 'bg-sage-soft text-sage-ink ring-1 ring-sage/40'
                    : 'bg-canvas text-ink-muted hover:bg-surface-muted'
                }`}
              >
                {pct}%
              </button>
            ))}
            {size === 'lg' && (
              <label className="ml-auto flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-ink-muted">
                <input
                  type="checkbox"
                  checked={roundUp}
                  onChange={(event) => setRoundUp(event.target.checked)}
                  className="h-3.5 w-3.5 rounded accent-sage"
                />
                Round up
              </label>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2 rounded-2xl bg-sage-soft/50 p-2.5 text-center">
            <div>
              <p className="text-[10px] font-semibold uppercase text-ink-muted">
                Tip
              </p>
              <p className="text-sm font-bold text-ink">
                ${tipResult.tipAmount.toFixed(2)}
              </p>
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase text-ink-muted">
                Total
              </p>
              <p className="text-sm font-bold text-ink">
                ${tipResult.totalAmount.toFixed(2)}
              </p>
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase text-ink-muted">
                Each
              </p>
              <p className="text-sm font-bold text-sage-ink">
                ${tipResult.perPerson.toFixed(2)}
              </p>
            </div>
          </div>
        </div>
      )}

      {size === 'lg' && activeMode === 'cook' && (
        <div className="mt-3 flex flex-col gap-2.5">
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-[11px] font-semibold text-ink-muted">
              Amount
              <input
                type="number"
                inputMode="decimal"
                step="0.25"
                min="0"
                value={cookAmount}
                onChange={(event) => setCookAmount(event.target.value)}
                aria-label="Cooking amount"
                className="min-w-0 rounded-xl border border-border-subtle bg-canvas px-3 py-1.5 text-sm font-semibold text-ink focus:border-sage focus:outline-none"
              />
            </label>
            <label className="flex flex-col gap-1 text-[11px] font-semibold text-ink-muted">
              Unit
              <select
                value={cookUnit}
                onChange={(event) => setCookUnit(event.target.value as CookingUnit)}
                aria-label="Cooking unit"
                className="min-w-0 rounded-xl border border-border-subtle bg-canvas px-2.5 py-1.5 text-sm font-semibold text-ink focus:border-sage focus:outline-none"
              >
                {COOK_UNITS.map((unit) => (
                  <option key={unit} value={unit}>
                    {COOKING_UNIT_LABELS[unit]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="flex flex-col gap-1 text-[11px] font-semibold text-ink-muted">
            Ingredient
            <select
              value={ingredientId}
              onChange={(event) => setIngredientId(event.target.value)}
              aria-label="Cooking ingredient"
              className="min-w-0 rounded-xl border border-border-subtle bg-canvas px-2.5 py-1.5 text-sm font-semibold text-ink focus:border-sage focus:outline-none"
            >
              {COOKING_INGREDIENTS.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded-2xl bg-sage-soft/50 p-2 text-center">
              <p className="text-[10px] font-semibold uppercase text-ink-muted">
                Grams
              </p>
              <p className="text-sm font-bold text-ink">
                {formatCleanNumber(cookConversions.grams, 1)} g
              </p>
            </div>
            <div className="rounded-2xl bg-canvas p-2 text-center">
              <p className="text-[10px] font-semibold uppercase text-ink-muted">
                Cups
              </p>
              <p className="text-sm font-bold text-ink">
                {formatCleanNumber(cookConversions.cups, 2)}
              </p>
            </div>
            <div className="rounded-2xl bg-canvas p-2 text-center">
              <p className="text-[10px] font-semibold uppercase text-ink-muted">
                Tbsp
              </p>
              <p className="text-sm font-bold text-ink">
                {formatCleanNumber(cookConversions.tbsp, 1)}
              </p>
            </div>
            <div className="rounded-2xl bg-canvas p-2 text-center">
              <p className="text-[10px] font-semibold uppercase text-ink-muted">
                mL
              </p>
              <p className="text-sm font-bold text-ink">
                {formatCleanNumber(cookConversions.ml, 0)}
              </p>
            </div>
          </div>
        </div>
      )}

      {size === 'lg' && activeMode === 'craft' && (
        <div className="mt-3 flex flex-col gap-3">
          <div className="rounded-2xl border border-border-subtle bg-canvas/80 p-3">
            <label className="flex flex-col gap-1 text-[11px] font-semibold text-ink-muted">
              Wood inches (fractions ok)
              <input
                type="text"
                value={woodInput}
                onChange={(event) => setWoodInput(event.target.value)}
                placeholder="e.g. 1 3/8"
                aria-label="Wood inches"
                className="min-w-0 rounded-xl border border-border-subtle bg-surface px-3 py-1.5 text-sm font-semibold text-ink focus:border-sage focus:outline-none"
              />
            </label>
            <p className="mt-2 text-xs font-medium text-ink">
              {woodResult
                ? `${formatCleanNumber(woodResult.mm, 1)} mm · ${formatCleanNumber(woodResult.cm, 2)} cm · ${woodResult.frac16}`
                : 'Enter a valid measurement'}
            </p>
          </div>

          <div className="rounded-2xl border border-border-subtle bg-canvas/80 p-3">
            <label className="flex flex-col gap-1 text-[11px] font-semibold text-ink-muted">
              Yarn length (yards)
              <input
                type="number"
                inputMode="decimal"
                min="0"
                value={yarnInput}
                onChange={(event) => setYarnInput(event.target.value)}
                aria-label="Yarn yards"
                className="min-w-0 rounded-xl border border-border-subtle bg-surface px-3 py-1.5 text-sm font-semibold text-ink focus:border-sage focus:outline-none"
              />
            </label>
            <p className="mt-2 text-xs font-medium text-ink">
              {formatCleanNumber(yarnResult.meters, 1)} m ·{' '}
              {formatCleanNumber(yarnResult.feet, 0)} ft
            </p>
          </div>
        </div>
      )}
    </article>
  );
}
