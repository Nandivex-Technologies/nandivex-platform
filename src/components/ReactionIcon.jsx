/* Our own glossy 3D-style reaction artwork. Each icon is layered gradients, a rim shade and a soft highlight, so it
   looks the same on every device. The keys are the emoji characters the API stores. */

const Grad = ({ id, stops, x2 = 1, y2 = 1 }) => (
  <linearGradient id={id} x1="0" y1="0" x2={x2} y2={y2}>
    {stops.map(([o, c]) => <stop key={o} offset={o} stopColor={c} />)}
  </linearGradient>
);

const Gloss = ({ d, o = 0.55 }) => <path d={d} fill="#fff" opacity={o} />;

function Heart() {
  return (
    <>
      <defs>
        <Grad id="rx-h1" stops={[[0, '#ff9fb2'], [0.45, '#f43f5e'], [1, '#9f1239']]} />
        <Grad id="rx-h2" stops={[[0, '#ffd1da'], [1, '#fb7185']]} x2={0} y2={1} />
      </defs>
      <path d="M32 57C14 45 5 34 5 22.500 5 14 11.500 8 19.500 8c5 0 9.500 2.600 12.500 7.200C35 10.600 39.500 8 44.500 8 52.500 8 59 14 59 22.500 59 34 50 45 32 57z" fill="url(#rx-h1)" />
      <path d="M32 57C14 45 5 34 5 22.500 5 14 11.500 8 19.500 8c5 0 9.500 2.600 12.500 7.200" fill="none" stroke="url(#rx-h2)" strokeWidth="1.500" opacity=".6" />
      <Gloss d="M13 20c0-5 3.500-8.500 8-8.500 2.500 0 4.500 1 6 2.800-5 .2-9 2.800-11.500 7.700-1.500.5-2.500-.5-2.500-2z" />
      <ellipse cx="46" cy="18" rx="3" ry="2" fill="#fff" opacity=".35" transform="rotate(30 46 18)" />
    </>
  );
}

function Thumb() {
  return (
    <>
      <defs>
        <Grad id="rx-t1" stops={[[0, '#ffe9a3'], [0.5, '#ffc83d'], [1, '#e8890c']]} />
        <Grad id="rx-t2" stops={[[0, '#a78bfa'], [1, '#5b21b6']]} />
      </defs>
      <path d="M24 28 33 9c3.500-1.200 7 1 7 5.200L38.200 25H53c3.500 0 6 3.200 5.200 6.600l-4.200 19.400c-.7 3.300-3.600 5.500-6.800 5.500H24z" fill="url(#rx-t1)" />
      <path d="M26 48h26M27 40h27M28 33h26" stroke="#c46f08" strokeWidth="1.600" strokeLinecap="round" opacity=".35" />
      <Gloss d="M31 14c1-2.200 3-3.400 5-3.200-.6 3-1.500 6-2.600 9-2 .8-3.500-.5-3.300-2.300z" o=".6" />
      <rect x="6" y="26" width="15" height="33" rx="5" fill="url(#rx-t2)" />
      <rect x="9" y="29" width="3.500" height="27" rx="1.750" fill="#fff" opacity=".28" />
    </>
  );
}

function Party() {
  return (
    <>
      <defs>
        <Grad id="rx-p1" stops={[[0, '#ffe08a'], [0.5, '#fb923c'], [1, '#c2410c']]} />
      </defs>
      <path d="M7 58 21 22c1-2.600 4-3.200 6-1.200L43 36.500c2 2 1.400 5-1.200 6L7 58z" fill="url(#rx-p1)" />
      <path d="M14 42 33 30M10 51l25-9" stroke="#fff" strokeWidth="2.600" strokeLinecap="round" opacity=".35" />
      <path d="M21 22 27 21l-1 5z" fill="#fff" opacity=".4" />
      <circle cx="44" cy="15" r="3.200" fill="#22d3ee" />
      <circle cx="54" cy="26" r="2.600" fill="#a78bfa" />
      <circle cx="35" cy="9" r="2.400" fill="#f472b6" />
      <rect x="47" y="35" width="7" height="3.400" rx="1.700" fill="#facc15" transform="rotate(35 50 37)" />
      <rect x="24" y="6" width="7" height="3.400" rx="1.700" fill="#34d399" transform="rotate(-30 27 8)" />
      <path d="M40 22c3-5 7-5 9-9" fill="none" stroke="#f472b6" strokeWidth="2.200" strokeLinecap="round" />
      <path d="M45 28c5-1 8 1 11-2" fill="none" stroke="#22d3ee" strokeWidth="2.200" strokeLinecap="round" />
    </>
  );
}

