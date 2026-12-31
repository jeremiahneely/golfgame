"""Twenty faces, each a mix of MakeHuman's own people and measures. All invented but Jerry's, which was fitted by hand.

`people` says whose head it starts from: shares of (origin, sex, age), and how heavy the face is, from -1 to 1. The rest are MakeHuman's
measures by name, the same on both sides of the face, 1 being as far as MakeHuman goes. `size` is the skull against the shared one.
Read by build-golfer.py; `python tools/build-golfer.py package/assets work faces` puts changes here in the game's file in seconds.
"""

M, W, YOUNG, OLD, CHILD = 'male', 'female', 'young', 'old', 'child'
AFRICAN, ASIAN, WHITE = 'african', 'asian', 'caucasian'

FACES = {
    'jaylen': dict(people={(AFRICAN, M, YOUNG): 1}, weight=-.25, size=1, measures={
        'head-oval': .45, 'head-scale-vert-incr': 0.1, 'cheek-bones-incr': .7, 'cheek-volume-decr': .55, 'chin-width-decr': .15, 'chin-bones-incr': .5, 'chin-prominent-incr': .3,
        'eye-trans-out': .25, 'eye-scale-incr': .15, 'nose-width3-decr': .1, 'nose-scale-vert-decr': .15, 'mouth-scale-horiz-incr': .25, 'ear-scale-decr': .3}),
    'wes': dict(people={(WHITE, M, YOUNG): .8, (WHITE, M, OLD): .2}, weight=-.4, size=1.01, measures={
        'head-rectangular': .8, 'head-scale-vert-incr': 0.15, 'head-scale-horiz-decr': .3, 'cheek-volume-decr': .7, 'cheek-bones-incr': .35, 'chin-height-incr': .6, 'chin-prominent-incr': .45, 'chin-cleft-incr': .7, 'chin-bones-incr': .4,
        'eye-push1-in': .3, 'eye-height2-decr': .45, 'eyebrows-trans-down': .4, 'eyebrows-trans-forward': .4, 'nose-scale-vert-incr': .5, 'nose-hump-incr': .6, 'nose-scale-depth-incr': .3, 'nose-width2-incr': .2, 'mouth-scale-horiz-incr': .3, 'mouth-upperlip-volume-decr': .5, 'ear-scale-vert-incr': .3}),
    'cormac': dict(people={(WHITE, M, YOUNG): .9, (WHITE, M, CHILD): .1}, weight=.25, size=.985, measures={
        'head-round': .8, 'head-scale-vert-decr': .35, 'cheek-volume-incr': .6, 'cheek-trans-up': .3, 'chin-height-decr': .5, 'chin-width-incr': .1, 'chin-cleft-incr': .3, 'eye-trans-out': .5, 'eye-scale-incr': .25, 'eye-corner2-down': .4,
        'nose-scale-vert-decr': .55, 'nose-point-up': .6, 'nose-curve-concave': .55, 'nose-width3-incr': .3, 'nose-point-width-incr': .4, 'nose-scale-depth-decr': .2, 'mouth-scale-horiz-incr': .5, 'mouth-angles-up': .4, 'mouth-upperlip-volume-decr': .3, 'ear-wing-incr': .5}),
    'soren': dict(people={(WHITE, M, YOUNG): 1}, weight=-.7, size=1, measures={
        'head-oval': .5, 'head-scale-horiz-decr': .6, 'forehead-scale-vert-decr': .35, 'forehead-temple-decr': .4, 'cheek-volume-decr': .9, 'cheek-bones-incr': .8, 'chin-width-decr': .3, 'chin-prominent-incr': .6, 'chin-height-incr': .35,
        'eye-trans-in': .35, 'eye-height2-decr': .3, 'eye-push1-in': .3, 'nose-scale-horiz-decr': .5, 'nose-width1-decr': .4, 'nose-greek-incr': .6, 'nose-scale-vert-incr': .3, 'nose-point-width-decr': .5, 'nose-scale-depth-incr': .25, 'mouth-upperlip-volume-decr': .7, 'mouth-lowerlip-volume-decr': .4, 'mouth-scale-horiz-decr': .2}),
    'imani': dict(people={(AFRICAN, W, YOUNG): 1}, weight=-.1, size=.985, measures={
        'head-invertedtriangular': .5, 'forehead-scale-vert-incr': 0.1, 'cheek-bones-incr': .8, 'cheek-trans-up': .4, 'cheek-volume-decr': .15, 'chin-width-decr': .5, 'chin-prominent-incr': .25, 'eye-scale-incr': .35, 'eye-corner2-up': .55, 'eye-trans-out': .2,
        'nose-scale-vert-decr': .3, 'nose-width3-decr': .25, 'mouth-scale-horiz-decr': .1, 'mouth-cupidsbow-incr': .5}),
    'mateo': dict(people={(WHITE, M, YOUNG): .5, (ASIAN, M, YOUNG): .35, (AFRICAN, M, YOUNG): .15}, weight=.05, size=1, measures={
        'head-diamond': .75, 'head-scale-horiz-incr': .2, 'cheek-bones-incr': .75, 'cheek-volume-incr': .1, 'chin-width-decr': .2, 'chin-height-decr': .15, 'eye-scale-incr': .2, 'eye-corner2-down': .2, 'eyebrows-trans-down': .3,
        'nose-curve-convex': .6, 'nose-point-down': .35, 'nose-width2-incr': .3, 'nose-width3-incr': .15, 'mouth-scale-horiz-incr': .55, 'mouth-upperlip-volume-incr': .35, 'mouth-lowerlip-volume-incr': .3}),
    'grace': dict(people={(ASIAN, W, YOUNG): 1}, weight=.05, size=.98, measures={
        'head-round': .45, 'cheek-volume-incr': .35, 'cheek-bones-decr': .1, 'chin-width-decr': .35, 'chin-height-decr': .4, 'eye-trans-out': .15, 'nose-scale-vert-decr': .35, 'nose-scale-horiz-decr': .15, 'nose-point-up': .3, 'nose-compression-compress': .2,
        'mouth-scale-horiz-decr': .35, 'mouth-lowerlip-volume-incr': .35, 'mouth-angles-up': .25}),
    'declan': dict(people={(WHITE, M, YOUNG): .55, (WHITE, M, OLD): .45}, weight=.35, size=1.02, measures={
        'head-square': .6, 'head-scale-horiz-incr': .35, 'head-fat-incr': .3, 'forehead-nubian-incr': .4, 'eyebrows-trans-forward': .6, 'eyebrows-trans-down': .3, 'eye-scale-decr': .3, 'eye-push1-in': .35, 'eye-bag-incr': .5, 'cheek-volume-incr': .4,
        'nose-volume-incr': .5, 'nose-point-width-incr': .8, 'nose-width3-incr': .45, 'nose-flaring-incr': .3, 'nose-scale-vert-decr': .1, 'chin-width-incr': .4, 'mouth-scale-horiz-decr': .15, 'ear-scale-incr': .3}),
    'walt': dict(people={(AFRICAN, M, OLD): .6, (WHITE, M, OLD): .4}, weight=.0, size=1, measures={
        'head-rectangular': .35, 'head-scale-vert-incr': 0.15, 'cheek-inner-decr': .4, 'cheek-volume-decr': .3, 'mouth-laugh-lines-in': .6, 'eye-bag-incr': .7, 'eye-corner2-down': .5, 'eye-height1-decr': .3, 'chin-jaw-drop-incr': .4, 'chin-prominent-incr': .3,
        'nose-scale-vert-incr': .25, 'nose-width2-incr': .3, 'nose-volume-incr': .25, 'mouth-lowerlip-volume-incr': .2, 'ear-lobe-incr': .8, 'ear-scale-incr': .5}),
    'priya': dict(people={(WHITE, W, YOUNG): .65, (ASIAN, W, YOUNG): .1, (AFRICAN, W, YOUNG): .25}, weight=.0, size=.98, measures={
        'head-oval': .6, 'cheek-volume-incr': .1, 'chin-width-decr': .55, 'chin-height-incr': .1, 'eye-scale-incr': .6, 'eye-height2-incr': .3, 'eyebrows-trans-down': .2, 'eye-trans-in': .1,
        'nose-curve-convex': .5, 'nose-scale-vert-incr': .3, 'nose-point-down': .2, 'nose-width3-incr': .1, 'nose-scale-depth-incr': .2, 'mouth-lowerlip-volume-incr': .5, 'mouth-upperlip-volume-incr': .3, 'mouth-scale-horiz-incr': .15}),
    'tank': dict(people={(WHITE, M, YOUNG): 1}, weight=.75, size=1.04, measures={
        'head-square': 1, 'head-scale-horiz-incr': .75, 'head-fat-incr': .35, 'head-scale-vert-decr': .2, 'chin-width-incr': 1, 'chin-bones-incr': .8, 'chin-height-incr': .3, 'cheek-volume-incr': .35, 'forehead-nubian-incr': .5, 'eyebrows-trans-down': .5, 'eyebrows-trans-forward': .5,
        'eye-scale-decr': .5, 'eye-trans-in': .1, 'nose-compression-compress': .5, 'nose-width1-incr': .6, 'nose-width2-incr': .8, 'nose-width3-incr': .5, 'nose-point-width-incr': .5, 'mouth-scale-horiz-incr': .4, 'mouth-upperlip-volume-decr': .3, 'ear-scale-decr': .45}),
    'colette': dict(people={(WHITE, W, YOUNG): .55, (WHITE, W, OLD): .45}, weight=-.6, size=.97, measures={
        'head-scale-horiz-decr': .35, 'head-diamond': .4, 'cheek-bones-incr': .9, 'cheek-volume-decr': .7, 'chin-prominent-incr': .4, 'chin-width-decr': .2, 'eye-corner2-up': .3, 'eye-push2-in': .3, 'eye-height3-decr': .3,
        'nose-scale-vert-incr': .3, 'nose-scale-horiz-decr': .4, 'nose-point-width-decr': .6, 'nose-hump-incr': .3, 'nose-point-up': .15, 'mouth-upperlip-volume-decr': .4, 'mouth-scale-horiz-incr': .25, 'mouth-cupidsbow-incr': .4}),
    'dale': dict(people={(WHITE, M, OLD): .85, (WHITE, M, YOUNG): .15}, weight=.6, size=1.02, measures={
        'head-triangular': .6, 'head-fat-incr': .7, 'neck-double-incr': .9, 'cheek-volume-incr': .5, 'cheek-trans-down': .7, 'chin-width-incr': .5, 'chin-prominent-decr': .2, 'eye-bag-incr': .8, 'eye-scale-decr': .2, 'eye-corner2-down': .5, 'eye-eyefold-angle-down': .5,
        'nose-volume-incr': .5, 'nose-point-down': .55, 'nose-scale-vert-incr': .45, 'nose-point-width-incr': .7, 'nose-flaring-incr': .3, 'mouth-angles-down': .3, 'ear-scale-incr': .7, 'ear-lobe-incr': .6}),
    'kenji': dict(people={(ASIAN, M, YOUNG): 1}, weight=-.3, size=1, measures={
        'head-rectangular': .3, 'cheek-bones-incr': .55, 'cheek-volume-decr': .4, 'chin-bones-incr': .35, 'chin-height-incr': .2, 'chin-width-decr': .15, 'eye-height2-decr': .25, 'eye-corner2-up': .3, 'eyebrows-angle-up': .3,
        'nose-greek-incr': .25, 'nose-scale-vert-incr': .15, 'nose-scale-horiz-decr': .2, 'mouth-scale-horiz-incr': .1, 'mouth-upperlip-volume-decr': .15}),
    'bev': dict(people={(WHITE, W, OLD): .85, (WHITE, W, YOUNG): .15}, weight=.6, size=.975, measures={
        'head-round': 1, 'head-fat-incr': .35, 'neck-double-incr': .6, 'cheek-volume-incr': .8, 'cheek-trans-up': .35, 'chin-height-decr': .4, 'chin-prominent-incr': .1, 'eye-scale-decr': .1, 'eye-corner2-down': .35, 'eye-bag-incr': .4,
        'nose-scale-vert-decr': .5, 'nose-point-up': .7, 'nose-curve-concave': .4, 'nose-point-width-incr': .7, 'nose-volume-incr': .15, 'mouth-scale-horiz-incr': .3, 'mouth-angles-up': .5, 'mouth-upperlip-volume-decr': .4}),
    'tyler': dict(people={(WHITE, M, YOUNG): .78, (WHITE, M, CHILD): .22}, weight=-.6, size=.98, measures={
        'head-invertedtriangular': .7, 'head-scale-horiz-decr': .35, 'forehead-scale-vert-decr': .3, 'cheek-volume-decr': .3, 'chin-width-decr': .5, 'chin-height-incr': .3, 'eye-scale-incr': .3, 'eye-trans-in': .2, 'eyebrows-trans-up': .4,
        'nose-scale-vert-incr': .4, 'nose-point-down': .1, 'nose-scale-depth-incr': .45, 'nose-width1-decr': .4, 'nose-point-width-incr': .2, 'mouth-scale-horiz-incr': .35, 'mouth-lowerlip-volume-incr': .3, 'ear-wing-incr': .9, 'ear-scale-incr': .4}),
    'gus': dict(people={(WHITE, M, OLD): 1}, weight=.75, size=1.01, measures={
        'head-round': .5, 'head-fat-incr': .6, 'head-scale-vert-decr': .15, 'neck-double-incr': 1, 'cheek-volume-incr': .75, 'cheek-trans-down': .4, 'mouth-laugh-lines-in': .5, 'chin-height-decr': .3, 'chin-prominent-incr': .4, 'eye-trans-in': .3, 'eye-scale-decr': .15, 'eye-bag-incr': 1, 'eyebrows-trans-forward': .5,
        'nose-hump-incr': .9, 'nose-curve-convex': .7, 'nose-scale-vert-incr': .5, 'nose-scale-depth-incr': .6, 'nose-point-down': .6, 'nose-volume-incr': .5, 'nose-width3-incr': .4, 'ear-scale-incr': 1, 'ear-lobe-incr': 1, 'ear-wing-incr': .3}),
    'micah': dict(people={(WHITE, M, YOUNG): .8, (ASIAN, M, YOUNG): .1, (AFRICAN, M, YOUNG): .1}, weight=.2, size=1, measures={
        'head-oval': .7, 'head-scale-depth-incr': .2, 'cheek-volume-incr': .25, 'chin-width-incr': .15, 'chin-height-decr': .1, 'eye-trans-out': .2, 'eye-corner2-down': .55, 'eye-scale-incr': .1, 'eyebrows-angle-down': .3,
        'nose-greek-incr': .4, 'nose-width1-incr': .4, 'nose-width3-incr': .25, 'nose-scale-vert-incr': .1, 'nose-point-width-incr': .35, 'mouth-scale-horiz-decr': .25, 'mouth-lowerlip-volume-incr': .4}),
    'trevor': dict(people={(WHITE, M, YOUNG): .8, (WHITE, M, OLD): .2}, weight=.3, size=.99, measures={
        'head-triangular': .3, 'head-round': .3, 'head-scale-horiz-decr': .15, 'forehead-trans-backward': .4, 'cheek-volume-incr': .6, 'cheek-trans-down': .3, 'chin-prominent-decr': .8, 'chin-prognathism-decr': .8, 'chin-height-decr': .5, 'chin-width-decr': .5, 'neck-double-incr': .4,
        'eye-trans-in': .5, 'eye-scale-decr': .15, 'eye-height2-incr': .3, 'eyebrows-trans-up': .5, 'eyebrows-angle-up': .3, 'nose-scale-depth-incr': .5, 'nose-point-width-incr': .9, 'nose-volume-incr': .5, 'nose-scale-vert-incr': .25, 'nose-width3-incr': .2, 'mouth-upperlip-volume-incr': .4, 'mouth-lowerlip-volume-decr': .3, 'mouth-trans-forward': .3, 'mouth-scale-horiz-decr': .2, 'ear-wing-incr': 1, 'ear-scale-incr': .3}),
}
