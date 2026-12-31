"""Finds the arms, wrists and club that join a swing's moments in keys.py, and writes them into src/actors/swing-keys.ts.

    python3 tools/swing/solve.py driver     # or iron; needs numpy and scipy, and takes about 20 seconds

It asks for the smoothest motion that keeps every joint within a person's range, the lead arm straight to the ball, the shaft on
plane and the clubhead gathering speed until it meets the ball. Run it again after moving a joint of the golfer or solving a grip.
"""
import os
from keys import *
from scipy.optimize import least_squares
from release import PATH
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
ti=np.unique(np.r_[np.arange(0,90,5),np.arange(90,106,2),np.arange(106,132,1),np.arange(132,140,2),np.arange(140,172,3),np.arange(172,241,8),241,T]).astype(float)
Mt=CubicSpline(T,np.eye(n),axis=0,bc_type='clamped');M=Mt(ti);M1=Mt(ti,1);KI=np.searchsorted(ti,T)
def setup(t):
    c=ybs(*sp(chest,t).T);p=ybs(*sp(pelvis,t).T);hip=np.stack([sp(sway,t),.988+sp(lift,t),sp(thrust,t)-.08],-1);return hip,p,c
hip,pel,che=setup(ti)
_a=np.radians(90-LIE);FACE=np.array([0,-LENGTH+.018*np.cos(_a)-.045*np.sin(_a),.018*np.sin(_a)+.045*np.cos(_a)])
# After the ball the clubhead follows a real one: its speed, a little faster for the speed this club has at the ball, and its direction. That
# golfer is already swinging 19 degrees to the left and still down at the ball; this one goes straight through it and joins them within .08 s.
# What that adds to the way is given back slowly before the finish, where the two stand alike. BACK is how much further toward the target that golfer's body has moved, in metres.
BACK=.09;_r=np.array(PATH['iron' if IRON else 'driver']);_s=lambda v:np.clip(v,0,1)**2*(3-2*np.clip(v,0,1))
_f=np.linspace(0,.56,1121);_c=[CubicSpline(_r[:,0],_r[:,1+j]) for j in range(9)];_w=np.stack([_c[j](_f,1) for j in range(3)],-1);_k=np.radians(19)*(1-_s(_f/.08))
_w=np.stack([_w[:,0]*np.cos(_k)-_w[:,2]*np.sin(_k),_w[:,1]+4.5*(1-_s(_f/.05)),_w[:,2]*np.cos(_k)+_w[:,0]*np.sin(_k)],-1);_p=np.vstack([0*_w[:1],np.cumsum((_w[1:]+_w[:-1])/2*.0005,0)])
_p=_p-(_p-np.stack([_c[j](_f)-_c[j](0) for j in range(3)],-1)+W(BACK,0,0)*_s(_f/.1)[:,None])*_s((_f-.06)/.34)[:,None]*1
_p[:,0]+=BACK*_s((_f-.15)/.3)*_s(_f/.1);_t=np.clip((ti-121)/100*(1.09 if IRON else 1.07),0,.56)
FREE,ALONG,TOE=np.stack([np.interp(_t,_f,_p[:,j]) for j in range(3)],-1),N(np.stack([c(_t) for c in _c[3:6]],-1)),N(np.stack([c(_t) for c in _c[6:]],-1))
PACE=np.linalg.norm(np.gradient(FREE,ti,axis=0),axis=1)*100;HEAD,SHAFT,FACE_=40,30,10
PLANE=np.radians(56 if IRON else 49)
def align(q):
    q=q.copy()
    for i in range(1,n): 
        s=np.where((q[...,i,:]*q[...,i-1,:]).sum(-1,keepdims=True)<0,-1,1);q[...,i,:]*=s
    return q
