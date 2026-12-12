import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMediaDevices, usePreviewTracks } from '@livekit/components-react';
import { Track } from 'livekit-client';
import Avatar from './Avatar.jsx';
import Icon from './meetingIcons.jsx';
import { noiseFilterSupported } from '../lib/noiseFilter.js';

const IST = { timeZone: 'Asia/Kolkata' };
const day = (iso) => new Date(iso).toLocaleDateString('en-IN', { ...IST, weekday: 'long', day: 'numeric', month: 'long' });
const clock = (iso) => new Date(iso).toLocaleTimeString('en-IN', { ...IST, hour: 'numeric', minute: '2-digit' }).toUpperCase();
const card = 'rounded-2xl border border-line bg-surface shadow-card';
const round = 'grid h-14 w-14 place-items-center rounded-full border transition';
const plain = 'border-line bg-surface text-ink shadow-card hover:border-accent hover:text-accent';
const off = 'border-red-600 bg-red-600 text-white shadow-card hover:bg-red-700';

/** A bar that moves with the microphone, so the person can see they are heard. */
function MicLevel({ track }) {
  const bar = useRef(null);
  useEffect(() => {
    const media = track?.mediaStreamTrack;
    if (!media) return undefined;
    const ctx = new AudioContext();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    ctx.createMediaStreamSource(new MediaStream([media])).connect(analyser);
    const data = new Uint8Array(analyser.fftSize);
    let frame;
    const draw = () => {
      analyser.getByteTimeDomainData(data);
      let peak = 0;
      for (const v of data) peak = Math.max(peak, Math.abs(v - 128));
      if (bar.current) bar.current.style.width = `${Math.min(100, (peak / 64) * 100)}%`;
      frame = requestAnimationFrame(draw);
    };
    draw();
    return () => { cancelAnimationFrame(frame); ctx.close(); };
  }, [track]);
  return (
    <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-tint" aria-hidden="true">
      <div ref={bar} className="h-full w-0 rounded-full bg-gradient-to-r from-emerald-400 to-accent transition-[width] duration-75" />
    </div>
  );
}

function DeviceSelect({ kind, icon, label, value, onChange, disabled }) {
  const devices = useMediaDevices({ kind });
  if (!devices.length) return null;
  return (
    <label className="block min-w-0">
      <span className="mb-1.5 flex items-center gap-2 text-[12px] font-semibold text-muted"><Icon name={icon} size={14} />{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled}
        className="w-full truncate rounded-xl border border-line bg-surface px-3 py-2.5 text-[16px] sm:text-[13.5px] text-ink outline-none focus:border-accent focus:ring-4 focus:ring-accent/15 disabled:opacity-50 [color-scheme:light] [&>option]:bg-white [&>option]:text-ink">
        <option value="">Default</option>
        {devices.filter((d) => d.deviceId && d.deviceId !== 'default').map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `${label} ${i + 1}`}</option>)}
      </select>
    </label>
  );
}

