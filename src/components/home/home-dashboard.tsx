'use client';

import { useEffect, useState } from 'react';
import { BulletinBoard } from '@/components/home/bulletin-board';
import { CountdownsWidget } from '@/components/home/countdowns-widget';
import { MabelCareWidget } from '@/components/home/mabel-care-widget';
import { PinnedListWidgets } from '@/components/home/pinned-list-widgets';
import { MabelIllustration } from '@/components/mabel/mabel-illustrations';
import { useOfflineSyncContext } from '@/components/layout/authenticated-shell';
import type {
  BulletinNoteRow,
  CountdownRow,
  ListItemRow,
  ListRow,
  MabelCareLogRow,
  MabelMood,
} from '@/lib/types/domain';

export interface HomeDashboardProps {
  currentUserId: string;
  currentUserName: string;
  profilesById: Record<string, string>;
  savedWidgetOrder: string[] | null;
  initialNotes: BulletinNoteRow[];
  initialCountdowns: CountdownRow[];
  initialCareLogs: MabelCareLogRow[];
  initialLists: ListRow[];
  initialListItems: ListItemRow[];
  serverLoaded?: {
    notes: boolean;
    countdowns: boolean;
    careLogs: boolean;
    lists: boolean;
    listItems: boolean;
  };
}

interface GreetingState {
  heading: string;
  subtitle: string;
  mood: MabelMood;
}

function getFirstName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return 'friend';
  return trimmed.split(/\s+/)[0] ?? trimmed;
}

function getTimeOfDayGreeting(firstName: string, hour: number): GreetingState {
  if (hour >= 5 && hour < 12) {
    return {
      heading: `Good morning, ${firstName}`,
      subtitle: "Mabel's ready for a cozy start to the day.",
      mood: 'happy',
    };
  }
  if (hour >= 12 && hour < 17) {
    return {
      heading: `Good afternoon, ${firstName}`,
      subtitle: "Hope your day's going smoothly — check in anytime.",
      mood: 'loaf',
    };
  }
  if (hour >= 17 && hour < 21) {
    return {
      heading: `Good evening, ${firstName}`,
      subtitle: 'Time to wind down and see what needs doing tonight.',
      mood: 'loaf',
    };
  }
  return {
    heading: `Cozy night, ${firstName}`,
    subtitle: "Mabel's already curled up for the evening.",
    mood: 'sleepy',
  };
}

export function HomeDashboard({
  currentUserId,
  currentUserName,
  profilesById,
  savedWidgetOrder,
  initialNotes,
  initialCountdowns,
  initialCareLogs,
  initialLists,
  initialListItems,
  serverLoaded = {
    notes: true,
    countdowns: true,
    careLogs: true,
    lists: true,
    listItems: true,
  },
}: HomeDashboardProps) {
  const { triggerSync } = useOfflineSyncContext();
  const firstName = getFirstName(currentUserName);

  const [greeting, setGreeting] = useState<GreetingState>(() => ({
    heading: `Welcome home, ${firstName}`,
    subtitle: "Maya & Sheridan's cozy home base, starring Mabel.",
    mood: 'happy',
  }));

  useEffect(() => {
    setGreeting(getTimeOfDayGreeting(firstName, new Date().getHours()));
  }, [firstName]);

  return (
    <div className="flex flex-col gap-5">
      {/* Cozy Greeting Header */}
      <section className="flex flex-col-reverse items-center justify-between gap-4 rounded-3xl border border-border-subtle bg-surface px-6 py-5 shadow-xs sm:flex-row">
        <div className="text-center sm:text-left">
          <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            {greeting.heading}
          </h1>
          <p className="mt-1 text-sm text-ink-muted">{greeting.subtitle}</p>
        </div>

        <div className="shrink-0">
          <MabelIllustration
            mood={greeting.mood}
            size={96}
            label="Mabel greeting you home"
          />
        </div>
      </section>

      {/* Upper Grid: Shared Bulletin Board + Mabel Care & Countdowns */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <BulletinBoard
            initialNotes={initialNotes}
            currentUserId={currentUserId}
            profilesById={profilesById}
            serverLoaded={serverLoaded.notes}
          />
        </div>

        <div className="flex flex-col gap-5 lg:col-span-5">
          <MabelCareWidget
            initialLogs={initialCareLogs}
            currentUserId={currentUserId}
            currentUserName={currentUserName}
            profilesById={profilesById}
            serverLoaded={serverLoaded.careLogs}
            onMutationQueued={triggerSync}
          />
          <CountdownsWidget
            initialCountdowns={initialCountdowns}
            currentUserId={currentUserId}
            serverLoaded={serverLoaded.countdowns}
          />
        </div>
      </div>

      {/* Personalized Pinned Full List Widgets */}
      <PinnedListWidgets
        allLists={initialLists}
        initialItems={initialListItems}
        savedWidgetOrder={savedWidgetOrder}
        currentUserId={currentUserId}
        listsServerLoaded={serverLoaded.lists}
        itemsServerLoaded={serverLoaded.listItems}
        onMutationQueued={triggerSync}
      />
    </div>
  );
}
