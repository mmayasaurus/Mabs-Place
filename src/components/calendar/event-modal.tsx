'use client';

import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Bell,
  Calendar as CalendarIcon,
  Check,
  ExternalLink,
  Image,
  Loader2,
  Lock,
  MapPin,
  Paperclip,
  Plus,
  Repeat,
  Sparkles,
  Trash2,
  Upload,
  Users,
  X,
} from '@/components/icons';
import { prepareAiImageData } from '@/lib/ai/client-image';
import {
  buildMapsUrl,
  buildRruleString,
  CALENDAR_CATEGORIES,
  CALENDAR_COLORS,
  COMMON_TIMEZONES,
  formatReminderLabel,
  formatRsvpLabel,
  isValidEmail,
  normalizeEmail,
  REMINDER_PRESETS,
  WEEKDAY_CODES,
  type WeekdayCode,
} from '@/lib/calendar/helpers';
import {
  addDaysToDateKey,
  extractUtcDateKey,
  getWallClockParts,
  zonedWallClockToUtc,
} from '@/lib/calendar/recurrence';
import { deleteStorageObject } from '@/lib/storage/client-upload';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { useDialogA11y } from '@/hooks/use-dialog-a11y';
import type {
  CalendarAttachment,
  CalendarEventRow,
  CalendarOccurrence,
  CalendarSourceRow,
  EventAttendeeRow,
  HouseholdProfileRow,
  RsvpStatus,
} from '@/lib/types/domain';

export interface EventModalSavePayload {
  id?: string;
  edit_scope?: 'single' | 'series';
  occurrence_start?: string | null;
  title: string;
  description: string | null;
  location: string | null;
  color: string | null;
  category: string | null;
  source_id: string | null;
  all_day: boolean;
  start_at: string;
  end_at: string;
  timezone: string;
  rrule: string | null;
  sync_to_google: boolean;
  reminder_offsets: number[];
  attachments: CalendarAttachment[];
  attendees: Array<{
    email: string;
    display_name: string | null;
    rsvp_status: RsvpStatus;
  }>;
}

export interface EventModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUserId: string;
  currentUserEmail: string;
  profiles: HouseholdProfileRow[];
  sources: CalendarSourceRow[];
  occurrence: CalendarOccurrence | null;
  attendees: EventAttendeeRow[];
  defaultDateKey: string;
  readOnly: boolean;
  onSave: (payload: EventModalSavePayload) => Promise<void>;
  onDelete: (params: {
    id: string;
    edit_scope: 'single' | 'series';
    occurrence_start: string | null;
  }) => Promise<void>;
  onRsvp: (eventId: string, status: RsvpStatus) => Promise<void>;
}

type RecurrenceFreq = 'NONE' | 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY' | 'CUSTOM';

interface DraftAttendee {
  email: string;
  display_name: string | null;
  rsvp_status: RsvpStatus;
  is_external: boolean;
}

function pad2(num: number): string {
  return String(num).padStart(2, '0');
}

function isoToLocalInputs(
  iso: string,
  timeZone: string,
  allDay: boolean
): { date: string; time: string } {
  if (allDay) {
    return { date: extractUtcDateKey(iso), time: '09:00' };
  }
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return { date: extractUtcDateKey(new Date().toISOString()), time: '09:00' };
  }
  const parts = getWallClockParts(parsed, timeZone);
  return {
    date: `${parts.year}-${pad2(parts.month)}-${pad2(parts.day)}`,
    time: `${pad2(parts.hour)}:${pad2(parts.minute)}`,
  };
}

function localInputsToIso(
  date: string,
  time: string,
  timeZone: string,
  allDay: boolean,
  isEnd: boolean
): string {
  if (allDay) {
    return isEnd ? `${date}T23:59:59.999Z` : `${date}T00:00:00.000Z`;
  }
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = (time || '09:00').split(':').map(Number);
  return zonedWallClockToUtc(
    {
      year: y || 2026,
      month: m || 1,
      day: d || 1,
      hour: hh || 0,
      minute: mm || 0,
      second: 0,
      ms: 0,
    },
    timeZone
  ).toISOString();
}

function parseInitialRecurrence(rrule: string | null): {
  freq: RecurrenceFreq;
  interval: number;
  byDay: WeekdayCode[];
  until: string;
  count: string;
  custom: string;
} {
  if (!rrule || !rrule.trim()) {
    return {
      freq: 'NONE',
      interval: 1,
      byDay: [],
      until: '',
      count: '',
      custom: '',
    };
  }
  const clean = rrule.trim().replace(/^RRULE:/i, '');
  const map = new Map<string, string>();
  for (const part of clean.split(';')) {
    const [k, v] = part.split('=');
    if (k && v) map.set(k.trim().toUpperCase(), v.trim());
  }
  const freqRaw = map.get('FREQ')?.toUpperCase();
  const allowed: RecurrenceFreq[] = ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'];
  if (!freqRaw || !allowed.includes(freqRaw as RecurrenceFreq)) {
    return {
      freq: 'CUSTOM',
      interval: 1,
      byDay: [],
      until: '',
      count: '',
      custom: clean,
    };
  }

  const byDayRaw = map.get('BYDAY');
  const byDay = byDayRaw
    ? (byDayRaw
        .split(',')
        .map((code) => code.trim().toUpperCase())
        .filter((code): code is WeekdayCode =>
          (WEEKDAY_CODES as readonly string[]).includes(code)
        ) as WeekdayCode[])
    : [];

  const untilRaw = map.get('UNTIL') ?? '';
  const until =
    /^\d{8}/.test(untilRaw)
      ? `${untilRaw.slice(0, 4)}-${untilRaw.slice(4, 6)}-${untilRaw.slice(6, 8)}`
      : '';

  return {
    freq: freqRaw as RecurrenceFreq,
    interval: Math.max(1, Number(map.get('INTERVAL') ?? '1') || 1),
    byDay,
    until,
    count: map.get('COUNT') ?? '',
    custom: clean,
  };
}

function getWritableDefaultSourceId(
  sources: CalendarSourceRow[],
  currentUserId: string
): string | null {
  const shared = sources.find(
    (s) => s.is_shared && s.is_enabled && s.access_role !== 'reader'
  );
  if (shared) return shared.id;
  const ownPrimary = sources.find(
    (s) => s.owner_id === currentUserId && s.is_primary && s.access_role !== 'reader'
  );
  return ownPrimary?.id ?? null;
}

