"""Shadow Creek by day, North Las Vegas: Tom Fazio, 1989, lengthened in 2008. See shadow_creek_common.py."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from shadow_creek_common import HOLES, LOOK, SHARED, cloud, cover, dem, species  # noqa: F401

COURSE = dict(SHARED, name='Shadow Creek', blurb='Pine woods, creeks and waterfalls raised out of bare desert, a few miles from the Las Vegas Strip.', order=27, opening=17, look=LOOK)
