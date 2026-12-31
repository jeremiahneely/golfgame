"""Solves the arms, wrists and club of the full swing, and prints the rows of src/actors/swing-keys.ts.

    pip install numpy scipy
    python tools/solve-swing.py [start.npy] [rounds] > rows.txt      # about 15 seconds; the solution is kept in swing.npy

Hips and chest are given (`pelvis`, `chest`, `sway`, `lift`, `thrust`), from published averages of tour players. Between them
the solver looks for the smoothest arms and club that keep every joint in a person's range, the lead arm straight to the ball,
the shaft near `shaft` at each moment and the clubhead gathering speed. The skeleton and the grip are read from the game, so
run it again after moving a joint. The report of joint angles goes to stderr.
"""
import json, re, sys
from pathlib import Path

import numpy as np
from scipy.interpolate import CubicSpline
from scipy.optimize import least_squares

R = str(Path(__file__).resolve().parent.parent) + '/'
B={b[0]:np.array(b[2:5]) for b in json.load(open(R+'public/assets/golfer.json'))['bones']}
# knuckles.ts moves finger k-1 joints back toward the wrist
for s in 'LR':
    for f,b in zip((2,3,4,5),(.018,.017,.017,.015)):
        n=f'finger{f}-1.{s}';p=B[n];d=B['wrist.'+s]-p;B[n]=p+d/np.linalg.norm(d)*b
N=lambda v:v/np.maximum(1e-12,np.linalg.norm(v,axis=-1,keepdims=True))
def qm(a,b):
    ax,ay,az,aw=np.moveaxis(a,-1,0);bx,by,bz,bw=np.moveaxis(b,-1,0)
    return np.stack([aw*bx+ax*bw+ay*bz-az*by,aw*by-ax*bz+ay*bw+az*bx,aw*bz+ax*by-ay*bx+az*bw,aw*bw-ax*bx-ay*by-az*bz],-1)
def qr(q,v):
    u=q[...,:3];w=q[...,3:];t=2*np.cross(u,v);return v+w*t+np.cross(u,t)
qi=lambda q:q*np.array([-1,-1,-1,1])
def ax(a,ang):
    ang=np.asarray(ang)[...,None];return np.concatenate([np.sin(ang/2)*np.array(a,float),np.cos(ang/2)],-1)
def powq(q,k):  # slerp from identity
    q=np.where(q[...,3:]<0,-q,q);s=np.linalg.norm(q[...,:3],axis=-1,keepdims=True);h=np.arctan2(s,q[...,3:])*k
    return np.concatenate([q[...,:3]/np.maximum(s,1e-12)*np.sin(h),np.cos(h)],-1)
def between(p,c,k):
    r=qm(qi(p),c);r=np.where(r[...,3:]<0,-r,r);t=N(r*np.array([0,1,0,1]));l=qm(r,qi(t));return qm(qm(p,powq(l,k)),powq(t,k))
def fromto(a,b):
    a,b=np.broadcast_arrays(a,b);return N(np.concatenate([np.cross(a,b),1+(a*b).sum(-1,keepdims=True)],-1))
def ybs(turn,bend,side):  # R=Ry(turn) Rx(bend) Rz(-side), degrees; side + leans to the lead side
    d=np.pi/180;return qm(qm(ax((0,1,0),turn*d),ax((1,0,0),bend*d)),ax((0,0,1),-side*d))
src=open(R+'src/actors/grip.ts').read();src=src[src.index('CLUB_GRIP'):src.index('PUTT_GRIP')]
gw=[np.array(eval(m)) for m in re.findall(r'wrist: (\[.*?\])',src)];gt=[N(np.array(eval(m))) for m in re.findall(r'turn: (\[.*?\])',src)]
UP=ax((1,0,0),np.pi/2)
def clubturn(shaft,face=np.array([1.,0,0])):
    d=N(shaft);x=N(face-d*(face*d).sum(-1,keepdims=True));q=fromto(np.array([0,-1.,0]),d);x0=qr(q,np.array([1.,0,0]))
    a=np.arctan2((np.cross(x0,x)*d).sum(-1),(x0*x).sum(-1))[...,None];return qm(np.concatenate([np.sin(a/2)*d,np.cos(a/2)],-1),q)
