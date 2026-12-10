// New cards (1.6, the user's ideas): water & sleep in one tap a day, a quote for the day, and the
// week in review (it comes forward on Sundays).
import { html, icon } from '../modules/dom.js';
import * as store from '../modules/store.js';
import { act } from '../modules/ui.js';
import { lastDays, weekDays } from '../modules/habits.js';
import { fmtDay, localDay } from '../modules/dates.js';

const alive = (rows) => (rows || []).filter((r) => !r.deletedAt);
export const WATER_GOAL = 8;
export const SLEEP_GOAL = 8;
export const wellOf = (doc, day) => alive(doc.wellness).find((w) => w.date === day) || null;
function setWell(day, fields) {
  const w = wellOf(store.getDoc(), day);
  if (w) store.update('wellness', w.id, fields); else store.addFixed('wellness', `well-${day}`, { date: day, water: null, sleep: null, ...fields });
}
act('water-set', (el) => {
  const w = wellOf(store.getDoc(), el.dataset.day);
  const n = +el.dataset.value;
  setWell(el.dataset.day, { water: w && w.water === n ? n - 1 : n });
});
act('water-plus', (el) => { const w = wellOf(store.getDoc(), el.dataset.day); setWell(el.dataset.day, { water: Math.min(30, ((w && w.water) || 0) + 1) }); });
act('sleep-set', (el) => { const w = wellOf(store.getDoc(), el.dataset.day); const v = +el.dataset.value; setWell(el.dataset.day, { sleep: w && w.sleep === v ? null : v }); });
act('sleep-step', (el) => { const w = wellOf(store.getDoc(), el.dataset.day); const v = Math.max(0, Math.min(14, ((w && w.sleep) || 7) + +el.dataset.value)); setWell(el.dataset.day, { sleep: v }); });

export const WELLNESS_PIN = {
  id: 'wellness', title: 'Water & sleep', icon: 'droplet', href: '#/wellness',
  body(ctx) {
    const w = wellOf(ctx.doc, ctx.td) || {};
    const goal = ctx.settings.waterGoal || WATER_GOAL;
    const n = w.water || 0;
    const days = lastDays(ctx.td, 7);
    return html`<div class="well">
      <div class="well-row"><span class="lbl">${icon('droplet')} Water <b class="num">${n}/${goal}</b></span>
        <div class="glasses" role="group" aria-label="Glasses of water today">${Array.from({ length: Math.max(goal, n) }, (_, i) => html`<button type="button" class="glass ${i < n ? 'on' : ''}" data-act="water-set" data-day="${ctx.td}" data-value="${i + 1}" aria-label="${i + 1} glass${i ? 'es' : ''}" aria-pressed="${i < n}">${icon('droplet')}</button>`)}
          <button type="button" class="glass plus" data-act="water-plus" data-day="${ctx.td}" aria-label="One more glass">${icon('plus')}</button></div></div>
      <div class="well-row"><span class="lbl">${icon('bed')} Sleep last night <b class="num">${w.sleep != null ? `${w.sleep} h` : '—'}</b></span>
        <div class="sleep-chips" role="group" aria-label="Hours slept">${[5, 6, 7, 8, 9].map((h) => html`<button type="button" class="chip ${w.sleep === h ? 'on' : ''}" aria-pressed="${w.sleep === h}" data-act="sleep-set" data-day="${ctx.td}" data-value="${h}">${h}h</button>`)}
          <button type="button" class="chip" data-act="sleep-step" data-day="${ctx.td}" data-value="-0.5" aria-label="Half an hour less">−½</button><button type="button" class="chip" data-act="sleep-step" data-day="${ctx.td}" data-value="0.5" aria-label="Half an hour more">+½</button></div></div>
      <div class="well-week" aria-label="Last 7 days">${days.map((d) => { const x = wellOf(ctx.doc, d) || {}; return html`<span title="${fmtDay(d)}: ${x.water ?? '—'} glasses, ${x.sleep ?? '—'} h"><i class="ww" style="height:${Math.min(100, ((x.water || 0) / goal) * 100)}%"></i><i class="ws" style="height:${Math.min(100, ((x.sleep || 0) / 10) * 100)}%"></i></span>`; })}</div>
    </div>`;
  },
};

