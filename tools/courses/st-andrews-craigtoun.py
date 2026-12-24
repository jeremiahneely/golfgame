"""Craigtoun, the former Duke's Course, eighth course of St Andrews Links.

Real elevated heathland terrain, greens, sand, paths and canopy. The 2026
visitor scorecard reverses the old mapping's front and back nines.
"""
import json,sys
from pathlib import Path
import shapely
import numpy as np
HERE=Path(__file__).resolve().parent;sys.path.insert(0,str(HERE))
import st_andrews_resort_survey as terrain
X0,Y0=347900,714500
MAP=json.loads((HERE/'st-andrews-craigtoun-map.json').read_text())
survey=terrain.Survey((346645,713545,349205,715305))
dem,cloud,around=survey.dem,survey.cloud,survey.around
def frame(e,n):return (e-X0,Y0-n)
def plant(turf,built,hard,edge):return survey.plant(turf,built,hard,edge,frame,kind='heath')
def species(x,z,h,r,solid):
    if h<4 or r<1.1:return None
    # Real measured crowns; narrow, dense crowns receive Scots-pine silhouettes,
    # wider spreading crowns use broadleaves (individual species not surveyed).
    return 1 if h>6.5 and r/h<.27 else 0
HOLES=MAP['holes']
COURSE=dict(name='The Craigtoun Course',place='St Andrews, Scotland',order=7.7,opening=4,
    blurb='Peter Thomson’s heathland course on the Mount Melville estate, with tall pines, gorse, heather and broad views over St Andrews Bay.',
    epsg=27700,origin=(X0,Y0),toward=(X0,Y0+1),extent=(-1250,1300,-800,950),cell=1.7,rings=150,
    sea=terrain.SEA,strict=True,level_tees=True,lots=True,path_kind='dirt',clear_paths=True,
    min_tree=4,max_tree=32,water_classes=('pond','lake'),bounds=MAP['bounds'],
    species=[['elm-a','elm-b'],['pine-a','pine-b']],treeSets=['trees'],
    look=dict(region='woods',forest=True,fescue=True,gorse=True,sand='#cbbb9b',revetted=False,birds=True,farTrees=['elm-a','elm-b','pine-a']),
    teeNames=['Black','Blue','Grey','Green'],stimp=10,windFrom=245,
    practice=MAP['practice'],paint={frame(347919,714485):dict(wall='#b8a68a',roofColour='#54615e')},
    credits='Elevation and canopy: © Crown copyright Scottish Government and Fugro, Open Government Licence v3.0. Course geometry: © OpenStreetMap contributors (ODbL). Current scorecard: TheGrint and GolfVenues; horizon: Terrain Tiles, AWS.')
