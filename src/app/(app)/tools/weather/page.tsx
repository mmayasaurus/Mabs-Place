import { redirect } from 'next/navigation';
import { WeatherTool } from '@/components/tools/weather-tool';
import { requireHouseholdUser } from '@/lib/supabase/server';
import type { WeatherLocationRow } from '@/lib/types/domain';

export const dynamic = 'force-dynamic';

export default async function WeatherPage() {
  const auth = await requireHouseholdUser();
  if (!auth) {
    redirect('/login');
  }

  const { data, error } = await auth.supabase
    .from('weather_locations')
    .select('*')
    .order('is_starred', { ascending: false })
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true });

  const initialLocations = (!error && Array.isArray(data) ? data : []) as WeatherLocationRow[];

  return (
    <WeatherTool
      currentUserId={auth.user.id}
      initialLocations={initialLocations}
    />
  );
}
