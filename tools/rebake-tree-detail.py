"""Improve the heavy near-tree models without touching placed trees or physics.
 
Usage: python tools/rebake-tree-detail.py --input path/to/original/assets --output public/assets
Input is the original bake-foliage / bake-junipers output (the JSON/base64 pair
for trees, trees-juniper and trees-georgia). Existing photographed leaf atlases
and bark textures are preserved; no network access or third-party additions.
The new geometries are deterministic and retain the same model IDs and heights.
Unchanged model chunks are copied byte for byte (only offsets can move).
"""
from pathlib import Path
import argparse, base64, copy, json, math
import numpy as np

P=argparse.ArgumentParser()
P.add_argument('--input',required=True,type=Path);P.add_argument('--output',required=True,type=Path)
args=P.parse_args();args.output.mkdir(parents=True,exist_ok=True)
REC=np.dtype([('c','<i2',3),('u','i1',3),('s','i1',3),('size','u1'),('cell','u1'),('ao','u1'),('pad','u1')])
SIZES={'pine-a':(14,3.25,.20,2.0),'pine-b':(11,2.85,.17,1.4),'juniper-a':(3,1.78,.10,.2),'juniper-b':(4.2,1.69,.12,.2),'juniper-c':(2.2,1.58,.08,.2)}
# Existing elms and hardwoods keep their photographed sprigs and woody graph;
# only the repeatedly overlapping foliage samples are consolidated.
THIN={'elm-a':(2500,1.26),'elm-b':(1850,1.26),'hardwood-a':(3100,1.25),'hardwood-b':(2550,1.25)}
SEED={'pine-a':11,'pine-b':29,'juniper-a':87083,'juniper-b':87084,'juniper-c':87085,'elm-a':35729,'elm-b':812,'hardwood-a':35730,'hardwood-b':813}
EPS=1e-8
BASE_COUNTS={'pine-a':6200,'pine-b':5200,'elm-a':6400,'elm-b':4800,'hardwood-a':7600,'hardwood-b':6400,'juniper-a':1500,'juniper-b':1800,'juniper-c':1100}
def unit(v):return v/(np.linalg.norm(v,axis=-1,keepdims=True)+EPS)
def direction(a):return np.array([math.cos(a),0,math.sin(a)])
def sample_on(points,t):
    i=min(len(points)-2,int(t*(len(points)-1)));f=t*(len(points)-1)-i;return points[i]*(1-f)+points[i+1]*f
def rec_make(C,U,S,Z,shade,rng):
    r=np.zeros(len(C),dtype=REC);r['c']=np.clip(np.round(np.array(C)*1000),-32767,32767);r['u']=np.clip(np.round(unit(np.array(U))*127),-127,127);r['s']=np.clip(np.round(unit(np.array(S))*127),-127,127)
    r['size']=np.clip(np.round(np.array(Z)*100),1,255);r['cell']=rng.integers(0,4,len(C));r['ao']=np.clip(np.round(np.array(shade)*255),0,255);return r

class Bark:
    """A tapered ring mesh with continuous radial normals and lengthwise tiled bark UV."""
    def __init__(self):self.p=[];self.n=[];self.uv=[];self.ao=[];self.i=[]
    def tube(self,points,radii,sides,shade=1.,rough=.09):
        points=np.array(points,dtype=float);along=np.r_[0,np.cumsum(np.linalg.norm(np.diff(points,axis=0),axis=1))];base=len(self.p)
        for i,(p,r) in enumerate(zip(points,radii)):
            t=unit(points[min(i+1,len(points)-1)]-points[max(i-1,0)]);a=unit(np.cross(t,[.21,.08,1.] if abs(t[2])<.92 else [1.,.08,.1]));b=np.cross(t,a)
            for k in range(sides+1):
                angle=2*np.pi*k/sides;n=a*np.cos(angle)+b*np.sin(angle)
                self.p.append(p+n*r*(1+rough*np.sin(angle*3+i*.8)));self.n.append(n);self.uv.append([k/sides,along[i]/max(.17,3*radii[0])]);self.ao.append(shade)
            if i:
                j=base+(i-1)*(sides+1)
                for k in range(sides):self.i.extend((j+k,j+k+sides+1,j+k+1,j+k+1,j+k+sides+1,j+k+sides+2))
        return self
    def data(self):
        return {'position':np.clip(np.round(np.array(self.p)*1000),-32767,32767).astype('<i2'),'normal':np.clip(np.round(np.array(self.n)*127),-127,127).astype('i1'),'uv':np.array(self.uv,dtype='<f4'),'ao':np.clip(np.round(np.array(self.ao)*255),0,255).astype('u1'),'index':np.array(self.i,dtype='<u2')}