SP=['root','spine05','spine03','spine01']
ARM=np.linalg.norm(B['upperarm01.L']-B['lowerarm01.L']);FORE=np.linalg.norm(B['lowerarm01.L']-B['wrist.L']);LEN=ARM+FORE
THIGH=np.linalg.norm(B['upperleg01.L']-B['lowerleg01.L']);SHANK=np.linalg.norm(B['lowerleg01.L']-B['foot.L'])
hand=[]
for s in 'LR':
    w=B['wrist.'+s];al=N(B['finger3-1.'+s]-w);ac=B['finger2-1.'+s]-B['finger5-1.'+s];pa=N(np.cross(al,ac))*(-1 if s=='R' else 1);hand.append((al,pa,N(np.cross(al,pa))))
def trunkpt(hip,pel,chest,p):
    at=hip
    for k in range(3): at=at+qr(between(pel,chest,k/3),B[SP[k+1]]-B[SP[k]])
    return at+qr(chest,p-B['spine01'])
def shoulder(hip,pel,chest,collar,i):
    s='LR'[i];c=B['clavicle.'+s];v=B['upperarm01.'+s]-c
    return trunkpt(hip,pel,chest,c)+qr(chest,N(collar)*np.linalg.norm(v))
def elbow(sh,wr,pole):
    l=wr-sh;d=np.linalg.norm(l,axis=-1,keepdims=True);u=l/d;d=np.minimum(d,LEN*.9995);o=N(pole-u*(pole*u).sum(-1,keepdims=True))
    x=(ARM**2-FORE**2+d*d)/(2*d);y=np.sqrt(np.maximum(0,ARM**2-x*x));return sh+u*x+o*y
def wrists(turn,fore,i):  # flex(+ toward the back of the hand..), deviation, degrees
    al,pa,fo=(qr(turn,v) for v in hand[i]);f=N(fore);D=180/np.pi
    return np.arcsin(np.clip((f*pa).sum(-1),-1,1))*D,np.arctan2((f*fo).sum(-1),(f*al).sum(-1))*D
def grip(i,club): return qr(qm(club,UP),gw[i]),qm(qm(club,UP),gt[i])
T=np.array([0,12,25,42,58,74,90,97,104,109,113,117,121,125,130,138,150,170,200,241.])
IN=.0254
# turn, bend, side (deg)
chest=np.array([[4,34,-9],[0,34,-6],[-14,33,4],[-42,25,20],[-72,13,31],[-90,5,36],[-98,1,38],[-92,7,36],[-66,21,29],[-44,31,17],[-24,37,2],[-2,36,-15],[21,28,-30],[43,16,-37],[67,1,-37],[93,-10,-29],[114,-11,-16],[124,-7,-6],[126,-3,-1],[126,-1,0]],float)
pelvis=np.array([[0,20,-1],[-2,20,0],[-8,20,2],[-22,18,6],[-33,15,9],[-40,13,10],[-42,13,10],[-30,17,8],[-10,21,4],[6,22,0],[19,18,-3],[31,13,-6],[40,8,-9],[49,3,-10],[58,-1,-9],[71,-4,-6],[85,-5,-3],[95,-4,0],[98,-2,0],[98,-2,0]],float)
sway=np.array([0,-.3,-.8,-1.2,-1.2,-.9,-.3,.6,2.0,2.9,3.5,4.0,4.4,4.7,5.0,5.5,6.2,6.9,7.1,7.1])*IN
lift=np.array([0,0,0,0,-.1,-.3,-.6,-1.3,-1.7,-1.4,-.9,-.2,.4,.6,.7,.8,1.1,1.3,1.4,1.4])*IN
thrust=np.array([0,0,0,0,0,0,0,0,0,.2,.4,.6,.9,1.1,1.4,1.8,2.4,3,3.2,3.2])*IN
def sp(c,t): return CubicSpline(T,c,axis=0,bc_type='clamped')(t)
n=len(T)
W=lambda *a:np.array(a,float)
# world targets at keys: shaft direction, lead-arm direction and length
shaft=N(np.array([[.055,-.77,.64],[-.25,-.76,.58],[-.72,-.58,.38],[-1,.03,-.04],[-.42,.84,-.34],[.30,.83,-.47],[.93,.20,-.30],[.72,.52,-.46],[.02,.83,-.55],[-.32,.80,-.51],[-.76,.52,-.40],[-.97,-.20,.02],[.02,-.79,.61],[.95,-.26,.09],[.74,.60,-.34],[.33,.76,-.56],[-.62,.52,-.58],[-.80,-.12,.58],[-.42,-.34,.84],[-.42,-.34,.84]],float))
sw=W(6,4,4,6,6,3,8,3,6,4,6,4,8,4,5,5,2,2,4,4)
arm=N(np.array([[-.14,-.90,.42],[-.22,-.90,.36],[-.44,-.80,.38],[-.72,-.57,.38],[-.90,.02,.40],[-.87,.42,.05],[-.71,.62,-.30],[-.78,.55,-.02],[-.88,.02,.42],[-.78,-.40,.46],[-.58,-.68,.44],[-.27,-.87,.41],[.03,-.90,.43],[.27,-.88,.40],[.60,-.70,.36],[.84,-.05,.10],[.62,.55,-.45],[.35,.75,-.5],[.2,.75,-.6],[.2,.75,-.6]],float))
aw=W(3,2,2,3,5,2,20,3,5,3,3,3,4,3,3,2,.3,.1,.1,.1)
ext=W(.996,.997,.997,.997,.997,.995,.99,.99,.996,.997,.997,.997,.997,.997,.995,.95,.82,.74,.72,.72)
# finish: where both hands end up, in chest frame from the neck (lead side +x, up, front)
q0=clubturn(shaft)
# start with the toe following the turn of the lead arm
def unit(x): return N(x)
rest=[N(B['upperarm01.'+s]-B['clavicle.'+s]) for s in 'LR']
P=18
def unpack(x): return x.reshape(x.shape[:-1]+(n,P))
def rotv(v):
    a=np.linalg.norm(v,axis=-1,keepdims=True);return np.concatenate([v/np.maximum(a,1e-9)*np.sin(a/2),np.cos(a/2)],-1)
