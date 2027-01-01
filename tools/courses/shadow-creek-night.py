"""Shadow Creek after dark, with all eighteen holes under lights. See shadow_creek_common.py and shadow-creek.md.

The Showdown of December 2024 lit holes 5 to 18 with 87 towers. Here the other four are lit the same way. The towers are placed by shadow_creek_planting.py,
since where the real ones stood was never published.
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from shadow_creek_common import HOLES, LOOK, SHARED, cloud, cover, dem, species  # noqa: F401

NIGHT = json.loads(Path(__file__).with_name('shadow-creek-lights.json').read_text())
COURSE = dict(SHARED, name='Shadow Creek at Night', blurb='All eighteen holes under tall white lights, black pines all round and the glow of Las Vegas beyond.', order=27.5, opening=17,
              look=dict(LOOK, night=True, towers=NIGHT['towers'], birds=False), lights=[tuple(l) for l in NIGHT['lights']], felled=[*SHARED['felled'], *(tuple(t) for t in NIGHT['felled'])])
