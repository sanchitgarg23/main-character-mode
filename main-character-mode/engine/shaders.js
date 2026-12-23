// GLSL for the eight powers. Coordinates: uv has its origin top-left like the camera image;
// "q" is uv with x multiplied by the aspect ratio, so distances are in frame-heights.
// uP runs 0 -> 1 as you vanish (1 -> 0 on return). At 0 the output is the live camera, at 1 the clean background.
(() => {
  const MCM = (globalThis.__MCM ||= {});

  const COMMON = `#version 300 es
precision highp float; precision highp int;
uniform sampler2D uLive, uPlate, uMask;
uniform float uP, uTime, uAspect, uSeed, uHasMask, uDur;
uniform vec2 uRes;
uniform vec3 uGain;
uniform vec4 uFace;    // centre x,y  width  yaw
uniform vec4 uEyes;    // eye x,y  eye x,y
uniform vec4 uBody;    // centre x, top y, half width, chin y
uniform vec4 uAnchor;  // hand x,y  hand x,y
uniform vec4 uCircle;  // centre x,y  radius
#define PI 3.14159265
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float hash1(float n){ return fract(sin(n*127.1)*43758.5453); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*noise(p); p=p*2.03+vec2(17.1,9.2); a*=.5; } return s; }
float ramp(float a,float b,float x){ return clamp((x-a)/(b-a),0.,1.); }
float ease(float x){ return x*x*(3.-2.*x); }
vec2 Q(vec2 u){ return u*vec2(uAspect,1.); }
vec2 U(vec2 q){ return q/vec2(uAspect,1.); }
vec3 live(vec2 u){ return textureLod(uLive,u,0.).rgb; }
vec3 plate(vec2 u){ return clamp(textureLod(uPlate,u,0.).rgb*uGain,0.,1.); }
// How much of this pixel is "you": the segmentation mask, plus anything that visibly
// differs from the clean background (your chair, your shadow, a mug in your hand).
float matte(vec2 u){
  if(u.x<0.||u.y<0.||u.x>1.||u.y>1.) return 0.;
  vec3 d=abs(live(u)-plate(u)); float k=max(d.r,max(d.g,d.b));
  if(uHasMask<.5) return smoothstep(.04,.12,k);
  return max(smoothstep(.2,.7,textureLod(uMask,u,0.).r),smoothstep(.12,.3,k));
}
// When each part of you turns to ash: sweeps across the body with a ragged edge.
float ashTime(vec2 u){
  vec2 q=Q(u); float s=clamp((q.x-uBody.x*uAspect)/(uBody.z*2.6)+.5,0.,1.);
  return .05+.42*s+.12*(1.-u.y)+.17*(fbm(q*9.+uSeed)-.25);
}
`;
  const FRAG = COMMON + `in vec2 uv; layout(location=0) out vec4 oColor; layout(location=1) out vec4 oGlow;
vec3 backdrop(vec2 u){ return mix(live(u),plate(u),smoothstep(0.,.12,uP)); }
`;

  const QUAD_VS = `#version 300 es
out vec2 uv; out vec2 st;
void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2); st=p; uv=vec2(p.x,1.-p.y); gl_Position=vec4(p*2.-1.,0,1); }`;

  const powers = {
    // 1. Twin beams from the eyes; a molten hole spreads from them until nothing is left.
    optic: `
float beam(vec2 q,vec2 o,vec2 d,float len,out float core){
  vec2 r=q-o; float a=dot(r,d), b=abs(d.x*r.y-d.y*r.x);
  float w=uFace.z*.045+max(a,0.)*.11; w*=.82+.36*noise(vec2(a*9.-uTime*26.,uSeed));
  float on=smoothstep(-.004,.012,a)*smoothstep(len,len-.12,a);
  core=on*smoothstep(w*.42,w*.06,b); return on*smoothstep(w*1.15,w*.5,b);
}
void main(){
  vec2 q=Q(uv), e1=Q(uEyes.xy), e2=Q(uEyes.zw), c=(e1+e2)*.5;
  float charge=smoothstep(0.,.13,uP)*(1.-smoothstep(.84,.95,uP));
  float fire=smoothstep(.13,.17,uP)*(1.-smoothstep(.74,.88,uP));
  float n=fbm(q*8.+uSeed), d=length((q-c)*vec2(1.,.85))+(n-.5)*.34;
  float x=ease(ramp(.3,.88,uP))*(length(vec2(uBody.z,1.-uEyes.y))+.42)-.18-d;
  float M=matte(uv), gone=smoothstep(-.004,.012,x);
  vec3 person=live(uv);
  person=mix(person,person*vec3(.35,.12,.08),smoothstep(-.16,-.01,x));
  vec3 col=mix(backdrop(uv),person,M*(1.-gone));
  float edge=M*exp(-abs(x)*42.)*smoothstep(.3,.36,uP)*(1.-smoothstep(.93,.99,uP));
  vec3 glow=edge*mix(vec3(2.2,.35,.06),vec3(2.6,1.5,.6),exp(-abs(x)*150.));
  float side=uFace.w<0.?-1.:1.;
  float sweep=mix(-.16,.42,ease(ramp(.15,.8,uP)));
  vec2 dir=normalize(vec2(side,sweep));
  float len=ramp(.13,.2,uP)*3., k1,k2;
  float b=max(beam(q,e1,dir,len,k1),beam(q,e2,dir,len,k2))*fire, k=max(k1,k2)*fire;
  glow+=b*vec3(1.7,.05,.035)+k*vec3(1.6,.95,.8);
  col=mix(col,vec3(.55,0.,0.),b*.75);
  float er=uFace.z*.075;
  float ey=exp(-pow(length(q-e1)/er,2.))+exp(-pow(length(q-e2)/er,2.));
  glow+=charge*ey*vec3(2.4,.28,.2);
  col+=vec3(.16,.005,0.)*fire*(.7+.3*noise(vec2(uTime*30.,1.)));
  oColor=vec4(col,1); oGlow=vec4(glow,1);
}`,

    // 2. Green fire: a tilted ring around the body that rises as a curtain. The mask itself is a mesh pass.
    mask: `
vec3 flame(float u,float v){
  float f=fbm(vec2(u*7.+uSeed,v*2.2-uTime*2.6))*1.15+.35*noise(vec2(u*19.,v*4.-uTime*5.));
  float i=clamp((f-v*.95)*1.9,0.,1.)*smoothstep(-.07,.03,v);
  return i*mix(vec3(.01,.42,.1),vec3(.12,1.25,.3),i)+pow(i,5.)*vec3(.7,1.,.6);
}
void main(){
  vec2 q=Q(uv); float cx=uBody.x*uAspect, rx=max(uBody.z*1.3,.3), ry=rx*.2;
  float cy=min(uBody.w+(1.-uBody.w)*.55,.86);
  float rise=ramp(.5,.9,uP); rise=mix(rise,ease(rise),.4);
  float line=mix(1.16,uBody.y-.22,rise);
  float n=fbm(vec2(q.x*7.,q.y*3.-uTime*1.5)+uSeed);
  float y=q.y+(n-.5)*.16;
  float M=matte(uv), gone=smoothstep(line,line+.02,y)*step(.5,uP);
  float A=M*(1.-gone);
  vec3 person=live(uv)*mix(vec3(1.),vec3(.8,1.02,.84),smoothstep(.12,.4,uP));
  vec3 col=mix(backdrop(uv),person,A);
  float t=(q.x-cx)/rx; vec3 glow=vec3(0);
  float lit=smoothstep(.16,.44,uP), ringOut=1.-smoothstep(.6,.78,uP);
  if(abs(t)<1.){
    float h=sqrt(1.-t*t), ang=acos(clamp(t,-1.,1.))/PI;
    float sweep=smoothstep(0.,.12,lit*1.2-abs(ang-.5)*2.);
    float H=.1+.13*lit;
    float back=(cy-ry*h-q.y)/H, front=(cy+ry*h-q.y)/H;
    glow+=flame(ang*2.6+uTime*.12,back)*sweep*ringOut*(1.-A)*.75;
    glow+=flame(ang*2.6+4.-uTime*.12,front)*sweep*ringOut*1.1;
  }
  float wall=smoothstep(.5,.56,uP)*(1.-smoothstep(.86,.97,uP))*smoothstep(1.25,.7,abs(t));
  glow+=flame(q.x*1.5,(line+.05-q.y)/.36)*wall*1.25;
  glow+=M*exp(-abs(y-line)*45.)*wall*vec3(.5,1.7,.5);
  col+=vec3(.0,.07,.02)*lit*(1.-smoothstep(.85,1.,uP))*(.8+.2*noise(vec2(uTime*9.,3.)));
  oColor=vec4(col,1); oGlow=vec4(glow,1);
}`,

    // 3. The ring opens where you drew it, grows around you, then closes with you inside.
    portal: `
vec3 world(vec2 p){
  vec3 c=mix(vec3(.10,.04,.16),vec3(.02,.13,.22),clamp(p.y*1.2+.5,0.,1.));
  c+=vec3(.35,.13,.03)*exp(-abs(p.y-.12)*7.);
  vec2 g=floor(p*70.); float s=hash(g+7.); c+=step(.985,s)*vec3(.9,.85,.7)*(.5+.5*sin(uTime*3.+s*400.))*smoothstep(.1,-.1,p.y);
  for(int i=0;i<3;i++){ float f=float(i), h=.14+f*.075-.17*fbm(vec2(p.x*(2.4+f)+f*9.+uSeed,f)); c=mix(c,mix(vec3(.12,.07,.15),vec3(.015,.012,.03),f*.5),smoothstep(h,h+.006,p.y)); }
  return c;
}
void main(){
  vec2 q=Q(uv), c1=vec2(uBody.x*uAspect,(uBody.y+1.)*.5);
  float grow=ease(ramp(.2,.46,uP)), shut=ease(ramp(.58,.92,uP));
  float R=length(vec2(uBody.z*1.15,(1.-uBody.y)*.5))+.1;
  float r=mix(mix(0.,max(uCircle.z,.1),ease(ramp(0.,.14,uP))),R,grow)*(1.-shut);
  vec2 c=mix(Q(uCircle.xy),c1,grow), v=q-c; float d=length(v), a=atan(v.y,v.x);
  float wob=(noise(vec2(a*3.+20.,uTime*5.))-.5)*.02*smoothstep(0.,.1,r);
  float x=d-r-wob, inside=smoothstep(.004,-.004,x)*step(.004,r);
  float scale=mix(1.,.45,shut); vec2 su=U(c1+(q-c1)/scale);
  float outside=1.-smoothstep(.45,.5,uP);
  vec3 base=mix(backdrop(uv),live(uv),matte(uv)*outside);
  float front=smoothstep(.2,.36,uP);
  vec3 in_=mix(world(v),live(su),matte(su)*front);
  in_+=vec3(.5,.2,.04)*exp(-abs(x)*16.)*.7;
  vec3 col=mix(base,in_,inside);
  float on=smoothstep(0.,.05,uP)*(1.-smoothstep(.91,.95,uP)), I=0.;
  for(int i=0;i<4;i++){ float f=float(i);
    float o=(noise(vec2(a*(4.+f*3.)+f*13.-uTime*(7.+f*2.),uTime*3.+f*5.))-.5)*(.02+.012*f);
    I+=exp(-abs(x+o)*(150.-f*24.))*(.45+.9*noise(vec2(a*7.-uTime*(11.+f*3.),f*7.))); }
  vec3 glow=on*(I*vec3(1.5,.58,.12)+pow(min(I,1.6),3.)*vec3(.4,.32,.18));
  glow+=vec3(.6,.22,.04)*exp(-max(x,0.)*13.)*step(0.,x)*.28*on*smoothstep(0.,.05,r);
  glow+=vec3(3.,1.7,.7)*exp(-length(q-c1)*26.)*smoothstep(.87,.92,uP)*(1.-smoothstep(.92,.99,uP));
  oColor=vec4(col,1); oGlow=vec4(glow,1);
}`,

    // 4. Ripples from the temple bend you, split your colours into echoes, and fade you from their minds.
    telepath: `
void main(){
  vec2 q=Q(uv), c=Q(uAnchor.xy), v=q-c; float d=length(v)+1e-4;
  float env=smoothstep(0.,.18,uP)*(1.-smoothstep(.78,1.,uP));
  float reach=ramp(0.,.4,uP)*2.4, wave=sin(d*34.-uTime*13.);
  float on=env*smoothstep(reach,reach-.35,d);
  vec2 w=v/d*wave*.014*on+vec2(fbm(q*5.+uTime*.7)-.45,0.)*.05*ramp(.3,.9,uP);
  float g=ease(ramp(.22,.9,uP));
  float fade=1.-smoothstep(.0,.34,ramp(.3,.95,uP)*1.34-fbm(q*3.5+uSeed)*1.0-.0);
  fade=min(fade,1.-smoothstep(.82,.97,uP));
  vec3 col=backdrop(uv);
  float violet=.75*env;
  for(int i=0;i<4;i++){
    float s=(i%2==0?-1.:1.)*(i<2?1.:2.); float a=.34*env*(1.-g*.7)*step(.02,g)/(i<2?1.:1.8);
    vec2 u=U(q-w*(1.+abs(s))-vec2(s*.16*g,-.02*g*abs(s))); vec3 e=live(u);
    vec3 tint=(i%2==0?vec3(.55,.35,1.25):vec3(1.2,.35,.95));
    col=mix(col,dot(e,vec3(.3,.6,.1))*tint*1.35,matte(u)*a*(1.-smoothstep(.7,.96,uP)));
  }
  vec2 u=U(q-w); float ca=.006*env+.02*g;
  vec3 p=vec3(live(U(q-w-vec2(ca,0))).r,live(u).g,live(U(q-w+vec2(ca,0))).b);
  p=mix(p,dot(p,vec3(.3,.6,.1))*vec3(.95,.72,1.4),violet);
  col=mix(col,p,matte(u)*fade);
  col*=mix(vec3(1.),vec3(.62,.55,.8),env*smoothstep(.1,1.,d)*.8);
  float rings=pow(.5+.5*wave,18.)*exp(-d*1.9)*on;
  vec3 glow=rings*mix(vec3(.95,.3,1.5),vec3(.2,.75,1.6),clamp(d*1.4,0.,1.))*.9;
  glow+=env*vec3(1.3,.7,2.)*exp(-d*30.)*(.8+.2*sin(uTime*20.));
  oColor=vec4(col,1); oGlow=vec4(glow,1);
}`,

    // 5. Three curved cuts, one after another; the four ribbons slide apart and drop.
    claws: `
const float GAP=.13;
float across(vec2 r,vec2 n,vec2 t){ float a=dot(r,t); return dot(r,n)+.16*a*a-.02; }
void main(){
  vec2 q=Q(uv), C=vec2(uBody.x*uAspect,(uBody.y+1.)*.5-.04);
  vec2 t=normalize(vec2(-.5,.87)), n=vec2(t.y,-t.x);
  float gap=max(GAP,uBody.z*.34);
  float open=ease(ramp(.26,1.04,uP)), pop=smoothstep(.2,.32,uP);
  vec3 col=backdrop(uv), glow=vec3(0);
  for(int j=0;j<4;j++){ float f=float(j)-1.5, s=(j%2==0?1.:-1.);
    vec2 off=t*s*open*open*1.75+n*f*(.014*pop+.16*open)+vec2(0.,open*open*.25);
    vec2 src=q-off, r=src-C; float x=across(r,n,t)/gap;
    float idx=clamp(floor(x+2.),0.,3.); if(int(idx)!=j) continue;
    vec2 su=U(src); float m=matte(su)*(1.-smoothstep(.86,.98,uP)); if(m<.002) continue;
    vec3 p=live(su); float edge=1e3;
    for(int k=0;k<3;k++) edge=min(edge,abs(x-float(k-1)));
    float heat=smoothstep(.16,.24,uP)*(1.-smoothstep(.45,.85,uP));
    p*=mix(1.,.45,heat*exp(-edge*9.)); col=mix(col,p,m);
    glow+=m*heat*exp(-edge*30.)*vec3(2.2,.75,.12);
  }
  vec2 r=q-C; float a=dot(r,t), x=across(r,n,t);
  for(int k=0;k<3;k++){ float s=.05+.075*float(k), hit=ramp(s,s+.06,uP), tip=mix(-1.,1.,hit);
    float w=.011*(1.-smoothstep(.35,.85,abs(a)))*(1.+.5*noise(vec2(a*30.,float(k)+uSeed)))+.0015;
    float on=step(.0001,hit)*smoothstep(tip+.01,tip-.03,a)*(1.-smoothstep(s+.1,s+.3,uP));
    float l=abs(x-(float(k)-1.)*gap);
    glow+=on*(smoothstep(w,w*.3,l)*vec3(2.4,2.1,1.6)+exp(-l*42.)*vec3(.95,.42,.06));
    glow+=exp(-length(vec2(a-tip,l*3.))*26.)*step(.001,hit)*step(hit,.999)*vec3(3.,2.2,1.2);
    col+=.10*smoothstep(s,s+.02,uP)*(1.-smoothstep(s+.02,s+.08,uP));
  }
  oColor=vec4(col,1); oGlow=vec4(glow,1);
}`,

    // 6. A rainbow column slams down, stretches you upward and withdraws into the sky.
    bifrost: `
vec3 rainbow(float h){ return clamp(vec3(abs(h*6.-3.)-1.,2.-abs(h*6.-2.),2.-abs(h*6.-4.)),0.,1.); }
void main(){
  vec2 q=Q(uv); float cx=uBody.x*uAspect;
  float drop=ease(ramp(0.,.13,uP)), pull=ramp(.3,.82,uP), pp=pull*pull, close=ease(ramp(.74,.95,uP));
  float w=max(uBody.z*1.2,.26)*mix(.35,1.,smoothstep(.1,.26,uP))*(1.-close)+.0005;
  float b=(q.x-cx)/w, y0=mix(-.1,1.25,drop), up=mix(1.3,-.1,ease(ramp(.84,.98,uP)));
  float on=smoothstep(0.,.02,uP)*smoothstep(y0,y0-.12,q.y)*smoothstep(up+.06,up-.12,q.y)*(1.-smoothstep(.95,.99,uP));
  float S=1.+3.*pp, narrow=1.-.72*pp;
  vec2 src=vec2(cx+(q.x-cx)/narrow,1.-((1.-q.y)-1.9*pp*pull)/S), su=U(src);
  float M=matte(su)*(1.-smoothstep(.76,.88,uP));
  float wide=b*.5+.5+.03*(noise(vec2(q.y*3.-uTime*2.,1.))-.5); vec3 hue=rainbow(clamp(wide*.86,0.,.86));
  vec3 p=live(su); p=mix(p,hue*.6+.55,smoothstep(.25,.8,uP)*.75);
  vec3 col=mix(backdrop(uv),p,M);
  float body=smoothstep(1.,.82,abs(b));
  float streak=.35+.9*pow(noise(vec2(b*17.,q.y*1.3+uTime*7.)),2.)+.7*pow(noise(vec2(b*46.+9.,q.y*.7+uTime*11.)),5.);
  col=mix(col,hue*.55,body*on*mix(.42,.2,M));
  vec3 glow=body*on*hue*streak*.8*(1.-.45*M);
  glow+=on*body*vec3(1.)*pow(noise(vec2(b*60.,q.y*.5+uTime*14.)),9.)*2.2;
  glow+=on*exp(-pow((abs(b)-.93)*16.,2.))*hue*1.1;
  glow+=on*hue*exp(-max(abs(b)-1.,0.)*w*9.)*step(1.,abs(b))*.28;
  float hit=smoothstep(.11,.15,uP)*(1.-smoothstep(.15,.36,uP)), rr=ramp(.12,.36,uP)*1.5;
  float dr=length((q-vec2(cx,1.02))*vec2(1.,2.6));
  glow+=hit*(exp(-abs(dr-rr)*22.)*rainbow(fract(dr*1.1)*.86)*1.3+vec3(.55,.6,.8)*exp(-dr*3.));
  oColor=vec4(col,1); oGlow=vec4(glow,1);
}`,

    // 7. The body half of the snap; the flakes are drawn by the ash particle pass.
    snap: `
void main(){
  float t=ashTime(uv), x=uP-t, M=matte(uv);
  vec3 p=live(uv); float l=dot(p,vec3(.3,.6,.1));
  p=mix(p,vec3(l)*vec3(.62,.55,.5),smoothstep(-.12,-.005,x));
  float grit=step(.5,hash(floor(uv*uRes/3.)+uSeed))*smoothstep(-.03,0.,x);
  float gone=max(smoothstep(-.002,.006,x),grit)*step(.0005,uP);
  gone=max(gone,smoothstep(.86,.94,uP));
  vec3 col=mix(backdrop(uv),p,M*(1.-gone));
  float e=M*(1.-gone)*exp(-abs(x)*170.)*smoothstep(.02,.06,uP)*(1.-smoothstep(.7,.85,uP));
  float s=length(Q(uv)-Q(uAnchor.xy)), f=smoothstep(0.,.015,uP)*(1.-smoothstep(.02,.1,uP));
  vec3 glow=e*vec3(.9,.33,.08)+f*(exp(-s*20.)*vec3(1.6,1.2,.8)+exp(-abs(s-uP*7.)*30.)*vec3(.5,.4,.3));
  oColor=vec4(col,1); oGlow=vec4(glow,1);
}`,

    // 8. Ten rings leave your palms, stack around you, then tighten and wring you into light.
    rings: `
float pinch(float y){ float r=clamp((y-uBody.y)/(1.-uBody.y),0.,1.); return 1.-ease(ramp(0.,1.,(uP-.44-.17*(1.-abs(r-.45)*1.6))/.24)); }
void main(){
  vec2 q=Q(uv); float cx=uBody.x*uAspect, mid=(uBody.y+1.)*.5;
  float s=max(pinch(uv.y),.002);
  vec2 su=U(vec2(cx+(q.x-cx)/s,q.y));
  float M=matte(su)*smoothstep(.01,.06,s);
  vec3 p=live(su); p=mix(p,vec3(1.,.78,.3)*(.55+.7*dot(p,vec3(.33))),smoothstep(.75,.12,s)*.85);
  vec3 col=mix(backdrop(uv),p,M), glow=vec3(0);
  col+=vec3(.05,.035,.0)*smoothstep(.1,.3,uP)*(1.-smoothstep(.8,.95,uP));
  float fade=smoothstep(0.,.05,uP)*(1.-smoothstep(.78,.86,uP));
  for(int i=0;i<10;i++){ float f=float(i), y=mix(uBody.y-.01,.99,(f+.5)/10.);
    float go=ease(ramp(.03+.012*f,.26+.012*f,uP));
    vec2 from=Q(i%2==0?uAnchor.xy:uAnchor.zw), c=mix(from,vec2(cx,y),go);
    c.y-=sin(go*PI)*.12;
    float wide=max(uBody.z*(.62+.55*smoothstep(uBody.y,uBody.w+.12,y)),.1)*1.12;
    float rx=mix(.035+.012*floor(f*.5),wide*pinch(y)+.012,go);
    float ry=rx*mix(.85,.2+.05*sin(uTime*2.2+f*1.3),go);
    vec2 v=q-c; float tilt=.13*sin(uTime*1.7+f*2.1)*go; v=mat2(cos(tilt),-sin(tilt),sin(tilt),cos(tilt))*v;
    if(abs(v.x)>rx+.12||abs(v.y)>ry+.12) continue;
    float k=length(v/vec2(rx,ry)), dd=abs(k-1.)*k/max(length(v/vec2(rx*rx,ry*ry)),1e-4);
    float a=atan(v.y/ry,v.x/rx);
    float side=v.y>0.?1.:mix(1.,(1.-M)*.8,go);
    float shine=.55+.45*sin(a*2.+uTime*9.+f)+.6*pow(.5+.5*sin(a-uTime*6.-f*.7),12.);
    float th=.0055;
    col=mix(col,mix(vec3(.45,.24,.03),vec3(1.,.82,.36),clamp(shine,0.,1.)),smoothstep(th,th*.55,dd)*side*fade);
    glow+=fade*side*(smoothstep(th*1.1,th*.3,dd)*vec3(1.,.66,.18)*shine+exp(-dd*75.)*vec3(.62,.34,.05));
  }
  float len=(1.-uBody.y)*.5*(1.-ease(ramp(.78,.93,uP)));
  float bar=smoothstep(.6,.76,uP)*(1.-smoothstep(.93,.985,uP));
  float dy=max(abs(q.y-mid)-len,0.), dl=length(vec2(q.x-cx,dy));
  glow+=bar*(exp(-dl*120.)*vec3(3.,2.4,1.2)+exp(-dl*20.)*vec3(.9,.55,.12));
  oColor=vec4(col,1); oGlow=vec4(glow,1);
}`,
  };

  // Fully vanished: the clean background only.
  const GONE = FRAG + `void main(){ oColor=vec4(plate(uv),1); oGlow=vec4(0,0,0,1); }`;

  // While a gesture charges: live camera plus a glow that follows your fingertips.
  const CHARGE = FRAG + `
uniform vec4 uTrail[24]; uniform int uTrailN; uniform vec3 uTint; uniform float uCharge;
void main(){
  vec2 q=Q(uv); float g=0.;
  for(int i=0;i<uTrailN-1;i++){ if(uTrail[i].w!=uTrail[i+1].w) continue; vec2 a=Q(uTrail[i].xy),b=Q(uTrail[i+1].xy),pa=q-a,ba=b-a;
    float h=clamp(dot(pa,ba)/max(dot(ba,ba),1e-6),0.,1.), d=length(pa-ba*h)+(noise(q*90.+uTime*20.)-.5)*.006;
    g=max(g,exp(-abs(d)*130.)*mix(uTrail[i].z,uTrail[i+1].z,h)); }
  vec3 glow=g*(uTint*1.5+.35);
  for(int i=0;i<2;i++){ vec2 a=Q(i==0?uAnchor.xy:uAnchor.zw); if(a.x<-1.) continue; float d=length(q-a);
    float n=noise(vec2(atan(q.y-a.y,q.x-a.x)*4.,uTime*9.));
    glow+=uCharge*uTint*(exp(-d*22.)*.75+exp(-abs(d-.05-.02*n)*110.)*.8); }
  oColor=vec4(live(uv),1); oGlow=vec4(glow,1);
}`;

  // Streaks and embers. Stateless: every particle is a pure function of time and its number.
  const SPARK_VS = COMMON + `uniform int uMode; out vec2 vP; out vec4 vC;
float h(float k){ return hash1(float(gl_InstanceID)*1.37+k*11.7+uSeed*3.1); }
void main(){
  int v=gl_VertexID%6; vec2 k=vec2((v==1||v==2||v==4)?1.:-1.,(v==2||v==4||v==5)?1.:-1.);
  float life=mix(.35,.9,h(1.)), clock=uTime/life+h(2.), cyc=floor(clock), f=fract(clock), age=f*life;
  float r1=hash1(h(3.)*91.+cyc*.713), r2=hash1(h(4.)*57.+cyc*.391), r3=h(5.);
  vec2 pos=vec2(-9.), vel=vec2(0,1); vec3 c=vec3(1); float on=0., w=.0016, len=.03;
  float cx=uBody.x*uAspect;
  if(uMode==0){ // portal: sparks fly off the rim along its spin
    vec2 c1=vec2(cx,(uBody.y+1.)*.5); float grow=ease(ramp(.2,.46,uP)), shut=ease(ramp(.58,.92,uP));
    float R=length(vec2(uBody.z*1.15,(1.-uBody.y)*.5))+.1;
    float r=mix(mix(0.,max(uCircle.z,.1),ease(ramp(0.,.14,uP))),R,grow)*(1.-shut);
    float a=r1*2.*PI; vec2 d=vec2(cos(a),sin(a)), t=vec2(-d.y,d.x);
    vel=t*mix(.25,.95,r2)+d*mix(-.05,.4,r3); pos=mix(Q(uCircle.xy),c1,grow)+d*r+vel*age+vec2(0,.55)*age*age; vel.y+=1.1*age;
    on=smoothstep(.02,.08,uP)*(1.-smoothstep(.9,.96,uP))*smoothstep(0.,.05,r); c=mix(vec3(1.6,.55,.1),vec3(1.8,1.2,.5),r3); len=.035;
  } else if(uMode==1){ // bifrost: crystals racing upward inside the beam
    float w2=max(uBody.z*1.2,.26)*(1.-ease(ramp(.74,.95,uP))); float b=r1*2.-1.;
    pos=vec2(cx+b*w2,1.1-r2*1.1-age*1.6); vel=vec2(0,-1); float hh=(b*.5+.5)*.86;
    c=clamp(vec3(abs(hh*6.-3.)-1.,2.-abs(hh*6.-2.),2.-abs(hh*6.-4.)),0.,1.)*1.2+.5; len=.05; on=smoothstep(.13,.2,uP)*(1.-smoothstep(.86,.95,uP));
  } else if(uMode==2){ // mask: green embers
    float rx=max(uBody.z*1.3,.3); pos=vec2(cx+(r1*2.-1.)*rx,1.02-r2*.5-age*.55*(1.+r3)-ease(ramp(.5,.88,uP))*.6);
    pos.x+=sin(age*9.+r3*20.)*.02; vel=vec2(sin(age*9.+r3*20.)*.4,-1.); c=mix(vec3(.15,1.3,.3),vec3(.9,1.6,.6),r3*r3); len=.008; w=.0022;
    on=smoothstep(.2,.4,uP)*(1.-smoothstep(.88,.97,uP));
  } else if(uMode==3){ // optic: debris thrown off the burning edge
    vec2 e=(Q(uEyes.xy)+Q(uEyes.zw))*.5; float x=ease(ramp(.3,.88,uP))*(length(vec2(uBody.z,1.-uEyes.y))+.42)-.18, a=r1*2.*PI; vec2 d=vec2(cos(a),sin(a));
    pos=e+d*max(x,0.)*(.85+.3*r2); float m=matte(U(pos)); vel=d*.5+vec2(0,-.4); pos+=vel*age; c=vec3(1.9,.6,.12); len=.014;
    on=step(.3,m)*smoothstep(.32,.4,uP)*(1.-smoothstep(.88,.95,uP));
  } else { // rings: gold dust drifting inward
    float a=r1*2.*PI; vec2 d=vec2(cos(a),sin(a)); float R=mix(.75,.1,ramp(.4,.85,uP)); vec2 c1=vec2(cx,(uBody.y+1.)*.5);
    pos=c1+d*(R*(.35+.65*r2)*(1.-f*.6)); vel=-d+vec2(-d.y,d.x)*.8; c=vec3(1.4,.95,.3); len=.009; w=.0016;
    on=smoothstep(.25,.4,uP)*(1.-smoothstep(.88,.95,uP));
  }
  on*=1.-f*f; if(on<=.01) pos=vec2(-9.);
  vec2 dir=normalize(vel), nrm=vec2(-dir.y,dir.x);
  pos+=dir*k.x*len*.5+nrm*k.y*w*1.6; vP=k; vC=vec4(c*on,1);
  vec2 u=U(pos); gl_Position=vec4(u.x*2.-1.,1.-u.y*2.,0,1);
}`;
  const SPARK_FS = `#version 300 es
precision highp float; in vec2 vP; in vec4 vC; layout(location=0) out vec4 oColor; layout(location=1) out vec4 oGlow;
void main(){ float a=smoothstep(1.,.2,abs(vP.y))*smoothstep(-1.,1.,vP.x)*1.3; oColor=vec4(0); oGlow=vec4(vC.rgb*a,0); }`;

  // Ash flakes: each one takes the colour of the bit of you it came from, then drifts off on the wind.
  const ASH_VS = COMMON + `uniform ivec2 uGrid; out vec2 vP; out vec4 vC;
void main(){
  int id=gl_InstanceID, v=gl_VertexID%6; vec2 k=vec2((v==1||v==2||v==4)?1.:-1.,(v==2||v==4||v==5)?1.:-1.);
  vec2 cell=vec2(id%uGrid.x,id/uGrid.x); float r=hash(cell+uSeed), r2=hash(cell*1.7+3.1+uSeed), r3=hash(cell*.7+8.3);
  vec2 u=(cell+vec2(r,r2))/vec2(uGrid); float life=mix(.8,1.6,r3), age=(uP-ashTime(u)+.004)*uDur;
  gl_Position=vec4(-9,-9,0,1); vP=k; vC=vec4(0);
  if(age<0.||age>life||matte(u)<.5) return;
  float f=age/life; vec2 q=Q(u);
  vec2 n=vec2(noise(q*5.+uTime*.5+uSeed),noise(q*5.+31.-uTime*.5))-.5;
  q+=vec2(.20,-.10)*age*(.5+age)*(.6+r)+n*age*.34+vec2(0,.05*age*age*r2);
  float a=uTime*4.*(r-.5)+r2*6.; mat2 R=mat2(cos(a),sin(a),-sin(a),cos(a));
  q+=R*(k*vec2(1.,.55+.45*sin(uTime*7.*r+r2*9.)))*mix(.0034,.0011,f)*(.6+r3);
  vec3 c=live(u); c=mix(c,vec3(dot(c,vec3(.3,.6,.1)))*vec3(.6,.55,.52),smoothstep(0.,.45,f)*.85);
  vC=vec4(c*(.75+.4*r),(1.-f*f)); u=U(q); gl_Position=vec4(u.x*2.-1.,1.-u.y*2.,0,1);
}`;
  const ASH_FS = `#version 300 es
precision highp float; in vec2 vP; in vec4 vC; layout(location=0) out vec4 oColor; layout(location=1) out vec4 oGlow;
void main(){ float a=vC.a*smoothstep(1.35,.8,length(vP)); oColor=vec4(vC.rgb,a); oGlow=vec4(0,0,0,a); }`;

  // The steel mask: MediaPipe's face mesh, so it turns and tilts with your head.
  const STEEL_VS = COMMON + `layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNormal; layout(location=2) in vec2 aLocal;
out vec3 vN; out vec2 vL; out vec2 vU;
void main(){ vN=aNormal; vL=aLocal; vU=aPos.xy; gl_Position=vec4(aPos.x*2.-1.,1.-aPos.y*2.,clamp(aPos.z,-.99,.99),1); }`;
  const STEEL_FS = COMMON + `in vec3 vN; in vec2 vL; in vec2 vU; uniform vec4 uSlots; uniform vec4 uMouth;
layout(location=0) out vec4 oColor; layout(location=1) out vec4 oGlow;
float seg(vec2 p,vec2 a,vec2 b){ vec2 pa=p-a,ba=b-a; return length(pa-ba*clamp(dot(pa,ba)/dot(ba,ba),0.,1.)); }
void main(){
  vec2 l=vL, m=vec2(abs(l.x),l.y);
  float n=noise(l*24.+3.), e=.02;
  vec3 N=normalize(normalize(vN)+vec3(n-noise((l+vec2(e,0))*24.+3.),n-noise((l+vec2(0,e))*24.+3.),0.)*.3);
  float up=-N.y, z=clamp(N.z,0.,1.);
  float env=mix(.20,.74,smoothstep(-.7,.8,up))+.34*smoothstep(.30,.42,up+N.x*.35)*smoothstep(.75,.5,up+N.x*.35);
  env+=.65*pow(max(dot(N,normalize(vec3(-.45,-.62,.72))),0.),26.);
  env*=mix(.5,1.08,z); env+=(noise(vec2(l.x*150.,l.y*9.))-.5)*.07;
  vec3 c=vec3(.86,.93,1.)*env;
  // engraved seams: brow, nose bridge, cheek plates, jaw
  float eyeY=(uSlots.y+uSlots.w)*.5, ex=(abs(uSlots.x)+abs(uSlots.z))*.5;
  float s=seg(m,vec2(0.,eyeY-.13),vec2(.40,eyeY-.20)); s=min(s,seg(m,vec2(0.,-.62),vec2(0.,eyeY-.13)));
  s=min(s,seg(m,vec2(.07,eyeY+.06),vec2(.21,uMouth.y-.03))); s=min(s,seg(m,vec2(.21,uMouth.y-.03),vec2(.17,uMouth.y+.22)));
  s=min(s,seg(m,vec2(.21,uMouth.y-.03),vec2(.47,eyeY+.18)));
  c*=mix(.22,1.,smoothstep(.004,.013,s)); c+=.13*smoothstep(.026,.016,s)*smoothstep(.011,.017,s);
  // eye slots and mouth grille
  vec2 ey=(m-vec2(ex,eyeY)); ey.y+=ey.x*.28; float slot=max(abs(ey.x)/.125,abs(ey.y)/.062);
  c*=smoothstep(.95,1.18,slot); c+=.2*smoothstep(1.4,1.2,slot)*smoothstep(1.12,1.2,slot);
  vec2 g=m-vec2(0.,uMouth.y+.015); float bars=abs(fract(g.x/.056+.5)-.5)*.056;
  float pl=max(g.x/.205,abs(g.y)/(.118-g.x*.16)), slots=smoothstep(.0105,.0065,bars)*smoothstep(.165,.155,g.x)*smoothstep(.084-g.x*.2,.076-g.x*.2,abs(g.y));
  c=mix(c,vec3(.27,.30,.33)*(.55+.55*env),smoothstep(1.02,.97,pl)); c*=mix(.25,1.,smoothstep(.0,.06,abs(pl-1.)));
  c*=1.-.95*slots;
  float rv=1e3; rv=min(rv,length(m-vec2(.10,eyeY-.27))); rv=min(rv,length(m-vec2(.30,eyeY-.31))); rv=min(rv,length(m-vec2(.40,eyeY+.05)));
  rv=min(rv,length(m-vec2(.35,uMouth.y-.02))); rv=min(rv,length(m-vec2(.27,uMouth.y+.17))); rv=min(rv,length(m-vec2(.08,uMouth.y+.25)));
  c*=mix(.4,1.,smoothstep(.019,.026,rv)); c=mix(c,vec3(.72,.78,.84)*(.65+.35*up)+.1,smoothstep(.019,.014,rv));
  // light from the fire below, brightening as it climbs
  float fire=smoothstep(.2,.5,uP); c+=vec3(.06,.62,.16)*fire*(pow(max(-up,0.),1.2)*.9+pow(1.-z,2.)*.55)*(.8+.2*noise(vec2(uTime*8.,2.)));
  // forging: hot metal climbs from the chin and cools as it goes
  float at=.03+.2*(.62-l.y)/1.24+.05*(fbm(l*9.+uSeed)-.4), heat=uP-at;
  float a=smoothstep(0.,.008,heat); float hot=1.-smoothstep(.0,.13,heat);
  vec3 molten=mix(vec3(1.,.22,.02),vec3(1.,.82,.4),hot*hot);
  c=mix(c,molten*(.4+env),hot*.92);
  float melt=ramp(.82,.95,uP)*1.3-fbm(l*7.+uSeed*2.)*.9-.12; a*=1.-smoothstep(0.,.04,melt);
  if(a<.004) discard;
  vec3 glow=molten*pow(hot,1.6)*1.1+vec3(.5,1.8,.5)*exp(-abs(melt)*28.)*step(.82,uP);
  glow+=vec3(.05,.8,.18)*smoothstep(1.05,.7,slot)*fire*.6;
  oColor=vec4(c,a); oGlow=vec4(glow,a);
}`;

  const BLUR = `#version 300 es
precision highp float; in vec2 st; uniform sampler2D uTex; uniform vec2 uStep; out vec4 o;
void main(){ vec3 c=texture(uTex,st).rgb*.227; 
  c+=(texture(uTex,st+uStep*1.385).rgb+texture(uTex,st-uStep*1.385).rgb)*.316;
  c+=(texture(uTex,st+uStep*3.231).rgb+texture(uTex,st-uStep*3.231).rgb)*.0703; o=vec4(c,1); }`;
  // Screen-blends the glow so pixels without any stay exactly as the camera gave them.
  const FINAL = `#version 300 es
precision highp float; in vec2 st; uniform sampler2D uColor,uGlow,uB1,uB2; uniform float uTime,uGrain; uniform vec2 uRes; out vec4 o;
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
void main(){ vec3 c=clamp(texture(uColor,st).rgb,0.,1.);
  vec3 k=texture(uGlow,st).rgb, h=texture(uB1,st).rgb*.6+texture(uB2,st).rgb*.5, g=1.-exp(-(k+h)*1.15);
  // dim what is behind strong light, otherwise fire over a bright wall just turns white
  float a=1.-exp(-(max(k.r,max(k.g,k.b))*1.3+max(h.r,max(h.g,h.b))*.3)); c*=1.-a*.82;
  c=1.-(1.-c)*(1.-g); c+=(hash(floor(st*uRes/1.5)+fract(uTime)*61.)-.5)*uGrain; o=vec4(c,1); }`;

  MCM.SHADERS = { QUAD_VS, GONE, CHARGE, SPARK_VS, SPARK_FS, ASH_VS, ASH_FS, STEEL_VS, STEEL_FS, BLUR, FINAL,
    powers: Object.fromEntries(Object.entries(powers).map(([k, v]) => [k, FRAG + v])) };
})();
