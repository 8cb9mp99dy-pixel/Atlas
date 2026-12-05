// First things on a new board: the year's exam and resit weeks (blocked periods) and a welcome
// note. Fixed ids and an old date: two devices seeding at once make the same records, any real
// edit wins, and something deleted (in the Trash) or purged is never put back.
import * as store from './store.js';

const OLD = '2026-01-01T00:00:00.000Z';
const BLOCKED = [
  ['seed-exam-p1', 'Exam week P1', '2026-10-19', '2026-10-23'],
  ['seed-exam-p2', 'Exam week P2', '2026-12-14', '2026-12-18'],
  ['seed-resit-p1', 'Resits P1', '2027-01-04', '2027-01-08'],
  ['seed-exam-p3', 'Exam week P3', '2027-01-25', '2027-01-29'],
  ['seed-exam-p4', 'Exam week P4', '2027-03-29', '2027-04-02'],
  ['seed-resit-p23', 'Resits P2 and P3', '2027-04-05', '2027-04-09'],
  ['seed-exam-p5', 'Exam week P5', '2027-06-07', '2027-06-11'],
  ['seed-resit-p4', 'Resits P4', '2027-06-14', '2027-06-18'],
  ['seed-resit-p5', 'Resits P5', '2027-07-05', '2027-07-09'],
];
const WELCOME = 'Welcome to your board.\n\nDrag a card by its top, resize it from its corner.\n⌘K finds or adds anything.\nThe + button adds a note like this one.';

export function seed() {
  const doc = store.getDoc();
  const missing = (coll, id) => !doc[coll].some((r) => r.id === id) && !doc.purged[id];
  let added = false;
  for (const [id, label, start, end] of BLOCKED) {
    if (!missing('blocked', id)) continue;
    doc.blocked.push({ id, label, start, end, kind: 'exam', createdAt: OLD, updatedAt: OLD, deletedAt: null });
    added = true;
  }
  if (missing('notes', 'seed-welcome')) {
    doc.notes.push({ id: 'seed-welcome', text: WELCOME, tint: 'light', createdAt: OLD, updatedAt: OLD, deletedAt: null });
    added = true;
  }
  if (added) store.replaceDoc(doc, 'seed');
}