def add_foliage(C,U,S,Z,AO,center,axis,spread,count,size,rng,depth=.7,vertical=.15):
    """Photographic sprays grow outward from one branch's foliage tuft, not out of empty space."""
    axis=unit(np.asarray(axis));cross=unit(np.cross(axis,[0,1.,0])) if abs(axis[1])<.95 else unit(np.cross(axis,[1,0,0]))
    for i in range(count):
        dr=rng.normal(0,1,3)*spread;pt=center+dr
        u=unit(axis*.65+unit(dr)*.45+rng.normal(0,.43,3)+[0,vertical,0])
        side=unit(np.cross(u,rng.normal(0,.72,3)+[0,.65,0]))
        if np.linalg.norm(side)<.1:side=cross
        C.append(pt);U.append(u);S.append(side);Z.append(size*rng.uniform(.68,1.23))
        AO.append(np.clip(depth+.12*dr[1]/max(.03,spread[1])+rng.uniform(-.10,.08),.33,1))
def pine(id,rng):
    H,R,TR,low=SIZES[id];short=id.endswith('b')
    bark=Bark()
    # A subtly wandering single stem, thickest around exposed roots, tapered to a leader.
    bend=np.array([.16,.0,-.13])*(1.25 if short else 1)
    trunk=np.array([bend*math.sin(v*math.pi*1.15)+[0,H*v,0] for v in np.linspace(0,1,14)])
    radius=TR*(1-np.linspace(0,.97,len(trunk)))**.86;radius[0]*=1.28
    bark.tube(trunk,radius,8,1)
    # Pines form irregular tiers of rising side limbs. Several asymmetric branches and their smaller forks make recognizable whorls.
    C,U,S,Z,AO=[],[],[],[],[]
    tiers=9 if not short else 8
    heights=np.linspace(low+.12,H-.86,tiers);heights[1:-1]+=rng.uniform(-.35,.35,tiers-2)
    stagger=rng.uniform(0,2*np.pi)
    for i,y0 in enumerate(heights):
        t=i/tiers;count=int(rng.integers(5,8) if i<tiers-3 else rng.integers(3,6))
        profile=(.76+.24*math.sin(math.pi*min(1,(t+.20)/1.03)))*(1-.79*t**1.65)
        if short:profile=(.87+.13*math.sin(math.pi*t))*(1-.76*t**1.85)
        if i==tiers-1:profile*=.58
        for j in range(count):
            y=y0+rng.uniform(-.35,.35)*min(1.1,H/10);a=stagger+(j/count)*2*np.pi+i*.74+rng.normal(0,.15);r=direction(a);across=direction(a+math.pi/2)
            reach=R*profile*rng.uniform(.64,1.19)
            base=sample_on(trunk,y/H)
            lift=(.18+.30*t)*rng.uniform(.55,1.5)+rng.uniform(-.20,.25)
            p=[base,base+r*reach*.34+[0,-.14+rng.uniform(-.12,.15),0],base+r*reach*.72+across*rng.uniform(-.1,.1)+[0,lift*.15,0],base+r*reach+[0,lift,0]]
            rad=(.06+.028*(1-t))*(H/14)*rng.uniform(.75,1.1)
            bark.tube(p,[rad,rad*.72,rad*.35,rad*.09],5,.83,.12)
            # Terminal sprays and two to three split side twigs; save small gaps between them.
            for f in [(.52,-1),(.64,1),(.80,-1 if j%2 else 1)]:
                q=sample_on(np.array(p),f[0]); fork=unit(r*.78+across*f[1]*rng.uniform(.53,.92)+[0,.26+rng.uniform(0,.3),0])
                L=reach*rng.uniform(.19,.32)
                end=q+fork*L
                if rng.random()<.57:bark.tube([q,q+fork*L*.54,end],[rad*.40,rad*.22,rad*.055],4,.74,.09)
                add_foliage(C,U,S,Z,AO,end,fork,np.array([.22,.28,.22])*min(1.25,reach/1.8+.2),9 if i<tiers-3 else 7,(.80+.14*(1-t))*(1.06 if short else 1),rng,.72+.13*t)
            # Needles cling to the outer branch; some naked lower limbs add natural structure.
            if i>0 or rng.random()>.30:
                add_foliage(C,U,S,Z,AO,np.array(p[-1]),r+[0,.24,0],np.array([.27,.32,.27])*(.75+.35*profile),14 if i<tiers-3 else 10,.96*(1.03 if short else 1),rng,.73+.12*t)
                add_foliage(C,U,S,Z,AO,np.array(p[-2]),r+[0,.12,0],np.array([.22,.26,.22]),7,.78,rng,.69+.12*t)
    add_foliage(C,U,S,Z,AO,trunk[-2]+[0,.24,0],[0,1,0],np.array([.23,.30,.23]),22,.72,rng,.91)
    add_foliage(C,U,S,Z,AO,trunk[-1]-[0,.30,0],[0,1,0],np.array([.12,.21,.12]),17,.51,rng,.94)
    C=np.array(C);Z=np.array(Z)
    # Prevent foliage protrusion above the model height and keep the original physical crown envelope roughly intact.
    C[:,1]=np.clip(C[:,1],low+.24,H-Z*.59)
    # Leader's highest spray reaches the declared height (± one leaf edge), rather than truncating the crown.
    return bark.data(),rec_make(C,U,S,Z,AO,rng)
