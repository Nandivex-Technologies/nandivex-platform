import { useEffect, useState } from 'react';
import { apiBlob } from '../lib/api.js';
import { useNearViewport } from '../lib/useNearViewport.js';

/* A person's picture (the signed-in user's by default), or their initial when there is none. The picture needs the session
   cookie, so it is fetched and shown from an object URL; one download per version is kept in memory. */
const cache = new Map();

function loadPhoto(path, key) {
  if (!cache.has(key)) {
    const request = apiBlob(path).then((blob) => {
      if (blob) return URL.createObjectURL(blob);
      cache.delete(key);
      return null;
    }).catch(() => {
      cache.delete(key);
      return null;
    });
    cache.set(key, request);
  }
  return cache.get(key);
}

export default function Avatar({ user, className = '', path = '/profile/photo', defer = false }) {
  const version = user?.photoVersion || null;
  const key = version ? `${path}:${version}` : null;
  const [ref, ready] = useNearViewport(defer && !!key);
  const [photo, setPhoto] = useState(null);
  const src = photo?.key === key ? photo?.src : null;

  useEffect(() => {
    if (!key || !ready) return;
    let live = true;
    loadPhoto(path, key).then((url) => {
      if (live && url) setPhoto({ key, src: url });
    });
    return () => { live = false; };
  }, [key, path, ready]);

  const initial = (user?.name || '?').trim()[0]?.toUpperCase();
  return src ? (
    <img src={src} alt="" decoding="async" className={`${className} object-cover`} />
  ) : (
    <span ref={ref} className={className}>{initial}</span>
  );
}
