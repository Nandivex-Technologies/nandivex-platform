import { useEffect, useRef, useState } from 'react';
import { useLocalParticipant, useMediaDeviceSelect, useTrackToggle } from '@livekit/components-react';
import Emoji from './Emoji.jsx';
import Icon from './meetingIcons.jsx';
import { applyNoiseFilter, noiseContext, noiseFilterSupported } from '../lib/noiseFilter.js';
import { REACTIONS } from '../lib/meetingSignals.js';

export const round = 'grid h-10 w-10 sm:h-12 sm:w-12 place-items-center rounded-full border transition disabled:opacity-50';
export const plain = 'border-line bg-surface text-ink shadow-card hover:border-accent hover:text-accent';
export const off = 'border-red-200 bg-red-50 text-red-600 hover:bg-red-100';
export const lit = 'border-accent bg-accent text-white hover:bg-accent-dark';

/** A button's name under it, on wider screens. */
export function Labelled({ text, children }) {
  return (
    <div className="flex flex-col items-center gap-1">
      {children}
      <span className="hidden text-[11px] font-semibold text-muted md:block" aria-hidden="true">{text}</span>
    </div>
  );
}

/** Closes a popup on a click elsewhere or Escape. */
export function useDismiss(open, close) {
  const box = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const outside = (e) => { if (!box.current?.contains(e.target)) close(); };
    const escape = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  }, [open, close]);
  return box;
}

export const popup = 'absolute bottom-full z-30 mb-3 rounded-2xl border border-line bg-surface p-1.5 shadow-lift';

function DeviceList({ kind, title, onPick }) {
  const { devices, activeDeviceId, setActiveMediaDevice } = useMediaDeviceSelect({ kind });
  if (!devices.length) return null;
  return (
    <div>
      <p className="px-3 pb-1 pt-2 text-[11px] font-bold uppercase tracking-wide text-muted">{title}</p>
      <ul>
        {devices.map((d, i) => (
          <li key={d.deviceId}>
            <button type="button" role="menuitemradio" aria-checked={d.deviceId === activeDeviceId}
              onClick={() => { setActiveMediaDevice(d.deviceId).catch(() => {}); onPick(); }}
              className={`block w-full truncate rounded-xl px-3 py-2 text-left text-[13px] hover:bg-soft ${d.deviceId === activeDeviceId ? 'bg-tint font-semibold text-accent-dark' : 'text-ink'}`}>
              {d.label || `${title} ${i + 1}`}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function DeviceMenu({ kind }) {
  const [open, setOpen] = useState(false);
  const [close] = useState(() => () => setOpen(false));
  const box = useDismiss(open, close);
  const mic = kind === 'audioinput';
  const speakers = typeof HTMLMediaElement !== 'undefined' && 'setSinkId' in HTMLMediaElement.prototype;
  return (
    <div ref={box} className="relative -ml-2.5 self-end max-sm:hidden">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-label={`Choose ${mic ? 'microphone' : 'camera'}`}
        className="grid h-[22px] w-[22px] place-items-center rounded-full border border-line bg-surface text-ink shadow-card">
        <Icon name="up" size={12} />
      </button>
      {open && (
        <div role="menu" className={`${popup} left-1/2 max-h-72 w-72 -translate-x-1/2 overflow-y-auto`}>
          <DeviceList kind={kind} title={mic ? 'Microphone' : 'Camera'} onPick={close} />
          {mic && speakers && <DeviceList kind="audiooutput" title="Speaker" onPick={close} />}
        </div>
      )}
    </div>
  );
}

export function Toggle({ source, text, label, on, icon, iconOff, offStyle = off, onStyle = plain, kind, captureOptions, publishOptions }) {
  const { buttonProps, enabled } = useTrackToggle({ source, captureOptions, publishOptions, className: round });
  const { className, children, ...props } = buttonProps;
  const name = enabled ? on : label;
  return (
    <Labelled text={text}>
      <div className="relative flex items-center">
        <button {...props} type="button" aria-label={name} title={name} className={`${round} ${enabled ? onStyle : offStyle}`}><Icon name={enabled ? icon : iconOff} /></button>
        {kind && <DeviceMenu kind={kind} />}
      </div>
    </Labelled>
  );
}

/** `floating` are the reactions of the moment, everyone's: they rise from this button with the sender's name. */
export function ReactionButton({ onPick, floating = [] }) {
  const [open, setOpen] = useState(false);
  const [close] = useState(() => () => setOpen(false));
  const box = useDismiss(open, close);
  return (
    <Labelled text="React">
      <div ref={box} className="relative">
        <div className="pointer-events-none absolute bottom-full left-1/2 z-40" aria-hidden="true">
          {floating.map((f) => (
            <span key={f.id} className="absolute bottom-0 -translate-x-1/2" style={{ left: f.drift }}>
              <span className="meeting-float flex flex-col items-center gap-0.5">
                <Emoji e={f.emoji} size={46} />
                <span className="max-w-[10rem] truncate whitespace-nowrap rounded-full bg-black/70 px-2 py-0.5 text-[11px] font-semibold text-white">{f.name}</span>
              </span>
            </span>
          ))}
        </div>
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-label="Send a reaction" title="Send a reaction" className={`${round} ${open ? lit : plain}`}><Icon name="smile" /></button>
        {open && (
          <div role="menu" className={`${popup} left-1/2 flex -translate-x-1/2 gap-0.5`}>
            {REACTIONS.map((e) => <button key={e} type="button" role="menuitem" onClick={() => { onPick(e); close(); }} aria-label={`React ${e}`} className="grid h-10 w-10 place-items-center rounded-xl transition hover:scale-125 hover:bg-soft"><Emoji e={e} size={28} /></button>)}
          </div>
        )}
      </div>
    </Labelled>
  );
}

/** Noise cancellation is always on in a meeting: puts the filter on the microphone, also after a device change. */
export function NoiseKeeper() {
  const { microphoneTrack } = useLocalParticipant();
  const track = microphoneTrack?.audioTrack;
  useEffect(() => {
    if (!track || !noiseFilterSupported) return undefined;
    let done = false;
    const context = noiseContext();
    // After a page refresh the browser holds audio back until the first click; the filter goes on then, so that
    // the microphone is never silent in the meantime.
    const wake = () => { context.resume().catch(() => {}); };
    window.addEventListener('pointerdown', wake);
    window.addEventListener('keydown', wake);
    context.resume()
      .then(() => (done ? undefined : applyNoiseFilter(track, true)))
      .catch((err) => console.warn('noise filter', err));
    return () => { done = true; window.removeEventListener('pointerdown', wake); window.removeEventListener('keydown', wake); };
  }, [track]);
  return null;
}
