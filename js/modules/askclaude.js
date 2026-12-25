// 2.0 Phase 6a: "Ask Claude" opens a new chat on claude.ai with a question already written: free,
// no API key, no chat inside Atlas. The question names the item by its id and asks Claude to read
// it through the user's Atlas connector and to save ideas back only after the user agrees.
// It never carries amounts, journal text or secrets: only titles, ids and the question.
// Links: the Mac app answers claude://claude.ai/new?q=…; everywhere else https://claude.ai/new?q=…
// (the web page opens the app on iPhone/iPad when it is installed). "Copy the question" always works.

const MAX = 1500;
/** Pure: the two links for a question. */
export function askLinks(q) {
  const text = String(q || '').slice(0, MAX);
  const enc = encodeURIComponent(text);
  return { app: `claude://claude.ai/new?q=${enc}`, web: `https://claude.ai/new?q=${enc}`, text };
}
/** True on a Mac computer (not an iPad that says it is a Mac). */
export function isMacComputer(nav = typeof navigator !== 'undefined' ? navigator : {}) {
  return /Mac/.test(nav.platform || nav.userAgent || '') && !(nav.maxTouchPoints > 1);
}
const clean = (s) => String(s || '').replace(/\s+/g, ' ').replace(/[€$£]\s?\d[\d.,]*|\d[\d.,]*\s?(€|eur\b)/gi, '').trim().slice(0, 120);
const tail = (kind, id) => `\n\nRead it first with my Atlas connector (get_item, kind "${kind}", id "${id}"). Propose your ideas, and save them back to Atlas only after I say yes.`;

/** Pure: the questions for a page. rec is the item (only its title/name and id are used). */
export function questionsFor(kind, rec = {}) {
  const t = clean(rec.title || rec.name || (String(rec.text || '').split('\n')[0]));
  const id = rec.id || '';
  switch (kind) {
    case 'goal': return [
      ['Ideas to reach this goal', `Give me ideas and a simple plan to reach my goal “${t}”.${tail('goal', id)}`],
      ['Break it into milestones', `Break my goal “${t}” into clear milestones I can tick, in order.${tail('goal', id)}`],
      ['What do I need?', `What will I need for my goal “${t}”? Fill in my list of things I need.${tail('goal', id)}`],
      ['Am I on track?', `Look at my goal “${t}” and tell me honestly if I am on track and what to do next.${tail('goal', id)}`],
    ];
    case 'trip': return [
      ['What am I forgetting for this trip?', `What am I forgetting for my trip to “${t}”: documents, bookings, gear?${tail('trip', id)}`],
      ['Fill in my gear list', `Make the gear and packing list for my trip to “${t}”, as requirements.${tail('trip', id)}`],
      ['Where and what to eat', `Suggest places to eat and dishes to try for my trip to “${t}”, for my Food list.${tail('trip', id)}`],
      ['Plan the days', `Help me plan the days of my trip to “${t}”.${tail('trip', id)}`],
    ];
    case 'note': return [
      ['Tidy this note', `Tidy up my note “${t}”: clearer, same meaning, keep the boxes.${tail('note', id)}`],
      ['Turn it into steps', `Turn my note “${t}” into concrete steps with boxes to tick.${tail('note', id)}`],
      ['What is missing?', `Read my note “${t}” and tell me what is missing.${tail('note', id)}`],
    ];
    case 'wishes': return [
      ['What should I buy first?', 'Look at my To buy list in Atlas (search with my connector) and help me choose what to buy first, and why.'],
      ['Help me choose a model', `Help me choose a good model of “${t || 'the item I want'}”: what matters, what to avoid.${id ? `\n\nIt is on my To buy list (search my Atlas connector for it).` : ''} Save to Atlas only after I say yes.`],
      ['Is it worth it?', `Is “${t || 'this'}” worth buying for me? Ask me a few questions first.`],
    ];
    case 'news': return [
      ['Ask Claude for my interests', 'Ask me a few short questions about the news I care about (subjects, places, what to hide). Then propose a list of interests, each with a level: more, less or hide. After I agree, save it with my Atlas connector (set_news_interests). Sport stays hidden unless I ask for it.'],
      ['Explain today\'s top story', 'Explain today\'s most important news story simply, with the background I need.'],
    ];
    case 'search': return [
      ['Ask Claude about this', `${t}\n\n(You can look in my Atlas with the connector: search, get_item. Save anything only after I say yes.)`],
    ];
    default: return [];
  }
}
