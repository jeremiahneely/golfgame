"""What each swing should look like at 21 moments, in hundredths of a second: the top is at 90 and the ball at 121.

Turns, bends and side bends of hips and chest are published averages of tour players (Sportsbox AI), and sway is GEARS'. The
order of the speeds on the way down, hips then chest then arms then club, follows Cheetham's work on the kinematic sequence. The
targets for the shaft and the lead arm are Claude's reading of a sound swing on plane. After the ball the club follows a recorded swing
instead (release.py), and the shaft and arm given here for those moments hardly count.
"""
import sys
from model import *
CLUB=sys.argv[1] if len(sys.argv)>1 else 'driver'
IRON=CLUB=='iron'
T=np.array([0,12,25,42,58,74,90,97,104,109,113,117,121,125,130,138,150,160,170,200,241.])
IN=.0254;n=len(T)
W=lambda *a:np.array(a,float)
def torso(turn,ball,target):
    """Turn (open to the target is +) with how far the spine leans toward the ball and toward the target, in degrees, as turn, bend and side bend."""
    t=np.radians(turn);u=np.stack([np.tan(np.radians(target)),np.ones(len(turn)),np.tan(np.radians(ball))]);u=u/np.linalg.norm(u,axis=0)
    x,z=u[0]*np.cos(t)-u[2]*np.sin(t),u[0]*np.sin(t)+u[2]*np.cos(t);return np.stack([turn,np.degrees(np.arctan2(z,u[1])),np.degrees(np.arcsin(x))],-1)
# The chest and the pelvis lean toward the ball together and rise together. Where one leans much more than the other the back looks broken at the belt.
chest=torso([4,0,-14,-42,-71,-88,-95,-89.5,-64.5,-39.5,-14.2,11.9,35.7,55.8,76.5,104.5,130,131,130,130,130],
            [33,33,33,33,33,33,33.5,33,33.5,34,34,34,34,32.7,30,23.5,12.5,7.25,2,-2,-3],
            [-8,-8,-8,-7.5,-7,-7,-7,-7,-6,-6,-7,-8,-7,-4,-2,-0.5,0,0,0,-0.5,-0.5])
pelvis=torso([0,-2,-8,-24,-37,-44,-46,-36,-9.5,11,24.5,37,47,57,69.5,87,99,101,101,102,102],
             [20,20,20,20,19,18,18,20,22,22,20.5,17.5,13.5,10,6.5,2,-1.5,-2.75,-4,-5,-5],
             [-1,-1,-1,-2,-3,-3,-3,-1,2,3,3,1,-1,-3,-4,-5,-5,-4.5,-4,-3,-3])