def init():
    x=np.zeros((n,P));x[:,0:3]=arm;x[:,3]=ext
    x[:,4:7]=0
    x[:,7:10]=rest[0];x[:,10:13]=rest[1];x[:,13:15]=0;x[:,15:17]=0
    return x
# elbow poles are written as an angle from "straight down and a bit back" about the shoulder-wrist line
ti=np.unique(np.r_[np.arange(0,90,5),np.arange(90,106,2),np.arange(106,132,1),np.arange(132,140,2),np.arange(140,241,8),241,T]).astype(float)
Mt=CubicSpline(T,np.eye(n),axis=0,bc_type='clamped');M=Mt(ti);M1=Mt(ti,1);KI=np.searchsorted(ti,T)
def setup(t):
    c=ybs(*sp(chest,t).T);p=ybs(*sp(pelvis,t).T);hip=np.stack([sp(sway,t),.998-.02+sp(lift,t),sp(thrust,t)-.08],-1);return hip,p,c
hip,pel,che=setup(ti)
FACE=W(0,-1.14+.018*.77-.045*.64,.018*.64+.045*.77)
FACE=np.array([0,-1.14+.018*np.cos(np.radians(39.5))-.045*np.sin(np.radians(39.5)),.018*np.sin(np.radians(39.5))+.045*np.cos(np.radians(39.5))])
def align(q):
    q=q.copy()
    for i in range(1,n): 
        s=np.where((q[...,i,:]*q[...,i-1,:]).sum(-1,keepdims=True)<0,-1,1);q[...,i,:]*=s
    return q
