"""LaFortune Park's lighted par 3, Tulsa: eighteen holes, rebuilt in 2018 with stadium lighting, played here after dark. See lafortune_common.py."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from lafortune_common import BRIDGES, CREDITS, FOUND, LOOK, PRACTICE, SHARED, holes

COURSE = dict(
    SHARED, name='LaFortune Par 3', blurb='Eighteen short holes under the floodlights, a creek and a lake at the far end.',
    order=16.5, opening=6, extent=(-350, 300, -815, 200), cell=1.25, teeNames=['Blue', 'White', 'Gold'],
    look=dict(LOOK, night=True, birds=False, flag='#f2d31b'), add=dict(tee=FOUND['par3Pads']), practice=PRACTICE, credits=CREDITS, decks=BRIDGES,
)
HOLES = holes('par3')