# inches toward the target, up, and toward the ball
sway=W(0,-0.3,-0.8,-1.2,-1.2,-1.0,-0.6,-0.2,0.5,1.08,1.55,2.0,2.45,2.85,3.4,4.6,5.8,6.3,6.8,7.1,7.1)
lift=W(0,0,-0.1,-0.4,-0.7,-0.9,-1.15,-1.4,-1.68,-1.7,-1.6,-1.25,-0.66,-0.52,-0.34,-0.06,0.24,0.4,0.56,0.6,0.6)
thrust=W(0,0,0,-0.1,-0.2,-0.3,-0.4,-0.47,-0.56,-0.6,-0.55,-0.33,0.2,0.5,0.9,1.5,2.3,2.65,3,3.2,3.2)
# which way the shaft and the lead arm point, and how firmly each is asked for
shaft=W([0.045,-0.77,0.636],[-0.15,-0.77,0.62],[-0.43,-0.76,0.49],[-0.94,-0.31,-0.08],[-0.55,0.56,-0.61],[0.27,0.75,-0.6],[0.9,0.32,-0.3],[0.68,0.48,-0.55],[0.12,0.62,-0.77],[-0.32,0.55,-0.77],[-0.8,0.27,-0.53],[-0.96,-0.28,-0.05],[0,-0.793,0.609],[0.9,-0.42,-0.04],[0.8,0.06,-0.6],[0.0,0.47,-0.88],[-0.8,0.55,-0.18],[-0.65,0.3,0.34],[-0.5,0.05,0.86],[-0.28,-0.08,0.95],[-0.28,-0.08,0.95])
sw=W(6,8,10,9,6,3,8,3,5,4,5,4,8,5,6,6,6,5.0,4,4,4)
arm=W([-0.14,-0.9,0.42],[-0.18,-0.9,0.4],[-0.38,-0.87,0.32],[-0.8,-0.59,0.1],[-0.95,-0.12,-0.27],[-0.78,0.3,-0.55],[-0.57,0.52,-0.63],[-0.66,0.49,-0.56],[-0.88,0.34,-0.32],[-1,0.0,0.0],[-0.9,-0.4,0.18],[-0.48,-0.84,0.26],[0.03,-0.9,0.43],[0.3,-0.88,0.36],[0.75,-0.63,0.2],[0.97,-0.04,-0.24],[0.5,0.24,-0.83],[0.275,0.33,-0.865],[0.05,0.42,-0.9],[-0.02,0.6,-0.8],[-0.02,0.6,-0.8])
aw=W(3,3,3,5,6,4,16,1,2,3,3,4,4,4,5,5,5,3.5,2,0.1,0.1)
# how fast the hands go, in centimetres a second: they stop once, at the top, and gather speed all the way to the ball
hand_t=W(50,60,74,82,88,91,94,98,102,106,110,114,118,121);hand_v=W(215,205,160,95,40,28,50,130,250,385,480,585,725,820)
# length of the lead arm, 1 when straight
ext=W(0.995,0.996,0.996,0.996,0.996,0.995,0.993,0.993,0.995,0.996,0.996,0.996,0.996,0.995,0.994,0.985,0.945,0.873,0.8,0.69,0.68)
# clubhead speed in metres a hundredth of a second, times 100
speed_t=W(0,8,20,34,48,60,72,82,90,97,104,109,113,117,121,125,130,138,150,170,200,241);speed_v=W(0,2.2,6.2,8.6,9.2,8.6,6.6,3.4,1.0,3.8,11,18.5,27.5,38,45,38.5,29,17.5,11,5.5,1,0)
LENGTH,LIE,LEAN,BALL,HANDS,ATTACK=1.14,50.5,0,.15,.10,.05   # club, hands ahead of the face at impact, face and hands at address, climb of the clubhead
if IRON:
    # Steeper and shorter: less sway and tilt behind the ball, shaft short of level at the top, hands well ahead and the head still falling.
    LENGTH,LIE,LEAN,BALL,HANDS,ATTACK=.947,62,.105,.041,.095,-.075
    chest=torso([3,0,-14,-40,-68,-84,-90,-84.5,-60,-35.7,-10.4,15.7,39,58.8,78.5,104.5,128.5,129,128,128,128],
                [38,38,38,37.5,37,36.5,36.5,36.5,37,37.5,37.5,37.5,37.5,36,33,26,13.5,8.25,3,-1,-2],
                [-6,-6,-6,-6,-6,-6,-6,-5.5,-4,-3,-3.5,-4.5,-5,-4,-2,-0.5,0,0,0,-0.5,-0.5])
    pelvis=torso([0,-2,-8,-23,-35,-42,-44,-34,-9.5,11,24.5,37,47,57,69.5,87,99,101,100,101,101],
                 [24,24,24,24,23,21.5,21.5,24,26.5,26.5,24.5,20.5,16,12,8,3,-1,-2.5,-4,-5,-5],
                 [0,0,0,-1,-2,-2,-2,0,3,4,3.5,2,0,-2,-3,-4,-4,-3.5,-3,-3,-3])
    sway=W(0,-0.2,-0.5,-0.7,-0.7,-0.5,-0.2,0.14,0.76,1.28,1.69,2.23,2.7,3.1,3.5,4.3,5.3,5.8,6.3,6.6,6.6)
    lift=W(0,0,-0.2,-0.5,-0.85,-1.1,-1.3,-1.45,-1.56,-1.47,-1.33,-0.94,-0.46,-0.32,-0.14,0.06,0.36,0.48,0.6,0.64,0.64)
    for i,v in ((0,[-.08,-.88,.47]),(1,[-.20,-.86,.46]),(2,[-.44,-.82,.37]),(6,[.80,.50,-.34]),(7,[.55,.62,-.56]),(12,[-.111,-.893,.436]),(13,[.84,-.54,-.04]),(14,[.82,.05,-.57])): shaft[i]=v
    for i,v in ((0,[-.12,-.94,.32]),(1,[-.16,-.94,.31]),(2,[-.40,-.88,.26]),(6,[-.64,.47,-.60]),(7,[-.73,.45,-.52]),(8,[-.90,.30,-.28]),(10,[-.89,-.45,.08]),(11,[-.47,-.87,.16]),(12,[.05,-.94,.34]),(13,[.28,-.91,.30])): arm[i]=v
    speed_v=speed_v*.82
shaft,arm=N(shaft),N(arm);sway,lift,thrust=sway*IN,lift*IN,thrust*IN
def sp(c,t): return CubicSpline(T,c,axis=0,bc_type='clamped')(t)