function Clap() {
  return (
    <>
      <defs>
        <Grad id="rx-c1" stops={[[0, '#ffeaa8'], [0.55, '#ffc83d'], [1, '#e8890c']]} />
        <Grad id="rx-c2" stops={[[0, '#ffd666'], [1, '#d97706']]} />
      </defs>
      <g transform="rotate(-22 24 40)">
        <rect x="13" y="16" width="22" height="40" rx="11" fill="url(#rx-c2)" />
      </g>
      <g transform="rotate(22 40 40)">
        <rect x="29" y="14" width="22" height="42" rx="11" fill="url(#rx-c1)" />
        <rect x="34" y="19" width="5" height="18" rx="2.500" fill="#fff" opacity=".45" />
      </g>
      <path d="M12 10 15 16M5 20l6 2M24 5l-1 6" stroke="#f59e0b" strokeWidth="2.600" strokeLinecap="round" />
      <path d="M52 8 49 14M59 18l-6 2M40 4l1 6" stroke="#fbbf24" strokeWidth="2.600" strokeLinecap="round" />
    </>
  );
}

function Flame() {
  return (
    <>
      <defs>
        <Grad id="rx-f1" stops={[[0, '#ffb347'], [0.5, '#f97316'], [1, '#b91c1c']]} x2={0.3} y2={1} />
        <Grad id="rx-f2" stops={[[0, '#fff3a0'], [1, '#fbbf24']]} x2={0} y2={1} />
      </defs>
      <path d="M33 3c3 11 19 17 19 35a19 19 0 0 1-38 0c0-8 4-14 8.500-18 0 7 3 10.500 7 11.500C27 19 28 10 33 3z" fill="url(#rx-f1)" />
      <path d="M32 29c2.500 6.500 10 9.500 10 18a10 10 0 0 1-20 0c0-4.500 2.500-7.500 4.500-9.500 0 4 2 6.500 4.500 6.500C30 38.500 29.500 33.500 32 29z" fill="url(#rx-f2)" />
      <ellipse cx="32" cy="50" rx="3.600" ry="4.800" fill="#fff" opacity=".7" />
      <Gloss d="M19 36c.5-5 3-9 6-11.500-.4 4 .6 7.500 3 9.500-3-.4-6 .5-9 2z" o=".3" />
    </>
  );
}

function Wow() {
  return (
    <>
      <defs>
        <radialGradient id="rx-w1" cx=".38" cy=".3" r=".85">
          <stop offset="0" stopColor="#fff4b8" />
          <stop offset=".55" stopColor="#ffc83d" />
          <stop offset="1" stopColor="#e07b09" />
        </radialGradient>
        <Grad id="rx-w2" stops={[[0, '#fb7185'], [1, '#be123c']]} x2={0} y2={1} />
      </defs>
      <circle cx="32" cy="32" r="27" fill="url(#rx-w1)" />
      <ellipse cx="22" cy="14" rx="11" ry="5.500" fill="#fff" opacity=".45" transform="rotate(-25 22 14)" />
      <path d="M15 20c3-4 8-4.500 11-2.500M38 17.500c3-2 8-1.500 11 2.500" fill="none" stroke="#7c2d12" strokeWidth="2.600" strokeLinecap="round" />
      <ellipse cx="23" cy="29" rx="4.500" ry="6" fill="#fff" />
      <ellipse cx="41" cy="29" rx="4.500" ry="6" fill="#fff" />
      <circle cx="23.500" cy="30" r="2.800" fill="#1f2937" />
      <circle cx="40.500" cy="30" r="2.800" fill="#1f2937" />
      <circle cx="24.500" cy="28.500" r="1" fill="#fff" />
      <circle cx="41.500" cy="28.500" r="1" fill="#fff" />
      <ellipse cx="32" cy="47" rx="5.500" ry="7" fill="#7f1d1d" />
      <ellipse cx="32" cy="51.500" rx="3.400" ry="2.800" fill="url(#rx-w2)" />
    </>
  );
}

const ART = {
  '\u{1F44D}': Thumb,
  '❤️': Heart,
  '\u{1F389}': Party,
  '\u{1F44F}': Clap,
  '\u{1F525}': Flame,
  '\u{1F62E}': Wow,
};

export const REACTION_CHARS = Object.keys(ART);

export default function ReactionIcon({ char, size = 24, className = '' }) {
  const Art = ART[char];
  if (!Art) return <span className={className}>{char}</span>;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label="reaction" className={`flex-none drop-shadow-[0_2px_2px_rgba(0,0,0,0.22)] ${className}`}>
      <Art />
    </svg>
  );
}