/* ---------------- Quote of the day ---------------- */
export const QUOTES = [
  ['The secret of getting ahead is getting started.', 'Mark Twain'],
  ['Well done is better than well said.', 'Benjamin Franklin'],
  ['It always seems impossible until it is done.', 'Nelson Mandela'],
  ['We are what we repeatedly do. Excellence, then, is not an act, but a habit.', 'Will Durant'],
  ['The best time to plant a tree was 20 years ago. The second best time is now.', 'Proverb'],
  ['Simplicity is the ultimate sophistication.', 'Leonardo da Vinci'],
  ['You miss 100% of the shots you don\'t take.', 'Wayne Gretzky'],
  ['Do what you can, with what you have, where you are.', 'Theodore Roosevelt'],
  ['Le bonheur est parfois caché dans l\'inconnu.', 'Victor Hugo'],
  ['Fais de ta vie un rêve, et d\'un rêve, une réalité.', 'Antoine de Saint-Exupéry'],
  ['On ne voit bien qu\'avec le cœur. L\'essentiel est invisible pour les yeux.', 'Antoine de Saint-Exupéry'],
  ['Il faut cultiver notre jardin.', 'Voltaire'],
  ['Rien n\'est permanent, sauf le changement.', 'Héraclite'],
  ['The journey of a thousand miles begins with one step.', 'Lao Tzu'],
  ['Knowing is not enough; we must apply. Willing is not enough; we must do.', 'Goethe'],
  ['What we think, we become.', 'Buddha'],
  ['Act as if what you do makes a difference. It does.', 'William James'],
  ['He who has a why to live can bear almost any how.', 'Friedrich Nietzsche'],
  ['The only way to do great work is to love what you do.', 'Steve Jobs'],
  ['Stay hungry, stay foolish.', 'Stewart Brand'],
  ['Discipline is choosing between what you want now and what you want most.', 'Abraham Lincoln (attributed)'],
  ['Small deeds done are better than great deeds planned.', 'Peter Marshall'],
  ['Waste no more time arguing what a good man should be. Be one.', 'Marcus Aurelius'],
  ['You have power over your mind, not outside events. Realize this, and you will find strength.', 'Marcus Aurelius'],
  ['It is not that we have a short time to live, but that we waste a lot of it.', 'Seneca'],
  ['Luck is what happens when preparation meets opportunity.', 'Seneca'],
  ['First say to yourself what you would be; and then do what you have to do.', 'Epictetus'],
  ['The impediment to action advances action. What stands in the way becomes the way.', 'Marcus Aurelius'],
  ['Whether you think you can, or you think you can\'t, you\'re right.', 'Henry Ford'],
  ['Quality is not an act, it is a habit.', 'Aristotle'],
  ['The world is a book and those who do not travel read only one page.', 'Augustine of Hippo'],
  ['Not all those who wander are lost.', 'J. R. R. Tolkien'],
  ['Life is either a daring adventure or nothing at all.', 'Helen Keller'],
  ['In the middle of difficulty lies opportunity.', 'Albert Einstein'],
  ['Energy and persistence conquer all things.', 'Benjamin Franklin'],
  ['Plans are nothing; planning is everything.', 'Dwight D. Eisenhower'],
  ['The man who moves a mountain begins by carrying away small stones.', 'Confucius'],
  ['It does not matter how slowly you go as long as you do not stop.', 'Confucius'],
  ['Done is better than perfect.', 'Sheryl Sandberg'],
  ['What gets measured gets managed.', 'Peter Drucker'],
  ['Compound interest is the eighth wonder of the world.', 'Albert Einstein (attributed)'],
  ['Do not save what is left after spending, but spend what is left after saving.', 'Warren Buffett'],
  ['Someone is sitting in the shade today because someone planted a tree a long time ago.', 'Warren Buffett'],
  ['The best investment you can make is in yourself.', 'Warren Buffett'],
  ['Be so good they can\'t ignore you.', 'Steve Martin'],
  ['Courage is grace under pressure.', 'Ernest Hemingway'],
  ['The only impossible journey is the one you never begin.', 'Tony Robbins'],
  ['Happiness depends upon ourselves.', 'Aristotle'],
  ['Il n\'y a qu\'une façon d\'échouer, c\'est d\'abandonner avant d\'avoir réussi.', 'Georges Clemenceau'],
  ['La simplicité est la sophistication suprême.', 'Léonard de Vinci'],
  ['Le génie est fait d\'un pour cent d\'inspiration et de quatre-vingt-dix-neuf pour cent de transpiration.', 'Thomas Edison'],
  ['Choose a job you love, and you will never have to work a day in your life.', 'Proverb'],
  ['If you want to go fast, go alone. If you want to go far, go together.', 'Proverb'],
  ['Start where you are. Use what you have. Do what you can.', 'Arthur Ashe'],
  ['Every moment is a fresh beginning.', 'T. S. Eliot'],
  ['Turn your wounds into wisdom.', 'Oprah Winfrey'],
  ['Dream big and dare to fail.', 'Norman Vaughan'],
  ['Little by little, one travels far.', 'J. R. R. Tolkien'],
  ['Believe you can and you\'re halfway there.', 'Theodore Roosevelt'],
  ['A goal without a plan is just a wish.', 'Antoine de Saint-Exupéry (attributed)'],
];
QUOTES.push(
  ['Nothing will work unless you do.', 'Maya Angelou'],
  ['If you are going through hell, keep going.', 'Winston Churchill (attributed)'],
  ['Success is the sum of small efforts, repeated day in and day out.', 'Robert Collier'],
  ['The expert in anything was once a beginner.', 'Helen Hayes'],
  ['Don\'t watch the clock; do what it does. Keep going.', 'Sam Levenson'],
  ['Hard choices, easy life. Easy choices, hard life.', 'Jerzy Gregorek'],
  ['You do not rise to the level of your goals. You fall to the level of your systems.', 'James Clear'],
  ['What you do every day matters more than what you do once in a while.', 'Gretchen Rubin'],
  ['Focus on being productive instead of busy.', 'Tim Ferriss'],
  ['The successful warrior is the average man, with laser-like focus.', 'Bruce Lee'],
  ['Amateurs sit and wait for inspiration, the rest of us just get up and go to work.', 'Stephen King'],
  ['Don\'t count the days, make the days count.', 'Muhammad Ali'],
  ['Action is the foundational key to all success.', 'Pablo Picasso'],
  ['An investment in knowledge pays the best interest.', 'Benjamin Franklin'],
  ['The more that you read, the more things you will know.', 'Dr. Seuss'],
  ['Learning never exhausts the mind.', 'Leonardo da Vinci'],
  ['Education is the most powerful weapon which you can use to change the world.', 'Nelson Mandela'],
  ['I have not failed. I\'ve just found 10,000 ways that won\'t work.', 'Thomas Edison'],
  ['Fall seven times, stand up eight.', 'Japanese proverb'],
  ['A year from now you may wish you had started today.', 'Karen Lamb'],
  ['The future depends on what you do today.', 'Mahatma Gandhi'],
  ['Be the change that you wish to see in the world.', 'Mahatma Gandhi'],
  ['Life is really simple, but we insist on making it complicated.', 'Confucius'],
  ['Wherever you go, go with all your heart.', 'Confucius'],
  ['To live is the rarest thing in the world. Most people exist, that is all.', 'Oscar Wilde'],
  ['Be yourself; everyone else is already taken.', 'Oscar Wilde'],
  ['Travel far enough, you meet yourself.', 'David Mitchell'],
  ['Adventure is worthwhile in itself.', 'Amelia Earhart'],
  ['The best way to predict the future is to create it.', 'Peter Drucker'],
  ['Price is what you pay. Value is what you get.', 'Warren Buffett'],
  ['Beware of little expenses; a small leak will sink a great ship.', 'Benjamin Franklin'],
  ['Wealth consists not in having great possessions, but in having few wants.', 'Epictetus'],
  ['We suffer more often in imagination than in reality.', 'Seneca'],
  ['Begin at once to live, and count each separate day as a separate life.', 'Seneca'],
  ['Dwell on the beauty of life. Watch the stars, and see yourself running with them.', 'Marcus Aurelius'],
  ['The happiness of your life depends upon the quality of your thoughts.', 'Marcus Aurelius'],
  ['Patience is bitter, but its fruit is sweet.', 'Jean-Jacques Rousseau'],
  ['Le travail éloigne de nous trois grands maux : l\'ennui, le vice et le besoin.', 'Voltaire'],
  ['Ce n\'est pas parce que les choses sont difficiles que nous n\'osons pas, c\'est parce que nous n\'osons pas qu\'elles sont difficiles.', 'Sénèque'],
  ['La vie, ce n\'est pas d\'attendre que l\'orage passe, c\'est d\'apprendre à danser sous la pluie.', 'Sénèque (attribué)'],
  ['Le succès, c\'est d\'aller d\'échec en échec sans perdre son enthousiasme.', 'Winston Churchill (attribué)'],
  ['Petit à petit, l\'oiseau fait son nid.', 'Proverbe'],
  ['Rien ne sert de courir ; il faut partir à point.', 'Jean de La Fontaine'],
  ['Patience et longueur de temps font plus que force ni que rage.', 'Jean de La Fontaine'],
  ['Vouloir, c\'est pouvoir.', 'Proverbe'],
  ['L\'avenir appartient à ceux qui se lèvent tôt.', 'Proverbe'],
  ['Le doute est le commencement de la sagesse.', 'Aristote'],
  ['Deviens qui tu es.', 'Friedrich Nietzsche (d\'après Pindare)'],
  ['Exige beaucoup de toi-même et attends peu des autres.', 'Confucius'],
  ['Un voyage de mille lieues commence toujours par un premier pas.', 'Lao Tseu'],
);
/** Pure: the quote of a day. Every day moves to the next one in a fixed shuffled order, so it
 * changes each day, at midnight, the same on every device, and none comes back before the
 * whole list has been shown. "Another" moves on for today only (this device). */
