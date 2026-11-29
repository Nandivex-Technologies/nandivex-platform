import { useState } from 'react';

/* A password box with a show / hide eye. Every password field in the app uses it, so each one can be revealed
   (handy on a phone, where typos are easy). It takes the normal input props; the eye button has a 40px tap
   target and keeps the input's focus out of the way (preventDefault on mousedown) so the keyboard stays open. */

function Eye({ off }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
      {off && <path d="M3 3l18 18" />}
    </svg>
  );
}

export default function PasswordInput({ className = 'field', inputClassName = '', ...props }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input {...props} type={show ? 'text' : 'password'} className={`${className} pr-12 ${inputClassName}`} />
      <button
        type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => setShow((s) => !s)}
        aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show} title={show ? 'Hide password' : 'Show password'}
        className="absolute right-1.5 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full text-muted transition hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
      >
        <Eye off={show} />
      </button>
    </div>
  );
}
