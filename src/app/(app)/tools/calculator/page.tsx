import { redirect } from 'next/navigation';
import { CalculatorTool, type CalcTab } from '@/components/tools/calculator-tool';
import { requireHouseholdUser } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const VALID_TABS = new Set<CalcTab>(['math', 'tip', 'cooking', 'wood', 'yarn']);

export default async function CalculatorPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const auth = await requireHouseholdUser();
  if (!auth) {
    redirect('/login');
  }
  const resolved = await searchParams;
  const rawTab = typeof resolved.tab === 'string' ? resolved.tab : '';
  const initialTab = VALID_TABS.has(rawTab as CalcTab)
    ? (rawTab as CalcTab)
    : 'math';
  return <CalculatorTool initialTab={initialTab} />;
}
