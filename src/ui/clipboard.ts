/** Copy a report that is also shown on the page. Returns the outcome to show. */
export async function copyReport(report: string): Promise<string> {
  try {
    await navigator.clipboard.writeText(report);
    return "Report copied to clipboard.";
  } catch {
    return "Clipboard unavailable. Select and copy the report below.";
  }
}
