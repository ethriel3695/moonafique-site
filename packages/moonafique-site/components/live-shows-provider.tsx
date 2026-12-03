"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { emptySchedule, scheduleState, trustScheduleLiveStatus, type LiveSchedule } from "@/lib/live-shows";
import { startSchedulePolling } from "@/lib/live-shows-polling";

export const LiveShowsContext = createContext<{ schedule: LiveSchedule; fixedNow?: Date }>({ schedule: emptySchedule });

export function LiveShowsProvider({ initialSchedule, children }: { initialSchedule: LiveSchedule; children?: ReactNode }) {
  const [schedule, setSchedule] = useState(initialSchedule);
  useEffect(() => startSchedulePolling(initialSchedule, next => {
    // A valid empty list clears cancelled shows; older snapshots cannot
    // replace newer dates already displayed in this tab.
    setSchedule(previous => !previous.syncedAt || Date.parse(next.syncedAt!) >= Date.parse(previous.syncedAt) ? next : previous);
  }), [initialSchedule]);
  const value = useMemo(() => ({ schedule }), [schedule]);
  return <LiveShowsContext.Provider value={value}>{children}</LiveShowsContext.Provider>;
}

export function useShowClock(initialNow: string) {
  const { fixedNow } = useContext(LiveShowsContext);
  const [clock, setClock] = useState(() => new Date(initialNow));
  useEffect(() => {
    if (fixedNow) return;
    const refresh = () => setClock(new Date());
    refresh();
    const timer = window.setInterval(refresh, 60_000);
    window.addEventListener("focus", refresh);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", refresh); };
  }, [fixedNow]);

  return fixedNow ?? clock;
}

export function useLiveSchedule(now: Date) {
  const { schedule } = useContext(LiveShowsContext);
  const state = scheduleState(schedule, now);
  return { ...schedule, shows: state === "unavailable" ? [] : schedule.shows, state, trustLiveStatus: trustScheduleLiveStatus(schedule, now) };
}
