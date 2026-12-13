import { useEffect, useRef, useState } from 'react';
import { ArrowClockwise, ArrowCounterClockwise, DownloadSimple, Pause, Play, SpeakerHigh, SpeakerSlash } from '@phosphor-icons/react';

const SPEEDS = [1, 1.25, 1.5, 2];
const SKIP = 10;

const clock = (s) => {
  const t = Math.max(0, Math.floor(s));
  const two = (n) => String(n).padStart(2, '0');
  return `${t >= 3600 ? `${Math.floor(t / 3600)}:${two(Math.floor((t % 3600) / 60))}` : Math.floor(t / 60)}:${two(t % 60)}`;
};

const round = 'grid h-9 w-9 flex-none place-items-center rounded-full text-muted transition hover:bg-surface hover:text-accent';

/** A recording's player in the portal's own look: play, jump back and forward, seek, speed, mute and download.
    `seconds` stands in until the file says how long it is. */
export default function AudioPlayer({ src, seconds, fileName, label }) {
  const audio = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const [total, setTotal] = useState(seconds || 0);
  const [speed, setSpeed] = useState(1);
  const [muted, setMuted] = useState(false);

  useEffect(() => { audio.current.playbackRate = speed; }, [speed, src]);

  const toggle = () => { if (audio.current.paused) audio.current.play().catch(() => {}); else audio.current.pause(); };
  const seek = (to) => {
    const next = Math.min(total, Math.max(0, to));
    audio.current.currentTime = next;
    setAt(next);
  };
  const done = total ? Math.min(100, (at / total) * 100) : 0;

  return (
    <div role="group" aria-label={label} className="rounded-2xl border border-line bg-soft px-4 py-3">
      <audio ref={audio} src={src} autoPlay muted={muted} preload="metadata"
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
        onTimeUpdate={(e) => setAt(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => { if (Number.isFinite(e.currentTarget.duration)) setTotal(e.currentTarget.duration); }} />

      <div className="flex items-center gap-3">
        <button type="button" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'} title={playing ? 'Pause' : 'Play'}
          className="grid h-12 w-12 flex-none place-items-center rounded-full bg-accent text-white shadow-card transition hover:bg-accent-dark">
          {playing ? <Pause size={20} weight="fill" aria-hidden="true" /> : <Play size={20} weight="fill" aria-hidden="true" />}
        </button>
        <div className="min-w-0 flex-1">
          <input type="range" min="0" max={total || 0} step="0.1" value={at} onChange={(e) => seek(Number(e.target.value))} aria-label="Position in the recording" aria-valuetext={`${clock(at)} of ${clock(total)}`}
            className="h-1.5 w-full cursor-pointer appearance-none rounded-full outline-offset-4 [&::-moz-range-thumb]:h-3.5 [&::-moz-range-thumb]:w-3.5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-accent [&::-webkit-slider-thumb]:h-3.5 [&::-webkit-slider-thumb]:w-3.5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-accent [&::-webkit-slider-thumb]:shadow"
            style={{ background: `linear-gradient(to right, #7c3aed ${done}%, rgba(124, 58, 237, 0.18) ${done}%)` }} />
          <div className="mt-1 flex justify-between text-[11.5px] font-semibold tabular-nums text-muted">
            <span>{clock(at)}</span>
            <span>{clock(total)}</span>
          </div>
        </div>
      </div>

      <div className="mt-1 flex flex-wrap items-center justify-end gap-1">
        <button type="button" onClick={() => seek(at - SKIP)} aria-label={`Back ${SKIP} seconds`} title={`Back ${SKIP} seconds`} className={round}><ArrowCounterClockwise size={18} weight="bold" aria-hidden="true" /></button>
        <button type="button" onClick={() => seek(at + SKIP)} aria-label={`Forward ${SKIP} seconds`} title={`Forward ${SKIP} seconds`} className={round}><ArrowClockwise size={18} weight="bold" aria-hidden="true" /></button>
        <button type="button" onClick={() => setSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length])} aria-label={`Speed ${speed} times`} title="Change speed" className={`${round} w-12 text-[12.5px] font-bold tabular-nums`}>{speed}×</button>
        <button type="button" onClick={() => setMuted((v) => !v)} aria-pressed={muted} aria-label={muted ? 'Sound on' : 'Mute'} title={muted ? 'Sound on' : 'Mute'} className={round}>
          {muted ? <SpeakerSlash size={19} weight="duotone" aria-hidden="true" /> : <SpeakerHigh size={19} weight="duotone" aria-hidden="true" />}
        </button>
        <a href={src} download={fileName} aria-label="Download the recording" title="Download" className={round}><DownloadSimple size={19} weight="duotone" aria-hidden="true" /></a>
      </div>
    </div>
  );
}
