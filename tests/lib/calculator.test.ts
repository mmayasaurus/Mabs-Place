import { describe, expect, test } from 'vitest';
import {
  calculateBoardFeet,
  calculateFabricRequirement,
  calculateTip,
  classifyWpi,
  convertCookingMeasurement,
  convertWoodLength,
  convertYarnLength,
  estimateSkeinYardage,
  evaluateMathExpression,
  parseFractionalInches,
} from '@/lib/tools/calculator';

describe('calculator & converter helpers', () => {
  test('evaluates safe math expressions with precedence, parens, and %', () => {
    expect(evaluateMathExpression('(12.5 + 3.25) × 4')).toMatchObject({
      ok: true,
      value: 63,
    });
    expect(evaluateMathExpression('200 × 15%')).toMatchObject({
      ok: true,
      value: 30,
    });
    expect(evaluateMathExpression('10 ÷ 0').ok).toBe(false);
    expect(evaluateMathExpression('2 + alert(1)').ok).toBe(false);
  });

  test('calculates tips and splits with optional round-up', () => {
    const exact = calculateTip(100, 20, 2, false);
    expect(exact.tipAmount).toBeCloseTo(20);
    expect(exact.totalAmount).toBeCloseTo(120);
    expect(exact.perPerson).toBeCloseTo(60);

    const rounded = calculateTip(50, 18, 2, true);
    expect(rounded.perPerson).toBe(30);
    expect(rounded.totalAmount).toBe(60);
  });

  test('converts cooking measurements with ingredient density and recipe scaling', () => {
    const flourGrams = convertCookingMeasurement({
      amount: 1,
      fromUnit: 'cup',
      toUnit: 'g',
      ingredientId: 'ap_flour',
      scale: 2,
    });
    expect(flourGrams).toBeCloseTo(240, 1);

    const butterGrams = convertCookingMeasurement({
      amount: 1,
      fromUnit: 'cup',
      toUnit: 'g',
      ingredientId: 'butter',
      scale: 1,
    });
    expect(butterGrams).toBeCloseTo(227, 1);
  });

  test('parses and converts woodworking fractional inches and board feet', () => {
    expect(parseFractionalInches('1 13/16')).toBeCloseTo(1.8125, 4);
    expect(parseFractionalInches('3/8"')).toBeCloseTo(0.375, 4);

    const wood = convertWoodLength({ raw: '1 13/16', fromUnit: 'in' });
    expect(wood).not.toBeNull();
    expect(wood!.frac16).toBe('1 13/16"');
    expect(wood!.mm).toBeCloseTo(46.0375, 2);

    const bf = calculateBoardFeet({
      thicknessIn: 1,
      widthIn: 6,
      lengthFt: 8,
      quantity: 2,
      pricePerBf: 5,
    });
    expect(bf.boardFeet).toBeCloseTo(8);
    expect(bf.totalCost).toBeCloseTo(40);
  });

  test('handles yarn length, WPI, skein yardage, and sewing fabric math', () => {
    expect(convertYarnLength(100, 'yd').meters).toBeCloseTo(91.44, 2);
    expect(classifyWpi(11).weight).toBe('DK / Light Worsted');

    const skein = estimateSkeinYardage({
      totalWeightGrams: 100,
      sampleLengthYards: 10,
      sampleWeightGrams: 4,
    });
    expect(skein).not.toBeNull();
    expect(skein!.totalYards).toBeCloseTo(250, 1);

    const fab = calculateFabricRequirement({
      pieceWidthIn: 10,
      pieceHeightIn: 10,
      seamAllowanceIn: 0.5,
      pieceCount: 4,
      fabricWidthIn: 44,
    });
    expect(fab).not.toBeNull();
    expect(fab!.cutWidthIn).toBe(11);
    expect(fab!.piecesPerRow).toBe(4);
    expect(fab!.rows).toBe(1);
  });
});
