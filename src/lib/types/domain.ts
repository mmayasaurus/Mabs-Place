export type ThemeMode = 'system' | 'light' | 'dark';

export type ColorSchemeId =
  | 'wisteria'
  | 'moss'
  | 'iron'
  | 'starlight'
  | 'yarn'
  | 'tidepool'
  | 'amethyst'
  | 'evergreen'
  | 'graphite';

export type LayoutStyle = 'bento' | 'classic';

export type BackgroundStyle =
  | 'solid'
  | 'dots'
  | 'grid'
  | 'mesh'
  | 'linen'
  | 'stripes'
  | 'stars';

export type BoxBorderStyle =
  | 'vines'
  | 'nails'
  | 'ferns'
  | 'constellations'
  | 'yarn'
  | 'clean'
  | 'waves'
  | 'stitches'
  | 'double'
  | 'glow';

export type VaultCategory = 'home' | 'mabel' | 'contacts' | 'misc';

export type SharedTimerStatus = 'running' | 'paused' | 'completed';

export interface WeatherLocationRow {
  id: string;
  name: string;
  admin1: string | null;
  country: string | null;
  latitude: number;
  longitude: number;
  timezone: string;
  sort_order: number;
  is_starred?: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface StoredPhotoRef {
  key: string;
  fileName: string;
  mimeType?: string;
}

export interface JournalEntryRow {
  id: string;
  title: string;
  body: string;
  entry_date: string;
  mood: string | null;
  prompt: string | null;
  photos: StoredPhotoRef[];
  author_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface JournalReplyRow {
  id: string;
  entry_id: string;
  body: string;
  author_id: string | null;
  created_at: string;
}

export interface PhotoAlbumRow {
  id: string;
  slug: string | null;
  title: string;
  description: string | null;
  cover_key: string | null;
  is_default: boolean;
  sort_order: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface AlbumPhotoRow {
  id: string;
  album_id: string;
  storage_key: string;
  file_name: string;
  caption: string;
  people_tags: string[];
  location_tag: string | null;
  taken_on: string | null;
  uploaded_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface VaultItemRow {
  id: string;
  category: VaultCategory;
  label: string;
  value: string;
  notes: string | null;
  is_pinned: boolean;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface SharedTimerRow {
  id: string;
  label: string;
  preset: string | null;
  duration_seconds: number;
  remaining_seconds: number;
  status: SharedTimerStatus;
  ends_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export type RecipeTemplateType =
  | 'weeknight'
  | 'soup_stew'
  | 'baking'
  | 'slow_cooker'
  | 'breakfast'
  | 'cocktail_drink'
  | 'custom';

export interface RecipeRow {
  id: string;
  title: string;
  template_type: RecipeTemplateType;
  description: string | null;
  servings: string | null;
  prep_minutes: number | null;
  cook_minutes: number | null;
  tags: string[];
  source_url: string | null;
  photo_key: string | null;
  steps: string[];
  notes: string | null;
  is_favorite: boolean;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export type IngredientHaveStatus = 'have' | 'need';

export interface RecipeIngredientRow {
  id: string;
  recipe_id: string;
  name: string;
  quantity: string | null;
  aisle: string | null;
  brand: string | null;
  product_tags: string[];
  have_status: IngredientHaveStatus;
  grocery_item_id: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export type GroceryPricePlatform =
  | 'instacart'
  | 'ubereats'
  | 'in_store'
  | 'other';

export type MealSlot = 'breakfast' | 'lunch' | 'dinner' | 'snack';

export interface MealPlanRow {
  id: string;
  meal_date: string;
  meal_slot: MealSlot;
  recipe_id: string | null;
  custom_title: string | null;
  notes: string | null;
  calendar_event_id: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface GroceryPriceEntryRow {
  id: string;
  item_key: string;
  item_label: string;
  brand: string | null;
  package_size: string | null;
  store_name: string;
  platform: GroceryPricePlatform;
  price_cents: number;
  unit_note: string | null;
  product_url: string | null;
  checked_by: string | null;
  checked_at: string;
  created_at: string;
  updated_at: string;
}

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

export type HomeWidgetSize = 'xs' | 'sm' | 'tall' | 'md' | 'lg';

export type HomeWidgetSizeMap = Record<string, HomeWidgetSize>;

export interface ProfileSummary {
  id: string;
  display_name: string;
  avatar_url: string | null;
  phone: string | null;
  facetime_handle: string | null;
  dashboard_widget_order: string[] | null;
  dashboard_widget_sizes?: HomeWidgetSizeMap | null;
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

export interface MabelCareScheduleRow {
  care_type: 'fed' | 'litter';
  interval_hours: number;
  label: string;
  updated_by: string | null;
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

export type CalendarProvider = 'google' | 'native';

export type CalendarAccessRole = 'owner' | 'writer' | 'reader';

export interface CalendarSourceRow {
  id: string;
  owner_id: string;
  provider: CalendarProvider;
  google_calendar_id: string | null;
  name: string;
  color: string;
  is_primary: boolean;
  is_shared: boolean;
  is_enabled: boolean;
  access_role: CalendarAccessRole;
  sync_token: string | null;
  last_synced_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CalendarAttachment {
  key: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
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
  google_sync_state?: 'synced' | 'pending_push' | 'pending_delete' | 'failed';
  google_sync_error?: string | null;
  attachments: CalendarAttachment[];
  reminder_offsets: number[];
  source_list_item_id: string | null;
  cancelled: boolean;
  created_at: string;
  updated_at: string;
}

export interface EventAttendeeRow {
  id: string;
  event_id: string;
  user_id: string | null;
  email: string;
  display_name: string | null;
  is_external: boolean;
  rsvp_status: RsvpStatus;
  responded_at: string | null;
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

export interface HouseholdProfileRow {
  id: string;
  display_name: string;
  email: string;
}

export type PushCategory =
  | 'chat'
  | 'nudge'
  | 'calendar'
  | 'list_tag'
  | 'tiebreaker';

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

export type ChatMessageKind =
  | 'text'
  | 'image'
  | 'video'
  | 'file'
  | 'gif'
  | 'nudge';

export interface ChatLocationPayload {
  mode: 'heading_home' | 'checkin';
  label: string;
  etaMinutes: number | null;
  etaAt: string | null;
  lat: number | null;
  lon: number | null;
  address: string | null;
}

export interface ChatMessageRow {
  id: string;
  sender_id: string | null;
  kind: ChatMessageKind;
  body: string | null;
  media_key: string | null;
  media_mime: string | null;
  media_size: number | null;
  gif_url: string | null;
  gif_preview_url: string | null;
  nudge_key: string | null;
  location_data?: ChatLocationPayload | null;
  read_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface EchoSourceLink {
  title: string;
  url: string;
}

export interface EchoMessageRow {
  id: string;
  owner_id: string;
  role: 'user' | 'assistant';
  content: string;
  sources: EchoSourceLink[];
  created_at: string;
}
