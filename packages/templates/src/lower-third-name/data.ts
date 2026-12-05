import { z } from 'zod';

// Template 2: a name and an optional title or role, typed by the producer.
const text = z.string().transform((s) => s.trim());
export const LowerThirdNameData = z.object({
  name: text.pipe(z.string().min(1)),
  title: text
    .nullable()
    .default(null)
    .transform((s) => (s ? s : null)),
});
export type LowerThirdNameData = z.infer<typeof LowerThirdNameData>;
