const c = document.getElementById('club')
const g = c.getContext('2d')
const tau = 2 * Math.PI
// A repeatable crowd layout keeps people in place between sets.
let seed=73;

function rand(){
  return (seed=seed*16807%2147483647)/2147483647
}
const crowd=[];
for(let r=0;r<10;r++){
  let s=4+21*(r/9)**2;
  for(let x=-40;x<1660;x+=s*(2.3+rand()))crowd.push([x,461+r*10+r*r*2.6+rand()*s*2,s,rand()*6,rand(),rand(),rand()])
}

function resize(){
  c.width=Math.min(1920,innerWidth*devicePixelRatio);
  c.height=c.width*innerHeight/innerWidth
}
resize();
window.addEventListener('resize', resize)

function line(x,y,X,Y,w,color){
  g.strokeStyle=color;
  g.lineWidth=w;
  g.beginPath();
  g.moveTo(x,y);
  g.lineTo(X,Y);
  g.stroke()
}

function circle(x,y,r,color){
  g.fillStyle=color;
  g.beginPath();
  g.arc(x,y,r,0,tau);
  g.fill()
}

export function render(t, {energy, pulse, phase}) {
  let e=energy,p=pulse,z=Math.max(c.width/1600,c.height/940);
  g.setTransform(z,0,0,z,c.width/2-800*z,c.height*.45-423*z);
  let bg=g.createRadialGradient(800,466,10,800,420,790);
  bg.addColorStop(0,'#ffb06b');
  bg.addColorStop(.26,'#df4027');
  bg.addColorStop(.61,'#511329');
  bg.addColorStop(1,'#090817');
  g.fillStyle=bg;
  g.fillRect(-3000,-200,7600,1600);
  g.fillStyle='rgba(6,4,19,'+Math.max(0,.56-e*.61-p*.16)+')';
  g.fillRect(-3000,-200,7600,1600);
  for(let a of [-1,1]){
    for(let j=0;j<8;j++)line(800+a*210,420,800+a*(220+j*242),-110,9,'#160d1e88');
    for(let j=0;j<5;j++){
      let y=380-21*j*j;
      line(800+a*(510-y*.76),y,800+a*1100,y-130,12,'#190f20');
      line(800+a*(510-y*.76),y+7,800+a*1100,y-123,2,'#fc514680')
    }
    for(let j=0;j<7;j++){
      let x=800+a*(320+j*73),y=225-j*17,X=800+a*(Math.sin(t*.54+j*.48)*450+j*70);
      g.fillStyle='rgba(255,125,85,'+(.035+e*.09+p*.045)+')';
      g.beginPath();
      g.moveTo(x,y);
      g.lineTo(X-95,540);
      g.lineTo(X+95,540);
      g.fill();
      circle(x,y,6,'#ffb087');
      line(x,y,X,540,1,'#ffbd9766')
    }
    for(let j=0;j<8;j++)line(800+a*600,470,800+a*(j*110+Math.sin(t*.44)*230),-60,1.6,'rgba(255,95,64,'+(e*.65)+')')
  }
  g.globalCompositeOperation='lighter';
  for(let i=0;i<4;i++){
    g.beginPath();
    g.arc(800,361,126+i*12+p*5,0,tau);
    g.strokeStyle=i?'#ff67463d':'#ffac72';
    g.lineWidth=i?2:7;
    g.stroke()
  }
  for(let i=0;i<3;i++)line(746+i*35,401,785+i*35,318,19,'#ff9777')
  for(let j=0;j<210;j++)circle((j*331)%1600,490-((j*71+t*13)%440),j%3*.66,'#ffc1ab77')
  g.globalCompositeOperation='source-over';
  g.lineCap='round';
  for(let [x,y,s,f,h,u,v] of crowd){
    let lift=Math.min(1,Math.max(0,(e-h*.87-.1)*6)),jump=(.5+.5*Math.sin(phase+f*.32))*e*e;
    let X=x+Math.sin(t*2+f)*s*.42,Y=y-s*(jump*2.6+p*.4+Math.sin(t*3+f)*.22),ink=s<7?'#481329':s<12?'#240e20':'#0b0814';
    for(let a of [-1,1]){
      let l=a===1?lift:lift*u,ex=X+a*s*(1.5+l),ey=Y+s*(4-l*4.7),wx=ex+s*(Math.sin(t*3+f)*.76-a*.35),wy=ey+s*(2.2-l*5.2);
      line(X+a*s,Y+2*s,ex,ey,.8*s,ink);
      line(ex,ey,wx,wy,.63*s,ink);
      circle(wx,wy,.41*s,ink);
      if(l>.7&&v>.79&&a===1){
        g.fillStyle='#ffcbb0';
        g.fillRect(wx-s*.35,wy-s, s*.7,s)
      }
    }
    line(X,Y+s,X,Y+8*s,1.4*s,ink);
    line(X,Y+3.45*s,X,Y+10*s,4.05*s,ink);
    circle(X,Y-s*.08,s*(.97+u*.21),'#ec603f');
    circle(X,Y,s*(.97+u*.21),ink);
    if(v<.26)circle(X+s*.42,Y-s,s*.55,ink)
  }
}
