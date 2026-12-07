/**
 * Unit VW150 (Q-A 3:29.2 "Accept rows 1 and 2", dev visual reports 20261203-143304-b7143c and 20261205-194525-9256f9).
 * Owner words, report b7143c: "why is the error line still there despite the run proceeding past it?"
 * Owner words, report 9256f9: "why is there error on p85 but the run keep going to p88 now?"
 * A failed call of a box critic does not stop a page. The page keeps its forward result and the run goes on (owner round 48 answer 3, translator.md line 260).
 * A Completed book already shows a grey sentence for this (unit VW135 R3, lib/critic-count.ts). A Running row now shows a grey sentence too.
 * Pure file on purpose: no import, no file read. New file on purpose (the dev server keeps old module instances).
 */

/** Row 1 of Q-A 3:29.2: "A critic call failed on p085, box box-critic.QA_0. The page was accepted. The run went on." */
export function runningCriticNoteText(page: string | null, box: string): string {
  return `A critic call failed on ${page ?? "a page"}, box ${box}. The page was accepted. The run went on.`;
}
