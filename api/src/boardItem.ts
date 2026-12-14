import { z } from 'zod';

/* One thing drawn on a meeting's whiteboard, as it is saved. */
const point = z.tuple([z.number().finite(), z.number().finite()]);
export const boardItem = z.object({
  id: z.string().min(1).max(64),
  page: z.number().int().min(0).max(29),
  type: z.enum(['pen', 'mark', 'erase', 'line', 'arrow', 'rect', 'ellipse', 'diamond', 'triangle', 'text', 'note', 'table', 'image', 'pencil', 'paper']),
  rule: z.number().min(10).max(200).optional(),
  size: z.number().min(10).max(160).optional(),
  bold: z.boolean().optional(),
  italic: z.boolean().optional(),
  underline: z.boolean().optional(),
  strike: z.boolean().optional(),
  font: z.enum(['sans', 'serif', 'mono', 'hand']).optional(),
  fill: z.boolean().optional(),
  from: z.string().max(64).optional(),
  to: z.string().max(64).optional(),
  color: z.string().max(20).optional(),
  width: z.number().min(0).max(200).optional(),
  points: z.array(point).min(1).max(6000),
  text: z.string().max(600).optional(),
  rows: z.number().int().min(1).max(8).optional(),
  cols: z.number().int().min(1).max(8).optional(),
  cells: z.array(z.string().max(200)).max(64).optional(),
  src: z.string().max(600_000).regex(/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/).optional(),
});
