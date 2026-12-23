"""Restrained post-lidar reconstruction of the 2025 Outhead dune recharge.

St Andrews Links Trust reports completion of the 200 m dune on the west side
of the Outhead peninsula in April 2025. The phase-five lidar precedes this
work, so only the engineered beach apron immediately seaward of the surveyed
dune crest is raised. Higher measured ground always wins.

Official engineering references (proposed rather than post-work survey):
https://marine.gov.scot/sites/default/files/screening_report_scr-0059.pdf
  pp. 1–2, 5–6: site NGR NO 49278 19487; southwest Eden-facing edge, ~200 m
  length, bench ~10 m wide, slope extending 25–30 m seaward. Existing crest
  stays in place; work starts at the end of the older gabion system, tying
  into the beach at both ends. No changes to landward course.
https://marine.gov.scot/sites/default/files/chart_of_deposit_area_below_mhws.pdf
  drawing 63163-27-012-P01: proposed dune crest 6.5 m AOD, slope 1 in 4.3.
https://standrews.com/articles/annual-report-and-accounts-2025
  confirms completion of the recharge; exact as-built profile is unmeasured.

We identify the crest on the pre-work DTM rather than draw a straight dam.
The along-shore interval below is approximate from the NGR receptor and
200 m extent along the curving coastline; it tapers into unchanged ground
rather than create abrupt artificial walls. No claim of a survey of the
finished works is made.
"""
import numpy as np
from scipy.ndimage import median_filter

def recharge(ground, box):
    """Return a copy of the continuous, sea-filled 1m DTM (north-up BNG rows)."""
    W,S,E,N=map(int,box)
    w,s,e,n=max(W,349180),max(S,719440),min(E,349420),min(N,719645)
    if w>=e or s>=n:return ground
    out=ground.copy()
    a=out[N-n:N-s,w-W:e-W]
    north=np.arange(n-.5,s-.5,-1)
    east=np.arange(w+.5,e+.5)
    # First 6m crest crossing in the measured coastal ridge. Restrict it to
    # an envelope well west of the fairways, so no inland hump can be selected.
    approx=349274+.31*(north-719470)+.0013*np.maximum(north-719590,0)**2
    crest_good=np.isfinite(a)&(a>=6.)&(np.abs(east[None,:]-approx[:,None])<22)
    ok=crest_good.any(1)
    crest=east[np.argmax(crest_good,axis=1)]
    crest=np.where(ok,crest,approx)
    crest=median_filter(crest,size=7,mode='nearest')
    d=crest[:,None]-east[None,:]  # westward from the existing landward crest
    profile=np.clip(6.5-np.maximum(0,d-8.)/4.3,0.,6.5)
    # Tie the apron into the measured terrain over 15m at either end. Blend
    # off its toe and immediately before the old crest. Never reduce actual
    # elevation, never add material onto the landward playing surfaces.
    def smooth(v):
        q=np.clip(v,0,1);return q*q*(3-2*q)
    length=smooth((north-719440)/18)*smooth((719645-north)/18)
    fade=smooth(d/3)*smooth((36.-d)/5)*length[:,None]*ok[:,None]
    a[:]=np.where(np.isfinite(a),a+np.maximum(0,profile-a)*fade,a)
    return out
