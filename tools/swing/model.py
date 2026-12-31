import json,os,re,numpy as np
from scipy.interpolate import CubicSpline
R=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..','')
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
# The shirt, measured on the standing golfer: height, half its width, how far it comes forward and how far back.
SHIRT=np.array([[1.06,.170,.149,.101],[1.14,.170,.161,.089],[1.22,.185,.158,.086],[1.30,.205,.158,.089],[1.38,.186,.160,.092],[1.46,.160,.140,.093],[1.54,.090,.106,.078]])
def outside(hip,pel,chest,p):
    '''How far points p (...,k,3) are from the surface of the shirt; negative is inside.'''
    far=[]
    # the ribs turn with the chest; the waist is part of the way back to the hips
    for bone,k,lo,hi in (('spine01',1.,1.24,1.54),('spine03',2/3,1.06,1.26)):
        at=trunkpt(hip,pel,chest,B['spine01'])
        if bone=='spine03': at=at-qr(between(pel,chest,2/3),B['spine01']-B['spine03'])
        q=between(pel,chest,k) if k<1 else chest
        v=qr(qi(q)[...,None,:],p-at[...,None,:])+B[bone];y=np.clip(v[...,1],lo,hi)
        a,f,b=(np.interp(y,SHIRT[:,0],SHIRT[:,i]) for i in (1,2,3));r=np.hypot(v[...,0],v[...,2])+1e-6
        rho=((np.abs(v[...,0])/a)**2.4+(np.abs(v[...,2])/np.where(v[...,2]>0,f,b))**2.4+1e-9)**(1/2.4)
        far.append(np.hypot(r*(1-1/rho)*(rho>1),v[...,1]-y)+np.minimum(0,r*(1-1/np.maximum(rho,.2))))
    return np.minimum(*far)