def start():
    # the turn of the club about its shaft that keeps the lead wrist flat, followed from the ball outward
    h,p,c=setup(T);sl=shoulder(h,p,c,rest[0],0);a=arm;q=q0.copy();ref=[14,12,8,4,2,2,2,0,-2,-3,-4,-5,0,0,0,0,5,10,10,10,10]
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
Q0=start()
def res(x,full=False):
    x=unpack(x);o=evaluate(x);r=[]
    K=lambda v:v[...,KI,:]
    r.append((K(o['shaft'])-shaft)*(sw*4*np.where((T>121)&(T<200),0,1))[:,None]);r.append((N(x[...,0:3])-arm)*(aw*3*np.where((T>121)&(T<200),.15,1))[:,None])
    r.append((o['shaft'][...,KI[12]:KI[12]+1,:]-shaft[12])*150)
    r.append((np.linalg.norm(x[...,0:3],axis=-1,keepdims=True)-1)*30); r.append((x[...,3:4]-ext[:,None])*np.where(T<122,300,np.where(T<128,60,15))[:,None])
    r.append((K(o['face'])[...,12:13,:]-W(1,0,0))*30)       # square at impact
    r.append((K(o['face'])[...,0:1,:]-W(1,0,0))*30)
    for k,v in ((10,(.2,-.4,.9)),(11,(.12,-.3,.95)),(13,(.5,.15,-.8)),(14,(-.1,.15,-.98))): r.append((o['face'][...,KI[k]:KI[k]+1,:]-N(W(*v)))*(9 if k<13 else 2 if k<14 else 0))
    (fl,dl),(fr,dr)=o['wa']
    im=np.where(ti<142,1.,.45)
    # lead wrist: flat from halfway back to the ball; hinge limited. trail: bent back, never sideways far
    r.append((fl-np.interp(ti,[0,30,58,90,109,121,130,160],[14,10,4,2,-3,-6,0,10]))[...,None]*.045*im[:,None])
    r.append(lim(dl,-32,38)[...,None]*.25*im[:,None]);r.append(lim(fl,-35,45)[...,None]*.2)
    r.append(lim(fr,-12,68)[...,None]*.2);r.append(lim(dr,-28,34)[...,None]*.22)
    r.append(D2@fl[...,None]*np.where((ti>94)&(ti<=122),.012,0)[:,None])      # and it never flaps on the way down
    # after the ball the lead wrist folds up gradually and never flaps
    r.append((lim(fl,-4,40)*np.where(ti>124,.3,0))[...,None]);r.append((D2@fl[...,None]*np.where(ti>122,.02,0)[:,None]));r.append((D2@dl[...,None]*np.where(ti>122,.012,0)[:,None]))
    d=np.linalg.norm(o['wr']-o['sr'],axis=-1)/LEN; r.append(lim(d,0,.996)[...,None]*160);
    # the trail elbow stays near 90 degrees from the top until the hands are down, then opens once, and is straight just after the ball
    # On the way back the trail arm stays long until the hands are at the belt, then folds.
    r.append((lim(np.interp(ti,[0,32,40,50,58,74,90],[.993,.993,.987,.935,.87,.74,.645])-d,-.006,.006)*(ti<90))[...,None]*np.interp(ti,[0,45,60],[60,60,20])[:,None])
    r.append((lim(np.interp(ti,[90,104,109,113,117,121,126,132,138,144,152,162,175,190],[.63,.635,.665,.735,.84,.94,.984,.993,.994,.990,.968,.922,.876,.838])-d,-(slack:=np.where((ti>122)&(ti<170),.004,.01)),slack)*np.where(ti<90,0,np.interp(ti,[121,124,146,170],[180,40,30,14])))[...,None])
    r.append((D2@d[...,None]*np.where(ti>126,1.6,0)[:,None]))      # and folds again without a wobble
    # two forearms side by side need about 8 centimetres, and so do the trail forearm and the lead upper arm
    K_=np.array([0,.25,.5,.72])[:,None];on=lambda a,b:a[...,None,:]+(b-a)[...,None,:]*K_
    F1,F2,U1=on(o['el'],o['wl']),on(o['er'],o['wr']),on(o['el'],o['sl'])
    for A_ in (F1,U1): r.append(lim(np.linalg.norm(A_[...,:,None,:]-F2[...,None,:,:],axis=-1),.095,9).reshape(x.shape[:-2]+(-1,1))*85)
    # both arms stay outside the shirt, the neck and the jaw. A sleeve may press the ribs in by a centimetre or two near the shoulder; the forearm not at all
    nb,hb=trunkpt(hip,pel,che,B['neck01']+W(0,-.02,0)),trunkpt(hip,pel,che,B['head']+W(0,.02,.01));jaw=trunkpt(hip,pel,che,B['head']+W(0,.05,.05))
    for sh_,el_,wr_ in (('sl','el','wl'),('sr','er','wr')):
        U=o[sh_][...,None,:]+(o[el_]-o[sh_])[...,None,:]*np.array([.33,.48,.64,.82,1])[:,None];F=on(o[el_],o[wr_])[...,1:,:]
        r.append((np.minimum(0,outside(hip,pel,che,U)-np.array([.022,.032,.038,.038,.036]))*110).reshape(x.shape[:-2]+(-1,)+(1,)));r.append((np.minimum(0,outside(hip,pel,che,F)-.036)*90).reshape(x.shape[:-2]+(-1,)+(1,)))
        A=np.concatenate([U,F],-2);u=np.clip(((A-nb[...,None,:])*(hb-nb)[...,None,:]).sum(-1)/((hb-nb)**2).sum(-1)[...,None],0,1)[...,None]
        r.append((np.minimum(0,np.linalg.norm(A-nb[...,None,:]-u*(hb-nb)[...,None,:],axis=-1)-.105)*90).reshape(x.shape[:-2]+(-1,)+(1,)));r.append((np.minimum(0,np.linalg.norm(A-jaw[...,None,:],axis=-1)-.13)*90).reshape(x.shape[:-2]+(-1,)+(1,)))
    # collarbones: close to rest, can wrap forward or up
    for k,c in ((0,'cl'),(1,'cr')):
        v=o[c]; dd=v-rest[k];r.append(dd*W(1,1,.6)*np.where((ti>114)&(ti<142),5.,4.)[:,None])      # coming forward round the ribs is easier than up or in
        r.append(lim(np.linalg.norm(dd,axis=-1),0,.5)[...,None]*90)
    r.append(x[...,13:17]*1.2);r.append((x[...,19:20,:]-x[...,18:19,:])*np.r_[np.ones(4)*60,np.ones(3)*12,np.ones(10)*60,0]);r.append((x[...,20:21,:]-x[...,19:20,:])*np.r_[np.ones(3)*20,20,np.ones(13)*20,0])      # a finish that is held
    # an elbow whose direction runs along its own arm could swing round to either side
    for a,b,q_ in (('sl','wl',o['pl']),('sr','wr',o['pr'])): r.append(lim((N(o[b]-o[a])*N(q_)).sum(-1),-.8,.8)[...,None]*40)
    # trail elbow points down at the top and stays in front of the ribs on the way down
    ec=qr(qi(che),o['er']-o['sr']);w=np.where((ti>50)&(ti<122),1.,0)
    r.append((lim(ec[...,2],.02,9))[...,None]*30*w[:,None]);r.append(lim(o['er'][...,1]-o['wr'][...,1],-9,-.10)[...,None]*25*np.where((ti>70)&(ti<98),1,0)[:,None])
    # At the top it hangs under the hands: the elbow stays near the upright plane through the shoulder and the wrist instead of flying out.
    out_=N(np.cross(o['wr']-o['sr'],W(0,1,0)));r.append((lim(((o['er']-o['sr'])*out_).sum(-1),-.045,.045)*np.interp(ti,[62,78,100,108],[0,1,1,0]))[...,None]*70)
    # The elbow is a hinge: it folds the forearm toward the inside of the upper arm, and the forearm can turn the palm up or down from there
    # only so far. The trail palm looks a little up from the change of direction to the ball, with the elbow under it, by the trail hip.
    for i,(h,e,s_,w_) in enumerate(((o['h'][0],'el','sl','wl'),(o['h'][1],'er','sr','wr'))):
        a,b=twist(h,o[e],o[s_],o[w_],i);o['tw%d'%i]=a
        if i:
            up_=(a+360)%360-180;o['turn']=up_=np.where(up_<-150,up_+360,up_);hold=np.interp(ti,[0,30,55,118,124,130],[.4,.4,1,1,.7,.4])*np.minimum(1,b/.35)
            r.append((lim(up_,np.interp(ti,[0,40,74,90,98,108,121,128],[-10,-10,-45,-60,-45,-10,5,-45]),np.interp(ti,[0,40,90,112,121,128],[60,60,40,42,30,40]))*hold)[...,None]*.12)
            r.append((D2@up_[...,None])*np.where((ti>55)&(ti<122),.012,0)[:,None])
    # The hands stop once, at the top, never rise again and never slow down before the ball
    mid=(o['wl']+o['wr'])/2;vh=np.linalg.norm(np.einsum('ij,...jk->...ik',DM,mid),axis=-1)*1e4;o['vh']=vh
    r.append(((vh-np.interp(ti,hand_t,hand_v)*(.93 if IRON else 1))*np.where((ti<50)|(ti>122),0,np.interp(ti,[50,80,86,104,121],[.02,.05,.14,.08,.03])))[...,None])
    r.append((np.maximum(0,DM@mid[...,1:2])*np.where((ti>89)&(ti<119),900,0)[:,None]))
    # the trail wrist is bent back at the top and stays so on the way down
    r.append(lim(fr-np.interp(ti,[0,40,60,90,109,121],[33,42,48,52,50,32]),-8,8)[...,None]*np.where(ti<122,.1,0)[:,None])
    # Seen from behind, the shaft and the clubhead stay near one tilted plane from the change of direction until the club is past the
    # lead shoulder. Without this the moments in keys.py can all be met by a club that is thrown out toward the ball between them.
    near=np.interp(ti,[96,104,109,136,143,150],[0,.7,1,1,.6,0])[:,None]*(ti<122)[:,None];up=W(0,np.cos(PLANE),np.sin(PLANE))
    led=np.interp(ti,[121,130,150,172,180],[0,1,1,1,0])[:,None]
    r.append((o['head']-o['head'][...,KI[12]:KI[12]+1,:]-FREE)*led*HEAD);r.append((o['shaft']-ALONG)*led**2*SHAFT);r.append((o['face']-TOE)*led**2*(1-_s((ti-140)/16))[:,None]*FACE_)
    # The shaft itself lies flatter than that on the way down and on the way round, and stands up to the ball's angle only as it meets it.
    flat=np.radians(np.interp(ti,[96,104,113,118,121,124,130,140,150],[46,37,32,48,LIE,48,33,30,35]));lie=np.stack([0*flat,np.cos(flat),np.sin(flat)],-1)
    r.append((o['shaft']*lie).sum(-1)[...,None]*near*np.where((ti>118)&(ti<124),0,12)[:,None]);r.append(((o['head']-o['head'][...,KI[12]:KI[12]+1,:])*up).sum(-1)[...,None]*near*9)
    # the hands go round to the finish, never up over the head and down again
    top_=(o['wl'][...,1]+o['wr'][...,1])/2;r.append((lim(top_-top_[...,-1:],-9,0)*(ti>136))[...,None]*170)
    # after the ball each elbow only folds
    r.append((lim(np.interp(ti,[122,130,138,150],[.998,.995,.975,.93])-np.linalg.norm(o['wl']-o['sl'],axis=-1)/LEN,-9,.004)*np.where((ti>122)&(ti<151),45,0))[...,None])
    r.append((np.maximum(0,DM@np.linalg.norm(o['wl']-o['sl'],axis=-1)[...,None]/LEN)*np.where(ti>127,900,0)[:,None]));r.append((np.maximum(0,DM@d[...,None])*np.where(ti>132,900,0)[:,None]))
    # speed
    hd=np.einsum('ij,...jk->...ik',DM,o['head']);v=np.linalg.norm(hd,axis=-1)*100;o['v']=v
    vt=np.interp(ti,speed_t,speed_v);r.append(((v-np.interp(ti,[121,122,124,150],[42.5*(.82 if IRON else 1),0,0,0])-PACE*(ti>=122))*np.interp(ti,[122.9,123,140,150,151],[0,2,2,1,0]))[...,None]);r.append(((v-vt)*np.where((ti>122)&(ti<178),0,1)*np.where(ti<89,1.1,np.where((ti>100)&(ti<128),1.6+.9*((ti>115)&(ti<126)),np.where(ti<126,.8,.9))))[...,None])
    r.append((hd[...,KI[12],1:2]*100/(35 if IRON else 41)-ATTACK)[...,None,:]*160);r.append((hd[...,KI[12],2:3]*100/(35 if IRON else 41)-.01)[...,None,:]*100)      # climb and path of the head through the ball
    r.append((o['head'][...,KI[0],1:2]-.018)[...,None,:]*120)
    # impact: hands a little ahead, ball height
    r.append((o['head'][...,KI[12],1:2]-o['head'][...,KI[0],1:2]-.02)[...,None,:]*150);r.append((o['head'][...,KI[12],2:3]-o['head'][...,KI[0],2:3])[...,None,:]*150)
    r.append((o['butt'][...,KI[12],0:1]-o['head'][...,KI[12],0:1]-LEAN)[...,None,:]*40)
    r.append((o['butt'][...,KI[0],0:1]-HANDS)[...,None,:]*60);r.append((o['head'][...,KI[0],0:1]-BALL)[...,None,:]*150);r.append((o['head'][...,KI[12],0:1]-BALL)[...,None,:]*200)
    r.append((lim(o['head'][...,1]+(.012*((ti>121)&(ti<130)) if IRON else 0),.0+o['head'][...,KI[0],1][...,None],99))[...,None]*70)
    # hands clear of the head
    hd0=trunkpt(hip,pel,che,B['head']+W(0,.09,.03));r.append(lim(np.linalg.norm((o['wl']+o['wr'])/2-hd0,axis=-1),.22,9)[...,None]*60)
    # club clear of the head and shoulders
    for f in (.35,.55,.75):
        pt=o['butt']+o['shaft']*f;r.append(lim(np.linalg.norm(pt-hd0,axis=-1),.17,9)[...,None]*80);r.append(lim(np.linalg.norm(pt-o['sl'],axis=-1),.13,9)[...,None]*60)
    # smooth joints: second differences in time of elbows, wrists, collarbones
    for k,wt in (('el',.45),('er',.45),('wl',.3),('wr',.3)):
        r.append(np.einsum('ij,...jk->...ik',D2,o[k])*wt)
    r.append(np.einsum('ij,...jk->...ik',D2,qr(o['club'],W(0,-.35,0)))*.3);r.append(np.einsum('ij,...jk->...ik',D2,qr(o['club'],W(.35,0,0)))*.12)
    r.append(np.einsum('ij,...jk->...ik',D2,o['wl'])*np.where(ti>136,1.5,0)[:,None]);r.append(np.einsum('ij,...jk->...ik',D2,o['shaft'])*np.where(ti>136,.5,0)[:,None])   # one unhurried curve into the finish
    for k in ('cl','cr'): r.append(np.einsum('ij,...jk->...ik',D2,o[k])*np.where(ti>112,.55,.25)[:,None])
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
    print(' t | wristL flex dev | wristR | twistL R | elbows L R | shaft | hands | clav L R moved | speed')
    for i in KI: print(int(ti[i]),'|',*np.round([fl[i],dl[i]]),'|',*np.round([fr[i],dr[i]]),'|',*np.round([o['tw0'][i],o['tw1'][i]]),'|',*np.round([eL[i],eR[i]]),'|',o['shaft'][i].round(2),'|',o['butt'][i].round(2),'|',np.linalg.norm(o['cl'][i]-rest[0]).round(2),np.linalg.norm(o['cr'][i]-rest[1]).round(2),'|',o['v'][i].round(1))
