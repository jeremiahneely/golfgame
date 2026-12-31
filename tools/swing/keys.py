"""What each swing should look like at 20 moments, in hundredths of a second: the top is at 90 and the ball at 121.

Turns, bends and side bends of hips and chest are published averages of tour players (Sportsbox AI), and sway is GEARS'. The
order of the speeds on the way down, hips then chest then arms then club, follows Cheetham's work on the kinematic sequence. The
targets for the shaft and the lead arm are Claude's reading of a sound swing on plane. No one player is copied.
"""
import sys
from model import *
CLUB=sys.argv[1] if len(sys.argv)>1 else 'driver'
IRON=CLUB=='iron'
T=np.array([0,12,25,42,58,74,90,97,104,109,113,117,121,125,130,138,150,170,200,241.])
IN=.0254;n=len(T)
W=lambda *a:np.array(a,float)
def torso(turn,ball,target):
    """Turn (open to the target is +) with how far the spine leans toward the ball and toward the target, in degrees, as turn, bend and side bend."""
    t=np.radians(turn);u=np.stack([np.tan(np.radians(target)),np.ones(len(turn)),np.tan(np.radians(ball))]);u=u/np.linalg.norm(u,axis=0)
    x,z=u[0]*np.cos(t)-u[2]*np.sin(t),u[0]*np.sin(t)+u[2]*np.cos(t);return np.stack([turn,np.degrees(np.arctan2(z,u[1])),np.degrees(np.arcsin(x))],-1)
# The chest and the pelvis lean toward the ball together and rise together. Where one leans much more than the other the back looks broken at the belt.
chest=torso([4,0,-14,-42,-71,-88,-95,-89.5,-67,-40,-17.5,4.6,24.5,43,64,93.5,121.5,129,130,130],
            [33,33,33,33,33,33,33.5,33,33.5,34,34,34,34,32.7,30,23.5,12.5,2,-2,-3],
            [-8,-8,-8,-7.5,-7,-7,-7,-7,-6,-6,-7,-8,-9,-8,-6,-4,-2,-1,-1,-1])
pelvis=torso([0,-2,-8,-24,-37,-44,-46,-36,-12,7,20,31,40,49.5,62,81,95,101,102,102],
             [20,20,20,20,19,18,18,20,22,22,20.5,17.5,13.5,10,6.5,2,-1.5,-4,-5,-5],
             [-1,-1,-1,-2,-3,-3,-3,-1,2,3,3,1,-1,-3,-4,-5,-5,-4,-3,-3])
