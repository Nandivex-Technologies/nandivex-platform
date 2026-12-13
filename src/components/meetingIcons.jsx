import {
  CalendarBlank, CameraRotate, CaretLeft, CaretUp, ChatCircleDots, Clock, CornersOut, HandPalm, LinkSimple,
  Microphone, MicrophoneSlash, MonitorArrowUp, PaperPlaneRight, PushPin, SignOut, Smiley, User,
  UsersThree, VideoCamera, VideoCameraSlash, X, CornersIn, DotsThreeVertical, Eye, EyeSlash, 
  Cursor, PencilSimple, Eraser, LineSegment, Rectangle, Circle, ArrowUpRight, TextT, ArrowCounterClockwise, Trash, DownloadSimple, ChalkboardSimple,
  SquaresFour, ListChecks, Image as Picture, Note, Table, LockSimple, LockSimpleOpen, ProhibitInset, Star, UserPlus, ChartBar, SpeakerHigh,
  HighlighterCircle, Diamond, Triangle, ArrowClockwise, Target, PaintBucket, CopySimple, GridFour, ArrowLineUp, ArrowLineDown, FilePdf, PenNib, TextB, TextItalic, MagicWand,
} from '@phosphor-icons/react';

/* The icons on the meeting screens (Phosphor, two-tone). Small arrows and crosses stay solid lines. */
const ICONS = {
  mic: Microphone, micOff: MicrophoneSlash, cam: VideoCamera, camOff: VideoCameraSlash, screen: MonitorArrowUp,
  chat: ChatCircleDots, leave: SignOut, people: UsersThree, close: X, send: PaperPlaneRight,
  back: CaretLeft, calendar: CalendarBlank, clock: Clock, user: User, flip: CameraRotate, up: CaretUp, smile: Smiley,
  hand: HandPalm, pin: PushPin, expand: CornersOut, link: LinkSimple,
  shrink: CornersIn, more: DotsThreeVertical, eye: Eye, eyeOff: EyeSlash,
  move: Cursor, board: ChalkboardSimple, pen: PenNib, eraser: Eraser, line: LineSegment, rect: Rectangle, ellipse: Circle, arrow: ArrowUpRight, text: TextT, undo: ArrowCounterClockwise, trash: Trash, download: DownloadSimple,
  image: Picture, note: Note, table: Table, layout: SquaresFour, task: ListChecks, lock: LockSimple, unlock: LockSimpleOpen, stop: ProhibitInset, star: Star, addPerson: UserPlus, poll: ChartBar, speaker: SpeakerHigh,
  mark: HighlighterCircle, diamond: Diamond, triangle: Triangle, redo: ArrowClockwise, laser: Target, fill: PaintBucket, copy: CopySimple, grid: GridFour, front: ArrowLineUp, toBack: ArrowLineDown, pdf: FilePdf, pencil: PencilSimple, bold: TextB, italic: TextItalic, auto: MagicWand,
};
const WEIGHT = { close: 'bold', back: 'bold', up: 'bold', link: 'bold', send: 'fill', more: 'bold' };

export default function Icon({ name, size = 20 }) {
  const Shape = ICONS[name];
  // A wrong name must cost one icon, never the whole meeting page.
  if (!Shape) return null;
  return <Shape size={Math.round(size * 1.12)} weight={WEIGHT[name] ?? 'duotone'} aria-hidden="true" />;
}