export function EventModal({
  isOpen,
  onClose,
  currentUserId,
  currentUserEmail,
  profiles,
  sources,
  occurrence,
  attendees,
  defaultDateKey,
  readOnly,
  onSave,
  onDelete,
  onRsvp,
}: EventModalProps) {
  const existingEvent: CalendarEventRow | null = occurrence?.event ?? null;
  const isEditing = Boolean(existingEvent);
  const isRecurringSeries = Boolean(existingEvent?.rrule && !existingEvent.recurrence_id);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState('');
  const [color, setColor] = useState<string>(CALENDAR_COLORS[0].hex);
  const [category, setCategory] = useState<string>('general');
  const [sourceId, setSourceId] = useState<string>('');
  const [allDay, setAllDay] = useState(false);
  const [timezone, setTimezone] = useState('America/New_York');
  const [startDate, setStartDate] = useState(defaultDateKey);
  const [startTime, setStartTime] = useState('09:00');
  const [endDate, setEndDate] = useState(defaultDateKey);
  const [endTime, setEndTime] = useState('10:00');

  const [recFreq, setRecFreq] = useState<RecurrenceFreq>('NONE');
  const [recInterval, setRecInterval] = useState(1);
  const [recByDay, setRecByDay] = useState<WeekdayCode[]>([]);
  const [recUntil, setRecUntil] = useState('');
  const [recCount, setRecCount] = useState('');
  const [recCustom, setRecCustom] = useState('');
  const [editScope, setEditScope] = useState<'single' | 'series'>('series');

  const [reminderOffsets, setReminderOffsets] = useState<number[]>([10]);
  const [customReminder, setCustomReminder] = useState('');
  const [attachments, setAttachments] = useState<CalendarAttachment[]>([]);
  const [removedAttachmentKeys, setRemovedAttachmentKeys] = useState<string[]>([]);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);

  const [draftAttendees, setDraftAttendees] = useState<DraftAttendee[]>([]);
  const [guestEmail, setGuestEmail] = useState('');
  const [syncToGoogle, setSyncToGoogle] = useState(false);

  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [isRsvping, setIsRsvping] = useState(false);
  const [localRsvp, setLocalRsvp] = useState<RsvpStatus>('needsAction');
  const [aiOpen, setAiOpen] = useState(false);
  const [aiText, setAiText] = useState('');
  const [aiParsing, setAiParsing] = useState(false);
  const aiPhotoRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  async function runAiEventParse(payload: { text?: string; photo?: File }) {
    setAiParsing(true);
    setFormError(null);
    try {
      const images = payload.photo ? [await prepareAiImageData(payload.photo)] : [];
      const res = await fetch('/api/ai/calendar/parse', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          text: payload.text?.trim() || undefined,
          images,
          todayDateKey: defaultDateKey,
          timeZone: timezone,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        event?: {
          title?: string;
          startDate?: string | null;
          startTime?: string | null;
          endDate?: string | null;
          endTime?: string | null;
          allDay?: boolean;
          location?: string | null;
          description?: string | null;
          category?: string | null;
          reminderOffsets?: number[];
        };
        error?: string;
      } | null;
      if (!res.ok || !data?.event) {
        setFormError(data?.error || 'Could not extract event details.');
        return;
      }
      const ev = data.event;
      if (ev.title) setTitle(ev.title);
      if (ev.startDate) setStartDate(ev.startDate);
      if (ev.endDate) setEndDate(ev.endDate);
      else if (ev.startDate) setEndDate(ev.startDate);
      if (typeof ev.allDay === 'boolean') setAllDay(ev.allDay);
      if (ev.startTime) setStartTime(ev.startTime);
      if (ev.endTime) setEndTime(ev.endTime);
      if (ev.location) setLocation(ev.location);
      if (ev.description) setDescription(ev.description);
      if (ev.category) setCategory(ev.category.toLowerCase());
      if (Array.isArray(ev.reminderOffsets) && ev.reminderOffsets.length > 0) {
        setReminderOffsets(ev.reminderOffsets);
      }
      setAiOpen(false);
      setAiText('');
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Could not parse event.');
    } finally {
      setAiParsing(false);
    }
  }

  const householdEmailSet = useMemo(() => {
    const set = new Set<string>();
    for (const profile of profiles) {
      if (profile.email) set.add(normalizeEmail(profile.email));
    }
    if (currentUserEmail) set.add(normalizeEmail(currentUserEmail));
    return set;
  }, [profiles, currentUserEmail]);

  const writableSources = useMemo(
    () =>
      sources.filter(
        (s) =>
          !(s.owner_id !== currentUserId && s.is_primary) &&
          (s.owner_id === currentUserId || (s.is_shared && s.is_enabled)) &&
          s.access_role !== 'reader'
      ),
    [sources, currentUserId]
  );

  const hasExternalGuests = useMemo(
    () => draftAttendees.some((att) => att.is_external),
    [draftAttendees]
  );

  const isGoogleSource = Boolean(
    sources.find((s) => s.id === sourceId)?.provider === 'google'
  );
  const effectiveSyncToGoogle =
    hasExternalGuests || isGoogleSource ? true : syncToGoogle;

  const occurrenceKey = occurrence?.occurrence_key ?? null;
  const occurrenceRef = useRef(occurrence);
  const attendeesRef = useRef(attendees);
  const sourcesRef = useRef(sources);
  const defaultDateKeyRef = useRef(defaultDateKey);
  const currentUserIdRef = useRef(currentUserId);
  const currentUserEmailRef = useRef(currentUserEmail);

  occurrenceRef.current = occurrence;
  attendeesRef.current = attendees;
  sourcesRef.current = sources;
  defaultDateKeyRef.current = defaultDateKey;
  currentUserIdRef.current = currentUserId;
  currentUserEmailRef.current = currentUserEmail;

  // Reset form strictly when the modal opens or switches to a different occurrence
  // so Realtime/parent re-renders never wipe unsaved edits.
  useEffect(() => {
    if (!isOpen) return;
    setFormError(null);
    setUploadStatus(null);
    setConfirmDeleteOpen(false);
    setGuestEmail('');
    setCustomReminder('');

    const currentOccurrence = occurrenceRef.current;
    const currentEvent = currentOccurrence?.event ?? null;
    const currentAttendees = attendeesRef.current;
    const currentSources = sourcesRef.current;
    const initialDateKey = defaultDateKeyRef.current;
    const userId = currentUserIdRef.current;
    const userEmail = currentUserEmailRef.current;

    if (currentEvent && currentOccurrence) {
      const tz = currentEvent.timezone || 'America/New_York';
      const startParsed = isoToLocalInputs(
        currentOccurrence.start_at,
        tz,
        currentEvent.all_day
      );
      const endParsed = isoToLocalInputs(
        currentOccurrence.end_at,
        tz,
        currentEvent.all_day
      );

      setTitle(currentEvent.title);
      setDescription(currentEvent.description ?? '');
      setLocation(currentEvent.location ?? '');
      setColor(currentEvent.color || CALENDAR_COLORS[0].hex);
      setCategory(currentEvent.category || 'general');
      setSourceId(currentEvent.source_id ?? '');
      setAllDay(currentEvent.all_day);
      setTimezone(tz);
      setStartDate(startParsed.date);
      setStartTime(startParsed.time);
      setEndDate(endParsed.date);
      setEndTime(endParsed.time);

      const rec = parseInitialRecurrence(currentEvent.rrule);
      setRecFreq(rec.freq);
      setRecInterval(rec.interval);
      setRecByDay(rec.byDay);
      setRecUntil(rec.until);
      setRecCount(rec.count);
      setRecCustom(rec.custom);
      setEditScope(
        currentEvent.rrule && !currentEvent.recurrence_id ? 'single' : 'series'
      );

      setReminderOffsets(
        Array.isArray(currentEvent.reminder_offsets)
          ? [...currentEvent.reminder_offsets]
          : []
      );
      setAttachments(
        Array.isArray(currentEvent.attachments)
          ? [...currentEvent.attachments]
          : []
      );
      setSyncToGoogle(Boolean(currentEvent.sync_to_google));

      const mappedAtt: DraftAttendee[] = currentAttendees.map((a) => ({
        email: normalizeEmail(a.email),
        display_name: a.display_name,
        rsvp_status: a.rsvp_status,
        is_external: a.is_external,
      }));
      setDraftAttendees(mappedAtt);

      const mine = mappedAtt.find(
        (a) => a.email === normalizeEmail(userEmail)
      );
      setLocalRsvp(mine?.rsvp_status ?? 'needsAction');
    } else {
      setTitle('');
      setDescription('');
      setLocation('');
      setColor(CALENDAR_COLORS[0].hex);
      setCategory('general');
      setSourceId(getWritableDefaultSourceId(currentSources, userId) ?? '');
      setAllDay(false);
      setTimezone('America/New_York');
      setStartDate(initialDateKey);
      setStartTime('19:00');
      setEndDate(initialDateKey);
      setEndTime('20:00');
      setRecFreq('NONE');
      setRecInterval(1);
      setRecByDay([]);
      setRecUntil('');
      setRecCount('');
      setRecCustom('');
      setEditScope('series');
      setReminderOffsets([10]);
      setAttachments([]);
      setSyncToGoogle(false);
      setDraftAttendees([]);
      setLocalRsvp('needsAction');
    }
  }, [isOpen, occurrenceKey]);

  useDialogA11y({
    open: isOpen && !confirmDeleteOpen,
    onClose,
    containerRef: dialogRef,
  });

  if (!isOpen) return null;

  const currentSource = sources.find((s) => s.id === sourceId) ?? null;

  function toggleWeekday(day: WeekdayCode) {
    setRecByDay((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );
  }

  function addReminderOffset(minutes: number) {
    if (!Number.isFinite(minutes) || minutes < 0) return;
    const rounded = Math.round(minutes);
    setReminderOffsets((prev) =>
      prev.includes(rounded)
        ? prev
        : [...prev, rounded].sort((a, b) => a - b)
    );
  }

  function removeReminderOffset(minutes: number) {
    setReminderOffsets((prev) => prev.filter((m) => m !== minutes));
  }

  function handleAddGuest(rawEmail: string, displayName: string | null = null) {
    const email = normalizeEmail(rawEmail);
    if (!isValidEmail(email)) {
      setFormError('Enter a valid email address for the guest.');
      return;
    }
    setFormError(null);
    if (draftAttendees.some((a) => a.email === email)) {
      setGuestEmail('');
      return;
    }
    const isExternal = !householdEmailSet.has(email);
    setDraftAttendees((prev) => [
      ...prev,
      {
        email,
        display_name: displayName,
        rsvp_status: 'needsAction',
        is_external: isExternal,
      },
    ]);
    if (isExternal) {
      setSyncToGoogle(true);
    }
    setGuestEmail('');
  }

  function removeGuest(email: string) {
    setDraftAttendees((prev) => prev.filter((a) => a.email !== email));
  }

  async function handleFileUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setUploadStatus('Waiting for connection');
      return;
    }

    const kind = file.type.startsWith('image/')
      ? 'image'
      : file.type.startsWith('video/')
        ? 'video'
        : 'file';

    setIsUploading(true);
    setUploadStatus(`Uploading ${file.name}…`);
    setFormError(null);

    try {
      const presignRes = await fetch('/api/storage/presign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind,
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          sizeBytes: file.size,
        }),
      });
      const presignData = (await presignRes.json().catch(() => null)) as {
        url?: string;
        key?: string;
        headers?: Record<string, string>;
        error?: string;
      } | null;

      if (!presignRes.ok || !presignData?.url || !presignData.key) {
        setUploadStatus(null);
        setFormError(presignData?.error || 'Could not prepare file upload.');
        return;
      }

      const uploadRes = await fetch(presignData.url, {
        method: 'PUT',
        headers: {
          'Content-Type':
            presignData.headers?.['Content-Type'] ??
            (file.type || 'application/octet-stream'),
        },
        body: file,
      });

      if (!uploadRes.ok) {
        setUploadStatus(null);
        setFormError('File upload failed. Please try again.');
        return;
      }

      setAttachments((prev) => [
        ...prev,
        {
          key: presignData.key!,
          fileName: file.name,
          mimeType: (file.type || 'application/octet-stream').toLowerCase(),
          sizeBytes: file.size,
        },
      ]);
      setUploadStatus(null);
    } catch {
      setUploadStatus(
        typeof navigator !== 'undefined' && !navigator.onLine
          ? 'Waiting for connection'
          : null
      );
      if (typeof navigator === 'undefined' || navigator.onLine) {
        setFormError('File upload failed. Please try again.');
      }
    } finally {
      setIsUploading(false);
    }
  }

  async function handleOpenAttachment(attachment: CalendarAttachment) {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setUploadStatus('Waiting for connection');
      return;
    }
    try {
      const res = await fetch(
        `/api/storage/presign?key=${encodeURIComponent(attachment.key)}`
      );
      const data = (await res.json().catch(() => null)) as { url?: string } | null;
      if (res.ok && data?.url && /^https?:\/\//i.test(data.url)) {
        window.open(data.url, '_blank', 'noopener,noreferrer');
      } else {
        setFormError('Unable to open attachment right now.');
      }
    } catch {
      setUploadStatus('Waiting for connection');
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (readOnly) return;

    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setFormError('Please enter an event title.');
      return;
    }

    let startIso = localInputsToIso(
      startDate,
      startTime,
      timezone,
      allDay,
      false
    );
    const normalizedEndDate = endDate < startDate ? startDate : endDate;
    let endIso = localInputsToIso(
      normalizedEndDate,
      endTime,
      timezone,
      allDay,
      true
    );

    // Preserve the original series anchor date when editing an entire recurring series
    // unless the user intentionally moved it to another date.
    if (
      isEditing &&
      isRecurringSeries &&
      editScope === 'series' &&
      existingEvent &&
      occurrence
    ) {
      const occStartParsed = isoToLocalInputs(
        occurrence.start_at,
        timezone,
        existingEvent.all_day
      );
      const occEndParsed = isoToLocalInputs(
        occurrence.end_at,
        timezone,
        existingEvent.all_day
      );
      if (startDate === occStartParsed.date && endDate === occEndParsed.date) {
        const seriesStartParsed = isoToLocalInputs(
          existingEvent.start_at,
          timezone,
          allDay
        );
        const seriesEndParsed = isoToLocalInputs(
          existingEvent.end_at,
          timezone,
          allDay
        );
        startIso = localInputsToIso(
          seriesStartParsed.date,
          startTime,
          timezone,
          allDay,
          false
        );
        endIso = localInputsToIso(
          seriesEndParsed.date < seriesStartParsed.date
            ? seriesStartParsed.date
            : seriesEndParsed.date,
          endTime,
          timezone,
          allDay,
          true
        );
      }
    }

    if (Date.parse(endIso) < Date.parse(startIso)) {
      setFormError('End time must be after start time.');
      return;
    }

    const rrule = buildRruleString({
      freq: recFreq,
      interval: recInterval,
      byDay: recByDay,
      until: recUntil,
      count: recCount ? Number(recCount) : null,
      custom: recCustom,
    });

    setFormError(null);
    setIsSaving(true);
    try {
      await onSave({
        id: existingEvent?.id,
        edit_scope: isRecurringSeries ? editScope : 'series',
        occurrence_start: occurrence?.recurrence_id ?? occurrence?.start_at ?? null,
        title: cleanTitle,
        description: description.trim() || null,
        location: location.trim() || null,
        color,
        category,
        source_id: sourceId || null,
        all_day: allDay,
        start_at: startIso,
        end_at: endIso,
        timezone,
        rrule,
        sync_to_google: effectiveSyncToGoogle,
        reminder_offsets: reminderOffsets,
        attachments,
        attendees: draftAttendees.map(({ email, display_name, rsvp_status }) => ({
          email,
          display_name,
          rsvp_status,
        })),
      });
      onClose();
      if (!(isRecurringSeries && editScope === 'single')) {
        for (const oldKey of removedAttachmentKeys) {
          if (oldKey && !attachments.some((att) => att.key === oldKey)) {
            void deleteStorageObject(oldKey);
          }
        }
      }
      setRemovedAttachmentKeys([]);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Unable to save event.'
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDeleteConfirmed() {
    if (!existingEvent || readOnly) return;
    setIsDeleting(true);
    setFormError(null);
    try {
      await onDelete({
        id: existingEvent.id,
        edit_scope: isRecurringSeries ? editScope : 'series',
        occurrence_start: occurrence?.recurrence_id ?? occurrence?.start_at ?? null,
      });
      setConfirmDeleteOpen(false);
      onClose();
      if (!(isRecurringSeries && editScope === 'single')) {
        for (const oldKey of removedAttachmentKeys) {
          if (oldKey && !attachments.some((att) => att.key === oldKey)) {
            void deleteStorageObject(oldKey);
          }
        }
      }
      setRemovedAttachmentKeys([]);
    } catch (err) {
      setConfirmDeleteOpen(false);
      setFormError(
        err instanceof Error ? err.message : 'Unable to delete event.'
      );
    } finally {
      setIsDeleting(false);
    }
  }

  async function handleRsvpClick(status: RsvpStatus) {
    if (!existingEvent) return;
    setIsRsvping(true);
    setFormError(null);
    try {
      await onRsvp(existingEvent.id, status);
      setLocalRsvp(status);
      const ownEmail = normalizeEmail(currentUserEmail);
      setDraftAttendees((prev) => {
        const exists = prev.some((a) => a.email === ownEmail);
        if (exists) {
          return prev.map((a) =>
            a.email === ownEmail ? { ...a, rsvp_status: status } : a
          );
        }
        return [
          ...prev,
          {
            email: ownEmail,
            display_name:
              profiles.find((p) => p.id === currentUserId)?.display_name ||
              null,
            rsvp_status: status,
            is_external: false,
          },
        ];
      });
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Unable to update RSVP.'
      );
    } finally {
      setIsRsvping(false);
    }
  }

  const mapsHref = location.trim() ? buildMapsUrl(location) : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 md:backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
      role="presentation"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="event-modal-title"
        className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border border-border-subtle bg-surface shadow-xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border-subtle px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-2">
            <CalendarIcon className="h-5 w-5 shrink-0 text-sage" aria-hidden="true" />
            <h2
              id="event-modal-title"
              className="truncate text-lg font-bold text-ink"
            >
              {readOnly
                ? 'Event details'
                : isEditing
                  ? 'Edit event'
                  : 'New event'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close event dialog"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto px-5 py-4 space-y-4">
          {readOnly && (
            <div className="flex items-center gap-2 rounded-2xl border border-border-subtle bg-surface-muted px-3.5 py-2.5 text-sm text-ink">
              <Lock className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
              <span>
                {currentSource?.name || "Partner's"} primary Google calendar is
                view-only. You can still update your own RSVP below.
              </span>
            </div>
          )}

          {formError && (
            <div
              role="alert"
              className="rounded-2xl border border-blush bg-blush-soft px-3.5 py-2.5 text-sm text-ink"
            >
              {formError}
            </div>
          )}

          {isEditing && isRecurringSeries && !readOnly && (
            <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-xs">
              <Repeat className="h-4 w-4 text-sage" aria-hidden="true" />
              <span className="font-semibold text-ink">Recurring edit:</span>
              <button
                type="button"
                onClick={() => setEditScope('single')}
                className={`rounded-full px-3 py-1 font-semibold transition-colors ${
                  editScope === 'single'
                    ? 'bg-sage-soft text-sage-ink'
                    : 'bg-surface-muted text-ink-muted hover:text-ink'
                }`}
              >
                This event only
              </button>
              <button
                type="button"
                onClick={() => setEditScope('series')}
                className={`rounded-full px-3 py-1 font-semibold transition-colors ${
                  editScope === 'series'
                    ? 'bg-sage-soft text-sage-ink'
                    : 'bg-surface-muted text-ink-muted hover:text-ink'
                }`}
              >
                Entire series
              </button>
            </div>
          )}

          {/* Dedicated RSVP Controls for existing events */}
          {isEditing && existingEvent && (
            <div className="rounded-2xl border border-border-subtle bg-canvas p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wide text-ink-muted">
                  Your RSVP
                </span>
                <div className="flex items-center gap-1.5">
                  {(
                    [
                      ['accepted', 'Going'],
                      ['tentative', 'Maybe'],
                      ['declined', 'Declined'],
                    ] as const
                  ).map(([status, label]) => {
                    const active = localRsvp === status;
                    return (
                      <button
                        key={status}
                        type="button"
                        disabled={isRsvping}
                        onClick={() => handleRsvpClick(status)}
                        className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                          active
                            ? status === 'declined'
                              ? 'bg-blush-soft text-ink ring-1 ring-blush'
                              : 'bg-sage-soft text-sage-ink ring-1 ring-sage'
                            : 'bg-surface-muted text-ink-muted hover:text-ink'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* AI Auto-Fill from Text or Photo */}
          {!isEditing && !readOnly && (
            <div className="rounded-2xl border border-sage/35 bg-sage-soft/40 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-sage-ink">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  Auto-fill from text or photo
                </span>
                <button
                  type="button"
                  onClick={() => setAiOpen((prev) => !prev)}
                  className="rounded-full bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink hover:bg-surface-muted"
                >
                  {aiOpen ? 'Hide' : 'Open'}
                </button>
              </div>
              {aiOpen && (
                <div className="mt-2.5 flex flex-col gap-2">
                  <textarea
                    rows={2}
                    value={aiText}
                    onChange={(e) => setAiText(e.target.value)}
                    aria-label="Paste event text"
                    placeholder="Paste appointment reminder, flight info, or message…"
                    className="w-full rounded-xl border border-border-subtle bg-surface px-3 py-2 text-xs text-ink"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      ref={aiPhotoRef}
                      type="file"
                      accept="image/*"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (file) void runAiEventParse({ photo: file });
                      }}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={aiParsing}
                      onClick={() => aiPhotoRef.current?.click()}
                      className="inline-flex h-8 items-center gap-1 rounded-full border border-border-subtle bg-surface px-2.5 text-[11px] font-semibold text-ink hover:bg-surface-muted disabled:opacity-45"
                    >
                      <Image className="h-3.5 w-3.5" aria-hidden="true" />
                      Card / flyer photo
                    </button>
                    <button
                      type="button"
                      disabled={aiParsing || !aiText.trim()}
                      onClick={() => void runAiEventParse({ text: aiText })}
                      className="inline-flex h-8 items-center gap-1.5 rounded-full bg-sage-ink px-3.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-45 dark:bg-sage dark:text-canvas"
                    >
                      {aiParsing ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {aiParsing ? 'Reading…' : 'Fill fields'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Title */}
          <div>
            <label htmlFor="evt-title" className="mb-1 block text-xs font-semibold text-ink-muted">
              Title
            </label>
            <input
              id="evt-title"
              type="text"
              value={title}
              disabled={readOnly}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Dinner date, Mabel vet visit, flight…"
              required
              className="w-full rounded-xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-sm font-medium text-ink placeholder:text-ink-muted/70 focus:border-sage focus:outline-none disabled:opacity-75"
            />
          </div>

          {/* Calendar Source & All-day */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="evt-source" className="mb-1 block text-xs font-semibold text-ink-muted">
                Calendar
              </label>
              {readOnly ? (
                <div className="rounded-xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-sm text-ink">
                  {currentSource?.name || "Mab's Place"}
                </div>
              ) : (
                <select
                  id="evt-source"
                  value={sourceId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setSourceId(nextId);
                    const picked = sources.find((s) => s.id === nextId);
                    if (picked?.provider === 'google') {
                      setSyncToGoogle(true);
                    }
                  }}
                  className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2.5 text-sm text-ink focus:border-sage focus:outline-none"
                >
                  <option value="">Mab&apos;s Place (Household)</option>
                  {writableSources.map((src) => (
                    <option key={src.id} value={src.id}>
                      {src.is_shared
                        ? `${src.name} (Shared)`
                        : `${src.name}${src.is_primary ? ' (Primary)' : ''}`}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="flex items-end">
              <label className="flex w-full cursor-pointer items-center justify-between rounded-xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-sm text-ink">
                <span className="font-medium">All-day event</span>
                <input
                  type="checkbox"
                  checked={allDay}
                  disabled={readOnly}
                  onChange={(e) => {
                    const nextAllDay = e.target.checked;
                    setAllDay(nextAllDay);
                    if (nextAllDay && endDate < startDate) {
                      setEndDate(startDate);
                    }
                  }}
                  className="h-4 w-4 accent-sage"
                />
              </label>
            </div>
          </div>

          {/* Dates / Times / Timezone */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="evt-start-date" className="mb-1 block text-xs font-semibold text-ink-muted">
                Start
              </label>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  id="evt-start-date"
                  type="date"
                  value={startDate}
                  disabled={readOnly}
                  onChange={(e) => {
                    const next = e.target.value;
                    setStartDate(next);
                    if (endDate < next) {
                      setEndDate(allDay ? next : addDaysToDateKey(next, 0));
                    }
                  }}
                  className="min-w-0 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink focus:border-sage focus:outline-none disabled:opacity-75"
                />
                {!allDay && (
                  <input
                    aria-label="Start time"
                    type="time"
                    value={startTime}
                    disabled={readOnly}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="min-w-0 w-full rounded-xl border border-border-subtle bg-canvas px-2.5 py-2 text-sm text-ink focus:border-sage focus:outline-none disabled:opacity-75"
                  />
                )}
              </div>
            </div>

            <div>
              <label htmlFor="evt-end-date" className="mb-1 block text-xs font-semibold text-ink-muted">
                End
              </label>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  id="evt-end-date"
                  type="date"
                  value={endDate}
                  min={startDate}
                  disabled={readOnly}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="min-w-0 w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink focus:border-sage focus:outline-none disabled:opacity-75"
                />
                {!allDay && (
                  <input
                    aria-label="End time"
                    type="time"
                    value={endTime}
                    disabled={readOnly}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="min-w-0 w-full rounded-xl border border-border-subtle bg-canvas px-2.5 py-2 text-sm text-ink focus:border-sage focus:outline-none disabled:opacity-75"
                  />
                )}
              </div>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="evt-tz" className="mb-1 block text-xs font-semibold text-ink-muted">
                Timezone
              </label>
              <select
                id="evt-tz"
                value={timezone}
                disabled={readOnly || allDay}
                onChange={(e) => setTimezone(e.target.value)}
                className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink focus:border-sage focus:outline-none disabled:opacity-75"
              >
                {!(COMMON_TIMEZONES as readonly string[]).includes(timezone) && (
                  <option value={timezone}>{timezone}</option>
                )}
                {COMMON_TIMEZONES.map((tz) => (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="evt-category" className="mb-1 block text-xs font-semibold text-ink-muted">
                Category
              </label>
              <select
                id="evt-category"
                value={category}
                disabled={readOnly}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink focus:border-sage focus:outline-none disabled:opacity-75"
              >
                {CALENDAR_CATEGORIES.map((cat) => (
                  <option key={cat.value} value={cat.value}>
                    {cat.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Color */}
          <div>
            <span className="mb-1.5 block text-xs font-semibold text-ink-muted">
              Color
            </span>
            <div className="flex flex-wrap gap-2">
              {CALENDAR_COLORS.map((swatch) => {
                const selected = color.toLowerCase() === swatch.hex.toLowerCase();
                const isLightSwatch = ['#F2A7B5', '#A8B44A', '#D9A86C'].includes(
                  swatch.hex.toUpperCase()
                );
                return (
                  <button
                    key={swatch.id}
                    type="button"
                    disabled={readOnly}
                    aria-label={swatch.label}
                    onClick={() => setColor(swatch.hex)}
                    className={`inline-flex h-8 w-8 items-center justify-center rounded-full border-2 transition-transform ${
                      selected
                        ? 'scale-105 border-ink'
                        : 'border-transparent hover:scale-105'
                    }`}
                    style={{ backgroundColor: swatch.hex }}
                  >
                    {selected && (
                      <Check
                        className={`h-4 w-4 ${isLightSwatch ? 'text-[#1C1920]' : 'text-white'}`}
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Recurrence Builder */}
          <div className="space-y-2 rounded-2xl border border-border-subtle bg-canvas p-3.5">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-ink-muted">
              <Repeat className="h-4 w-4 text-sage" aria-hidden="true" />
              <span>Recurrence</span>
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              <select
                aria-label="Repeat frequency"
                value={recFreq}
                disabled={readOnly}
                onChange={(e) => setRecFreq(e.target.value as RecurrenceFreq)}
                className="rounded-xl border border-border-subtle bg-surface px-3 py-2 text-sm text-ink focus:border-sage focus:outline-none disabled:opacity-75"
              >
                <option value="NONE">Does not repeat</option>
                <option value="DAILY">Daily</option>
                <option value="WEEKLY">Weekly</option>
                <option value="MONTHLY">Monthly</option>
                <option value="YEARLY">Yearly</option>
                <option value="CUSTOM">Custom RRULE</option>
              </select>

              {recFreq !== 'NONE' && recFreq !== 'CUSTOM' && (
                <>
                  <input
                    aria-label="Repeat interval"
                    type="number"
                    min={1}
                    max={99}
                    value={recInterval}
                    disabled={readOnly}
                    onChange={(e) =>
                      setRecInterval(Math.max(1, Number(e.target.value) || 1))
                    }
                    className="rounded-xl border border-border-subtle bg-surface px-3 py-2 text-sm text-ink focus:border-sage focus:outline-none disabled:opacity-75"
                    placeholder="Every N"
                  />
                  <input
                    aria-label="Repeat until date"
                    type="date"
                    value={recUntil}
                    disabled={readOnly}
                    onChange={(e) => {
                      setRecUntil(e.target.value);
                      if (e.target.value) setRecCount('');
                    }}
                    className="rounded-xl border border-border-subtle bg-surface px-3 py-2 text-sm text-ink focus:border-sage focus:outline-none disabled:opacity-75"
                  />
                  <input
                    aria-label="Repeat count"
                    type="number"
                    min={1}
                    max={999}
                    value={recCount}
                    disabled={readOnly}
                    onChange={(e) => {
                      const val = e.target.value;
                      setRecCount(val);
                      if (val) setRecUntil('');
                    }}
                    placeholder="Or N times"
                    className="rounded-xl border border-border-subtle bg-surface px-3 py-2 text-sm text-ink focus:border-sage focus:outline-none disabled:opacity-75 sm:col-span-3"
                  />
                </>
              )}
            </div>

            {recFreq === 'WEEKLY' && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {WEEKDAY_CODES.map((day) => {
                  const active = recByDay.includes(day);
                  return (
                    <button
                      key={day}
                      type="button"
                      disabled={readOnly}
                      onClick={() => toggleWeekday(day)}
                      className={`h-8 w-10 rounded-full text-xs font-semibold transition-colors ${
                        active
                          ? 'bg-sage-soft text-sage-ink ring-1 ring-sage'
                          : 'bg-surface-muted text-ink-muted hover:text-ink'
                      }`}
                    >
                      {day}
                    </button>
                  );
                })}
              </div>
            )}

            {recFreq === 'CUSTOM' && (
              <input
                aria-label="Custom RRULE string"
                type="text"
                value={recCustom}
                disabled={readOnly}
                onChange={(e) => setRecCustom(e.target.value)}
                placeholder="FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,TH"
                className="w-full rounded-xl border border-border-subtle bg-surface px-3 py-2 text-xs font-mono text-ink focus:border-sage focus:outline-none"
              />
            )}
          </div>

          {/* Location + Map Link */}
          <div>
            <div className="mb-1 flex items-center justify-between">
              <label htmlFor="evt-location" className="text-xs font-semibold text-ink-muted">
                Location
              </label>
              {mapsHref && (
                <a
                  href={mapsHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-sage-ink hover:underline"
                >
                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                  Open in Maps
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              )}
            </div>
            <input
              id="evt-location"
              type="text"
              value={location}
              disabled={readOnly}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Address or place name"
              className="w-full rounded-xl border border-border-subtle bg-canvas px-3.5 py-2 text-sm text-ink placeholder:text-ink-muted/70 focus:border-sage focus:outline-none disabled:opacity-75"
            />
          </div>

          {/* Description */}
          <div>
            <label htmlFor="evt-description" className="mb-1 block text-xs font-semibold text-ink-muted">
              Description
            </label>
            <textarea
              id="evt-description"
              rows={3}
              value={description}
              disabled={readOnly}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Notes, confirmation numbers, packing list…"
              className="w-full resize-y rounded-xl border border-border-subtle bg-canvas px-3.5 py-2 text-sm text-ink placeholder:text-ink-muted/70 focus:border-sage focus:outline-none disabled:opacity-75"
            />
          </div>

          {/* Attendees & RSVPs */}
          <div className="space-y-2.5 rounded-2xl border border-border-subtle bg-canvas p-3.5">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-ink-muted">
              <Users className="h-4 w-4 text-sage" aria-hidden="true" />
              <span>Attendees &amp; RSVPs</span>
            </div>

            {!readOnly && (
              <>
                <div className="flex flex-wrap gap-1.5">
                  {profiles.map((profile) => {
                    const alreadyAdded = draftAttendees.some(
                      (a) => a.email === normalizeEmail(profile.email)
                    );
                    return (
                      <button
                        key={profile.id}
                        type="button"
                        disabled={alreadyAdded}
                        onClick={() =>
                          handleAddGuest(profile.email, profile.display_name)
                        }
                        className="inline-flex items-center gap-1 rounded-full border border-border-subtle bg-surface px-3 py-1 text-xs font-semibold text-ink transition-colors hover:bg-sage-soft hover:text-sage-ink disabled:opacity-45"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        {profile.display_name || profile.email}
                      </button>
                    );
                  })}
                </div>
                <div className="flex gap-2">
                  <input
                    type="email"
                    aria-label="Add guest email"
                    value={guestEmail}
                    onChange={(e) => setGuestEmail(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (guestEmail.trim()) handleAddGuest(guestEmail);
                      }
                    }}
                    placeholder="Invite external email…"
                    className="min-w-0 flex-1 rounded-xl border border-border-subtle bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-muted/70 focus:border-sage focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (guestEmail.trim()) handleAddGuest(guestEmail);
                    }}
                    className="rounded-xl bg-surface-muted px-3.5 py-2 text-xs font-semibold text-ink hover:bg-sage-soft hover:text-sage-ink"
                  >
                    Add
                  </button>
                </div>
              </>
            )}

            {draftAttendees.length === 0 ? (
              <p className="text-xs text-ink-muted">No guests added yet.</p>
            ) : (
              <ul className="space-y-1.5">
                {draftAttendees.map((att) => (
                  <li
                    key={att.email}
                    className="flex items-center justify-between gap-2 rounded-xl bg-surface px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-ink">
                        {att.display_name || att.email}
                        {att.is_external && (
                          <span className="ml-1.5 rounded-full bg-blush-soft px-2 py-0.5 text-[10px] font-bold text-ink">
                            External
                          </span>
                        )}
                      </p>
                      <p className="truncate text-ink-muted">{att.email}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          att.rsvp_status === 'accepted'
                            ? 'bg-sage-soft text-sage-ink'
                            : att.rsvp_status === 'declined'
                              ? 'bg-blush-soft text-ink'
                              : 'bg-surface-muted text-ink-muted'
                        }`}
                      >
                        {formatRsvpLabel(att.rsvp_status)}
                      </span>
                      {!readOnly && (
                        <button
                          type="button"
                          onClick={() => removeGuest(att.email)}
                          aria-label={`Remove ${att.email}`}
                          className="rounded-full p-1 text-ink-muted hover:bg-surface-muted hover:text-ink"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Push Reminders */}
          <div className="space-y-2 rounded-2xl border border-border-subtle bg-canvas p-3.5">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-ink-muted">
              <Bell className="h-4 w-4 text-sage" aria-hidden="true" />
              <span>Push reminders</span>
            </div>

            {!readOnly && (
              <div className="flex flex-wrap gap-1.5">
                {REMINDER_PRESETS.map((preset) => {
                  const active = reminderOffsets.includes(preset.minutes);
                  return (
                    <button
                      key={preset.minutes}
                      type="button"
                      onClick={() =>
                        active
                          ? removeReminderOffset(preset.minutes)
                          : addReminderOffset(preset.minutes)
                      }
                      className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                        active
                          ? 'bg-sage-soft text-sage-ink ring-1 ring-sage'
                          : 'bg-surface-muted text-ink-muted hover:text-ink'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            )}

            {!readOnly && (
              <div className="flex gap-2">
                <input
                  type="number"
                  min={0}
                  max={40320}
                  aria-label="Custom reminder minutes before event"
                  value={customReminder}
                  onChange={(e) => setCustomReminder(e.target.value)}
                  placeholder="Custom minutes before…"
                  className="min-w-0 flex-1 rounded-xl border border-border-subtle bg-surface px-3 py-1.5 text-xs text-ink focus:border-sage focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (customReminder.trim()) {
                      addReminderOffset(Number(customReminder));
                      setCustomReminder('');
                    }
                  }}
                  className="rounded-xl bg-surface-muted px-3 py-1.5 text-xs font-semibold text-ink hover:bg-sage-soft hover:text-sage-ink"
                >
                  Add
                </button>
              </div>
            )}

            {reminderOffsets.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {reminderOffsets.map((minutes) => (
                  <span
                    key={minutes}
                    className="inline-flex items-center gap-1 rounded-full bg-surface px-2.5 py-1 text-xs font-medium text-ink"
                  >
                    {formatReminderLabel(minutes)}
                    {!readOnly && (
                      <button
                        type="button"
                        onClick={() => removeReminderOffset(minutes)}
                        aria-label={`Remove ${formatReminderLabel(minutes)} reminder`}
                        className="text-ink-muted hover:text-ink"
                      >
                        <X className="h-3 w-3" aria-hidden="true" />
                      </button>
                    )}
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-xs text-ink-muted">No reminders set.</p>
            )}
          </div>

          {/* Private R2 Attachments */}
          <div className="space-y-2 rounded-2xl border border-border-subtle bg-canvas p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-ink-muted">
                <Paperclip className="h-4 w-4 text-sage" aria-hidden="true" />
                <span>Attachments</span>
              </div>
              {!readOnly && (
                <>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="application/pdf,text/plain,text/csv,image/*"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={isUploading}
                    onClick={() => {
                      if (typeof navigator !== 'undefined' && !navigator.onLine) {
                        setUploadStatus('Waiting for connection');
                        return;
                      }
                      fileInputRef.current?.click();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full bg-surface-muted px-3 py-1.5 text-xs font-semibold text-ink hover:bg-sage-soft hover:text-sage-ink disabled:opacity-60"
                  >
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    Upload file
                  </button>
                </>
              )}
            </div>

            {uploadStatus && (
              <p
                role="status"
                className="rounded-xl bg-blush-soft px-3 py-1.5 text-xs font-medium text-ink"
              >
                {uploadStatus}
              </p>
            )}

            {attachments.length > 0 ? (
              <ul className="space-y-1.5">
                {attachments.map((att) => (
                  <li
                    key={att.key}
                    className="flex items-center justify-between gap-2 rounded-xl bg-surface px-3 py-2 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => handleOpenAttachment(att)}
                      className="inline-flex min-w-0 items-center gap-1.5 truncate font-semibold text-sage-ink hover:underline"
                    >
                      <Paperclip className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span className="truncate">{att.fileName}</span>
                    </button>
                    {!readOnly && (
                      <button
                        type="button"
                        onClick={() => {
                          setAttachments((prev) =>
                            prev.filter((item) => item.key !== att.key)
                          );
                          setRemovedAttachmentKeys((prev) =>
                            prev.includes(att.key) ? prev : [...prev, att.key]
                          );
                        }}
                        aria-label={`Remove ${att.fileName}`}
                        className="rounded-full p-1 text-ink-muted hover:bg-surface-muted hover:text-ink"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-ink-muted">
                Files stay private in Mab&apos;s Place. Synced Google events include
                secure links in the description.
              </p>
            )}
          </div>

          {/* Export / Sync to Google Toggle */}
          <div className="rounded-2xl border border-border-subtle bg-canvas p-3.5">
            <label className="flex cursor-pointer items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-ink">
                  Export / Sync to Google Calendar
                </p>
                <p className="text-xs text-ink-muted">
                  {hasExternalGuests
                    ? 'Locked ON because external guests are invited so Google can deliver invites.'
                    : isGoogleSource
                      ? 'Always synced because this event lives on a Google Calendar.'
                      : 'Keep this event mirrored to Google Calendar.'}
                </p>
              </div>
              <input
                type="checkbox"
                checked={effectiveSyncToGoogle}
                disabled={readOnly || hasExternalGuests || isGoogleSource}
                onChange={(e) => setSyncToGoogle(e.target.checked)}
                className="h-4 w-4 shrink-0 accent-sage disabled:opacity-75"
              />
            </label>
          </div>

          {/* Footer Actions */}
          <div className="flex items-center justify-between gap-3 border-t border-border-subtle pt-4 pb-[env(safe-area-inset-bottom)] sm:pb-0">
            {isEditing && !readOnly ? (
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setConfirmDeleteOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-blush bg-blush-soft px-3.5 py-2 text-sm font-semibold text-ink transition-opacity hover:opacity-90 disabled:opacity-60"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                {isDeleting ? 'Deleting…' : 'Delete'}
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-border-subtle bg-surface-muted px-4 py-2 text-sm font-semibold text-ink hover:bg-canvas"
              >
                {readOnly ? 'Close' : 'Cancel'}
              </button>
              {!readOnly && (
                <button
                  type="submit"
                  disabled={isSaving || isUploading}
                  className="rounded-xl bg-sage-ink px-5 py-2 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-60 dark:bg-sage dark:text-canvas"
                >
                  {isSaving ? 'Saving…' : isEditing ? 'Save changes' : 'Create event'}
                </button>
              )}
            </div>
          </div>
        </form>
      </div>

      <ConfirmDialog
        open={confirmDeleteOpen && Boolean(existingEvent)}
        title={`Delete "${existingEvent?.title ?? 'event'}"?`}
        description={
          isRecurringSeries && editScope === 'single'
            ? 'This cancels only this occurrence of the recurring event.'
            : 'This permanently removes the event from your shared calendar.'
        }
        confirmLabel="Delete"
        tone="danger"
        loading={isDeleting}
        onConfirm={() => void handleDeleteConfirmed()}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </div>
  );
}