def start():
    # the turn of the club about its shaft that keeps the lead wrist flat, followed from the ball outward
    h,p,c=setup(T);sl=shoulder(h,p,c,rest[0],0);a=arm;q=q0.copy();ref=[14,12,8,4,2,2,2,0,-2,-3,-4,-5,0,0,0,0,5,10,10,10]
    pl=qr(c,N(W(.45,-.8,-.4)));A=np.radians(np.arange(0,360,3))
    def pick(i,prev,fixed):
        ds=shaft[i];cand=qm(ax((1,0,0),0*A)*0+np.concatenate([np.sin(A/2)[:,None]*ds,np.cos(A/2)[:,None]],-1),np.repeat(q0[i][None],len(A),0))
        wl=sl[i]+a[i]*ext[i]*LEN;el=elbow(sl[i][None],wl[None],pl[i][None]);_,h0=grip(0,cand);fl,dv=wrists(h0,np.repeat((wl-el),len(A),0),0)
        dq=np.degrees(2*np.arccos(np.clip(np.abs((cand*prev).sum(-1)),0,1)));near=np.degrees(np.arccos(np.clip((qr(prev,W(0,-1,0))*ds).sum(),-1,1)))
        cost=(fl-ref[i])**2+.5*lim(dv,-32,38)**2+.15*np.maximum(0,dq-near)**2;return cand[np.argmin(cost)]
    for i in range(11,-1,-1): q[i]=pick(i,q[i+1],0)
    q[0]=q0[0]
    for i in range(13,n): q[i]=pick(i,q[i-1],0)
    return align(q)
Q0=None
def evaluate(x):  # x (...,n,P)
    q=align(qm(rotv(x[...,4:7]),Q0))
    S=lambda c:np.einsum('ij,...jk->...ik',M,c)
    o={};o['club']=club=N(S(q));a=S(x[...,0:3]);o['arm']=a;L=S(x[...,3:4])
    cl,cr=N(S(x[...,7:10])),N(S(x[...,10:13]));o['cl'],o['cr']=cl,cr
    sl=o['sl']=shoulder(hip,pel,che,cl,0);sr=o['sr']=shoulder(hip,pel,che,cr,1)
    wl=o['wl']=sl+N(a)*L*LEN; g0,h0=grip(0,club);butt=o['butt']=wl-g0;g1,h1=grip(1,club);wr=o['wr']=butt+g1
    # elbow poles
    pol=S(x[...,13:17]);
    pl=qr(che,N(np.stack([.45+pol[...,0],-.8+0*pol[...,0],-.4+pol[...,1]],-1)));pr=qr(che,N(np.stack([-.45+pol[...,2],-.8+0*pol[...,2],-.4+pol[...,3]],-1)))
    el=o['el']=elbow(sl,wl,pl);er=o['er']=elbow(sr,wr,pr);o['pl'],o['pr']=pl,pr
    o['wa']=wrists(h0,wl-el,0),wrists(h1,wr-er,1);o['h']=h0,h1
    o['head']=butt+qr(club,FACE);o['shaft']=qr(club,W(0,-1,0));o['face']=qr(club,W(1,0,0))
    return o
def twist(h,el,sh,wr,i):
    # forearm rotation: angle of the palm about the forearm against the hinge of the elbow
    f=N(wr-el);u=N(el-sh);hinge=N(np.cross(u,f)); pa=qr(h,hand[i][1]); 
    pa=N(pa-f*(pa*f).sum(-1,keepdims=True)); ang=np.degrees(np.arctan2((np.cross(hinge,pa)*f).sum(-1),(hinge*pa).sum(-1)));bent=np.linalg.norm(np.cross(u,f),axis=-1)
    return ang,bent
