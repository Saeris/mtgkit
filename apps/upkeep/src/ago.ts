const since = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

/** How long ago `at` was, said as a person says it. */
export const ago = (at: string): string => {
  const minutes = Math.round((Date.parse(at) - Date.now()) / 60_000);
  // Where the format would say "this minute", which reads as a time still going on.
  if (minutes > -1) {
    return "a moment ago";
  }
  if (minutes > -60) {
    return since.format(minutes, "minute");
  }
  const hours = Math.round(minutes / 60);
  return hours > -24
    ? since.format(hours, "hour")
    : since.format(Math.round(hours / 24), "day");
};
