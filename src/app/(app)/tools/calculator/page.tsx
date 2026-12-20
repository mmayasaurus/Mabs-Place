import { redirect } from 'next/navigation';
import { CalculatorTool } from '@/components/tools/calculator-tool';
import { requireHouseholdUser } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export default async function CalculatorPage() {
  const auth = await requireHouseholdUser();
  if (!auth) {
    redirect('/login');
  }
  return <CalculatorTool />;
}
