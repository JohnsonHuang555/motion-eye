/** Answer windows for display copy — re-exported from the single source (domain/difficulty.ts). */
import { CHOICE_ANSWER_MS, INPUT_ANSWER_MS, INPUT_MODE_FROM_LEVEL } from '../domain/difficulty';

export const ANSWER_TIME_MS_BY_MODE = { choice: CHOICE_ANSWER_MS, input: INPUT_ANSWER_MS } as const;
export { INPUT_MODE_FROM_LEVEL };