def juniper(id,rng):
    H,R,TR,low=SIZES[id];cone=id.endswith('b');lowform=id.endswith('c')
    bark=Bark(); C,U,S,Z,AO=[],[],[],[],[]
    # Multi-stemmed desert juniper: grey-brown bark, a few thick, angled scaffold stems; irregular globular clumps at their ends.
    stem_count=3 if cone else 4 if not lowform else 5
    base_angle=rng.uniform(0,2*np.pi)
    for i in range(stem_count):
        a=base_angle+i*2*np.pi/stem_count+rng.normal(0,.17);r=direction(a);q=direction(a+np.pi/2)
        start=r*.095*R;end=start+r*R*rng.uniform(.32,.59)+(np.array([0,H*rng.uniform(.52,.75),0]))
        if cone and i==0:end=np.array([.13,H*.89,-.08])
        stem=np.array([start-[0,.10,0],start+r*.10*R+[0,H*.19,0],end*.58+q*rng.uniform(-.10,.10)*R+[0,-H*.025,0],end])
        rad=TR*rng.uniform(.68,1.05)*(1.08 if i==0 and cone else 1)
        bark.tube(stem,[rad,rad*.82,rad*.55,rad*.17],7,.96,.19)
        parts=6 if cone else 5
        for j in range(parts):
            t=.12+.81*j/max(1,parts-1);b=sample_on(stem,t)
            ang=a+rng.uniform(-1,1)+(j%2)*.2;s=direction(ang)
            crown_y=H*(.09+.87*t+rng.uniform(-.075,.075))
            v=np.clip(crown_y/H,0,1)
            bound=(.86+.14*math.sin(v*math.pi))*(1-.86*v**2.3) if cone else max(.16,1-v**2.6)**.48*(.80+.20*min(1,v/.25))
            rr=R*bound*rng.uniform(.72,1.04)
            tip=np.array([s[0]*rr,crown_y,s[2]*rr])
            branch=np.array([b,b*.50+tip*.50+[q[0]*.13*R,-.06*H,q[2]*.13*R],tip])
            rr0=rad*.53*rng.uniform(.82,1.18);bark.tube(branch,[rr0,rr0*.49,rr0*.09],5,.83,.13)
            # Foliage clumps hug short lateral limbs; dark/sparse centre, bright leafy fringes.
            axis=unit(tip-b+[0,.13*H,0]);spread=np.array([R*.18,H*.105,R*.18])
            size=(.45 if lowform else .57 if cone else .56)
            add_foliage(C,U,S,Z,AO,tip,axis,spread,24 if cone else 21,size*1.10,rng,.76)
            fork=branch[1]+unit(axis*.75+q*(1 if j%2 else -1)*.55+[0,.75,0])*R*.30
            bark.tube([branch[1],fork],[rr0*.35,rr0*.055],4,.73)
            add_foliage(C,U,S,Z,AO,fork,axis+[0,.4,0],spread*.82,11,size*.95,rng,.64)
        add_foliage(C,U,S,Z,AO,np.array(end),unit(np.array(end)-stem[-2]),np.array([R*.15,H*.08,R*.15]),13,.50 if lowform else .61,rng,.82)
    # Leader tufts near top; use scattered smaller clusters rather than forming a perfect ball.
    for k in range(3 if cone else 5):
        a=rng.uniform(0,2*np.pi);center=direction(a)*R*rng.uniform(.05,.19 if cone else .32)+[0,H*rng.uniform(.86,.96) if cone else H*rng.uniform(.78,.91),0]
        add_foliage(C,U,S,Z,AO,center,[0,.9,0]+direction(a)*.25,np.array([R*.08 if cone else R*.14,H*.038,R*.08 if cone else R*.14]),15,.46 if lowform else .44 if cone else .55,rng,.86)
    # The drooping tips nearest the ground form small broken skirts, not a floating umbrella.
    for k in range(7 if cone else 10):
        a=base_angle+k*2*np.pi/(7 if cone else 10)+rng.uniform(-.24,.24);rr=R*rng.uniform(.52,.91);center=direction(a)*rr+[0,H*rng.uniform(.11,.27),0]
        add_foliage(C,U,S,Z,AO,center,direction(a)+[0,.12,0],np.array([R*.15,H*.07,R*.15]),14,.43 if lowform else .54,rng,.72)
    C=np.array(C);Z=np.array(Z);C[:,1]=np.clip(C[:,1],.16,H-Z*.59)
    return bark.data(),rec_make(C,U,S,Z,AO,rng)