lim=lambda v,a,b:np.maximum(0,v-b)+np.minimum(0,v-a)
speed_t=W(0,58,90,97,104,109,113,117,121,125,130,138,150,170);speed_v=W(0,8,1.0,6,13.5,20,28,37.5,44,41,33,23,13,6)
Q0=start()
def res(x,full=False):
    x=unpack(x);o=evaluate(x);r=[]
    K=lambda v:v[...,KI,:]
    r.append((K(o['shaft'])-shaft)*(sw*4)[:,None]);r.append((N(x[...,0:3])-arm)*(aw*3)[:,None])
    r.append((np.linalg.norm(x[...,0:3],axis=-1,keepdims=True)-1)*30); r.append((x[...,3:4]-ext[:,None])*np.where(T<132,260,8)[:,None])
    r.append((K(o['face'])[...,12:13,:]-W(1,0,0))*30)       # square at impact
    r.append((K(o['face'])[...,0:1,:]-W(1,0,0))*30)
    for k,v in ((10,(.2,-.4,.9)),(11,(.12,-.3,.95)),(13,(.5,.15,-.8)),(14,(-.1,.15,-.98))): r.append((o['face'][...,KI[k]:KI[k]+1,:]-N(W(*v)))*9)
    (fl,dl),(fr,dr)=o['wa']
    im=np.where(ti<131,1.,.45)
    # lead wrist: flat from halfway back to the ball; hinge limited. trail: bent back, never sideways far
    r.append((fl-np.interp(ti,[0,30,58,90,109,121,130,160],[14,10,4,2,-3,-6,0,10]))[...,None]*.045*im[:,None])
    r.append(lim(dl,-32,38)[...,None]*.25*im[:,None]);r.append(lim(fl,-35,45)[...,None]*.2)
    r.append(lim(fr,-12,68)[...,None]*.2);r.append(lim(dr,-28,34)[...,None]*.22)
    d=np.linalg.norm(o['wr']-o['sr'],axis=-1)/LEN; r.append(lim(d,0,.992)[...,None]*160);
    r.append((lim(np.interp(ti,[0,20,58,90,104,113,121,126,133,150],[.975,.97,.86,.70,.72,.82,.94,.975,.99,.93])-d,-.05,.05))[...,None]*14)
    # collarbones: close to rest, can wrap forward or up
    for k,c in ((0,'cl'),(1,'cr')):
        v=o[c]; dd=v-rest[k];r.append(dd*5.0);r.append(lim(np.linalg.norm(dd,axis=-1),0,.42)[...,None]*30)
    r.append(x[...,13:17]*1.2)
    # trail elbow points down at the top and stays in front of the ribs on the way down
    ec=qr(qi(che),o['er']-o['sr']);w=np.where((ti>50)&(ti<122),1.,0)
    r.append((lim(ec[...,2],.02,9))[...,None]*30*w[:,None]);r.append(lim(o['er'][...,1]-o['wr'][...,1],-9,-.10)[...,None]*25*np.where((ti>70)&(ti<98),1,0)[:,None])
    # forearms rotate only so far
    for i,(h,e,s_,w_) in enumerate(((o['h'][0],'el','sl','wl'),(o['h'][1],'er','sr','wr'))):
        a,b=twist(h,o[e],o[s_],o[w_],i);o['tw%d'%i]=a
    # speed
    hd=np.einsum('ij,...jk->...ik',DM,o['head']);v=np.linalg.norm(hd,axis=-1)*100;o['v']=v
    vt=np.interp(ti,speed_t,speed_v);r.append(((v-vt)*np.where(ti<126,.6,.25)*np.where((ti>88)&(ti<172),1,.25)*np.where((ti>=106)&(ti<132),.75,1))[...,None])
    r.append((o['head'][...,KI[0],1:2]-.018)[...,None,:]*120)
    # impact: hands a little ahead, ball height
    r.append((o['head'][...,KI[12],1:2]-o['head'][...,KI[0],1:2]-.02)[...,None,:]*150);r.append((o['head'][...,KI[12],2:3]-o['head'][...,KI[0],2:3])[...,None,:]*60)
    r.append((o['butt'][...,KI[12],0:1]-o['head'][...,KI[12],0:1]-.0)[...,None,:]*40)
    r.append((o['butt'][...,KI[0],0:1]-.07)[...,None,:]*60);r.append((o['head'][...,KI[0],0:1]-.13)[...,None,:]*60);r.append((o['head'][...,KI[12],0:1]-.15)[...,None,:]*60)
    r.append((lim(o['head'][...,1],.0+o['head'][...,KI[0],1][...,None],99))[...,None]*20)
    # finish: hands up by the lead ear, club across the back of the neck
    nk=trunkpt(hip,pel,che,B['neck01']);hc=qr(qi(che),(o['wl']+o['wr'])/2-nk);fin=ti>195;r.append((hc-W(.19,.07,.05))*45*fin[:,None])
    # hands clear of the head
    hd0=trunkpt(hip,pel,che,B['head']+W(0,.09,.03));r.append(lim(np.linalg.norm((o['wl']+o['wr'])/2-hd0,axis=-1),.22,9)[...,None]*60)
    # club clear of the head and shoulders
    for f in (.35,.55,.75):
        pt=o['butt']+o['shaft']*f;r.append(lim(np.linalg.norm(pt-hd0,axis=-1),.17,9)[...,None]*80);r.append(lim(np.linalg.norm(pt-o['sl'],axis=-1),.13,9)[...,None]*60)
    # smooth joints: second differences in time of elbows, wrists, collarbones
    for k,wt in (('el',.45),('er',.45),('wl',.3),('wr',.3)):
        r.append(np.einsum('ij,...jk->...ik',D2,o[k])*wt)
    r.append(np.einsum('ij,...jk->...ik',D2,qr(o['club'],W(0,-.35,0)))*.3);r.append(np.einsum('ij,...jk->...ik',D2,qr(o['club'],W(.35,0,0)))*.12)
    for k in ('cl','cr'): r.append(np.einsum('ij,...jk->...ik',D2,o[k])*.25)
    out=np.concatenate([v.reshape(v.shape[:x.ndim-2]+(-1,)) for v in r],-1)
    return (out,o) if full else out