export function quoteOfDay(td, offset = 0) {
  const n = QUOTES.length;
  const day = Math.floor(Date.UTC(+td.slice(0, 4), +td.slice(5, 7) - 1, +td.slice(8, 10)) / 86400000);
  return QUOTES[QUOTE_ORDER[(((day + offset) % n) + n) % n]];
}
// A fixed shuffle (seeded), the same everywhere.
const QUOTE_ORDER = (() => {
  const a = QUOTES.map((_, i) => i); let seed = 20261208;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
})();
const qKey = 'atlas-quote';
const qOffset = (td) => { try { const s = JSON.parse(localStorage.getItem(qKey)) || {}; return s.day === td ? s.n || 0 : 0; } catch { return 0; } };
act('quote-next', (el) => { const td = el.dataset.day; try { localStorage.setItem(qKey, JSON.stringify({ day: td, n: qOffset(td) + 1 })); } catch { /* full */ } });

export const QUOTE_PIN = {
  id: 'quote', title: 'Quote of the day', icon: 'quote',
  tools: (ctx) => html`<button type="button" class="icon-btn small" data-act="quote-next" data-day="${ctx.td}" aria-label="Another quote" title="Another quote">${icon('refresh-cw')}</button>`,
  body(ctx) {
    const [text, who] = quoteOfDay(ctx.td, qOffset(ctx.td));
    return html`<figure class="quote"><blockquote>${text}</blockquote><figcaption class="muted small">— ${who}</figcaption></figure>`;
  },
};