/** Before joining: see yourself, check the microphone and choose devices. */
export default function MeetingLobby({ meeting, me, prefs, setPrefs, onJoin, joining }) {
  const set = (patch) => setPrefs({ ...prefs, ...patch });
  const [problem, setProblem] = useState('');
  const options = useMemo(() => ({
    audio: prefs.mic ? { deviceId: prefs.audioDevice || undefined } : false,
    video: prefs.cam ? { deviceId: prefs.videoDevice || undefined } : false,
  }), [prefs.mic, prefs.cam, prefs.audioDevice, prefs.videoDevice]);
  const tracks = usePreviewTracks(options, () => setProblem('Could not use the camera or microphone. Allow them for this site in the browser, then try again.'));
  const video = tracks?.find((t) => t.kind === Track.Kind.Video);
  const audio = tracks?.find((t) => t.kind === Track.Kind.Audio);
  const videoEl = useRef(null);
  useEffect(() => {
    if (!video || !videoEl.current) return undefined;
    video.attach(videoEl.current);
    return () => { video.detach(); };
  }, [video]);
  useEffect(() => { if (tracks?.length) setProblem(''); }, [tracks]);
  const speakers = typeof HTMLMediaElement !== 'undefined' && 'setSinkId' in HTMLMediaElement.prototype;
  const micName = prefs.mic ? 'Turn microphone off' : 'Turn microphone on';
  const camName = prefs.cam ? 'Turn camera off' : 'Turn camera on';

  return (
    <div className="flex min-h-full flex-col lg:h-full">
      <header className="flex flex-none items-center justify-between gap-3 border-b border-line bg-surface px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-6">
        <div className="flex min-w-0 items-center gap-4">
          <img src="/brand/logo-horizontal.png" alt="NandiVex Technologies" className="h-8 w-auto" />
          <span className="hidden border-l border-line pl-4 text-[13.5px] font-semibold text-muted sm:block">Meetings</span>
        </div>
        <Link to="/meetings" className="btn-line !py-2 text-[13px]"><Icon name="back" size={16} />Back<span className="hidden sm:inline">&nbsp;to meetings</span></Link>
      </header>

      <main className="grid flex-1 gap-4 p-4 pb-28 sm:gap-6 sm:p-6 sm:pb-28 lg:pb-6 lg:min-h-0 lg:grid-cols-[minmax(0,1fr)_26rem]">
        <section className="flex min-w-0 flex-col gap-4 lg:min-h-0">
          <div className="relative aspect-[4/5] max-h-[55vh] w-full min-h-[15rem] sm:aspect-video sm:max-h-none overflow-hidden rounded-3xl bg-tint ring-1 ring-line lg:aspect-auto lg:max-h-none lg:flex-1">
            {prefs.cam && video ? (
              <video ref={videoEl} muted playsInline className="absolute inset-0 h-full w-full -scale-x-100 object-cover" />
            ) : (
              <div className="grid h-full place-items-center pb-16">
                <div className="text-center">
                  <Avatar user={me} className="mx-auto grid h-24 w-24 place-items-center overflow-hidden rounded-full bg-gradient-to-br from-accent to-accent-dark font-display text-4xl font-extrabold text-white shadow-lift sm:h-36 sm:w-36 sm:text-6xl" />
                  <p className="mt-4 text-[13.5px] font-medium text-muted">{prefs.cam ? 'Starting the camera…' : 'Your camera is off'}</p>
                </div>
              </div>
            )}
            <span className="absolute left-4 top-4 rounded-full bg-black/55 px-3 py-1 text-[12.5px] font-semibold text-white backdrop-blur">{me?.name}</span>
            <div className="absolute inset-x-0 bottom-4 flex items-center justify-center gap-4">
              <button type="button" onClick={() => set({ mic: !prefs.mic })} aria-pressed={prefs.mic} aria-label={micName} title={micName} className={`${round} ${prefs.mic ? plain : off}`}><Icon name={prefs.mic ? 'mic' : 'micOff'} size={22} /></button>
              <button type="button" onClick={() => set({ cam: !prefs.cam })} aria-pressed={prefs.cam} aria-label={camName} title={camName} className={`${round} ${prefs.cam ? plain : off}`}><Icon name={prefs.cam ? 'cam' : 'camOff'} size={22} /></button>
            </div>
          </div>

          {problem && <p role="alert" className="rounded-2xl border border-red-500/30 bg-red-50 px-4 py-3 text-[13px] text-red-600">{problem}</p>}

          <div className={`${card} grid flex-none gap-4 p-4 sm:grid-cols-2 xl:grid-cols-3`}>
            <DeviceSelect kind="audioinput" icon="mic" label="Microphone" value={prefs.audioDevice} onChange={(v) => set({ audioDevice: v })} disabled={!prefs.mic} />
            <DeviceSelect kind="videoinput" icon="cam" label="Camera" value={prefs.videoDevice} onChange={(v) => set({ videoDevice: v })} disabled={!prefs.cam} />
            {speakers && <DeviceSelect kind="audiooutput" icon="speaker" label="Speaker" value={prefs.outputDevice} onChange={(v) => set({ outputDevice: v })} />}
            <div className="col-span-full flex items-center gap-3 text-[12.5px] font-semibold text-muted">
              <span className="flex-none">{prefs.mic ? 'Say something to test' : 'Microphone is off'}</span>
              <MicLevel track={prefs.mic ? audio : undefined} />
            </div>
          </div>
        </section>

        <aside className={`${card} flex min-w-0 flex-col overflow-hidden lg:min-h-0`}>
          <div className="flex-1 space-y-5 p-5 sm:p-6 lg:min-h-0 lg:overflow-y-auto">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-accent">Ready to join?</p>
              <h1 className="mt-1 break-words text-2xl sm:text-3xl">{meeting.title}</h1>
              <ul className="mt-3 space-y-1.5 text-[13.5px] text-muted">
                <li className="flex items-center gap-2.5"><Icon name="calendar" size={16} />{day(meeting.startsAt)}</li>
                <li className="flex items-center gap-2.5"><Icon name="clock" size={16} />{clock(meeting.startsAt)} IST</li>
                <li className="flex items-center gap-2.5"><Icon name="user" size={16} />Organised by {meeting.by}</li>
              </ul>
            </div>

            {meeting.agenda && (
              <div className="rounded-xl bg-soft px-4 py-3">
                <p className="text-[11px] font-bold uppercase tracking-wide text-muted">Agenda</p>
                <p className="mt-1 whitespace-pre-wrap break-words text-[13.5px] leading-relaxed">{meeting.agenda}</p>
              </div>
            )}

            <div>
              <p className="text-[11px] font-bold uppercase tracking-wide text-muted">Invited · {meeting.attendees.length}</p>
              <ul className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
                {meeting.attendees.map((a) => (
                  <li key={a.id} className="flex min-w-0 items-center gap-2.5">
                    <Avatar user={a} path={`/employees/${a.id}/photo`} defer className="grid h-8 w-8 flex-none place-items-center overflow-hidden rounded-full bg-accent text-[11px] font-bold text-white" />
                    <span className="truncate text-[13px] font-medium">{a.name}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="flex-none space-y-3 border-t border-line p-5 sm:px-6">
            {noiseFilterSupported && (
              <label className="flex cursor-pointer items-center justify-between gap-3">
                <span className="flex items-center gap-3">
                  <span className="grid h-9 w-9 flex-none place-items-center rounded-xl bg-tint text-accent-dark"><Icon name="wave" size={18} /></span>
                  <span>
                    <span className="block text-[13.5px] font-semibold">Noise cancellation</span>
                    <span className="block text-[12px] text-muted">Removes fans, traffic and typing</span>
                  </span>
                </span>
                <input type="checkbox" role="switch" checked={prefs.noise} onChange={(e) => set({ noise: e.target.checked })} className="peer sr-only" />
                <span className="relative h-6 w-11 flex-none rounded-full bg-line transition after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:transition peer-checked:bg-accent peer-checked:after:translate-x-5 peer-focus-visible:ring-2 peer-focus-visible:ring-accent" aria-hidden="true" />
              </label>
            )}
            {meeting.recorded && (
              <p className="flex items-start gap-2 text-[12px] text-muted"><span className="mt-1 h-2 w-2 flex-none rounded-full bg-red-500" />The sound of this meeting is recorded. Only the organiser, Admins, Co-Founders and the Super Admin can listen to it.</p>
            )}
            <button type="button" onClick={onJoin} disabled={joining} className="btn-solid hidden w-full justify-center !py-3.5 text-[15px] lg:flex">{joining ? 'Joining…' : 'Join now'}</button>
          </div>
        </aside>
      </main>

      <div className="fixed inset-x-0 bottom-0 z-10 flex items-center gap-3 border-t border-line bg-surface px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 lg:hidden">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14px] font-bold">{meeting.title}</p>
          <p className="truncate text-[12px] text-muted">{clock(meeting.startsAt)} IST{meeting.recorded ? ' · Recorded' : ''}</p>
        </div>
        <button type="button" onClick={onJoin} disabled={joining} className="btn-solid flex-none justify-center !px-7 !py-3 text-[15px]">{joining ? 'Joining…' : 'Join now'}</button>
      </div>
    </div>
  );
}
