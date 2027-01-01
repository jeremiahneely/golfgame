"""LaFortune Park Golf Course, Tulsa: the championship 18 (Floyd Farley, 1960s; reworked by Randy Heckenkemper). See lafortune_common.py."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from lafortune_common import BRIDGES, CREDITS, FOUND, LOOK, MAIN_BRIDGE, PRACTICE, SHARED, holes

COURSE = dict(
    SHARED, name='LaFortune Park', blurb='A city park course of big oaks and ponds, wrapped round a lighted range in the middle of Tulsa.',
    order=16, opening=4, extent=(-350, 500, -815, 815), cell=1.5, teeNames=['Black', 'Green', 'Gold', 'Crimson'],
    look=dict(LOOK, flag='#c4242b'), add=dict(tee=FOUND['mainPads']), practice=PRACTICE, credits=CREDITS, decks=[*BRIDGES, MAIN_BRIDGE],
)
HOLES = holes('main')
