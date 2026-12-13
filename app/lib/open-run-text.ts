/** Text for the Open dialog of a book run (Q-A 5:13.2). */
export function openRunBody(pass: number, fail: number, total: number): string {
  const close = "You can close the run again.";
  const shown = pass + fail;
  if (total === 0) return `Readers see no Agent text after the next S2 run. ${close}`;
  if (shown === 1 && total === 1) {
    return `Readers see the Agent text of the page after the next S2 run. The page has the verdict ${pass === 1 ? "PASS" : "FAIL"}. ${close}`;
  }
  const all = shown === total;
  const count = all ? `all ${total} pages` : `${shown} of ${total} pages`;
  const lead = `Readers see the Agent text of ${count} after the next S2 run.`;
  if (all && (fail === 0 || pass === 0)) {
    return `${lead} All ${total} pages have the verdict ${fail === 0 ? "PASS" : "FAIL"}. ${close}`;
  }
  const verdictCount = (n: number, verdict: string) => `${n} ${n === 1 ? "page" : "pages"} with the verdict ${verdict}`;
  const counts = [pass > 0 ? verdictCount(pass, "PASS") : "", fail > 0 ? verdictCount(fail, "FAIL") : ""].filter(Boolean).join(" and ");
  const verdicts = counts ? ` This counts ${counts}.` : "";
  const other = all ? "" : " The other pages were not accepted by the run.";
  return `${lead}${verdicts}${other} ${close}`;
}
