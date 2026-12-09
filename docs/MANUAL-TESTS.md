# Manual tests: Safari on iPhone and Mac

Automated tests run only in Chromium, because Safari isn't available on the machine that builds Pulse (DECISIONS.md). These steps cover what the automated tests can't: Safari's file pickers, downloads, storage and Add to Home Screen. Run them before a release, or after changes to importing, storage, downloads or the experiment pages.

Each step says what to expect. If something differs, note the step number, the device, the iOS or macOS version and what you saw.

**Use synthetic data for everything except section 2.** The repo's samples are synthetic and labelled as such: `samples/apple_health_export/export.xml` and `samples/whoop/*.csv`. Section 2 is the only one that uses a real export, and it stays on the device.

## 0. Setup

| | iPhone Safari | Mac Safari |
|---|---|---|
| Open Pulse | The GitHub Pages address, or `npm run dev -- --host` on a Mac and the printed *Network* address on the same Wi-Fi | Same address |
| Start clean | Settings → Apps → Safari → Advanced → Website Data → find the site → Delete. Or in Pulse: **Privacy → Delete all my data** | Safari → Settings → Privacy → Manage Website Data → the site → Remove. Or **Privacy → Delete all my data** |
| Get the sample files onto the device | AirDrop `samples/whoop/*.csv` and `samples/apple_health_export/export.xml` to the iPhone, then choose **Save to Files** | They are already in the repo |

To watch the network on iPhone: connect it to a Mac by cable, turn on Settings → Apps → Safari → Advanced → Web Inspector, then in Mac Safari choose **Develop → [your iPhone] → [the Pulse page]** and open the Network tab. On a Mac: **Develop → Show Web Inspector → Network** (turn on the Develop menu in Safari → Settings → Advanced).

## 1. Demo experiment (no import)

1. Open Pulse at `#/home`.
   *Expect:* "Does this habit actually change your sleep?", a **See a finished demo experiment** button, and "Or see one still in progress." under it.
2. Tap **See a finished demo experiment**.
   *Expect:* within a few seconds, a finished experiment page with a "Synthetic demo" label, then **Open the report**.
3. Tap **Open the report**.
   *Expect:* "A clear difference", a pair-by-pair chart, a timeline chart and a "Pre-registration" card that says "Protocol unchanged since locking". No horizontal scrolling on iPhone, apart from inside the tables. The text is readable without zooming.
4. Tap **Save report as PNG**.
   *Expect:* iPhone: a share sheet (Save Image, AirDrop, Files…) or a download prompt; choose **Save Image** or **Save to Files**. Mac: a PNG in Downloads. The image shows the verdict, the chart and "Synthetic demo".
5. Tap **Print**.
   *Expect:* the print preview shows the report without the navigation bars and buttons, and cards aren't split across pages. Cancel.
6. In "A result file anyone can check", tap **Save a verifiable result file…**, read the note, then tap **Save result file**.
   *Expect:* the note says the file contains health data and isn't uploaded. Then iPhone shows "Do you want to download…?" → **Download**; the file `pulse-result-caffeine-cutoff-hrv-….json` is saved in Files → Downloads. Mac saves it to Downloads. The status line says "Saved pulse-result-….json."
7. Follow the **check a result file** link (or go to `#/verify`), tap **Choose a result file** and pick the file from step 6.
   *Expect:* "Everything checks out" with 4 green checks, then "Synthetic demo", the plan, the dates and the same result as the report (for example "A clear difference: +3.9 ms …").
8. On the Mac, open a copy of the file in a text editor and change any number under `values.primary` after the first few dates. Save it, then check it again on `#/verify`.
   *Expect:* "Something does not match", with the last check failed.
9. On the finished experiment page, tap **Put this experiment away**, then tap **Or see one still in progress.**
   *Expect:* a running experiment with "Did you stick to today’s plan?", **Yes, I stuck to it** and **Not today**, and the results sealed.

## 2. Import a real export (stays on the device)

Do this on your own device only. Never commit the export or screenshots of it.

