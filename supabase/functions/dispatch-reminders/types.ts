// Mirrors minimal calendar/notification types from src/lib/types/domain.ts
// so supabase/functions/dispatch-reminders is 100% self-contained for Deno deploy.

export type RsvpStatus = 'accepted' | 'tentative' | 'declined' | 'needsAction';

export type CalendarProvider = 'google' | 'native';

export interface NotificationPrefs {
  chat: boolean;
  nudge: boolean;
  calendar: boolean;
  push_google_synced_reminders: boolean;
  list_tag: boolean;
  tiebreaker: boolean;
  morning_digest?: boolean;
  morning_digest_hour?: number;
  morning_digest_timezone?: string;
}

export interface CalendarEventRow {
  id: string;
  source_id: string | null;
  created_by: string | null;
  title: string;
  description: string | null;
  location: string | null;
  color: string | null;
  category: string | null;
  start_at: string;
  end_at: string;
  all_day: boolean;
  timezone: string;
  rrule: string | null;
  recurrence_id: string | null;
  sync_to_google: boolean;
  google_event_id: string | null;
  google_etag: string | null;
  attachments: unknown[];
  reminder_offsets: number[];
  source_list_item_id: string | null;
  cancelled: boolean;
  created_at: string;
  updated_at: string;
}

export interface CalendarOccurrence {
  event: CalendarEventRow;
  occurrence_key: string;
  start_at: string;
  end_at: string;
  is_recurring_instance: boolean;
  recurrence_id: string | null;
  all_day_start_date: string | null;
  all_day_end_date: string | null;
}
