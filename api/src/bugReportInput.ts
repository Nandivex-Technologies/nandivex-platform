import { z } from 'zod';

/* What the bug report form inside an app may send. Kept apart from the route so it can be tested on its own. */

const optional = (max: number) => z.string().trim().max(max).optional().default('');

export const bugReportInput = z.object({
  title: z.string().trim().min(5, 'Describe the problem in at least 5 characters.').max(120, 'Keep the summary under 120 characters.'),
  details: z.string().trim().min(10, 'Add at least 10 characters of detail.').max(4000, 'Keep the details under 4000 characters.'),
  email: z.string().trim().toLowerCase().email('Enter a valid email address.').max(120),
  name: optional(80),
  activationCode: optional(40),
  appVersion: optional(30),
  device: optional(80),
  osVersion: optional(30),
});