# inches toward the target, up, and toward the ball
sway=W(0,-.3,-.8,-1.2,-1.2,-1.0,-.6,-.2,.5,1.08,1.55,2.0,2.45,2.85,3.4,4.6,5.8,6.8,7.1,7.1)
lift=W(0,0,0,-.1,-.3,-.5,-.8,-1.2,-1.65,-1.7,-1.6,-1.25,-.66,-.52,-.34,-.06,.24,.56,.6,.6)
thrust=W(0,0,0,-.1,-.2,-.3,-.4,-.47,-.56,-.6,-.55,-.33,.2,.5,.9,1.5,2.3,3,3.2,3.2)
# which way the shaft and the lead arm point, and how firmly each is asked for
shaft=W([.045,-.77,.636],[-.15,-.77,.62],[-.43,-.76,.49],[-.94,-.31,-.08],[-.55,.56,-.61],[.27,.75,-.60],[.90,.32,-.30],[.68,.48,-.55],[.12,.62,-.77],[-.32,.55,-.77],[-.80,.27,-.53],[-.96,-.28,-.05],[0,-.793,.609],[.90,-.42,-.04],[.80,.06,-.60],[.0,.47,-.88],[-.80,.55,-.18],[-.50,.05,.86],[-.38,-.36,.85],[-.38,-.36,.85])
sw=W(6,8,10,9,6,3,8,3,5,4,5,4,8,5,6,6,6,4,4,4)
arm=W([-.14,-.90,.42],[-.18,-.90,.40],[-.38,-.87,.32],[-.80,-.59,.10],[-.95,-.12,-.27],[-.78,.30,-.55],[-.57,.52,-.63],[-.66,.49,-.56],[-.88,.34,-.32],[-1,.0,.0],[-.90,-.40,.18],[-.48,-.84,.26],[.03,-.90,.43],[.30,-.88,.36],[.75,-.63,.20],[.97,-.04,-.24],[.50,.24,-.83],[.05,.42,-.90],[-.02,.60,-.80],[-.02,.60,-.80])
aw=W(3,3,3,5,6,4,16,1,2,3,3,4,4,4,5,5,5,2,.1,.1)
# how fast the hands go, in centimetres a second: they stop once, at the top, and gather speed all the way to the ball
hand_t=W(50,60,74,82,88,91,94,98,102,106,110,114,118,121);hand_v=W(215,205,160,95,40,28,50,130,250,385,480,585,725,820)
# length of the lead arm, 1 when straight
ext=W(.995,.996,.996,.996,.996,.995,.993,.993,.995,.996,.996,.996,.996,.995,.994,.988,.955,.80,.69,.68)
# clubhead speed in metres a hundredth of a second, times 100
speed_t=W(0,8,20,34,48,60,72,82,90,97,104,109,113,117,121,125,130,138,150,170,200,241);speed_v=W(0,2.2,6.2,8.6,9.2,8.6,6.6,3.4,1.0,3.8,11,18.5,27.5,38,45,38.5,29,17.5,11,5.5,1,0)
LENGTH,LIE,LEAN,BALL,HANDS,ATTACK=1.14,50.5,0,.15,.10,.05   # club, hands ahead of the face at impact, face and hands at address, climb of the clubhead
if IRON:
    # Steeper and shorter: less sway and tilt behind the ball, shaft short of level at the top, hands well ahead and the head still falling.
    LENGTH,LIE,LEAN,BALL,HANDS,ATTACK=.947,62,.105,.041,.095,-.075
    chest=torso([3,0,-14,-40,-68,-84,-90,-84.5,-63,-36.5,-14.5,7.3,26.5,44.5,65,93.5,119.5,127.5,128,128],
                [38,38,38,37.5,37,36.5,36.5,36.5,37,37.5,37.5,37.5,37.5,36,33,26,13.5,3,-1,-2],
                [-6,-6,-6,-6,-6,-6,-6,-5.5,-4,-3,-3.5,-4.5,-6,-5.5,-4.5,-3,-1.5,-1,-1,-1])
    pelvis=torso([0,-2,-8,-23,-35,-42,-44,-34,-11,7.5,20,30.5,39.5,49,61,80,94,100,101,101],
                 [24,24,24,24,23,21.5,21.5,24,26.5,26.5,24.5,20.5,16,12,8,3,-1,-4,-5,-5],
                 [0,0,0,-1,-2,-2,-2,0,3,4,3.5,2,0,-2,-3,-4,-4,-3,-3,-3])
    sway=W(0,-.2,-.5,-.7,-.7,-.5,-.2,.14,.76,1.28,1.69,2.23,2.7,3.1,3.5,4.3,5.3,6.3,6.6,6.6)
    lift=W(0,0,0,-.1,-.3,-.5,-.7,-1.05,-1.43,-1.47,-1.33,-.94,-.46,-.32,-.14,.06,.36,.6,.64,.64)
    for i,v in ((0,[-.08,-.88,.47]),(1,[-.20,-.86,.46]),(2,[-.44,-.82,.37]),(6,[.80,.50,-.34]),(7,[.55,.62,-.56]),(12,[-.111,-.893,.436]),(13,[.84,-.54,-.04]),(14,[.82,.05,-.57])): shaft[i]=v
    for i,v in ((0,[-.12,-.94,.32]),(1,[-.16,-.94,.31]),(2,[-.40,-.88,.26]),(6,[-.64,.47,-.60]),(7,[-.73,.45,-.52]),(8,[-.90,.30,-.28]),(10,[-.89,-.45,.08]),(11,[-.47,-.87,.16]),(12,[.05,-.94,.34]),(13,[.28,-.91,.30])): arm[i]=v
    speed_v=speed_v*.82
shaft,arm=N(shaft),N(arm);sway,lift,thrust=sway*IN,lift*IN,thrust*IN
def sp(c,t): return CubicSpline(T,c,axis=0,bc_type='clamped')(t)
