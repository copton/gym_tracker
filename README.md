# gym_tracker

A small phone web app for tracking gym workouts.

- Data is stored **only on the device**. Nothing is sent to a server.
- Same architecture as [pdtr](https://github.com/copton/pdtr): Svelte 5 + TypeScript + Vite, installable PWA, deployed to GitHub Pages.

## Concepts

The **Program** tab shows the program as one tree that you can expand and collapse at every level:

- **Split**: a training day, lettered A, B, C… by position, with a free-text description and an ordered list of supersets.
- **Superset**: slots trained interleaved, in order. Usually two, any number allowed.
- **Slot**: what the program says to train, e.g. *Squat / quads*. On the day you do any one of its exercises
  (the leg press is busy → hack squat). A slot can be in several splits, but only once per split.
  By default you do its first exercise; each split can prefer another one instead (marked ★ in the tree).
- **Exercise**: a concrete exercise, e.g. *Hack squat*, with free-text details (seat position, machine number, …).
  It belongs to exactly one slot. Progressive overload is tracked per exercise. Names only need to be unique within
  their slot, so both *Row* and *Fly* can have a *Cable*.

The **Unused** bucket at the bottom holds slots that are in no split. *Remove from superset* puts a slot there
(if no other split has it) without losing it; deleting a split or superset leaves its slots there too.
There is no bucket for exercises: an exercise is unused exactly when its slot is.
Moving an exercise to another slot is there to correct mistakes.

**Retire, don't delete.** Workouts refer to slots and exercises, so once one has a log it can only be *retired*,
never deleted: every slot and exercise a log refers to stays in the program. A retired exercise can no longer be
picked or preferred (splits that preferred it fall back to the slot's first active exercise); a retired slot is taken
out of every split, with its exercises. Both wait in the **Retired** bucket at the bottom (closed by default), from
where they can be restored: an exercise back into its slot, a slot into Unused. Their names stay taken.
Slots and exercises without logs can also be deleted, e.g. after a mistake; deleting a slot deletes its exercises.
Skipped slots don't count as logs. Splits and supersets can always be deleted, except the split of the workout in
progress. To really delete something with logs: export both files, **More → Delete everything**, edit the files,
then import the program and the workouts.

Tap an item to edit it, add children, move it up/down, move it to another parent, retire or delete it.
A slot with several exercises has an **Exercise per split** picker; an exercise tapped inside a split offers
**Prefer in split …**. The preference moves with the slot within the program and is dropped when the slot leaves the
split or the exercise is retired, deleted or moved to another slot.
Within a split, slots are labelled by superset and position: `1a`, `1b`, `2a`, …

## Workouts

The **Workout** tab is where you train. The app suggests the next split: the one after your last workout's split,
wrapping around from the last split to A (A if there is no workout yet, or if that split has been deleted).
**Start** opens a workout dated today (the date can be changed). **Skip** saves the split as skipped and moves on
to the next one, so to do a different split, skip until it comes up. Undo is offered right after a skip.

In a workout, the split's slots are listed by superset. Tap one, in any order, to log it:

- **Exercise**: the split's preferred one (★); pick another exercise of the slot, or add a new exercise to the slot
  on the spot (it goes into the program) when the equipment is busy or you want to try something new.
- **Last time**: weight, reps × sets and result of the most recent finished log of that same exercise, from any split,
  with its date and how many days ago that was. Weight, sets and reps start filled in from it.
- **Weight** (free text: "60 kg", "stack 7", …), **reps** and **sets** (whole numbers, at least 1), all three needed
  to log, and the **result**, i.e.
  what to do next time: *stay* (the default), *add* or *reduce*.

A slot or a whole superset can be skipped. **Finish workout** ends it: slots neither logged nor skipped count as
skipped. **Discard workout** deletes it, and its split is next again. One workout is open at a time, and there can be
several per day. Finished by accident? **Reopen**, offered right after finishing and next to the latest finished workout
under *Recent* (while no workout is open), puts it back in progress: slots skipped only by finishing are to do again. Logs keep their own copy of slot and exercise names, so they read right after the program changes.

## Program file

**More → Export** saves the program (slots with their exercises, and splits) as JSON; **Import** replaces the whole program with a file.
Ids are any unique strings; split and superset ids and exercise details may be left out, so the file can also be written by hand.
Keep slot and exercise ids when editing an export: workouts refer to them. A slot or exercise may have
`"retired": true`; a retired slot cannot be in a split, and a retired exercise cannot be preferred.
While there are workouts, a program file that lacks a slot or exercise they have logs of is refused.
A slot in a superset is either `{ "slotId": …, "exerciseId": … }` (the exercise preferred in that split, optional) or just its id:

```json
{
  "format": "gym_tracker/program",
  "version": 2,
  "slots": [
    {
      "id": "quads",
      "name": "Squat / quads",
      "exercises": [
        { "id": "leg-press", "name": "Leg press", "details": "Seat 5" },
        { "id": "hack-squat", "name": "Hack squat" }
      ]
    }
  ],
  "splits": [
    { "description": "Legs", "supersets": [{ "slots": [{ "slotId": "quads", "exerciseId": "hack-squat" }] }] }
  ]
}
```

## Workouts file

**More → Workouts → Export / Import** saves or replaces all workouts. It is a separate file from the program:
importing a program never touches the workouts, and the other way round. A workouts file whose logs refer to a slot
or exercise the program lacks is refused: import the matching program first.

```json
{
  "format": "gym_tracker/workouts",
  "version": 1,
  "workouts": [
    {
      "id": "…", "date": "2026-12-17", "created": 1797540000000,
      "splitId": "…", "splitLetter": "A", "splitDescription": "Legs",
      "status": "finished",
      "logs": [
        { "slotId": "quads", "slotName": "Squat / quads", "exerciseId": "leg-press", "exerciseName": "Leg press",
          "weight": "60 kg", "reps": 10, "sets": 3, "result": "add" }
      ],
      "skippedSlots": ["row"],
      "autoSkippedSlots": ["row"]
    }
  ]
}
```

`status` is `open` (in progress; at most one), `finished` or `skipped` (the whole split). `created` orders workouts
on the same date. `autoSkippedSlots` (optional) are the skipped slots that finishing added; reopening takes them back.

## Develop

```sh
npm install
npm run dev      # http://localhost:5173
npm run check    # type check
npm test         # unit tests
npm run build    # production build in dist/
```

## Deploy

Every push to `main` runs `.github/workflows/deploy.yml`: type check, tests, build, then deploy to GitHub Pages.
Pull requests run the same checks without deploying.

One-time setup: in the GitHub repo, go to **Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**.
The app will then be at `https://<user>.github.io/<repo>/`.

The **About** tab shows the build time, so you can check that the phone has picked up the latest deploy.

## Install on the phone

Open the URL, then use **Share → Add to Home Screen** (iOS Safari) or **⋮ → Add to Home screen / Install app** (Android Chrome).
Always open the app from the home-screen icon: on iOS the installed app keeps its own storage, separate from the
browser tab, and is not subject to Safari's 7-day clearing of website data.
