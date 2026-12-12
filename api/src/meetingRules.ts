// When the portal's own meeting room is open. People may arrive a little early, and meetings often run over.
export const ROOM_OPENS_MS = 15 * 60 * 1000;
export const ROOM_OVERRUN_MS = 2 * 3600 * 1000;

export function roomOpen(startsAt: Date, minutes: number, now = new Date()) {
  const t = now.getTime();
  return t >= startsAt.getTime() - ROOM_OPENS_MS && t <= startsAt.getTime() + minutes * 60_000 + ROOM_OVERRUN_MS;
}
