import { randomUUID } from 'node:crypto';
import { readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import express, { Router } from 'express';
import {
  AudioCodec, EgressClient, EgressStatus, EncodedFileOutput, EncodedFileType, EncodingOptions, RoomServiceClient, ServerError, TrackSource, TrackType, WebhookReceiver,
} from 'livekit-server-sdk';
import { newKey, putBlob } from './blobStore';
import { config } from './config';
import { prisma } from './db';
import { notify } from './notify';
import { isMeetingApprover } from './roles';

/* The portal's own meeting rooms: our LiveKit server, and the sound recording made of each meeting. */

export const roomsOn = !!(config.LIVEKIT_URL && config.LIVEKIT_API_KEY && config.LIVEKIT_API_SECRET);
export const recordingOn = roomsOn && !!config.RECORDINGS_DIR;

const host = config.LIVEKIT_API_URL ?? config.LIVEKIT_URL?.replace(/^ws/, 'http') ?? '';
const rooms = roomsOn ? new RoomServiceClient(host, config.LIVEKIT_API_KEY, config.LIVEKIT_API_SECRET) : null;
const egress = recordingOn ? new EgressClient(host, config.LIVEKIT_API_KEY, config.LIVEKIT_API_SECRET) : null;

export const roomName = (meetingId: string) => `meeting-${meetingId}`;
const meetingIdOf = (room: string) => (room.startsWith('meeting-') ? room.slice('meeting-'.length) : null);
// The recorder joins the room as a hidden participant whose identity starts with EG_.
const isRecorder = (p?: { identity: string; permission?: { hidden: boolean } }) => !!p && (p.identity.startsWith('EG_') || !!p.permission?.hidden);

export class RoomControlError extends Error {}

async function controlRoom(action: (service: RoomServiceClient) => Promise<void>, missingOk = false) {
  try {
    if (!rooms) throw new Error('Meeting service unavailable');
    await action(rooms);
  } catch (err) {
    if (missingOk && err instanceof ServerError && err.code === 'not_found') return;
    throw new RoomControlError('The meeting service could not confirm the change. Please try again.', { cause: err });
  }
}

/** Disconnects everyone. A room that was never opened is not an error. */
export async function closeRoom(meetingId: string) {
  await controlRoom(async (service) => { await service.deleteRoom(roomName(meetingId)); }, true);
}

/** Mutes the microphone of one person, or of everyone but `except`. */
export async function muteRoom(meetingId: string, identity: string | null, except: string) {
  await controlRoom(async (service) => {
    const room = roomName(meetingId);
    const people = await service.listParticipants(room);
    const targets = people.filter((p) => !isRecorder(p) && (identity ? p.identity === identity : p.identity !== except));
    if (identity && !targets.length) throw new Error('Participant has left');
    await Promise.all(targets.flatMap((p) => p.tracks
      .filter((t) => t.source === TrackSource.MICROPHONE && !t.muted)
      .map((t) => service.mutePublishedTrack(room, p.identity, t.sid, true))));
  });
}

export async function removeFromRoom(meetingId: string, identity: string) {
  await controlRoom(async (service) => { await service.removeParticipant(roomName(meetingId), identity); }, true);
}

export type Controls = { locked: boolean; chatOff: boolean; shareOff: boolean; coHosts: string[]; voiceBoost: boolean; noiseCancel: boolean };

/** What a person may send when the host has turned screen sharing off for others. */
export const CAMERA_AND_MIC = [TrackSource.CAMERA, TrackSource.MICROPHONE];

/** Tells everyone in the room what the host has set, and takes or gives back screen sharing. */
export async function applyControls(meetingId: string, controls: Controls, moderators: string[]) {
  await controlRoom(async (service) => {
    const room = roomName(meetingId);
    const people = await service.listParticipants(room);
    await Promise.all(people.filter((p) => !isRecorder(p)).map((p) => {
      const canPublishSources = controls.shareOff && !moderators.includes(p.identity) ? CAMERA_AND_MIC : [];
      return service.updateParticipant(room, p.identity, { permission: { canSubscribe: true, canPublish: true, canPublishData: true, canPublishSources } });
    }));
    await service.updateRoomMetadata(room, JSON.stringify(controls));
  });
}

// Speech needs less than music, so ask for 64 kbps AAC. The recorder may still write more (about 120 kbps, ~55 MB an hour, in local tests).
const voice = new EncodingOptions({ audioCodec: AudioCodec.AAC, audioBitrate: 64, audioFrequency: 48000 });

// Two people unmuting at once must not start two recordings.
const starting = new Set<string>();

async function ensureRecording(meetingId: string) {
  if (!egress || starting.has(meetingId)) return;
  starting.add(meetingId);
  try {
    const room = roomName(meetingId);
    if ((await egress.listEgress({ roomName: room, active: true })).length) return;
    const file = new EncodedFileOutput({ fileType: EncodedFileType.MP4, filepath: `/recordings/${randomUUID()}.mp4`, disableManifest: true });
    const info = await egress.startRoomCompositeEgress(room, { file }, { audioOnly: true, encodingOptions: voice });
    await prisma.meetingRecording.create({ data: { meetingId, egressId: info.egressId } });
  } catch (err) {
    console.error('could not start the meeting recording', err);
  } finally {
    starting.delete(meetingId);
  }
}

/** Tells the organiser, Admins, Co-Founders and the Super Admin that a recording can be played. */
async function tellReady(meetingId: string) {
  const meeting = await prisma.meeting.findUnique({ where: { id: meetingId }, select: { title: true, createdById: true } });
  if (!meeting) return;
  const approvers = (await prisma.user.findMany({ select: { id: true, role: true } })).filter((u) => isMeetingApprover(u.role)).map((u) => u.id);
  const ids = [...new Set([...(meeting.createdById ? [meeting.createdById] : []), ...approvers])];
  await notify(ids, { type: 'meeting', title: 'Meeting recording ready', body: meeting.title, link: '/meetings' });
}

/** Moves a finished file from the shared folder into storage. */
async function saveRecording(egressId: string, filename: string | undefined, nanoseconds: bigint) {
  const local = filename ? path.join(config.RECORDINGS_DIR!, path.basename(filename)) : null;
  const row = await prisma.meetingRecording.findUnique({ where: { egressId } });
  if (row && row.status === 'recording') {
    const data = local ? await readFile(local).catch(() => null) : null;
    if (data?.length) {
      const key = newKey();
      await putBlob(key, data, 'audio/mp4');
      await prisma.meetingRecording.update({ where: { id: row.id }, data: { status: 'ready', key, size: data.length, seconds: Math.round(Number(nanoseconds) / 1e9) } });
      await tellReady(row.meetingId);
    } else {
      await prisma.meetingRecording.update({ where: { id: row.id }, data: { status: 'failed' } });
    }
  }
  // Also removes the file of a meeting that was deleted while it was being recorded.
  if (local) await rm(local, { force: true });
}

const FINISHED = new Set([EgressStatus.EGRESS_COMPLETE, EgressStatus.EGRESS_FAILED, EgressStatus.EGRESS_ABORTED, EgressStatus.EGRESS_LIMIT_REACHED]);

/** Recordings that still say "recording" though the recorder has stopped (a webhook that never arrived). */
export async function settleRecordings() {
  if (!egress) return;
  const stuck = await prisma.meetingRecording.findMany({ where: { status: 'recording', startedAt: { lt: new Date(Date.now() - 60_000) } }, take: 20 });
  for (const row of stuck) {
    try {
      const [info] = await egress.listEgress({ egressId: row.egressId });
      if (info && !FINISHED.has(info.status)) continue;
      const file = info?.fileResults[0];
      await saveRecording(row.egressId, file?.filename, file?.duration ?? 0n);
    } catch (err) {
      console.error('could not check a meeting recording', err);
    }
  }
}

/** Everyone still marked as inside leaves now: the meeting is over. */
export async function closeVisits(meetingId: string, at = new Date()) {
  await prisma.meetingVisit.updateMany({ where: { meetingId, leftAt: null }, data: { leftAt: at } });
}

/** Keeps the attendance: one row for each connection, opened when it joins and closed when it leaves. */
async function recordVisit(meetingId: string, p: { sid: string; identity: string; name: string; joinedAt: bigint }, at: Date, left: boolean) {
  const joinedAt = p.joinedAt ? new Date(Number(p.joinedAt) * 1000) : at;
  const visit = { meetingId, sid: p.sid, userId: p.identity, name: p.name || 'Guest', joinedAt };
  // The two events can arrive in either order.
  await prisma.meetingVisit.upsert({ where: { sid: p.sid }, create: { ...visit, leftAt: left ? at : null }, update: {} });
  if (left) await prisma.meetingVisit.updateMany({ where: { sid: p.sid, leftAt: null }, data: { leftAt: at } });
}

export const livekitWebhookRouter = Router();

livekitWebhookRouter.post('/', express.raw({ type: '*/*', limit: '200kb' }), async (req, res) => {
  if (!roomsOn) return res.status(404).json({ error: 'Not found.' });
  const receiver = new WebhookReceiver(config.LIVEKIT_API_KEY!, config.LIVEKIT_API_SECRET!);
  const event = await receiver.receive(String(req.body), req.get('Authorization')).catch(() => null);
  if (!event) return res.status(401).json({ error: 'Bad request.' });

  const meetingId = meetingIdOf(event.room?.name ?? '');
  const at = event.createdAt ? new Date(Number(event.createdAt) * 1000) : new Date();
  // Nobody stays in a meeting that is over.
  if (event.event === 'participant_joined' && meetingId && !isRecorder(event.participant)) {
    const meeting = await prisma.meeting.findUnique({ where: { id: meetingId }, select: { endedAt: true, removedIds: true } });
    if (!meeting || meeting.endedAt) await closeRoom(meetingId);
    else if (event.participant && meeting.removedIds.includes(event.participant.identity)) await removeFromRoom(meetingId, event.participant.identity);
    else if (event.participant) await recordVisit(meetingId, event.participant, at, false);
  }
  if (event.event === 'participant_left' && meetingId && event.participant && !isRecorder(event.participant)) {
    if (await prisma.meeting.count({ where: { id: meetingId } })) await recordVisit(meetingId, event.participant, at, true);
  }
  // Recording starts with the first sound (a microphone, or a screen shared with its audio), so a room someone only
  // looked into stays unrecorded.
  if (event.event === 'track_published' && meetingId && event.track?.type === TrackType.AUDIO && !isRecorder(event.participant)) {
    const meeting = await prisma.meeting.findUnique({ where: { id: meetingId }, select: { endedAt: true } });
    if (meeting && !meeting.endedAt) await ensureRecording(meetingId);
  }
  // Everyone left. Before the start time this is only someone who looked in early.
  if (event.event === 'room_finished' && meetingId) {
    await prisma.meeting.updateMany({ where: { id: meetingId, endedAt: null, startsAt: { lte: new Date() } }, data: { endedAt: new Date() } });
    await closeVisits(meetingId, at);
  }
  if (event.event === 'egress_ended' && event.egressInfo && recordingOn) {
    const file = event.egressInfo.fileResults[0];
    await saveRecording(event.egressInfo.egressId, file?.filename, file?.duration ?? 0n);
  }
  res.json({ ok: true });
});
