"""Which pictures the video shows for a plan.

A slide with cards is shown several times: first with no cards, then with one more card each time, and finally with its
tip. The renderer fades from one picture to the next at the moment the voice reaches that card. (Ported from the old
pipeline's build_states.py, but over the web app's slide JSON instead of a PowerPoint file.)
"""
from __future__ import annotations

from dataclasses import dataclass, field

# Designs whose slides are built from cards, one per reveal. Must match DESIGNS in web/lib/designs.ts.
CARD_DESIGNS = {"columns", "steps", "cards", "checklists", "numbered-list"}
# Designs that also have a tip bar, revealed last.
NOTE_DESIGNS = {"checklists"}

# Words too common to mark when the voice starts talking about a card (they would fire far too early).
COMMON = set(
    """your you're with that this from they them their will have into only each just then
there here what when where which about also more most some such than very want need make made
like does done just over under after before every""".split()
)


def key_words(card: dict) -> list[str]:
    """Up to six distinctive words from a card; the card appears when the voice first says one of them."""
    text = " ".join([card.get("title") or "", card.get("body") or ""] + [str(x) for x in (card.get("items") or [])])
    words = [w.strip(".,:;!?\"'()/").lower() for w in text.split()]
    return [w for w in words if len(w) > 3 and w not in COMMON][:6]


@dataclass
class State:
    """One picture: a slide with `reveal` cards showing (None = everything) and the tip bar shown or not."""

    content: dict
    reveal: int | None
    show_note: bool
    page: int
    theme: dict | None = None  # the lesson's slide template (colours, fonts, logo); None = the built-in look

    kind: str = "classic"
    reason: str = ""
    poses: list[str] = field(default_factory=list)

    steps: list[list[str]] = field(default_factory=list)
    anchors: list[str] = field(default_factory=list)

    def request(self) -> dict:
        """What the web page's window.__renderSlide expects."""
        req: dict = {"content": self.content, "showNote": self.show_note, "page": self.page}
        if self.reveal is not None:
            req["reveal"] = self.reveal
        if self.theme:
            req["theme"] = self.theme
        return req


@dataclass
class Entry:
    """A slide's pictures (indexes into the state list) and what each one adds, in order."""

    section: int
    states: list[int] = field(default_factory=list)
    reveals: list[dict] = field(default_factory=list)


def build_states(sections: list[dict], title: str) -> tuple[list[State], list[Entry], int]:
    """Returns every picture, one Entry per slide, and the index of the closing card's picture."""
    states: list[State] = []
    entries: list[Entry] = []

    for i, sec in enumerate(sections):
        entry = Entry(section=i)
        design = sec.get("design")
        cards = sec.get("cards") or []

        if i > 0 and design in CARD_DESIGNS and cards and sec.get("treatment") != "walkthrough":
            note = (sec.get("note") or "").strip()
            has_note = design in NOTE_DESIGNS and bool(note)
            steps = list(range(0, len(cards) + 1)) + ([len(cards) + 1] if has_note else [])
            for k in steps:
                is_note_state = has_note and k == len(cards) + 1
                states.append(State(content=sec, reveal=min(k, len(cards)), show_note=is_note_state, page=i + 1))
                entry.states.append(len(states) - 1)
                if k == 0:
                    entry.reveals.append({"start": True})
                elif k <= len(cards):
                    entry.reveals.append({"card": k - 1, "words": key_words(cards[k - 1])})
                else:
                    entry.reveals.append({"note": True, "words": key_words({"title": note})})
        else:
            states.append(State(content=sec, reveal=None, show_note=True, page=i + 1))
            entry.states.append(len(states) - 1)
            entry.reveals.append({"start": True})
        entries.append(entry)

    outro = {"design": "cover", "heading": "Thanks for watching", "subtitle": title or "", "points": [], "narration": ""}
    if sections and sections[-1].get("treatment") == "walkthrough":
        outro["walkthroughEnd"] = True
    states.append(State(content=outro, reveal=None, show_note=True, page=len(sections) + 1))
    return states, entries, len(states) - 1
