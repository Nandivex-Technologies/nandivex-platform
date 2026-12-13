import { useEffect, useRef, useState } from 'react';
import { useDataChannel } from '@livekit/components-react';
import { closeMeetingPoll, getMeetingPolls, startMeetingPoll, voteMeetingPoll } from './teamApi.js';

const team = (meetingId) => ({ polls: () => getMeetingPolls(meetingId), vote: (pollId, option) => voteMeetingPoll(meetingId, pollId, option) });

/* Polls live on the server. Whoever changes one tells the room, and everyone else fetches them again. */
export function useMeetingPolls(meetingId, { onNew, onError, guest }) {
  // A guest reads and votes through the meeting's link instead of a login.
  const source = guest ?? team(meetingId);
  const [state, setState] = useState({ polls: [], canRun: false });
  const seen = useRef(new Set());
  const told = useRef({});
  told.current = { onNew, onError };

  const load = () => source.polls().then((next) => {
    setState(next);
    // A question still waiting for this person's answer is brought up once.
    const fresh = next.polls.filter((p) => p.open && p.mine === null && !seen.current.has(p.id));
    fresh.forEach((p) => seen.current.add(p.id));
    if (fresh.length) told.current.onNew(fresh[0]);
  }).catch((e) => told.current.onError(e.message));

  const { send } = useDataChannel('poll', () => { load(); });
  useEffect(() => { load(); }, [meetingId]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Does the change, then tells the room. Answers false if it was refused. */
  const act = async (change) => {
    try {
      await change();
      send(new TextEncoder().encode('changed'), { reliable: true })?.catch?.(() => {});
      await load();
      return true;
    } catch (e) {
      told.current.onError(e.message);
      load();
      return false;
    }
  };

  return {
    ...state,
    waiting: state.polls.filter((p) => p.open && p.mine === null).length,
    start: (question, options) => act(async () => {
      await startMeetingPoll(meetingId, question, options);
      // Its author is not told about their own poll.
      (await source.polls()).polls.forEach((p) => seen.current.add(p.id));
    }),
    vote: (pollId, option) => act(() => source.vote(pollId, option)),
    end: (pollId) => act(() => closeMeetingPoll(meetingId, pollId)),
  };
}