# derivative matrices on the uneven grid
m=len(ti);DM=np.zeros((m,m));D2=np.zeros((m,m))
for i in range(m):
    a,b=max(0,i-1),min(m-1,i+1);DM[i,a]-=1/(ti[b]-ti[a]);DM[i,b]+=1/(ti[b]-ti[a])
    if 0<i<m-1:
        h0,h1=ti[i]-ti[i-1],ti[i+1]-ti[i];s=2e4/100;D2[i,i-1]=2/(h0*(h0+h1))*s;D2[i,i]=-2/(h0*h1)*s;D2[i,i+1]=2/(h1*(h0+h1))*s
def jac(x,h=1e-5):
    f=res(x);J=np.zeros((f.size,x.size));B_=60
    for k in range(0,x.size,B_):
        ii=np.arange(k,min(k+B_,x.size));X=np.repeat(x[None],len(ii),0);X[np.arange(len(ii)),ii]+=h;J[:,ii]=((res(X)-f)/h).T
    return J
def report(x):
    _,o=res(x,True);(fl,dl),(fr,dr)=o['wa'];bend=lambda a,b,c:180-np.degrees(np.arccos((N(a-b)*N(c-b)).sum(-1)))
    eL,eR=bend(o['sl'],o['el'],o['wl']),bend(o['sr'],o['er'],o['wr'])
    print(' t | wristL flex dev | wristR | twistL R | elbows L R | shaft | hands | clav L R moved | speed', file=sys.stderr)
    for i in KI: print(int(ti[i]),'|',*np.round([fl[i],dl[i]]),'|',*np.round([fr[i],dr[i]]),'|',*np.round([o['tw0'][i],o['tw1'][i]]),'|',*np.round([eL[i],eR[i]]),'|',o['shaft'][i].round(2),'|',o['butt'][i].round(2),'|',np.linalg.norm(o['cl'][i]-rest[0]).round(2),np.linalg.norm(o['cr'][i]-rest[1]).round(2),'|',o['v'][i].round(1), file=sys.stderr)
if __name__=='__main__':
    x=np.load(sys.argv[1]).ravel() if len(sys.argv)>1 else init().ravel()
    x[P-1::P]=0
    s=least_squares(res,x,jac=jac,x_scale='jac',max_nfev=int(sys.argv[2]) if len(sys.argv)>2 else 40,method='trf',loss='linear');print(s.cost, s.nfev, file=sys.stderr);np.save('swing.npy',s.x);report(s.x)
    x=unpack(s.x);q=align(qm(rotv(x[:,4:7]),Q0))
    a=N(x[:,0:3])*x[:,3:4];cl,cr=N(x[:,7:10]),N(x[:,10:13])
    def f(v,d):
        out=[]
        for y in np.atleast_1d(v):
            s=('%.'+str(d)+'f')%y
            if '.' in s: s=s.rstrip('0').rstrip('.')
            out.append('0' if s in('-0','') else s)
        return ', '.join(out)
    rows=[]
    for i in range(n):
        rows.append('  [%d,  %s,  %s,  %s,  %s,  %s,  %s,  %s,  %s],'%(T[i],f(pelvis[i],0),f([sway[i]/IN,lift[i]/IN,thrust[i]/IN],1),f(chest[i],0),f(a[i],3),f(q[i],4),f(cl[i],3),f(cr[i],3),f(x[i,13:17],2)))
    print('\n'.join(rows))