/* ---------------- Week in review ---------------- */
export const REVIEW_PIN = {
  id: 'review', title: 'Week in review', icon: 'calendar-check', href: '#/review',
  body(ctx) {
    const days = weekDays(ctx.td);
    const inWeek = (d) => d && d >= days[0] && d <= days[6];
    const done = alive(ctx.doc.reminders).filter((r) => r.status === 'done' && inWeek(localDay(r.completedAt))).length;
    const moods = alive(ctx.doc.journal).filter((j) => inWeek(j.date) && j.mood).map((j) => j.mood);
    const ticks = alive(ctx.doc.habits).reduce((a, h) => a + days.filter((d) => h.done?.[d]).length, 0);
    const sunday = new Date(`${ctx.td}T12:00:00`).getDay() === 0;
    const rec = alive(ctx.doc.reviews).find((r) => r.week === days[0]);
    return html`<a class="review-card ${sunday ? 'is-sunday' : ''}" href="#/review">
      <span class="lbl">${sunday ? 'Sunday: time to look back' : `This week · ${fmtDay(days[0])} – ${fmtDay(days[6])}`}</span>
      <span class="rv-nums"><span><b class="num">${done}</b><span class="muted tiny">done</span></span><span><b class="num">${ticks}</b><span class="muted tiny">habit ticks</span></span><span><b class="num">${moods.length ? (moods.reduce((a, b) => a + b, 0) / moods.length).toFixed(1) : '—'}</b><span class="muted tiny">mood</span></span></span>
      <span class="btn small ${sunday && !rec ? 'btn-primary' : ''}">${rec ? 'See your review' : sunday ? 'Write your review' : 'Open the week'} ${icon('chevron-right')}</span>
    </a>`;
  },
};

// Water & sleep left the board in 1.9 (the user's choice); its page and data stay.
export const EXTRA_PINS = [QUOTE_PIN, REVIEW_PIN];
