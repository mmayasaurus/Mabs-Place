import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { CalculatorTool } from '@/components/tools/calculator-tool';
import { ToolsHub } from '@/components/tools/tools-hub';

describe('ToolsHub and CalculatorTool', () => {
  afterEach(() => {
    cleanup();
  });

  test('ToolsHub renders all 10 square tool cards linking to their sub-routes', () => {
    render(<ToolsHub />);

    const expected: Array<[RegExp, string]> = [
      [/^echo/i, '/tools/echo'],
      [/calculator/i, '/tools/calculator'],
      [/weather/i, '/tools/weather'],
      [/shared journal/i, '/tools/journal'],
      [/photo albums/i, '/tools/albums'],
      [/house vault/i, '/tools/vault'],
      [/shared timers/i, '/tools/timers'],
      [/recipe cookbook/i, '/tools/cookbook'],
      [/grocery compare/i, '/tools/grocery-compare'],
      [/^scrapbook/i, '/tools/scrapbook'],
    ];

    for (const [name, href] of expected) {
      const link = screen.getByRole('link', { name });
      expect(link).toHaveAttribute('href', href);
    }
  });

  test('CalculatorTool switches modes and computes cooking conversions live', () => {
    render(<CalculatorTool />);

    const exprInput = screen.getByLabelText(/math expression/i);
    fireEvent.change(exprInput, { target: { value: '(5 + 3) × 4' } });
    fireEvent.click(screen.getByRole('button', { name: '=' }));
    expect(screen.getByText('32')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /^cooking$/i }));
    expect(screen.getByText(/180 g/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /^wood$/i }));
    expect(screen.getAllByText('1 13/16"').length).toBeGreaterThanOrEqual(2);

    fireEvent.click(screen.getByRole('tab', { name: /yarn & sew/i }));
    expect(screen.getByText('DK / Light Worsted')).toBeInTheDocument();
  });
});
