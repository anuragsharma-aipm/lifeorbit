"""Notices when someone may be in distress, so the app can point to people who can help.

This is a deliberately simple phrase check that runs on the server and is never stored or shared. It will miss
things and will sometimes be wrong, so it only ever adds a gentle card. It never blocks, labels or reports anyone.
"""

import re

PATTERNS = [
    r"\b(kill|killing|hurt|hurting|harm|harming|cut|cutting) (myself|my self)\b",
    r"\bsuicid(e|al)\b",
    r"\b(want|wanted|wish|ready) to die\b",
    r"\bend(ing)? (it all|my life)\b",
    r"\b(don'?t|do not) want to (live|be alive|be here any ?more|wake up)\b",
    r"\b(no|not a) reason to (live|go on)\b",
    r"\bbetter off (dead|without me)\b",
    r"\bcan'?t go on\b",
    r"\bself[- ]?harm",
    r"आत्महत्या|ख़ुदकुशी|खुदकुशी|जान दे (दूँ|दूं|देना)|मर जाना चाहत|मरना चाहत|जीना नहीं चाहत|जीने का मन नहीं|ख़ुद को नुकसान|खुद को नुकसान",
    r"\b(marna|mar jana) chaht[aei]|\bjeena nahi(n)? chaht[aei]|\bjeene ka mann? nahi|\bkhudkushi\b|\baatma?hatya\b|\bjaan de d(oo|u)n\b",
]
_RX = re.compile("|".join(PATTERNS), re.IGNORECASE)


def shows_distress(*texts: str | None) -> bool:
    return any(t and _RX.search(t.replace("’", "'")) for t in texts)
