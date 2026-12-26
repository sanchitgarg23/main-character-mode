// Gesture recognition checks on synthetic hands. Run: node tests/gestures.mjs
import fs from 'fs';
const R=new URL('../main-character-mode',import.meta.url);
for(const f of ['powers','gestures','art'])(0,eval)(fs.readFileSync(new URL(`${R}/shared/${f}.js`),'utf8'));
const M=globalThis.__MCM,A=16/9;
// hand model -> normalised landmarks. pos in frame-heights, s=size, rot deg
const hand=(o,x,y,s,rot=0,flip=1)=>{const r=rot*Math.PI/180;return M.handPose(o).map(([a,b])=>{a*=s*flip;b*=s;return{x:(x+a*Math.cos(r)-b*Math.sin(r))/A,y:y+a*Math.sin(r)+b*Math.cos(r),z:0}})};
const face=(cx=.89,cy=.4,w=.26)=>{const f=new Float32Array(478*3);const set=(i,dx,dy)=>{f[i*3]=(cx+dx*w)/A;f[i*3+1]=cy+dy*w};
 set(234,-.5,0);set(454,.5,0);set(10,0,-.65);set(152,0,.68);set(33,-.33,-.15);set(133,-.12,-.15);set(362,.12,-.15);set(263,.33,-.15);set(127,-.49,-.17);set(21,-.45,-.35);set(356,.49,-.17);set(251,.45,-.35);return f};
const F=face();const UP={v:{up:['index','middle'],spread:1.7},fist:{},point:{up:['index']},three:{up:['index','middle','ring'],spread:1.5},palm:{up:['index','middle','ring','pinky'],thumb:'out',spread:1.4}};
function run(name,want,frames,fps=30){const g=new M.GestureReader();let t=10;const got=[];g.update({hands:[],face:F,aspect:A,t:t});
 for(let i=0;i<frames.n;i++){t+=1/fps;const hands=frames.f(i/fps,i);const r=g.update({hands,handed:hands.map((_,k)=>k?'Left':'Right'),face:F,aspect:A,t});if(r.fire)got.push(r.fire.id)}
 const ok=JSON.stringify(got)===JSON.stringify(want);console.log(ok?'PASS':'FAIL',name,'->',got.join()||'nothing');if(!ok)process.exitCode=1}
const hold=(...h)=>({n:36,f:()=>h}); const j=()=> (Math.random()-.5)*.006;
run('optic: V beside eyes',['optic'],hold(hand(UP.v,1.22,.62,.13,-35)));
run('telepath: finger at temple',['telepath'],hold(hand(UP.point,1.18,.50,.12,-52)));
run('claws: three fingers',['claws'],hold(hand(UP.three,1.35,.7,.14)));
run('mask: fists under chin',['mask'],hold(hand(UP.fist,.8,.86,.12),hand(UP.fist,1.0,.86,.12,0,-1)));
run('bifrost: fist overhead',['bifrost'],hold(hand(UP.fist,1.3,.28,.12)));
run('rings: two palms',['rings'],hold(hand(UP.palm,.4,.8,.14),hand(UP.palm,1.4,.8,.14,0,-1)));
for(const fps of [30,20,12]) run(`portal: circle @${fps}fps`,['portal'],{n:Math.round(1.6*fps),f:t=>{const a=t/1.3*2*Math.PI;return[hand(UP.point,1.35+.13*Math.cos(a)+j(),.75+.13*Math.sin(a)+j(),.14)]}},fps);
run('portal: counter-clockwise',['portal'],{n:48,f:t=>{const a=-t/1.3*2*Math.PI;return[hand(UP.point,1.35+.1*Math.cos(a)+j(),.75+.13*Math.sin(a)+j(),.14)]}});
for(const fps of [30,20,12]) run(`snap @${fps}fps`,['snap'],{n:fps,f:t=>[hand(t<.5?{up:['index'],snap:'ready'}:{up:['index'],snap:'done'},1.3,.7,.14)]},fps);
console.log('-- must stay quiet');
run('pinch released open',[],{n:40,f:t=>[hand(t<.5?{up:['index'],snap:'ready'}:UP.palm,1.3,.7,.14)]});
run('one open palm (wave)',[],{n:60,f:t=>[hand(UP.palm,1.3+.12*Math.sin(t*9),.7,.14)]});
run('single fist at rest',[],hold(hand(UP.fist,1.2,.85,.13)));
run('chin on fist',[],hold(hand(UP.fist,.92,.85,.13)));
run('V away from face',[],hold(hand(UP.v,1.5,.9,.13)));
run('pointing, still',[],hold(hand(UP.point,1.4,.8,.14)));
run('pointing back and forth',[],{n:70,f:t=>[hand(UP.point,1.35+.15*Math.sin(t*6),.75+j(),.14)]});
run('fists far apart',[],hold(hand(UP.fist,.3,.86,.12),hand(UP.fist,1.5,.86,.12)));
run('claws for 0.2s only',[],{n:30,f:t=>t<.2?[hand(UP.three,1.35,.7,.14)]:[]});
run('held 3s fires once',['claws'],{n:90,f:()=>[hand(UP.three,1.35,.7,.14)]});
// Real tracking is patchy: hands hide the face, touching fists merge into one, frames drop.
function patchy(name,want,hs,{hideFace=0,loseHand=0}={}){let ok=0;const n=60;for(let k=0;k<n;k++){const g=new M.GestureReader();let t=10,got=[];for(let i=0;i<10;i++)g.update({hands:[],face:F,aspect:A,t:t+=.04});
 for(let i=0;i<110;i++){let h=[...hs];if(loseHand&&(i*7+k)%10<loseHand*10)h=h.slice(0,1);if((i*3+k)%11===0)h=[];const r=g.update({hands:h,handed:h.map((_,j)=>j?'Left':'Right'),face:(i*3+k)%10<hideFace*10?null:F,aspect:A,t:t+=.04});if(r.fire)got.push(r.fire.id)}if(got.join()===want)ok++}
 const good=ok===n;console.log(good?'PASS':'FAIL',name,`-> once in ${ok}/${n}`);if(!good)process.exitCode=1}
patchy('optic with the face mostly hidden','optic',[hand(UP.v,1.22,.62,.13,-35)],{hideFace:.7});
patchy('telepath with the face mostly hidden','telepath',[hand(UP.point,1.18,.50,.12,-52)],{hideFace:.7});
patchy('mask with one fist often lost','mask',[hand(UP.fist,.8,.86,.12),hand(UP.fist,1.0,.86,.12,0,-1)],{hideFace:.4,loseHand:.5});
patchy('bifrost with dropped frames','bifrost',[hand(UP.fist,1.3,.28,.12)],{hideFace:.3});
patchy('rings with one palm sometimes lost','rings',[hand(UP.palm,.4,.8,.14),hand(UP.palm,1.4,.8,.14,0,-1)],{loseHand:.3});
// A half-made snap must not leave the charging ring lit after the hand leaves the frame.
{const g=new M.GestureReader();let t=10,h;const step=hands=>{t+=1/30;h=g.update({hands,handed:hands.map(()=>'Right'),face:F,aspect:A,t}).hint};step([]);
 for(let i=0;i<15;i++)step([hand({up:['index'],snap:'ready'},1.3,.7,.14)]);const lit=h?.id;for(let i=0;i<15;i++)step([]);
 const ok=lit==='snap'&&h===null;console.log(ok?'PASS':'FAIL','snap ring clears when the hand leaves ->',lit,'then',h?.id||'nothing');if(!ok)process.exitCode=1}