def rows(x):
    x=unpack(x);q=align(qm(rotv(x[:,4:7]),Q0));a=N(x[:,0:3]);cl,cr=N(x[:,7:10]),N(x[:,10:13])
    def f(v,d): return ', '.join('0' if s in ('-0','') else s for s in ((('%.*f'%(d,y)).rstrip('0').rstrip('.') if d else '%.0f'%y) for y in np.atleast_1d(v)))
    return ['  [%d,  %s,  %s,  %s,  %s,  %s,  %s,  %s,  %s,  %s],'%(T[i],f(pelvis[i],1),f([sway[i]/IN,lift[i]/IN,thrust[i]/IN],1),f(chest[i],0),f(a[i],3),f(x[i,3],3),f(q[i],4),f(cl[i],3),f(cr[i],3),f(x[i,13:17],2)) for i in range(n)]
if __name__=='__main__':
    x=init().ravel() if len(sys.argv)<4 else np.load(sys.argv[3]).ravel();x[P-1::P]=0
    s=least_squares(res,x,jac=jac,x_scale='jac',max_nfev=int(sys.argv[2]) if len(sys.argv)>2 else 120);print(s.cost,s.nfev);report(s.x)
    if len(sys.argv)>3: np.save(sys.argv[3],s.x)
    at=os.path.join(R,'src/actors/swing-keys.ts');src=open(at).read();a='// '+CLUB+' begins\n';b='// '+CLUB+' ends'
    if a in src: open(at,'w').write(src[:src.index(a)+len(a)]+'\n'.join(rows(s.x))+'\n'+src[src.index(b):])
    else: print('\n'.join(rows(s.x)))