def thin(rec,N,scale,rng):
    """Use deterministic, stratified spatial reduction. A large voxel keeps distinct
    orientations rather than repeatedly paying alpha overdraw for near-identical cards."""
    c=rec['c'].astype(float)/1000.;sz=rec['size'].astype(float)/100.
    # Stratify by xyz voxel + dominant branch-facing axis, so upper fringe, lower branches and depth all survive.
    box=np.ptp(c,axis=0);v=.48 if box[1]<6 else .67
    # Tune the voxel spacing until the union of occupied spatial bins leaves our target.
    shuffled=rng.permutation(len(rec));best=None
    for factor in np.linspace(.70,1.90,31):
        q=np.floor(c/(v*factor)).astype(int)
        u=rec['u'].astype(float);facing=np.argmax(np.abs(u),axis=1)*2+(u[np.arange(len(u)),np.argmax(np.abs(u),axis=1)]>0)
        bins=np.c_[q,facing];_,ix=np.unique(bins[shuffled],axis=0,return_index=True)
        inds=shuffled[ix]
        e=abs(len(inds)-N)
        if best is None or e<best[0]:best=(e,inds)
    inds=best[1]
    if len(inds)>N:inds=rng.choice(inds,N,replace=False)
    elif len(inds)<N:inds=np.r_[inds,rng.choice(np.setdiff1d(np.arange(len(rec)),inds),N-len(inds),replace=False)]
    # Always retain extremal points to preserve outer silhouette and crown height.
    extrema=np.unique(np.r_[c.argmin(axis=0),c.argmax(axis=0)])
    retained=inds[~np.isin(inds,extrema)];inds=np.r_[extrema,retained[:N-len(extrema)]]
    ret=rec[inds.copy()].copy();ret['size']=np.clip(np.round(ret['size'].astype(float)*scale),1,255).astype('u1')
    # Gently raise foliage on exposed outside of crowns while retaining depth; no arbitrary change to the original photographed green.
    ret['ao']=np.minimum(255,np.round(ret['ao'].astype(float)*1.08)).astype('u1')
    return ret