1. iPhone: in the Health app, tap your profile picture → **Export All Health Data** → **Export**, then **Save to Files**. Mac: AirDrop the `export.zip` to the Mac.
2. In Pulse, go to the Import page and tap **Choose export files**. Pick `export.zip`; there's no need to unzip it.
   *Expect:* a progress bar with "Import progress" and a **Cancel** button. Then the overview with your date range. On iPhone, a multi-year export can take a minute or more; the page should stay responsive, and the phone shouldn't reload the tab.
3. With the Network tab open (see section 0), repeat step 2.
   *Expect:* no requests while the file is read and parsed. At most, Pulse fetches its own `assets/…` files from the same address.
4. Close Safari completely (swipe it away), then open Pulse again.
   *Expect:* the same data is still there with no new import, and **Privacy** shows it under "What is stored right now".
5. Desktop only, WHOOP: on the Import page, select all three files in `samples/whoop/` at once.
   *Expect:* the import succeeds and is labelled synthetic. It replaces the Apple Health data ("Pulse holds one export at a time").

## 3. Plan an experiment and check in

Use the synthetic Apple Health sample (`samples/apple_health_export/export.xml`), or your own data from section 2.

1. Go to **Experiment → New experiment**. Pick a habit and choose **Next**; pick an outcome and choose **Next**; keep the suggested design and choose **Next**.
   *Expect:* each step shows its question as the heading. The design step shows the estimated length and power.
2. On "Lock the plan before any results", tick "I understand the plan is locked once I start" and tap **Lock plan and start**.
   *Expect:* the running experiment page. **Full plan** shows a calendar of A and B blocks.
3. If the plan starts today, tap **Yes, I stuck to it**. Otherwise come back on the first plan day.
   *Expect:* the button stays highlighted. Tap it again to undo, then set it again.
4. If the plan offers "Not a normal day?", tap **Ill**.
   *Expect:* "Marked. As your plan says, this day and the next are left out of the main answer." **Full plan** shows a "!" on that day. Tap **Ill** again to undo.
5. In "Reminders in your own calendar", keep 21:00 and tap **Add to calendar (.ics)**.
   *Expect (iPhone):* Safari either shows the events with **Add All**, or saves `pulse-plan-….ics` to Downloads. If it saves the file, open it from Files and tap **Add All**. *Expect (Mac):* opening the file from Downloads asks Calendar which calendar to add it to.
   *Then check in Calendar:* one all-day event per block ("Plan A: …" / "Plan B: …"), on the same dates as **Full plan**, and a daily check-in event at 21:00 with an alert, running from the first to the last plan day. The events contain no health numbers. (This is the independent check of the calendar file promised in BLOCKERS.md.)
6. Close Safari completely and reopen Pulse.
   *Expect:* the plan and check-in are still there.

## 4. Re-import while an experiment is running

1. On the running experiment page, tap **Import a newer export** and import the same file again (or a newer real export).
   *Expect:* the import replaces the data, and the plan, its fingerprint and the check-ins are unchanged.
2. Open **Results**.
   *Expect:* "Results are sealed until …", with the re-import steps for your data source. When the plan is over (or after **End early and see results** → **End early**, which marks the result as exploratory), the report appears straight away.

## 5. Install, offline and delete

1. iPhone: **Share → Add to Home Screen** → **Add**. Open Pulse from the Home Screen icon.
   *Expect:* Pulse opens without Safari's address bar. It may start empty, because iOS can keep a Home Screen web app's storage apart from Safari's. Either is fine; note which you saw.
2. Turn on Airplane Mode and open Pulse from the icon (iPhone), or reload the tab (Mac, after one online visit).
   *Expect:* Pulse opens and **See a finished demo experiment** works offline.
3. **Privacy → Delete all my data**.
   *Expect:* the data, experiments and check-ins are gone after a reload, and the home page offers the demo again.

## 6. Results to record

| Section | iPhone (model, iOS) | Mac (macOS, Safari) | Notes |
|---|---|---|---|
| 1 Demo, PNG, result file | | | |
| 2 Import real export, no network | | | |
| 3 Plan, check-in, calendar file | | | |
| 4 Re-import | | | |
| 5 Install, offline, delete | | | |
