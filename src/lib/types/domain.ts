export type ThemeMode = 'system' | 'light' | 'dark';

export type ListType = 'basic' | 'grocery' | 'watch' | 'todo' | 'place' | 'bucket';

export type PersonTag = 'maya' | 'sheridan' | 'both';

export type RsvpStatus = 'accepted' | 'tentative' | 'declined' | 'needsAction';

export type MabelMood =
  | 'happy'
  | 'loaf'
  | 'peeking'
  | 'celebrating'
  | 'groceries'
  | 'popcorn'
  | 'sleepy'
  | 'offline'
  | 'nudge-home'
  | 'nudge-store'
  | 'nudge-lap'
  | 'nudge-love'
  | 'nudge-dinner';

export type MabelCareType = 'fed' | 'litter' | 'meds' | 'note';

export interface ProfileSummary {
  id: string;
  display_name: string;
  avatar_url: string | null;
  phone: string | null;
  facetime_handle: string | null;
  dashboard_widget_order: string[] | null;
}

export interface BulletinNoteRow {
  id: string;
  title: string;
  body: string;
  color: string;
  is_pinned: boolean;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface CountdownRow {
  id: string;
  title: string;
  target_date: string;
  color: string;
  icon: string;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface MabelCareLogRow {
  id: string;
  care_type: MabelCareType;
  note: string | null;
  logged_by: string | null;
  logged_at: string;
  created_at: string;
  updated_at: string;
}

export interface ListRow {
  id: string;
  slug: string | null;
  name: string;
  type: ListType;
  icon: string;
  color: string;
  is_default: boolean;
  sort_order: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface ListItemRow {
  id: string;
  list_id: string;
  title: string;
  notes: string | null;
  url: string | null;
  is_checked: boolean;
  checked_at: string | null;
  checked_by: string | null;
  due_date: string | null;
  person_tag: PersonTag | null;
  metadata: Record<string, unknown>;
  add_to_calendar: boolean;
  linked_event_id: string | null;
  memory_note: string | null;
  memory_photos: unknown[];
  sort_order: number;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export type TiebreakerMode = 'random' | 'pick_three';

export type TiebreakerStatus = 'awaiting_partner' | 'completed' | 'cancelled';

export interface TiebreakerSessionRow {
  id: string;
  list_id: string;
  mode: TiebreakerMode;
  status: TiebreakerStatus;
  candidate_item_ids: string[];
  winner_item_id: string | null;
  created_by: string | null;
  chooser_id: string | null;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
}