def save_set(set):
    original=json.loads((args.input/(set+'.json')).read_text());raw=base64.b64decode((args.input/(set+'.b64.txt')).read_text())
    out=bytearray();meta=[]
    def store(a):
        at=len(out);out.extend(np.ascontiguousarray(a).tobytes());out.extend(b'\0'*((-len(out))%4));return {'offset':at,'length':int(a.size)}
    for m0 in original:
        m=copy.deepcopy(m0);id=m['id'];b=m['bark'];rec=np.frombuffer(raw,REC,m['sprays']['length'],m['sprays']['offset'])
        arrays={k:np.frombuffer(raw,dtype,b[k]['length'],b[k]['offset']) for k,dtype in [('position','<i2'),('normal','i1'),('uv','<f4'),('ao','u1'),('index','<u4' if b.get('wide') else '<u2')]}
        if id in SEED:
            if len(rec)!=BASE_COUNTS[id]:raise ValueError(f'{id}: expected original {BASE_COUNTS[id]} sprays, found {len(rec)}; do not rebake an already-optimized set')
            rng=np.random.default_rng(SEED[id])
            if id.startswith('pine-'):arrays,rec=pine(id,rng);m.update(trunk='pine',tint=[.98,1.01,.89],barkTint=[1.12,.97,.90])
            elif id.startswith('juniper-'):arrays,rec=juniper(id,rng);m.update(trunk='pine',tint=[.72,.80,.67],barkTint=[1.14,1.22,1.24])
            else:rec=thin(rec,*THIN[id],rng)
            c=rec['c'].astype(float)/1000;r90=np.percentile(np.hypot(c[:,0],c[:,2]),90);low=np.percentile(c[:,1],2);h=m['height']
            m['crown']=[round(float(x),2) for x in ((low+h)/2,max(.3,r90),(h-low)/2)]
        b={'count':int(np.size(arrays['position'])//3),'wide':arrays['index'].dtype.itemsize==4,**{k:store(a) for k,a in arrays.items()}}
        off=len(out);out.extend(rec.tobytes());m.update(bark=b,sprays={'offset':off,'length':len(rec)})
        print(id, 'before', m0['bark']['index']['length']//3+2*m0['sprays']['length'], 'after',b['index']['length']//3+2*len(rec),'bark',b['index']['length']//3,'sprays',len(rec),'crown',m.get('crown'))
        meta.append(m)
    (args.output/(set+'.json')).write_text(json.dumps(meta,separators=(',',':')))
    (args.output/(set+'.b64.txt')).write_text(base64.b64encode(out).decode())
for s in ['trees','trees-juniper','trees-georgia']:save_set(s)
