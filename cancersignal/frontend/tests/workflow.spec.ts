import { openBackend } from "./openBackend";
import { test, expect, type Page } from "@playwright/test";
import { patient, second, observation, run, review } from "./fixtures";

test.skip(!!process.env.E2E_REAL, "Mocked suite is separate from real PostgreSQL suite");
async function mock(page: Page, options: { failedSend?: boolean; failedDismissal?: boolean; lostNote?: boolean; slowPatient?: boolean } = {}) {
  let runs: typeof run[] = [], requests: typeof review[] = [], dismissal: any = null, decision: any = null;
  let notes: any[] = []; let notePosts = 0;
  await page.route("**/api/v1/**", async route => {
    const req = route.request(), url = new URL(req.url()), path = url.pathname, post = req.method() === "POST";
    const body = post ? req.postDataJSON() : null;
    const send = (data: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(data), headers: { "access-control-allow-origin": "*" } });
    if (path.endsWith("/patients")) return send([patient, second]);
    if (path.endsWith("/observations")) {
      if (post) { notePosts++; const note = { ...observation, ...body, id: "saved-note" }; notes.push(note); if (options.lostNote) return route.abort(); return send(note, 201); }
      if (path.includes(second.id)) return send([]);
      return send([observation, ...notes]);
    }
    if (path.endsWith("/analyses")) {
      if (post) { runs = [{ ...run, provenance: { ...run.provenance, input_observation_id: body.note_observation_id } }]; return send(runs[0], 201); }
      if (path.includes(second.id)) return send([]);
      if (options.slowPatient) await new Promise(r => setTimeout(r, 300));
      return send(runs);
    }
    if (path.endsWith("/dismissal")) {
      if (options.failedDismissal && !post) return send({}, 503);
      if (post) dismissal = { ...body, id: "dismissal", analysis_id: run.id, created_at: run.created_at };
      return send(dismissal ?? {}, dismissal ? 200 : 404);
    }
    if (path.endsWith("/decision")) {
      if (post) { decision = { ...body, id: "decision", review_request_id: review.id, status: "reviewed", created_at: run.created_at }; requests = requests.map(r => ({ ...r, status: "reviewed" })); }
      return send(decision ?? {}, decision ? 200 : 404);
    }
    if (path.endsWith("/review-requests")) {
      if (post && options.failedSend) return send({}, 503);
      if (post) { if (!requests.length) requests = [{ ...review, analysis: runs[0] }]; return send(requests[0], 201); }
      return send(requests.filter(r => (url.searchParams.get("status") === "all" || r.status === url.searchParams.get("status")) && (!url.searchParams.has("patient_id") || r.patient_id === url.searchParams.get("patient_id"))));
    }
    return send({}, 404);
  });
  return { count: () => notePosts };
}
async function save(page: Page) {
  await page.getByLabel("Nursing note", { exact: true }).fill("SYNTHETIC new note");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: "Open findings", exact: true }).click();
}
test("handoff and physician decision persist across reload, reviewed leaves pending", async ({ page }) => {
  await mock(page); await openBackend(page); await save(page);
  await page.getByRole("button", { name: "Send to physician", exact: true }).click();
  await expect(page.getByText("Sent to the physician for review.", { exact: true })).toBeVisible();
  const appointments = page.getByRole("navigation", { name: "Today's appointments" });
  await expect(appointments.getByText("Sent", { exact: true })).toBeVisible();
  await openBackend(page); await expect(page.getByText("Sent to the physician for review.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Physician view", exact: true }).click();
  await page.getByRole("button", { name: "Review patient" }).click();
  await page.getByRole("button", { name: "FIT order (stool blood test)", exact: true }).click();
  await expect(page.getByText("No pending review requests.")).toBeVisible();
  await expect(page.getByText(/Decision recorded.*FIT ordered/)).toBeVisible();
  await openBackend(page); await page.getByRole("button", { name: "Physician view", exact: true }).click();
  await expect(page.getByText(/Decision recorded.*FIT ordered/)).toBeVisible();
  await expect(page.getByRole("button", { name: /FIT order/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Nurse view" }).click();
  await expect(appointments.getByText("Reviewed", { exact: true })).toBeVisible();
  await expect(appointments.getByText("Sent", { exact: true })).toHaveCount(0);
});
test("dismissal restores exact reason and does not cross patient boundaries", async ({ page }) => {
  await mock(page); await openBackend(page); await save(page);
  await page.getByRole("button", { name: "Dismiss with reason" }).click();
  await page.getByRole("radio", { name: "Patient declined further investigation" }).click();
  await page.getByRole("button", { name: "Confirm dismissal" }).click();
  await expect(page.getByText(/Dismissed: Patient declined/)).toBeVisible();
  await openBackend(page); await expect(page.getByText(/Dismissed: Patient declined/)).toBeVisible();
  await page.getByRole("button", { name: /SYNTHETIC Nieminen/ }).click();
  await expect(page.getByText(/Dismissed:/)).toHaveCount(0);
  await page.getByRole("button", { name: /SYNTHETIC Laine/ }).click();
  await expect(page.getByText(/Dismissed: Patient declined/)).toBeVisible();
});
test("failed dismissal restoration blocks actions instead of treating it as absent", async ({ page }) => {
  await mock(page, { failedDismissal: true }); await openBackend(page); await save(page); await openBackend(page);
  await expect(page.getByText(/Saved patient state could not be loaded/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
});
test("lost note response reconciles the saved UUID without another note POST", async ({ page }) => {
  const backend = await mock(page, { lostNote: true }); await openBackend(page);
  await page.getByLabel("Nursing note", { exact: true }).fill("SYNTHETIC new note");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
  await openBackend(page); await page.getByRole("button", { name: "Reconcile saved history" }).click();
  await page.getByRole("button", { name: "Analyse saved note" }).click();
  await expect(page.getByRole("button", { name: "Open findings", exact: true })).toBeVisible();
  expect(backend.count()).toBe(1);
});
test("live queue failure never displays plausible prototype requests", async ({ page }) => {
  await mock(page); await openBackend(page);
  await page.route("**/api/v1/review-requests?**", route => route.fulfill({ status: 503, body: "{}" }));
  await page.getByRole("button", { name: "Physician view", exact: true }).click();
  await expect(page.getByText(/Review queue unavailable/)).toBeVisible();
  await expect(page.locator("ol > li")).toHaveCount(0);
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: "Prototype data", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByText(/Synthetic data · Local/)).not.toBeVisible();
  await expect(page.getByRole("button", { name: /Mäkelä Ritva/ })).toBeVisible();
});
test("selecting the active patient preserves the loaded analysis", async ({ page }) => {
  await mock(page); await openBackend(page); await save(page);
  await openBackend(page); await expect(page.getByText("Physician review recommended", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /SYNTHETIC Laine/ }).click();
  await expect(page.getByText("Physician review recommended", { exact: true })).toBeVisible();
});
test("in-flight note save locks patient selection and suppresses duplicate clicks", async ({ page }) => {
  const backend = await mock(page); await openBackend(page);
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/observations", async route => { if (route.request().method() === "POST") await gate; await route.fallback(); });
  await page.getByLabel("Nursing note", { exact: true }).fill("SYNTHETIC new note");
  await page.getByRole("button", { name: "Save", exact: true }).evaluate((button: HTMLButtonElement) => { button.click(); button.click(); });
  await expect(page.getByRole("button", { name: /SYNTHETIC Nieminen/ })).toBeDisabled();
  release();
  await expect(page.getByRole("button", { name: "Open findings", exact: true })).toBeVisible();
  expect(backend.count()).toBe(1);
});
test("late patient response cannot replace the next patient's history", async ({ page }) => {
  await mock(page, { slowPatient: true }); await openBackend(page);
  await page.getByRole("button", { name: /SYNTHETIC Nieminen/ }).click();
  await expect(page.getByRole("heading", { name: "SYNTHETIC Nieminen", exact: true })).toBeVisible();
  await expect(page.getByLabel("Nursing note", { exact: true })).toBeEnabled();
  // Wait for the intentionally delayed first patient response via a route event.
  await page.waitForTimeout(350);
  await expect(page.getByText("SYNTHETIC source record", { exact: true })).toHaveCount(0);
});

test("physician review isolates decisions and opens urgent evidence", async ({ page }) => {
  await mock(page);
  await page.goto("/");
  const button = (name: string | RegExp) => page.getByRole("button", { name, exact: true });
  await button(/Nieminen Pertti/).click();
  await button("Save").click();
  await button("Open findings").click();
  await button("Send to physician").click();
  await expect(page.getByText("Sent to the physician for review.")).toBeVisible();
  await expect(button(/Nieminen Pertti/)).toContainText("Sent");
  await button(/Laine Aino/).click();
  await expect(button(/Nieminen Pertti/)).toContainText("Sent");
  await expect(button(/Laine Aino/)).not.toContainText("Sent");
  await expect(button("Open physician view")).toHaveCount(0);
  await button("Physician view").click();
  await expect(page.locator("nav ol").first().getByRole("button")).toHaveText([
    /Nieminen Pertti/, /Mäkelä Ritva/, /Lehtonen Juha/, /Salminen Emma/,
  ]);
  await button("Review patient").click();
  await button("No action").click();
  await expect(page.getByText("Decision recorded")).toBeVisible();
  await expect(page.getByText(/browser only/)).toHaveCount(0);
  await button(/Lehtonen Juha/).click();
  await page.getByRole("button", { name: "Review patient" }).click();
  await expect(button("Acknowledge")).toBeVisible();
  await button(/Nieminen Pertti/).click();
  await expect(button("No action")).not.toBeVisible();
  await expect(page.getByRole("region", { name: /Reasons for the CancerSignal alert/ })).toBeVisible();
  await expect(page.getByRole("region", { name: "Clinical summary" })).toHaveCount(1);
  await button("Nurse view").click();
  await expect(button(/Nieminen Pertti/)).toContainText("Reviewed");
});

test("note results distinguish clear records from an actionable alert", async ({ page }) => {
  await mock(page);
  await page.goto("/");
  const button = (name: string | RegExp) => page.getByRole("button", { name, exact: true });
  await button(/Korhonen Mikko/).click();
  await button("Save").click();
  await expect(page.getByText(/CancerSignal found no alerts/)).toBeVisible();
  await button(/Laine Aino/).click();
  await button("Save").click();
  await expect(page.getByRole("region", { name: "New note" }).getByRole("alert")).toBeVisible();
  await expect(page.getByText(/Structured English|No explanation available|browser only/)).toHaveCount(0);
  await button("Open findings").click();
  await expect(button("Send to physician")).toBeVisible();
  await page.getByRole("tab", { name: "Lab results" }).click();
  await button(/108 g/).hover();
  await expect(page.getByRole("tooltip")).toContainText("CancerSignal flagged");
  await button(/76 fl/).focus();
  await expect(page.getByRole("tooltip")).toContainText("E-MCV · Low");
  await expect(page.getByRole("tooltip")).not.toContainText("CancerSignal");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("tooltip")).toHaveCount(0);
});

test("an unconfirmed handoff shows retry without a success message", async ({ page }) => {
  await mock(page, { failedSend: true });
  await openBackend(page);
  await save(page);
  await page.getByRole("button", { name: "Send to physician" }).click();
  await expect(page.getByRole("button", { name: "Try sending again" })).toBeVisible();
  await expect(page.getByText("Sent to the physician for review.")).toHaveCount(0);
});

test("a pending request takes precedence over a prior review", async ({ page }) => {
  await mock(page);
  await page.route("**/api/v1/review-requests?**", route => route.fulfill({
    json: [{ ...review, status: "reviewed" }, { ...review, status: "pending" }],
  }));
  await openBackend(page);
  const row = page.getByRole("navigation").getByRole("button", { name: /SYNTHETIC Laine/ });
  await expect(row).toContainText("Sent");
  await expect(row).not.toContainText("Reviewed");
});

test("demo opens and reloads without a backend request or dataset prompt", async ({ page }) => {
  const calls: string[] = [];
  await page.route("**/api/v1/**", route => {
    calls.push(route.request().url());
    return route.abort();
  });
  await page.goto("/");
  const patient = page.getByRole("button", { name: /Korhonen Mikko/ });
  await expect(patient).toBeVisible();
  await page.reload();
  await expect(patient).toBeVisible();
  await page.getByRole("button", { name: "Physician view" }).click();
  await expect(page.getByRole("button", { name: /Mäkelä Ritva/ })).toBeVisible();
  await expect(page.getByText(/backend not reachable|Use prototype data instead/)).toHaveCount(0);
  expect(calls).toEqual([]);
});
