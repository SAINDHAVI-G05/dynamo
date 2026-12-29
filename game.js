"use strict";

const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");
const $ = id => document.getElementById(id);
const banner = $("statusBanner");
const modal = $("winModal");
const W = 1100, H = 650, G = 780;
let levelIndex = 0, world, state = "playing", drag = null;
let moveCount = 0, elapsed = 0, remainingTime = 0, lastTime = performance.now(), winShown = false, particles = [];
let currentScore=0;
let audioContext=null,audioMaster=null,musicNodes=[],soundEnabled=true,musicEnabled=true;
const SAVE_KEY="dynamoArchimedesProgress";
let progress={unlocked:1,completed:[],scores:{}};
try{
  const saved=JSON.parse(localStorage.getItem(SAVE_KEY)||"{}");
  progress.unlocked=Math.max(1,Math.min(3,Number(saved.unlocked)||1));
  progress.completed=Array.isArray(saved.completed)?saved.completed.filter(i=>i>=0&&i<3):[];
  progress.scores=saved.scores&&typeof saved.scores==="object"?saved.scores:{};
}catch(_error){progress={unlocked:1,completed:[],scores:{}};}
function saveProgress(){
  try{localStorage.setItem(SAVE_KEY,JSON.stringify(progress));}catch(_error){}
}
function applyLevelLocks(){
  document.querySelectorAll("[data-level]").forEach(button=>{
    const index=Number(button.dataset.level);
    const locked=index>=progress.unlocked;
    button.classList.toggle("locked",locked);
    button.disabled=locked;
  });
}
function ensureAudio(){
  if(audioContext)return;
  const AudioCtor=window.AudioContext||window.webkitAudioContext;
  if(!AudioCtor)return;
  audioContext=new AudioCtor();
  audioMaster=audioContext.createGain();
  audioMaster.gain.value=.08;
  audioMaster.connect(audioContext.destination);
}
function startMusic(){
  ensureAudio();
  if(!audioContext||!musicEnabled||musicNodes.length)return;
  audioContext.resume();
  const frequencies=[55,82.41,110];
  for(const frequency of frequencies){
    const oscillator=audioContext.createOscillator();
    const gain=audioContext.createGain();
    oscillator.type="sine";oscillator.frequency.value=frequency;
    gain.gain.value=.018;
    oscillator.connect(gain);gain.connect(audioMaster);
    oscillator.start();musicNodes.push(oscillator,gain);
  }
}
function stopMusic(){
  for(const node of musicNodes){
    try{node.stop?.();node.disconnect?.();}catch(_error){}
  }
  musicNodes=[];
}
function playSfx(kind){
  if(!soundEnabled)return;
  ensureAudio();
  if(!audioContext)return;
  audioContext.resume();
  const oscillator=audioContext.createOscillator();
  const gain=audioContext.createGain();
  oscillator.type=kind==="win"?"triangle":"sine";
  oscillator.frequency.value=kind==="win"?660:kind==="impact"?180:420;
  gain.gain.setValueAtTime(.12,audioContext.currentTime);
  gain.gain.exponentialRampToValueAtTime(.001,audioContext.currentTime+.22);
  oscillator.connect(gain);gain.connect(audioMaster);
  oscillator.start();oscillator.stop(audioContext.currentTime+.23);
}
const machinery = {
  flywheel:{x:705,y:540,r:58,angle:0,speed:0,targetSpeed:0,maxSpeed:5,profile:{flow:.008,particle:.055,channel:.11}},
  flywheel2:{x:925,y:540,r:58,angle:0,speed:0,targetSpeed:0,maxSpeed:5,profile:{flow:.006,particle:.045,channel:.09}},
  flywheel3:{x:1040,y:540,r:58,angle:0,speed:0,targetSpeed:0,maxSpeed:5,profile:{flow:.004,particle:.035,channel:.075}},
  screw:{x:650,y:505,r:70,angle:0,speed:0,targetSpeed:0,length:260,waterLevel:.18,transport:.008},
  screw2:{x:835,y:505,r:70,angle:0,speed:0,targetSpeed:0,length:260,waterLevel:.18,transport:.006},
  screw3:{x:970,y:505,r:70,angle:0,speed:0,targetSpeed:0,length:260,waterLevel:.18,transport:.004},
  keys:{}
};
let machineryDrag=null;
let screwDrops=[];
let screw2Drops=[];
let screw3Drops=[];
let pipeParticles=[];
let channelParticles=[];
const waterCollisions={count:0,flash:0};

const levels = [
  {
    name:"THE FIRST LEVER", brief:"Beginner chamber: run the screw pump, fill the upper cistern, place the weight, and deliver the core.",
    stage:"BEGINNER CHAMBER",
    plate:{x:170,y:535,w:190,h:22}, dynamos:[{x:820,y:250}],
    goal:{x:940,y:535,w:90,h:60}, moveLimit:3,
    platforms:[{x:0,y:610,w:1100,h:40},{x:500,y:520,w:260,h:24},{x:700,y:390,w:250,h:22},{x:30,y:180,w:260,h:18}],
    gates:[{x:1045,y:440,w:18,h:170,openY:390}],
    boxes:[{x:250,y:120,w:72,h:72,label:"A"}],
    ball:{x:90,y:145,r:25}, pads:[]
  },
  {
    name:"THE SUNKEN BRIDGE", brief:"Split-stage: operate both screw pumps and fill both upper cisterns to unlock the bridge.",
    stage:"INTERMEDIATE CHAMBER",
    plate:{x:90,y:535,w:150,h:22}, plate2:{x:850,y:535,w:150,h:22},
    dynamos:[{x:400,y:390},{x:670,y:390}], goal:{x:960,y:535,w:90,h:60}, moveLimit:4,
    platforms:[{x:0,y:610,w:1100,h:40},{x:330,y:500,w:390,h:22},{x:20,y:210,w:190,h:18},{x:890,y:210,w:190,h:18}],
    gates:[{x:760,y:440,w:18,h:170,openY:360}],
    boxes:[{x:120,y:150,w:64,h:64,label:"I"},{x:890,y:150,w:64,h:64,label:"II"}],
    ball:{x:60,y:170,r:24}, pads:[{x:335,y:588,w:90,h:22,angle:-.25},{x:645,y:588,w:90,h:22,angle:.25}],
    timeLimit:90,
    obstacles:[
      {x:285,y:470,w:54,h:54,baseX:285,baseY:470,axis:"y",range:58,speed:1.15},
      {x:720,y:330,w:58,h:34,baseX:720,baseY:330,axis:"x",range:80,speed:1.35}
    ]
  },
  {
    name:"THE HIGH ASCENT", brief:"Charge the lower dynamo, then load the spring plates to launch the core through the upper ring.",
    stage:"ADVANCED CHAMBER",
    plate:{x:95,y:535,w:180,h:22}, plate2:{x:565,y:535,w:145,h:22},
    dynamos:[{x:245,y:365},{x:760,y:240},{x:930,y:240}],
    goal:{x:820,y:510,w:110,h:70}, moveLimit:5,
    platforms:[{x:0,y:610,w:1100,h:40},{x:350,y:525,w:220,h:22},{x:650,y:420,w:300,h:22},{x:760,y:300,w:260,h:20},{x:40,y:430,w:190,h:18}],
    gates:[{x:635,y:320,w:18,h:100,openY:270}],
    boxes:[{x:80,y:370,w:58,h:58,label:"A"},{x:500,y:465,w:66,h:66,label:"B"},{x:180,y:580,w:50,h:50,label:"C"}],
    ball:{x:80,y:390,r:22}, pads:[{x:170,y:588,w:120,h:22,angle:-.48},{x:580,y:588,w:100,h:22,angle:-.25}],
    timeLimit:60,
    obstacles:[
      {x:300,y:575,w:62,h:28,baseX:300,baseY:575,axis:"x",range:145,speed:1.6},
      {x:715,y:470,w:38,h:38,baseX:715,baseY:470,axis:"y",range:92,speed:1.45},
      {x:900,y:360,w:56,h:28,baseX:900,baseY:360,axis:"x",range:55,speed:1.75}
    ]
  }
];

function makeWorld(l) {
  return {
    platforms:l.platforms.map(p => ({...p,static:true})),
    gates:l.gates.map(g => ({...g,y:g.y,active:false,baseY:g.y})),
    boxes:l.boxes.map(b => ({type:"box",x:b.x,y:b.y,w:b.w,h:b.h,vx:0,vy:0,label:b.label})),
    ball:{type:"ball",x:l.ball.x,y:l.ball.y,r:l.ball.r,vx:0,vy:0},
    pads:l.pads.map(p => ({...p})),
    plate:{...l.plate,active:false,press:0},
    plate2:l.plate2 ? {...l.plate2,active:false,press:0} : null,
    dynamos:l.dynamos.map(d => ({...d,active:false,phase:Math.random()*6})),
    goal:{...l.goal,active:false},
    obstacles:(l.obstacles||[]).map(o=>({...o}))
  };
}

function loadLevel(index) {
  if(index>progress.unlocked-1)index=progress.unlocked-1;
  levelIndex=index; world=makeWorld(levels[index]);
  state="playing"; drag=null; moveCount=0; elapsed=0; winShown=false; particles=[];currentScore=0;
  remainingTime=levels[index].timeLimit||0;
  pipeParticles=[];channelParticles=[];screwDrops=[];
  screw2Drops=[];screw3Drops=[];
  waterCollisions.count=0;waterCollisions.flash=0;
  world.beginnerReady=false;
  machinery.flywheel.angle=0;machinery.flywheel.speed=0;
  machinery.flywheel.targetSpeed=0;
  if($("flywheelSpeed")) $("flywheelSpeed").value="0";
  machinery.flywheel2.angle=0;machinery.flywheel2.speed=0;machinery.flywheel2.targetSpeed=0;
  if($("flywheel2Speed"))$("flywheel2Speed").value="0";
  machinery.flywheel3.angle=0;machinery.flywheel3.speed=0;machinery.flywheel3.targetSpeed=0;
  if($("flywheel3Speed"))$("flywheel3Speed").value="0";
  machinery.screw.angle=0;machinery.screw.speed=0;
  machinery.screw.targetSpeed=0;
  machinery.screw.waterLevel=index===0?.12:.18;
  machinery.screw2.angle=0;machinery.screw2.speed=0;machinery.screw2.targetSpeed=0;
  machinery.screw2.waterLevel=.18;
  machinery.screw3.angle=0;machinery.screw3.speed=0;machinery.screw3.targetSpeed=0;
  machinery.screw3.waterLevel=.18;
  if($("screwSpeed"))$("screwSpeed").value="0";
  if($("cisternFill"))$("cisternFill").style.width=Math.round(machinery.screw.waterLevel*100)+"%";
  modal.classList.remove("open"); $("pauseButton").textContent="II";
  if($("retryModal"))$("retryModal").classList.remove("open");
  $("levelName").textContent=levels[index].name;
  $("levelBrief").textContent=levels[index].brief;
  $("stageBadge").textContent=levels[index].stage||"STANDARD CHAMBER";
  $("stageBadge").style.display=index===0?"inline-block":"none";
  if(index===1){
    $("levelBrief").textContent="Timed dual-cistern trial: fill both upper cisterns to 55% before the 90-second limit.";
  }
  if(index===2){
    $("stageBadge").textContent="ADVANCED CHAMBER";
    $("stageBadge").style.display="inline-block";
    $("levelBrief").textContent="Advanced trial: coordinate all three flywheels and pumps to fill three upper cisterns.";
  }
  if($("stageTimer")){
    $("stageTimer").hidden=!levels[index].timeLimit;
    $("stageTimer").classList.remove("danger");
  }
  $("secondPumpControl").hidden=index<1;
  $("secondFlywheelControl").hidden=index<1;
  $("thirdFlywheelControl").hidden=index!==2;
  $("thirdPumpControl").hidden=index!==2;
  if($("screw2Speed"))$("screw2Speed").value="0";
  if($("cisternFill2"))$("cisternFill2").style.width=Math.round(machinery.screw2.waterLevel*100)+"%";
  $("objectiveBall").checked=false; $("objectiveCharge").checked=false; $("objectiveMoves").checked=false;
  document.querySelectorAll(".level-button").forEach((b,i)=>b.classList.toggle("active",i===index));
  updateHud();
  applyLevelLocks();
}

function updateHud() {
  const charged=world.dynamos.filter(d=>d.active).length;
  const percent=world.dynamos.length ? Math.round(charged/world.dynamos.length*100) : 0;
  $("chargeFill").style.width=percent+"%"; $("chargeText").textContent=percent+"%";
  $("objectiveCharge").checked=percent===100;
  $("objectiveMoves").checked=moveCount<=levels[levelIndex].moveLimit;
  $("objectiveBall").checked=world.goal.active;
  const cisterns=[machinery.screw.waterLevel,machinery.screw2.waterLevel,levelIndex===2?machinery.screw3.waterLevel:0];
  const activeCount=[machinery.screw,machinery.screw2,levelIndex===2?machinery.screw3:null].filter(p=>p&&Math.abs(p.speed)>.35).length;
  const targetCount=levelIndex===0?1:levelIndex===1?2:3;
  const reached=[machinery.screw.waterLevel>=.55,levelIndex>0&&machinery.screw2.waterLevel>=.55,levelIndex===2&&machinery.screw3.waterLevel>=.55].filter(Boolean).length;
  const water=Math.round(cisterns.slice(0,targetCount).reduce((sum,value)=>sum+value,0)/targetCount*100);
  if($("hudScore"))$("hudScore").textContent=currentScore.toLocaleString();
  if($("hudTime")){
    if(remainingTime>0){const m=Math.floor(remainingTime/60),s=Math.ceil(remainingTime%60);$("hudTime").textContent=String(m).padStart(2,"0")+":"+String(s).padStart(2,"0");}
    else $("hudTime").textContent=levelIndex===0?"FREE":"00:00";
  }
  if($("hudWater"))$("hudWater").textContent=water+"%";
  if($("hudPumps"))$("hudPumps").textContent=activeCount+"/"+targetCount;
  if($("hudTargets"))$("hudTargets").textContent=reached+"/"+targetCount;
  if(state==="playing"){
    currentScore=Math.max(100,1000-(moveCount*75)-Math.round(elapsed*8)+(world.dynamos.filter(d=>d.active).length*100));
  }
}

function showBanner(text) {
  banner.textContent=text; banner.classList.add("show");
  clearTimeout(showBanner.timer); showBanner.timer=setTimeout(()=>banner.classList.remove("show"),1600);
}

function point(e) {
  const r=canvas.getBoundingClientRect();
  return{x:(e.clientX-r.left)*W/r.width,y:(e.clientY-r.top)*H/r.height};
}

canvas.addEventListener("pointerdown",e=>{
  if(state!=="playing")return;
  const p=point(e);
  for(const name of ["flywheel","flywheel2","flywheel3","screw","screw2","screw3"]){
    const machine=machinery[name];
    if(Math.hypot(p.x-machine.x,p.y-machine.y)<=machine.r+12){
      machineryDrag={name,lastAngle:Math.atan2(p.y-machine.y,p.x-machine.x)};
      canvas.setPointerCapture(e.pointerId);
      canvas.classList.add("dragging");
      return;
    }
  }
  for(const item of [world.ball,...world.boxes].reverse()) {
    const hit=item.type==="ball" ? Math.hypot(p.x-item.x,p.y-item.y)<=item.r+8 :
      p.x>=item.x-item.w/2&&p.x<=item.x+item.w/2&&p.y>=item.y-item.h/2&&p.y<=item.y+item.h/2;
    if(hit){drag=item;canvas.setPointerCapture(e.pointerId);canvas.classList.add("dragging");break;}
  }
});
canvas.addEventListener("pointermove",e=>{
  if(machineryDrag){
    const p=point(e);
    const machine=machinery[machineryDrag.name];
    const angle=Math.atan2(p.y-machine.y,p.x-machine.x);
    let delta=angle-machineryDrag.lastAngle;
    if(delta>Math.PI)delta-=Math.PI*2;
    if(delta<-Math.PI)delta+=Math.PI*2;
    machine.speed+=delta*14;
    if(machine===machinery.flywheel){
      machine.targetSpeed=Math.max(-5,Math.min(5,machine.speed));
      if($("flywheelSpeed")) $("flywheelSpeed").value=machine.targetSpeed;
    }else if(machine===machinery.flywheel2){
      machine.targetSpeed=Math.max(-5,Math.min(5,machine.speed));
      if($("flywheel2Speed"))$("flywheel2Speed").value=machine.targetSpeed;
    }else if(machine===machinery.flywheel3){
      machine.targetSpeed=Math.max(-5,Math.min(5,machine.speed));
      if($("flywheel3Speed"))$("flywheel3Speed").value=machine.targetSpeed;
    }else if(machine===machinery.screw){
      machine.targetSpeed=Math.max(-5,Math.min(5,machine.speed));
      if($("screwSpeed"))$("screwSpeed").value=machine.targetSpeed;
    }else if(machine===machinery.screw2){
      machine.targetSpeed=Math.max(-5,Math.min(5,machine.speed));
      if($("screw2Speed"))$("screw2Speed").value=machine.targetSpeed;
    }else if(machine===machinery.screw3){
      machine.targetSpeed=Math.max(-5,Math.min(5,machine.speed));
      if($("screw3Speed"))$("screw3Speed").value=machine.targetSpeed;
    }else if(machine===machinery.flywheel2){
      machine.targetSpeed=Math.max(-5,Math.min(5,machine.speed));
      if($("flywheel2Speed"))$("flywheel2Speed").value=machine.targetSpeed;
    }else if(machine===machinery.flywheel3){
      machine.targetSpeed=Math.max(-5,Math.min(5,machine.speed));
      if($("flywheel3Speed"))$("flywheel3Speed").value=machine.targetSpeed;
    }else if(machine===machinery.screw){
      machine.targetSpeed=Math.max(-5,Math.min(5,machine.speed));
      if($("screwSpeed"))$("screwSpeed").value=machine.targetSpeed;
    }else if(machine===machinery.screw2){
      machine.targetSpeed=Math.max(-5,Math.min(5,machine.speed));
      if($("screw2Speed"))$("screw2Speed").value=machine.targetSpeed;
    }else if(machine===machinery.screw3){
      machine.targetSpeed=Math.max(-5,Math.min(5,machine.speed));
      if($("screw3Speed"))$("screw3Speed").value=machine.targetSpeed;
    }
    machineryDrag.lastAngle=angle;
    return;
  }
  if(!drag)return;
  const p=point(e);
  if(drag.type==="box"){
    drag.x=Math.max(drag.w/2,Math.min(W-drag.w/2,p.x));
    drag.y=Math.max(drag.h/2,Math.min(H-drag.h/2,p.y));drag.vx=drag.vy=0;
  }else{
    drag.x=Math.max(drag.r,Math.min(W-drag.r,p.x));
    drag.y=Math.max(drag.r,Math.min(H-drag.r,p.y));drag.vx=drag.vy=0;
  }
});
canvas.addEventListener("pointerup",()=>{
  if(machineryDrag){machineryDrag=null;canvas.classList.remove("dragging");return;}
  if(!drag)return;drag=null;moveCount++;canvas.classList.remove("dragging");updateHud();
});
canvas.addEventListener("pointercancel",()=>{drag=null;machineryDrag=null;canvas.classList.remove("dragging");});

canvas.addEventListener("wheel",e=>{
  if(state!=="playing")return;
  const p=point(e);
  for(const name of ["flywheel","flywheel2","flywheel3","screw","screw2","screw3"]){
    const machine=machinery[name];
    if(Math.hypot(p.x-machine.x,p.y-machine.y)<=machine.r+12){
      machine.speed+=e.deltaY>0?-.8:.8;
      if(machine===machinery.flywheel){
        machine.targetSpeed=Math.max(-5,Math.min(5,machine.speed));
        if($("flywheelSpeed")) $("flywheelSpeed").value=machine.targetSpeed;
      }
      e.preventDefault();
      break;
    }
  }
},{passive:false});

$("resetButton").onclick=()=>loadLevel(levelIndex);
$("pauseButton").onclick=()=>{
  if(state==="won")return;
  state=state==="paused"?"playing":"paused";
  $("pauseButton").textContent=state==="paused"?"▶":"II";
  showBanner(state==="paused"?"MECHANISM PAUSED":"MECHANISM RESUMED");
};
document.querySelectorAll(".level-button").forEach(b=>b.onclick=()=>{
  homeScreen.classList.add("hidden");
  loadLevel(+b.dataset.level);
});
$("nextButton").onclick=()=>loadLevel((levelIndex+1)%levels.length);
const retryModal=$("retryModal");

$("retryButton").onclick=()=>loadLevel(levelIndex);
$("retryMenuButton").onclick=()=>{
  retryModal.classList.remove("open");
  homeScreen.classList.remove("hidden");
  state="menu";
};

const homeScreen=$("homeScreen");
let selectedHomeLevel=0;

document.querySelectorAll(".home-level-card").forEach(card=>{
  card.onclick=()=>{
    selectedHomeLevel=+card.dataset.level;
    document.querySelectorAll(".home-level-card").forEach(c=>c.classList.toggle("active",c===card));
    $("selectedLevelText").textContent=String(selectedHomeLevel+1).padStart(2,"0")+" / 03";
  };
});

function beginSelectedLevel(){
  loadLevel(selectedHomeLevel);
  homeScreen.classList.add("hidden");
  state="playing";
  $("pauseButton").textContent="II";
  startMusic();
}

$("playButton").onclick=beginSelectedLevel;
$("guidePlay").onclick=()=>{
  $("guideModal").classList.remove("open");
  beginSelectedLevel();
};
if ($("instructionsButton")) $("instructionsButton").onclick=()=>$("guideModal").classList.add("open");
if ($("closeGuide")) $("closeGuide").onclick=()=>$("guideModal").classList.remove("open");
$("homeSettingsButton").onclick=()=>$("settingsModal").classList.add("open");
$("closeSettings").onclick=()=>$("settingsModal").classList.remove("open");
$("settingsToMenu").onclick=()=>{
  $("settingsModal").classList.remove("open");
  state="menu";
  homeScreen.classList.remove("hidden");
};
$("motionToggle").onchange=e=>{
  document.documentElement.classList.toggle("reduce-motion",!e.target.checked);
  try{localStorage.setItem("dynamoMotion",e.target.checked?"1":"0");}catch(_error){}
};
const savedMotion=localStorage.getItem("dynamoMotion");
if(savedMotion==="0"&&$("motionToggle")){
  $("motionToggle").checked=false;
  document.documentElement.classList.add("reduce-motion");
}
if($("soundToggle")){
  $("soundToggle").onchange=e=>{
    soundEnabled=e.target.checked;
    try{localStorage.setItem("dynamoSound",soundEnabled?"1":"0");}catch(_error){}
  };
  soundEnabled=localStorage.getItem("dynamoSound")!== "0";
  $("soundToggle").checked=soundEnabled;
}
if($("musicToggle")){
  $("musicToggle").onchange=e=>{
    musicEnabled=e.target.checked;
    try{localStorage.setItem("dynamoMusic",musicEnabled?"1":"0");}catch(_error){}
    if(musicEnabled)startMusic();else stopMusic();
  };
  musicEnabled=localStorage.getItem("dynamoMusic")!== "0";
  $("musicToggle").checked=musicEnabled;
}

document.addEventListener("keydown",e=>{
  if(e.key==="Escape"){
    $("settingsModal").classList.remove("open");
    $("guideModal").classList.remove("open");
  }
  if(e.key==="Enter" && state==="menu") beginSelectedLevel();
  machinery.keys[e.key.toLowerCase()]=true;
});

document.addEventListener("keyup",e=>{
  machinery.keys[e.key.toLowerCase()]=false;
});

if($("flywheelSpeed")){
  $("flywheelSpeed").addEventListener("input",e=>{
    machinery.flywheel.targetSpeed=Number(e.target.value);
  });
  $("flywheelSpeed").addEventListener("change",e=>{
    machinery.flywheel.targetSpeed=Number(e.target.value);
  });
}

if($("flywheel2Speed")){
  $("flywheel2Speed").addEventListener("input",e=>{
    machinery.flywheel2.targetSpeed=Number(e.target.value);
  });
  $("flywheel2Speed").addEventListener("change",e=>{
    machinery.flywheel2.targetSpeed=Number(e.target.value);
  });
}

if($("flywheel3Speed")){
  $("flywheel3Speed").addEventListener("input",e=>{
    machinery.flywheel3.targetSpeed=Number(e.target.value);
  });
  $("flywheel3Speed").addEventListener("change",e=>{
    machinery.flywheel3.targetSpeed=Number(e.target.value);
  });
}

if($("screwSpeed")){
  $("screwSpeed").addEventListener("input",e=>{
    machinery.screw.targetSpeed=Number(e.target.value);
  });
  $("screwSpeed").addEventListener("change",e=>{
    machinery.screw.targetSpeed=Number(e.target.value);
  });
}

if($("screw2Speed")){
  $("screw2Speed").addEventListener("input",e=>{
    machinery.screw2.targetSpeed=Number(e.target.value);
  });
  $("screw2Speed").addEventListener("change",e=>{
    machinery.screw2.targetSpeed=Number(e.target.value);
  });
}

if($("screw3Speed")){
  $("screw3Speed").addEventListener("input",e=>{
    machinery.screw3.targetSpeed=Number(e.target.value);
  });
  $("screw3Speed").addEventListener("change",e=>{
    machinery.screw3.targetSpeed=Number(e.target.value);
  });
}

document.querySelectorAll(".machine-turn").forEach(button=>{
  const name=button.dataset.machine;
  const direction=Number(button.dataset.direction);
  const engage=()=>{
    if(name==="flywheel"){
      machinery.flywheel.targetSpeed=Math.max(-5,Math.min(5,machinery.flywheel.targetSpeed+direction*1.5));
      if($("flywheelSpeed")) $("flywheelSpeed").value=machinery.flywheel.targetSpeed;
    }else if(name==="flywheel2"){
      machinery.flywheel2.targetSpeed=Math.max(-5,Math.min(5,machinery.flywheel2.targetSpeed+direction*1.5));
      if($("flywheel2Speed"))$("flywheel2Speed").value=machinery.flywheel2.targetSpeed;
    }else if(name==="flywheel3"){
      machinery.flywheel3.targetSpeed=Math.max(-5,Math.min(5,machinery.flywheel3.targetSpeed+direction*1.5));
      if($("flywheel3Speed"))$("flywheel3Speed").value=machinery.flywheel3.targetSpeed;
    }else if(name==="screw"){
      machinery.screw.targetSpeed=Math.max(-5,Math.min(5,machinery.screw.targetSpeed+direction*1.5));
      machinery.screw.speed+=direction*.8;
      if($("screwSpeed"))$("screwSpeed").value=machinery.screw.targetSpeed;
    }else if(name==="screw2"){
      machinery.screw2.targetSpeed=Math.max(-5,Math.min(5,machinery.screw2.targetSpeed+direction*1.5));
      machinery.screw2.speed+=direction*.8;
      if($("screw2Speed"))$("screw2Speed").value=machinery.screw2.targetSpeed;
    }else if(name==="screw3"){
      machinery.screw3.targetSpeed=Math.max(-5,Math.min(5,machinery.screw3.targetSpeed+direction*1.5));
      machinery.screw3.speed+=direction*.8;
      if($("screw3Speed"))$("screw3Speed").value=machinery.screw3.targetSpeed;
    }
    button.classList.add("active");
  };
  const release=()=>button.classList.remove("active");
  button.addEventListener("pointerdown",e=>{e.preventDefault();engage();button.setPointerCapture(e.pointerId);});
  button.addEventListener("pointermove",e=>{
    if(button.hasPointerCapture(e.pointerId)) machinery[name].speed+=direction*.35;
  });
  button.addEventListener("pointerup",release);
  button.addEventListener("pointercancel",release);
  button.addEventListener("contextmenu",e=>e.preventDefault());
});

function aabb(body,r){return body.x+body.w/2>r.x&&body.x-body.w/2<r.x+r.w&&body.y+body.h/2>r.y&&body.y-body.h/2<r.y+r.h;}
function circleRect(c,r){
  const cx=Math.max(r.x,Math.min(c.x,r.x+r.w)),cy=Math.max(r.y,Math.min(c.y,r.y+r.h));
  return Math.hypot(c.x-cx,c.y-cy)<c.r;
}
function resolveCircleRect(c,r){
  if(!circleRect(c,r))return;
  const nx=Math.max(r.x,Math.min(c.x,r.x+r.w)),ny=Math.max(r.y,Math.min(c.y,r.y+r.h));
  let dx=c.x-nx,dy=c.y-ny,dist=Math.hypot(dx,dy);
  if(dist>.001){
    dx/=dist;dy/=dist;const overlap=c.r-dist;c.x+=dx*overlap;c.y+=dy*overlap;
    const vn=c.vx*dx+c.vy*dy;
    if(vn<0){c.vx-=1.55*vn*dx;c.vy-=1.55*vn*dy;}
  }else{
    const vals=[Math.abs(c.x-r.x),Math.abs(r.x+r.w-c.x),Math.abs(c.y-r.y),Math.abs(r.y+r.h-c.y)];
    const m=vals.indexOf(Math.min(...vals));
    if(m===0)c.x=r.x-c.r,c.vx=-Math.abs(c.vx)*.3;
    if(m===1)c.x=r.x+r.w+c.r,c.vx=Math.abs(c.vx)*.3;
    if(m===2)c.y=r.y-c.r,c.vy=-Math.abs(c.vy)*.25;
    if(m===3)c.y=r.y+r.h+c.r,c.vy=Math.abs(c.vy)*.25;
  }
  c.vx*=.985;if(Math.abs(c.vy)<12)c.vy=0;
}
function resolveBoxRect(b,r){
  if(!aabb(b,r))return;
  const ox=Math.min(b.x+b.w/2-r.x,r.x+r.w-(b.x-b.w/2));
  const oy=Math.min(b.y+b.h/2-r.y,r.y+r.h-(b.y-b.h/2));
  if(ox<oy){b.x+=b.x<r.x+r.w/2?-ox:ox;b.vx*=-.15;}
  else{b.y+=b.y<r.y+r.h/2?-oy:oy;if(b.vy>0)b.vy*=-.05;b.vx*=.82;}
}
function resolveBoxBox(a,b){
  if(drag===a||drag===b)return;
  const dx=b.x-a.x,dy=b.y-a.y,px=(a.w+b.w)/2-Math.abs(dx),py=(a.h+b.h)/2-Math.abs(dy);
  if(px>0&&py>0){
    if(px<py){const s=dx<0?-1:1;a.x+=px*.5*s;b.x-=px*.5*s;a.vx*=-.1;b.vx*=-.1;}
    else{const s=dy<0?-1:1;a.y+=py*.5*s;b.y-=py*.5*s;a.vy*=-.1;b.vy*=-.1;}
  }
}
function resolveBoxBall(b,c){
  if(drag===b||drag===c)return;
  const nx=Math.max(b.x-b.w/2,Math.min(c.x,b.x+b.w/2));
  const ny=Math.max(b.y-b.h/2,Math.min(c.y,b.y+b.h/2));
  let dx=c.x-nx,dy=c.y-ny,dist=Math.hypot(dx,dy);
  if(dist<c.r){
    if(dist<.001){dx=c.x<b.x?-1:1;dy=0;dist=1;}
    dx/=dist;dy/=dist;const overlap=c.r-dist;c.x+=dx*overlap;c.y+=dy*overlap;c.vx+=dx*80;c.vy+=dy*80;
  }
}

function updatePlate(p){
  const onBox=world.boxes.some(b=>b.x+b.w/2>p.x&&b.x-b.w/2<p.x+p.w&&Math.abs(b.y+b.h/2-p.y)<16);
  const c=world.ball,onBall=c.x+c.r>p.x&&c.x-c.r<p.x+p.w&&Math.abs(c.y+c.r-p.y)<14;
  p.active=onBox||onBall;p.press+=(+(p.active)-p.press)*.18;
}

function burst(x,y,color,count=14){
  playSfx("impact");
  for(let i=0;i<count;i++){const a=Math.random()*Math.PI*2,s=30+Math.random()*100;particles.push({x,y,vx:Math.cos(a)*s,vy:Math.sin(a)*s,life:.4+Math.random()*.5,color});}
}

function resetBall(){
  const s=levels[levelIndex].ball;world.ball.x=s.x;world.ball.y=s.y;world.ball.vx=0;world.ball.vy=0;
  world.goal.active=false;showBanner("CORE RETURNED");
}

function particleHitsRect(x,y,r,rect){
  const cx=Math.max(rect.x,Math.min(x,rect.x+(rect.w||0)));
  const cy=Math.max(rect.y,Math.min(y,rect.y+(rect.h||0)));
  return Math.hypot(x-cx,y-cy)<r;
}

function collideWaterParticles(dt,pumpDirection){
  const rects=[...world.platforms,...world.gates,...world.pads];
  const particleLists=[pipeParticles,channelParticles];

  for(const list of particleLists){
    for(const particle of list){
      const point=list===pipeParticles
        ? pipeFlowPoint(particle.progress)
        : channelFlowPoint(particle.progress);
      if(particle.x===undefined)particle.x=point.x;
      if(particle.y===undefined)particle.y=point.y;
      particle.cooldown=Math.max(0,(particle.cooldown||0)-dt);
      let hit=false;
      if(particle.cooldown>0)continue;

      for(const rect of rects){
        if(particleHitsRect(particle.x,particle.y,particle.size+2,rect)){
          hit=true;
          particle.progress-=pumpDirection*.035;
          particle.vx=-particle.vx*.25;
          particle.vy=-Math.abs(particle.vy)*.18-(Math.random()*20);
          particle.angularVelocity+=pumpDirection*(1+Math.random()*2);
          break;
        }
      }

      for(const box of world.boxes){
        const boxRect={x:box.x-box.w/2,y:box.y-box.h/2,w:box.w,h:box.h};
        if(particleHitsRect(particle.x,particle.y,particle.size+2,boxRect)){
          hit=true;
          box.vx+=particle.vx*.018;
          box.vy+=particle.vy*.018;
          particle.progress-=pumpDirection*.04;
          break;
        }
      }

      if(particleHitsRect(particle.x,particle.y,particle.size+2,{
        x:world.ball.x-world.ball.r,y:world.ball.y-world.ball.r,
        w:world.ball.r*2,h:world.ball.r*2
      })){
        hit=true;
        world.ball.vx+=particle.vx*.012;
        world.ball.vy+=particle.vy*.012;
        particle.progress-=pumpDirection*.04;
      }

      if(hit){
        waterCollisions.count++;
        waterCollisions.flash=.12;
        particle.cooldown=.12;
      }
    }
  }

  waterCollisions.flash=Math.max(0,waterCollisions.flash-dt);
  if($("flowStatus")&&waterCollisions.count>0){
    const base=Math.abs(screwSpeedValue())>.35
      ?(screwSpeedValue()>0?"FLOW FORWARD":"FLOW REVERSE")
      :"FLOW IDLE";
    $("flowStatus").textContent=base+" · "+waterCollisions.count+" IMPACTS";
  }
}

function screwSpeedValue(){
  return machinery.screw.speed;
}

function update(dt){
  elapsed+=dt;const c=world.ball;
  if(remainingTime>0){
    remainingTime=Math.max(0,remainingTime-dt);
    const minutes=Math.floor(remainingTime/60);
    const seconds=Math.ceil(remainingTime%60);
    if($("timerText"))$("timerText").textContent=String(minutes).padStart(2,"0")+":"+String(seconds).padStart(2,"0");
    if($("stageTimer"))$("stageTimer").classList.toggle("danger",remainingTime<=15);
    if(remainingTime===0&&!winShown){
      showBanner("TIME EXPIRED");
      showRetry();
    }
  }
  for(const obstacle of world.obstacles||[]){
    const offset=Math.sin(elapsed*obstacle.speed)*obstacle.range;
    obstacle.x=obstacle.baseX+(obstacle.axis==="x"?offset:0);
    obstacle.y=obstacle.baseY+(obstacle.axis==="y"?offset:0);
  }
  if(machinery.keys.q){
    machinery.flywheel.targetSpeed=Math.max(-5,machinery.flywheel.targetSpeed-3*dt);
  }
  if(machinery.keys.e){
    machinery.flywheel.targetSpeed=Math.min(5,machinery.flywheel.targetSpeed+3*dt);
  }
  if(machinery.keys.r)machinery.flywheel2.targetSpeed=Math.max(-5,machinery.flywheel2.targetSpeed-3*dt);
  if(machinery.keys.f)machinery.flywheel2.targetSpeed=Math.min(5,machinery.flywheel2.targetSpeed+3*dt);
  if(machinery.keys.q||machinery.keys.e){
    if($("flywheelSpeed")) $("flywheelSpeed").value=machinery.flywheel.targetSpeed;
  }
  if(machinery.keys.r||machinery.keys.f){
    if($("flywheel2Speed"))$("flywheel2Speed").value=machinery.flywheel2.targetSpeed;
  }
  if(machinery.keys.v)machinery.flywheel3.targetSpeed=Math.max(-5,machinery.flywheel3.targetSpeed-3*dt);
  if(machinery.keys.b)machinery.flywheel3.targetSpeed=Math.min(5,machinery.flywheel3.targetSpeed+3*dt);
  if(machinery.keys.v||machinery.keys.b){
    if($("flywheel3Speed"))$("flywheel3Speed").value=machinery.flywheel3.targetSpeed;
  }
  if(machinery.keys.a)machinery.screw.targetSpeed=Math.max(-5,machinery.screw.targetSpeed-3*dt);
  if(machinery.keys.d)machinery.screw.targetSpeed=Math.min(5,machinery.screw.targetSpeed+3*dt);
  if(machinery.keys.a||machinery.keys.d){
    if($("screwSpeed"))$("screwSpeed").value=machinery.screw.targetSpeed;
  }
  if(machinery.keys.x)machinery.screw2.targetSpeed=Math.max(-5,machinery.screw2.targetSpeed-3*dt);
  if(machinery.keys.c)machinery.screw2.targetSpeed=Math.min(5,machinery.screw2.targetSpeed+3*dt);
  if(machinery.keys.x||machinery.keys.c){
    if($("screw2Speed"))$("screw2Speed").value=machinery.screw2.targetSpeed;
  }
  if(machinery.keys.g)machinery.screw3.targetSpeed=Math.max(-5,machinery.screw3.targetSpeed-3*dt);
  if(machinery.keys.h)machinery.screw3.targetSpeed=Math.min(5,machinery.screw3.targetSpeed+3*dt);
  if(machinery.keys.g||machinery.keys.h){
    if($("screw3Speed"))$("screw3Speed").value=machinery.screw3.targetSpeed;
  }
  const flywheel=machinery.flywheel;
  flywheel.speed+=(flywheel.targetSpeed-flywheel.speed)*Math.min(1,dt*5);
  flywheel.speed=Math.max(-5,Math.min(5,flywheel.speed));
  flywheel.angle+=flywheel.speed*dt;
  const flywheel2=machinery.flywheel2;
  flywheel2.speed+=(flywheel2.targetSpeed-flywheel2.speed)*Math.min(1,dt*5);
  flywheel2.speed=Math.max(-5,Math.min(5,flywheel2.speed));
  flywheel2.angle+=flywheel2.speed*dt;
  const flywheel3=machinery.flywheel3;
  flywheel3.speed+=(flywheel3.targetSpeed-flywheel3.speed)*Math.min(1,dt*5);
  flywheel3.speed=Math.max(-5,Math.min(5,flywheel3.speed));
  flywheel3.angle+=flywheel3.speed*dt;

  const pumpLever=machinery.screw.targetSpeed;
  const pumpEngaged=Math.abs(pumpLever)>0.35;
  const pumpDirection=pumpLever>=0?1:-1;
  const shaftTorque=Math.abs(machinery.flywheel.speed);
  const shaftTorque2=Math.abs(machinery.flywheel2.speed);
  const shaftTorque3=Math.abs(machinery.flywheel3.speed);
  machinery.screw.speed=pumpEngaged
    ?pumpDirection*Math.min(5,shaftTorque*.9)
    :0;
  machinery.screw.angle+=machinery.screw.speed*dt;
  machinery.screw.targetSpeed=pumpEngaged
    ?pumpDirection*Math.abs(pumpLever)
    :0;
  const pump2Lever=machinery.screw2.targetSpeed;
  const pump2Engaged=Math.abs(pump2Lever)>0.35;
  const pump2Direction=pump2Lever>=0?1:-1;
  machinery.screw2.speed=pump2Engaged
    ?pump2Direction*Math.min(5,shaftTorque2*.9)
    :0;
  machinery.screw2.angle+=machinery.screw2.speed*dt;
  machinery.screw2.targetSpeed=pump2Engaged
    ?pump2Direction*Math.abs(pump2Lever)
    :0;
  if($("flowStatus2")){
    $("flowStatus2").textContent=Math.abs(machinery.screw2.speed)>.35
      ?(machinery.screw2.speed>0?"FLOW FORWARD":"FLOW REVERSE")
      :"FLOW IDLE";
  }
  const pump3Lever=machinery.screw3.targetSpeed;
  const pump3Engaged=Math.abs(pump3Lever)>0.35;
  const pump3Direction=pump3Lever>=0?1:-1;
  machinery.screw3.speed=pump3Engaged
    ?pump3Direction*Math.min(5,shaftTorque3*.9)
    :0;
  machinery.screw3.angle+=machinery.screw3.speed*dt;
  machinery.screw3.targetSpeed=pump3Engaged
    ?pump3Direction*Math.abs(pump3Lever)
    :0;
  if($("flowStatus3")){
    $("flowStatus3").textContent=Math.abs(machinery.screw3.speed)>.35
      ?(machinery.screw3.speed>0?"FLOW FORWARD":"FLOW REVERSE")
      :"FLOW IDLE";
  }
  if($("shaftStatus")){
    if(!pumpEngaged) $("shaftStatus").textContent="SHAFT: PUMP DISENGAGED";
    else if(shaftTorque<.35) $("shaftStatus").textContent="SHAFT: ROTATE FLYWHEEL";
    else $("shaftStatus").textContent="SHAFT: "+Math.round(shaftTorque*20)+"% TORQUE";
  }

  const screw=machinery.screw;
  const pumpActive=Math.abs(screw.speed)>.35;
  if($("flowStatus")){
    $("flowStatus").textContent=pumpActive?(pumpDirection>0?"FLOW FORWARD":"FLOW REVERSE"):"FLOW IDLE";
    $("flowStatus").style.color=pumpActive?(pumpDirection>0?"#347f82":"#a94a3d"):"#777162";
  }
  if(pumpActive){
    const flowCount=pipeParticles.length;
    const wanted=12+Math.round(Math.abs(screw.speed)*2);
    if(flowCount<wanted){
      const particle={progress:Math.random(),size:2+Math.random()*3,phase:Math.random()*6.28};
      initializeWaterParticle(particle,true);pipeParticles.push(particle);
    }
    if(channelParticles.length<wanted){
      const particle={progress:Math.random(),size:2+Math.random()*2.5,phase:Math.random()*6.28};
      initializeWaterParticle(particle,false);channelParticles.push(particle);
    }
  }else if(pipeParticles.length){
    pipeParticles.length=Math.max(0,pipeParticles.length-2);
  }
  const pipeSpeed=.055*Math.abs(screw.speed)*pumpDirection*dt;
  for(const particle of pipeParticles){
    particle.progress+=pipeSpeed;
    if(particle.progress>1.08)particle.progress=-.08;
    if(particle.progress<-.08)particle.progress=1.08;
  }
  const channelSpeed=.11*Math.abs(screw.speed)*pumpDirection*dt;
  for(const particle of channelParticles){
    particle.progress+=channelSpeed;
    if(particle.progress>1.08)particle.progress=-.08;
    if(particle.progress<-.08)particle.progress=1.08;
  }
  updateWaterPhysics(dt,pumpDirection,pumpActive);
  collideWaterParticles(dt,pumpDirection);
  if(screw.speed>.35){
    screw.waterLevel=Math.min(1,screw.waterLevel+screw.speed*screw.transport*dt);
  }else if(screw.speed<-.35){
    screw.waterLevel=Math.max(0,screw.waterLevel+screw.speed*screw.transport*.5*dt);
  }
  if($("cisternFill"))$("cisternFill").style.width=Math.round(screw.waterLevel*100)+"%";
  if(machinery.screw2.speed>.35){
    machinery.screw2.waterLevel=Math.min(1,machinery.screw2.waterLevel+machinery.screw2.speed*machinery.screw2.transport*dt);
  }else if(machinery.screw2.speed<-.35){
    machinery.screw2.waterLevel=Math.max(0,machinery.screw2.waterLevel+machinery.screw2.speed*machinery.screw2.transport*.5*dt);
  }
  if($("cisternFill2"))$("cisternFill2").style.width=Math.round(machinery.screw2.waterLevel*100)+"%";
  if(machinery.screw3.speed>.35){
    machinery.screw3.waterLevel=Math.min(1,machinery.screw3.waterLevel+machinery.screw3.speed*machinery.screw3.transport*dt);
  }else if(machinery.screw3.speed<-.35){
    machinery.screw3.waterLevel=Math.max(0,machinery.screw3.waterLevel+machinery.screw3.speed*machinery.screw3.transport*.5*dt);
  }
  if($("cisternFill3"))$("cisternFill3").style.width=Math.round(machinery.screw3.waterLevel*100)+"%";
  if(levelIndex===0&&screw.waterLevel>=.55&&!world.beginnerReady){
    world.beginnerReady=true;
    if(world.dynamos[0])world.dynamos[0].active=true;
    burst(world.dynamos[0].x,world.dynamos[0].y,"#65b8d5",18);
    showBanner("CISTERN FULL · DYNAMO READY");
    setTimeout(showWin,700);
  }
  if(levelIndex===1&&remainingTime>0&&screw.waterLevel>=.55&&machinery.screw2.waterLevel>=.55&&!winShown){
    winShown=true;
    world.goal.active=true;
    world.dynamos.forEach(d=>d.active=true);
    burst(535,390,"#65b8d5",24);
    showBanner("BOTH CISTERNS FULL · BRIDGE UNLOCKED");
    setTimeout(showWin,700);
  }else if(levelIndex===2&&remainingTime>0&&screw.waterLevel>=.55&&machinery.screw2.waterLevel>=.55&&machinery.screw3.waterLevel>=.55&&!winShown){
    winShown=true;
    world.goal.active=true;
    setTimeout(showWin,700);
  }
  if(screw.speed>.35){
    screwDrops.push({
      progress:Math.random()<.5?0:.18,
      speed:.12+Math.abs(screw.speed)*.018,
      phase:Math.random()*Math.PI*2
    });
    if(screwDrops.length>14)screwDrops.shift();
  }
  for(const drop of screwDrops){
    drop.progress+=drop.speed*dt;
    if(drop.progress>1.08)drop.progress=-.08;
  }
  if(machinery.screw2.speed>.35){
    screw2Drops.push({progress:Math.random()<.5?0:.18,speed:.10+Math.abs(machinery.screw2.speed)*.014,phase:Math.random()*6.28});
    if(screw2Drops.length>12)screw2Drops.shift();
  }
  if(machinery.screw3.speed>.35){
    screw3Drops.push({progress:Math.random()<.5?0:.18,speed:.08+Math.abs(machinery.screw3.speed)*.010,phase:Math.random()*6.28});
    if(screw3Drops.length>10)screw3Drops.shift();
  }
  for(const drop of screw2Drops){
    drop.progress+=drop.speed*dt;
    if(drop.progress>1.08)drop.progress=-.08;
  }
  for(const drop of screw3Drops){
    drop.progress+=drop.speed*dt;
    if(drop.progress>1.08)drop.progress=-.08;
  }
  if(drag!==c){c.vy+=G*dt;c.x+=c.vx*dt;c.y+=c.vy*dt;c.vx*=.995;}
  for(const b of world.boxes){
    if(drag!==b){b.vy+=G*dt;b.x+=b.vx*dt;b.y+=b.vy*dt;b.vx*=.992;}
  }
  for(const r of [...world.platforms,...world.gates,...world.pads]){
    resolveCircleRect(c,r);
    for(const b of world.boxes)if(drag!==b)resolveBoxRect(b,r);
  }
  for(const obstacle of world.obstacles||[]){
    resolveCircleRect(c,{x:obstacle.x-obstacle.w/2,y:obstacle.y-obstacle.h/2,w:obstacle.w,h:obstacle.h});
    for(const b of world.boxes)if(drag!==b)resolveBoxRect(b,{x:obstacle.x-obstacle.w/2,y:obstacle.y-obstacle.h/2,w:obstacle.w,h:obstacle.h});
  }
  for(let i=0;i<world.boxes.length;i++){
    for(let j=i+1;j<world.boxes.length;j++)resolveBoxBox(world.boxes[i],world.boxes[j]);
    resolveBoxBall(world.boxes[i],c);
  }
  if(c.x<c.r){c.x=c.r;c.vx=Math.abs(c.vx)*.3;}
  if(c.x>W-c.r){c.x=W-c.r;c.vx=-Math.abs(c.vx)*.3;}
  if(c.y>H+100)resetBall();

  updatePlate(world.plate);if(world.plate2)updatePlate(world.plate2);
  let open=world.plate.active;if(world.plate2)open=open&&world.plate2.active;
  for(const g of world.gates){g.active=open;const target=g.active?g.openY:g.baseY;g.y+=(target-g.y)*Math.min(1,dt*5);}
  // fallback collision target calculation above because gate openY is an absolute position
  for(const pad of world.pads){
    if(circleRect(c,pad)){c.vy=-520;c.vx+=pad.angle*280;}
  }
  for(const d of world.dynamos){
    d.phase+=dt*3;
    if(Math.hypot(c.x-d.x,c.y-d.y)<48&&!d.active){d.active=true;burst(d.x,d.y,"#65b8d5");showBanner("DYNAMO CHARGED");}
  }
  if(c.x>world.goal.x&&c.x<world.goal.x+world.goal.w&&c.y>world.goal.y&&c.y<world.goal.y+world.goal.h)world.goal.active=true;
  for(let i=particles.length-1;i>=0;i--){
    const p=particles[i];p.vy+=300*dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.life-=dt;if(p.life<=0)particles.splice(i,1);
  }
  if(world.goal.active&&world.dynamos.every(d=>d.active)&&!winShown){winShown=true;setTimeout(showWin,500);}
  updateHud();
}

function showRetry(){
  if(state==="retry")return;
  state="retry";
  playSfx("impact");
  $("retryCistern1").textContent=Math.round(machinery.screw.waterLevel*100)+"%";
  $("retryCistern2").textContent=Math.round(machinery.screw2.waterLevel*100)+"%";
  $("retryCistern3").textContent=Math.round(machinery.screw3.waterLevel*100)+"%";
  $("retryCistern3Wrap").hidden=levelIndex!==2;
  retryModal.classList.add("open");
}

function showWin(){
  if(state==="won")return;state="won";
  playSfx("win");
  const stars=moveCount<=levels[levelIndex].moveLimit?3:moveCount<=levels[levelIndex].moveLimit+2?2:1;
  const cisternPercent=Math.round(machinery.screw.waterLevel*100);
  currentScore=Math.max(100,1000-(moveCount*75)-Math.round(elapsed*8)+(stars*150));
  $("winTitle").textContent=levelIndex===2?"The ascent is complete":"The core is secured";
  $("winDetail").textContent=moveCount+" moves · "+Math.round(elapsed)+" seconds";
  $("winScore").textContent=currentScore.toLocaleString();
  $("winCistern").textContent=cisternPercent+"%";
  $("winTime").textContent=Math.round(elapsed)+"s";
  $("nextButton").textContent=levelIndex===levels.length-1?"RETURN TO CHAMBER 01 →":"NEXT CHAMBER →";
  document.querySelectorAll("#stars span").forEach((s,i)=>s.classList.toggle("off",i>=stars));
  if(!progress.completed.includes(levelIndex))progress.completed.push(levelIndex);
  progress.unlocked=Math.max(progress.unlocked,Math.min(3,levelIndex+2));
  progress.scores[String(levelIndex)]=Math.max(Number(progress.scores[String(levelIndex)]||0),currentScore);
  saveProgress();
  applyLevelLocks();
  modal.classList.add("open");
}

function roundedRect(x,y,w,h,r){
  ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath();
}
function drawPlatform(p){
  ctx.fillStyle="#59625f";ctx.fillRect(p.x,p.y,p.w,p.h);
  ctx.fillStyle="#3f4947";ctx.fillRect(p.x,p.y+p.h-5,p.w,5);
  ctx.fillStyle="#c3aa72";ctx.fillRect(p.x,p.y, p.w, 5);
  ctx.strokeStyle="rgba(23,31,31,.42)";
  ctx.lineWidth=1;
  for(let x=p.x+16;x<p.x+p.w;x+=32){ctx.beginPath();ctx.moveTo(x,p.y+7);ctx.lineTo(x,p.y+p.h-7);ctx.stroke();}
}
function drawPlate(p){
  const y=p.y-p.press*7;ctx.fillStyle=p.active?"#8e3f34":"#ae5a48";ctx.fillRect(p.x,y,p.w,16);
  ctx.fillStyle="#5d3731";ctx.fillRect(p.x+8,y+16,p.w-16,6);
}
function drawDynamo(d){
  ctx.save();ctx.translate(d.x,d.y);ctx.fillStyle=d.active?"#83bdd1":"#a2a393";ctx.strokeStyle=d.active?"#2f7f9e":"#7c8177";ctx.lineWidth=5;
  ctx.beginPath();ctx.arc(0,0,33,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.rotate(d.phase);ctx.strokeStyle=d.active?"#d4edf3":"#71766b";ctx.lineWidth=3;
  for(let i=0;i<4;i++){ctx.rotate(Math.PI/2);ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(25,0);ctx.stroke();}
  ctx.fillStyle=d.active?"#eaf7f7":"#70756b";ctx.beginPath();ctx.arc(0,0,8,0,Math.PI*2);ctx.fill();ctx.restore();
}
function drawBox(b){
  ctx.save();ctx.translate(b.x,b.y);ctx.fillStyle=drag===b?"#c08a57":"#9a7049";ctx.strokeStyle="#594735";ctx.lineWidth=2;
  roundedRect(-b.w/2,-b.h/2,b.w,b.h,3);ctx.fill();ctx.stroke();ctx.strokeStyle="rgba(81,58,38,.55)";
  ctx.beginPath();ctx.moveTo(-b.w/2+8,-b.h/2+8);ctx.lineTo(b.w/2-8,b.h/2-8);ctx.moveTo(b.w/2-8,-b.h/2+8);ctx.lineTo(-b.w/2+8,b.h/2-8);ctx.stroke();
  ctx.fillStyle="#3e3d35";ctx.font="bold 12px Georgia";ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillText(b.label,0,0);ctx.restore();
}
function drawBall(c){
  ctx.save();ctx.translate(c.x,c.y);const g=ctx.createRadialGradient(-8,-10,3,0,0,c.r);g.addColorStop(0,"#d9b58a");g.addColorStop(.55,"#b87a45");g.addColorStop(1,"#75452a");
  ctx.fillStyle=g;ctx.beginPath();ctx.arc(0,0,c.r,0,Math.PI*2);ctx.fill();ctx.strokeStyle="#563824";ctx.lineWidth=3;ctx.stroke();
  ctx.restore();
}
function drawGoal(g){
  ctx.fillStyle=g.active?"#9dbb75":"#777b69";ctx.fillRect(g.x,g.y,g.w,g.h);ctx.fillStyle="#42483e";ctx.fillRect(g.x+8,g.y+12,g.w-16,g.h-12);
  ctx.fillStyle=g.active?"#dce7bd":"#aeb09c";ctx.beginPath();ctx.arc(g.x+g.w/2,g.y+12,12,0,Math.PI*2);ctx.fill();
}
function drawMachineControls(){
  const flywheel=machinery.flywheel;
  ctx.save();
  ctx.translate(flywheel.x,flywheel.y);
  if(Math.abs(flywheel.speed)>0.08){
    ctx.shadowColor="rgba(196,166,108,.85)";
    ctx.shadowBlur=10+Math.abs(flywheel.speed)*2;
  }
  ctx.rotate(flywheel.angle);
  ctx.fillStyle="#4e5a57";
  ctx.strokeStyle="#26312f";
  ctx.lineWidth=7;
  ctx.beginPath();ctx.arc(0,0,flywheel.r,0,Math.PI*2);ctx.fill();ctx.stroke();
  ctx.fillStyle="#9da68f";
  ctx.beginPath();ctx.arc(0,0,32,0,Math.PI*2);ctx.fill();
  ctx.strokeStyle="#c4a66c";ctx.lineWidth=8;
  for(let i=0;i<6;i++){ctx.rotate(Math.PI/3);ctx.beginPath();ctx.moveTo(10,0);ctx.lineTo(50,0);ctx.stroke();}
  ctx.fillStyle="#26312f";ctx.beginPath();ctx.arc(0,0,10,0,Math.PI*2);ctx.fill();
  ctx.restore();

  ctx.fillStyle="#35413f";ctx.fillRect(flywheel.x-72,flywheel.y+64,144,26);
  ctx.fillStyle="#c4a66c";ctx.fillRect(flywheel.x-68,flywheel.y+68,136,6);

  if(levelIndex>=1){
    const flywheel2=machinery.flywheel2;
    ctx.save();
    ctx.translate(flywheel2.x,flywheel2.y);
    if(Math.abs(flywheel2.speed)>0.08){
      ctx.shadowColor="rgba(196,166,108,.85)";
      ctx.shadowBlur=10+Math.abs(flywheel2.speed)*2;
    }
    ctx.rotate(flywheel2.angle);
    ctx.fillStyle="#4e5a57";ctx.strokeStyle="#26312f";ctx.lineWidth=7;
    ctx.beginPath();ctx.arc(0,0,flywheel2.r,0,Math.PI*2);ctx.fill();ctx.stroke();
    ctx.fillStyle="#9da68f";ctx.beginPath();ctx.arc(0,0,32,0,Math.PI*2);ctx.fill();
    ctx.strokeStyle="#c4a66c";ctx.lineWidth=8;
    for(let i=0;i<6;i++){ctx.rotate(Math.PI/3);ctx.beginPath();ctx.moveTo(10,0);ctx.lineTo(50,0);ctx.stroke();}
    ctx.fillStyle="#26312f";ctx.beginPath();ctx.arc(0,0,10,0,Math.PI*2);ctx.fill();
    ctx.restore();
    ctx.fillStyle="#35413f";ctx.fillRect(flywheel2.x-72,flywheel2.y+64,144,26);
    ctx.fillStyle="#c4a66c";ctx.fillRect(flywheel2.x-68,flywheel2.y+68,136,6);
    if(levelIndex===2){
      const flywheel3=machinery.flywheel3;
      ctx.save();ctx.translate(flywheel3.x,flywheel3.y);
      ctx.rotate(flywheel3.angle);
      ctx.fillStyle="#4e5a57";ctx.strokeStyle="#26312f";ctx.lineWidth=7;
      ctx.beginPath();ctx.arc(0,0,flywheel3.r,0,Math.PI*2);ctx.fill();ctx.stroke();
      ctx.fillStyle="#9da68f";ctx.beginPath();ctx.arc(0,0,32,0,Math.PI*2);ctx.fill();
      ctx.strokeStyle="#c4a66c";ctx.lineWidth=8;
      for(let i=0;i<6;i++){ctx.rotate(Math.PI/3);ctx.beginPath();ctx.moveTo(10,0);ctx.lineTo(50,0);ctx.stroke();}
      ctx.fillStyle="#26312f";ctx.beginPath();ctx.arc(0,0,10,0,Math.PI*2);ctx.fill();ctx.restore();
      ctx.fillStyle="#35413f";ctx.fillRect(flywheel3.x-72,flywheel3.y+64,144,26);
      ctx.fillStyle="#c4a66c";ctx.fillRect(flywheel3.x-68,flywheel3.y+68,136,6);
    }
  }

  const screw=machinery.screw;
  ctx.save();
  ctx.translate(screw.x,screw.y);
  ctx.rotate(-.58);

  ctx.fillStyle="#61706c";
  ctx.strokeStyle="#2f3b39";
  ctx.lineWidth=6;
  roundedRect(-132,-28,264,56,28);
  ctx.fill();ctx.stroke();

  ctx.fillStyle="#91a8a3";
  ctx.beginPath();ctx.ellipse(0,0,124,20,0,0,Math.PI*2);ctx.fill();

  ctx.strokeStyle="#d6bd75";
  ctx.lineWidth=9;
  ctx.lineCap="round";
  for(let strand=0;strand<3;strand++){
    ctx.beginPath();
    for(let x=-116;x<=116;x+=4){
      const phase=screw.angle*1.7+x*.105+strand*Math.PI*2/3;
      const y=Math.sin(phase)*20;
      if(x===-116)ctx.moveTo(x,y);else ctx.lineTo(x,y);
    }
    ctx.stroke();
  }

  ctx.strokeStyle="#35433f";ctx.lineWidth=10;
  ctx.beginPath();ctx.moveTo(-132,0);ctx.lineTo(132,0);ctx.stroke();
  ctx.fillStyle="#26312f";
  ctx.beginPath();ctx.arc(-132,0,13,0,Math.PI*2);ctx.fill();
  ctx.beginPath();ctx.arc(132,0,13,0,Math.PI*2);ctx.fill();

  ctx.fillStyle="#56aeb5";
  if(screw.speed>.35){
    ctx.globalAlpha=.85;
    for(const drop of screwDrops){
      if(drop.progress<0||drop.progress>1)continue;
      const x=-120+drop.progress*240;
      const y=Math.sin(drop.phase+screw.angle*2)*12;
      ctx.beginPath();ctx.ellipse(x,y,5,8,0,0,Math.PI*2);ctx.fill();
    }
    ctx.globalAlpha=1;
  }
  ctx.restore();

  ctx.fillStyle="#3d4a47";
  ctx.fillRect(485,610,150,28);
  ctx.fillStyle="#20808a";
  ctx.fillRect(485,590,150,20);
  ctx.fillStyle="rgba(205,248,244,.75)";
  ctx.fillRect(490,596,140,4);

  ctx.fillStyle="#4b5855";
  ctx.fillRect(748,390,150,58);
  ctx.fillStyle="#7a8984";
  ctx.fillRect(758,400,130,48);
  const cisternHeight=40*screw.waterLevel;
  ctx.fillStyle="#58aeb1";
  ctx.fillRect(763,445-cisternHeight,120,cisternHeight);
  ctx.fillStyle="rgba(218,249,244,.8)";
  ctx.fillRect(768,440-cisternHeight,110,4);
  ctx.strokeStyle="#26312f";ctx.lineWidth=5;
  ctx.strokeRect(748,390,150,58);

  if(levelIndex>=1){
    const screw2=machinery.screw2;
    ctx.save();
    ctx.translate(screw2.x,screw2.y);
    ctx.rotate(-.58);
    ctx.fillStyle="#61706c";ctx.strokeStyle="#2f3b39";ctx.lineWidth=6;
    roundedRect(-132,-28,264,56,28);ctx.fill();ctx.stroke();
    ctx.fillStyle="#91a8a3";
    ctx.beginPath();ctx.ellipse(0,0,124,20,0,0,Math.PI*2);ctx.fill();
    ctx.strokeStyle="#d6bd75";ctx.lineWidth=9;ctx.lineCap="round";
    for(let strand=0;strand<3;strand++){
      ctx.beginPath();
      for(let x=-116;x<=116;x+=4){
        const phase=screw2.angle*1.7+x*.105+strand*Math.PI*2/3;
        const y=Math.sin(phase)*20;
        if(x===-116)ctx.moveTo(x,y);else ctx.lineTo(x,y);
      }
      ctx.stroke();
    }
    ctx.restore();

    ctx.fillStyle="#4b5855";
    ctx.fillRect(935,390,150,58);
    ctx.fillStyle="#7a8984";ctx.fillRect(945,400,130,48);
    const cisternHeight2=40*screw2.waterLevel;
    ctx.fillStyle="#58aeb1";
    ctx.fillRect(950,445-cisternHeight2,120,cisternHeight2);
    ctx.fillStyle="rgba(218,249,244,.8)";
    ctx.fillRect(955,440-cisternHeight2,110,4);
    ctx.strokeStyle="#26312f";ctx.lineWidth=5;
    ctx.strokeRect(935,390,150,58);
    ctx.fillStyle="#56aeb5";
    for(const drop of screw2Drops){
      if(drop.progress<0||drop.progress>1)continue;
      const x=835-120+drop.progress*240;
      const y=430+Math.sin(drop.phase+screw2.angle*2)*12;
      ctx.beginPath();ctx.ellipse(x,y,4,6,0,0,Math.PI*2);ctx.fill();
    }
    if(levelIndex===2){
      const screw3=machinery.screw3;
      ctx.save();ctx.translate(screw3.x,screw3.y);ctx.rotate(-.58);
      ctx.fillStyle="#61706c";ctx.strokeStyle="#2f3b39";ctx.lineWidth=6;
      roundedRect(-132,-28,264,56,28);ctx.fill();ctx.stroke();
      ctx.fillStyle="#91a8a3";ctx.beginPath();ctx.ellipse(0,0,124,20,0,0,Math.PI*2);ctx.fill();
      ctx.strokeStyle="#d6bd75";ctx.lineWidth=9;
      for(let strand=0;strand<3;strand++){
        ctx.beginPath();
        for(let x=-116;x<=116;x+=4){
          const phase=screw3.angle*1.7+x*.105+strand*Math.PI*2/3;
          const y=Math.sin(phase)*20;
          if(x===-116)ctx.moveTo(x,y);else ctx.lineTo(x,y);
        }
        ctx.stroke();
      }
      ctx.restore();
      ctx.fillStyle="#4b5855";ctx.fillRect(1020,390,150,58);
      ctx.fillStyle="#7a8984";ctx.fillRect(1030,400,130,48);
      const cisternHeight3=40*screw3.waterLevel;
      ctx.fillStyle="#58aeb1";ctx.fillRect(1035,445-cisternHeight3,120,cisternHeight3);
      ctx.fillStyle="rgba(218,249,244,.8)";ctx.fillRect(1040,440-cisternHeight3,110,4);
      ctx.strokeStyle="#26312f";ctx.lineWidth=5;ctx.strokeRect(1020,390,150,58);
      ctx.fillStyle="#56aeb5";
      for(const drop of screw3Drops){
        if(drop.progress<0||drop.progress>1)continue;
        const x=970-120+drop.progress*240;
        const y=430+Math.sin(drop.phase+screw3.angle*2)*12;
        ctx.beginPath();ctx.ellipse(x,y,3,5,0,0,Math.PI*2);ctx.fill();
      }
    }
  }
}
function pipeFlowPoint(progress){
  progress=Math.max(0,Math.min(1,progress));
  if(progress<.28){
    const t=progress/.28;
    return{x:170+t*240,y:218};
  }
  if(progress<.68){
    const t=(progress-.28)/.40;
    const u=1-t;
    return{x:u*u*410+2*u*t*540+t*t*540,y:u*u*218+2*u*t*218+t*t*350};
  }
  const t=(progress-.68)/.32;
  return{x:540,y:350+t*260};
}
function channelFlowPoint(progress){
  progress=Math.max(0,Math.min(1,progress));
  return{x:38+Math.sin(progress*Math.PI*3)*10,y:608-progress*350};
}
function initializeWaterParticle(particle,isPipe){
  const point=isPipe?pipeFlowPoint(particle.progress):channelFlowPoint(particle.progress);
  particle.x=point.x;
  particle.y=point.y;
  particle.vx=0;
  particle.vy=0;
  particle.angularVelocity=(Math.random()-.5)*3;
  particle.angle=Math.random()*Math.PI*2;
  particle.cooldown=0;
}
function updateWaterPhysics(dt,pumpDirection,pumpActive){
  const pumpStrength=pumpActive?Math.abs(machinery.screw.speed):0;
  for(const particle of pipeParticles){
    if(particle.vx===undefined||particle.x===undefined)initializeWaterParticle(particle,true);
    const point=pipeFlowPoint(particle.progress);
    const ahead=pipeFlowPoint(Math.max(0,Math.min(1,particle.progress+pumpDirection*.01)));
    const dx=ahead.x-point.x,dy=ahead.y-point.y;
    const length=Math.hypot(dx,dy)||1;
    const pumpSpeed=45+pumpStrength*22;
    const targetVx=pumpActive?dx/length*pumpSpeed*pumpDirection:particle.vx*.94;
    const targetVy=pumpActive?dy/length*pumpSpeed*pumpDirection:particle.vy;
    particle.vx+=(targetVx-particle.vx)*Math.min(1,dt*4.5);
    particle.vy+=(targetVy-particle.vy)*Math.min(1,dt*4.5);
    particle.vy+=58*dt;
    particle.vx*=Math.pow(.992,dt*60);
    particle.vy*=Math.pow(.996,dt*60);
    particle.x+=particle.vx*dt;
    particle.y+=particle.vy*dt;
    particle.angle+=particle.angularVelocity*dt;
  }

  for(const particle of channelParticles){
    if(particle.vx===undefined||particle.x===undefined)initializeWaterParticle(particle,false);
    const point=channelFlowPoint(particle.progress);
    const ahead=channelFlowPoint(Math.max(0,Math.min(1,particle.progress+pumpDirection*.01)));
    const dx=ahead.x-point.x,dy=ahead.y-point.y;
    const length=Math.hypot(dx,dy)||1;
    const pumpSpeed=28+pumpStrength*14;
    const targetVx=pumpActive?dx/length*pumpSpeed*pumpDirection:particle.vx*.92;
    const targetVy=pumpActive?dy/length*pumpSpeed*pumpDirection:particle.vy;
    particle.vx+=(targetVx-particle.vx)*Math.min(1,dt*3.8);
    particle.vy+=(targetVy-particle.vy)*Math.min(1,dt*3.8);
    particle.vy+=70*dt;
    particle.vx*=Math.pow(.991,dt*60);
    particle.vy*=Math.pow(.995,dt*60);
    particle.x+=particle.vx*dt;
    particle.y+=particle.vy*dt;
    particle.angle+=particle.angularVelocity*dt;
  }
}
function drawWaterFlow(){
  ctx.save();
  ctx.fillStyle="#d9fbf6";
  ctx.shadowColor="rgba(121,220,219,.9)";
  ctx.shadowBlur=5;
  for(const particle of pipeParticles){
    if(particle.progress<0||particle.progress>1)continue;
    ctx.globalAlpha=.72;
    ctx.save();
    ctx.translate(particle.x,particle.y);
    ctx.rotate(particle.angle||0);
    ctx.beginPath();
    ctx.arc(0,0,particle.size,0,Math.PI*2);
    ctx.fill();
    ctx.restore();
  }
  ctx.shadowBlur=3;
  for(const particle of channelParticles){
    if(particle.progress<0||particle.progress>1)continue;
    ctx.globalAlpha=.65;
    ctx.save();
    ctx.translate(particle.x,particle.y);
    ctx.rotate(particle.angle||0);
    ctx.beginPath();
    ctx.ellipse(0,0,particle.size*1.7,particle.size*.75,0,0,Math.PI*2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  const screw=machinery.screw;
  if(Math.abs(screw.speed)>.35){
    ctx.save();
    ctx.strokeStyle="rgba(198,247,241,.9)";
    ctx.lineWidth=3;
    ctx.setLineDash([8,10]);
    ctx.lineDashOffset=-elapsed*Math.abs(screw.speed)*18*(screw.speed>=0?1:-1);
    ctx.beginPath();
    ctx.moveTo(690,480);
    ctx.quadraticCurveTo(760,470,820,420);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }
}
function drawIndustrialEnvironment(){
  const time=elapsed;

  ctx.fillStyle="#9caeaa";ctx.fillRect(0,0,W,H);
  ctx.fillStyle="#b9c5bd";ctx.fillRect(0,0,W,210);

  ctx.fillStyle="#7f9188";
  ctx.beginPath();ctx.moveTo(0,210);ctx.lineTo(150,115);ctx.lineTo(310,210);ctx.lineTo(460,105);ctx.lineTo(650,210);ctx.lineTo(830,125);ctx.lineTo(1100,210);ctx.closePath();ctx.fill();
  ctx.fillStyle="rgba(61,76,71,.38)";
  ctx.beginPath();ctx.moveTo(0,210);ctx.lineTo(150,115);ctx.lineTo(250,210);ctx.lineTo(460,105);ctx.lineTo(560,210);ctx.closePath();ctx.fill();

  ctx.fillStyle="#44514f";
  ctx.fillRect(0,0,170,610);
  ctx.fillStyle="#303b3a";ctx.fillRect(28,55,142,555);
  ctx.fillStyle="#66746f";
  for(let y=75;y<560;y+=70){ctx.fillRect(28,y,142,12);ctx.fillStyle="#3a4644";ctx.fillRect(28,y+12,142,28);ctx.fillStyle="#66746f";}

  ctx.fillStyle="#1d777b";
  ctx.fillRect(0,238,105,372);
  ctx.fillStyle="#58aeb1";
  ctx.fillRect(0,238,20,372);
  if(levelIndex===1){
    ctx.fillStyle="#257f82";ctx.fillRect(105,590,220,20);
    ctx.fillStyle="#58aeb1";ctx.fillRect(105,590,220,8);
    ctx.strokeStyle="rgba(220,248,237,.75)";ctx.lineWidth=3;
    for(let x=115;x<320;x+=22){
      ctx.beginPath();ctx.moveTo(x,600);ctx.quadraticCurveTo(x+8,592,x+16,600);ctx.stroke();
    }
  }
  if(levelIndex===2){
    ctx.fillStyle="#257f82";
    ctx.fillRect(105,590,220,20);ctx.fillRect(325,565,220,20);ctx.fillRect(545,590,220,20);
    ctx.fillStyle="#58aeb1";
    ctx.fillRect(105,590,220,8);ctx.fillRect(325,565,220,8);ctx.fillRect(545,590,220,8);
    ctx.strokeStyle="rgba(220,248,237,.75)";ctx.lineWidth=3;
    for(let x=115;x<755;x+=22){
      const y=x<325?600:x<545?575:600;
      ctx.beginPath();ctx.moveTo(x,y);ctx.quadraticCurveTo(x+8,y-8,x+16,y);ctx.stroke();
    }
  }
  ctx.strokeStyle="rgba(220,248,237,.7)";
  ctx.lineWidth=3;
  for(let y=252;y<610;y+=34){
    ctx.beginPath();ctx.moveTo(8,y);ctx.quadraticCurveTo(18,y-8,28,y);ctx.stroke();
  }

  ctx.fillStyle="#303a39";ctx.fillRect(820,0,18,610);ctx.fillRect(1080,0,20,610);
  ctx.fillStyle="#69716c";
  ctx.fillRect(838,72,242,16);ctx.fillRect(838,188,242,16);ctx.fillRect(838,304,242,16);

  ctx.lineCap="round";
  ctx.strokeStyle="#3c4846";ctx.lineWidth=34;
  ctx.beginPath();ctx.moveTo(170,218);ctx.lineTo(410,218);ctx.quadraticCurveTo(540,218,540,350);ctx.lineTo(540,610);ctx.stroke();
  ctx.strokeStyle="#78827d";ctx.lineWidth=24;
  ctx.beginPath();ctx.moveTo(170,218);ctx.lineTo(410,218);ctx.quadraticCurveTo(540,218,540,350);ctx.lineTo(540,610);ctx.stroke();
  ctx.strokeStyle="#8fc2c1";ctx.lineWidth=12;
  ctx.beginPath();ctx.moveTo(170,218);ctx.lineTo(410,218);ctx.quadraticCurveTo(540,218,540,350);ctx.lineTo(540,610);ctx.stroke();
  ctx.setLineDash([18,16]);ctx.lineDashOffset=-time*28;
  ctx.strokeStyle="rgba(214,246,238,.75)";ctx.lineWidth=4;
  ctx.beginPath();ctx.moveTo(170,218);ctx.lineTo(410,218);ctx.quadraticCurveTo(540,218,540,350);ctx.lineTo(540,610);ctx.stroke();
  ctx.setLineDash([]);ctx.lineCap="butt";

  ctx.strokeStyle="#9c9d82";ctx.lineWidth=8;
  ctx.beginPath();ctx.moveTo(440,610);ctx.lineTo(440,490);ctx.quadraticCurveTo(440,430,500,430);ctx.stroke();
  ctx.fillStyle="#4d5956";
  for(let y=445;y<610;y+=48){ctx.beginPath();ctx.arc(440,y,14,0,Math.PI*2);ctx.fill();ctx.strokeStyle="#b0a584";ctx.stroke();}

  ctx.fillStyle="#34413f";
  ctx.fillRect(905,355,160,255);
  ctx.fillStyle="#5d6965";
  ctx.fillRect(925,375,120,235);
  ctx.strokeStyle="#9ca08d";ctx.lineWidth=3;
  for(let x=940;x<1035;x+=30){ctx.beginPath();ctx.moveTo(x,375);ctx.lineTo(x,610);ctx.stroke();}

  ctx.fillStyle="#d0ba82";
  ctx.fillRect(760,470,145,140);
  ctx.fillStyle="#66716d";
  ctx.fillRect(745,455,175,18);
  ctx.fillStyle="#303938";
  ctx.fillRect(790,510,85,100);
  ctx.fillStyle="#9ec2ba";
  ctx.fillRect(800,520,65,38);

  ctx.fillStyle="#26312f";
  ctx.fillRect(310,82,112,18);ctx.fillRect(322,100,88,52);
  ctx.fillStyle="#d1a55e";
  ctx.fillRect(338,112,56,30);

  ctx.strokeStyle="rgba(226,222,185,.75)";
  ctx.lineWidth=2;
  for(let x=190;x<785;x+=55){
    ctx.beginPath();ctx.moveTo(x,610);ctx.lineTo(x,590);ctx.stroke();
  }
  drawMachineControls();
  drawWaterFlow();
}
function draw(){
  ctx.clearRect(0,0,W,H);
  drawIndustrialEnvironment();
  world.platforms.forEach(drawPlatform);
  for(const obstacle of world.obstacles||[]){
    ctx.save();
    ctx.translate(obstacle.x,obstacle.y);
    ctx.fillStyle="#694d3d";
    ctx.strokeStyle="#2f3533";
    ctx.lineWidth=4;
    ctx.fillRect(-obstacle.w/2,-obstacle.h/2,obstacle.w,obstacle.h);
    ctx.strokeRect(-obstacle.w/2,-obstacle.h/2,obstacle.w,obstacle.h);
    ctx.strokeStyle="#c4a66c";
    ctx.lineWidth=3;
    ctx.beginPath();
    ctx.moveTo(-obstacle.w/2+8,-obstacle.h/2+8);
    ctx.lineTo(obstacle.w/2-8,obstacle.h/2-8);
    ctx.moveTo(obstacle.w/2-8,-obstacle.h/2+8);
    ctx.lineTo(-obstacle.w/2+8,obstacle.h/2-8);
    ctx.stroke();
    ctx.restore();
  }
  for(const g of world.gates){ctx.fillStyle="#9b4b40";ctx.fillRect(g.x,g.y,g.w,g.h);ctx.fillStyle="#623a35";ctx.fillRect(g.x+5,g.y+8,3,g.h-16);}
  for(const p of world.pads){ctx.save();ctx.translate(p.x+p.w/2,p.y+p.h/2);ctx.rotate(p.angle);ctx.fillStyle="#6e8e92";roundedRect(-p.w/2,-p.h/2,p.w,p.h,4);ctx.fill();ctx.restore();}
  drawPlate(world.plate);if(world.plate2)drawPlate(world.plate2);
  world.dynamos.forEach(drawDynamo);world.boxes.forEach(drawBox);drawBall(world.ball);drawGoal(world.goal);
  if(levelIndex>0){
    const fogProgress=Math.min(.42,elapsed/180*.42);
    ctx.save();
    ctx.globalCompositeOperation="source-over";
    for(let i=0;i<7;i++){
      const x=((elapsed*(8+i*2)+i*190)%1300)-100;
      const y=80+(i%3)*62+Math.sin(elapsed*.3+i)*18;
      ctx.fillStyle="rgba(224,230,219,"+(fogProgress*.7)+")";
      ctx.beginPath();
      ctx.ellipse(x,y,150+i*12,34+i*5,0,0,Math.PI*2);
      ctx.fill();
    }
    ctx.restore();
  }
  for(const p of particles){ctx.globalAlpha=Math.min(1,p.life*2);ctx.fillStyle=p.color;ctx.beginPath();ctx.arc(p.x,p.y,3,0,Math.PI*2);ctx.fill();}
  ctx.globalAlpha=1;if(state==="paused"){ctx.fillStyle="rgba(232,226,210,.72)";ctx.fillRect(0,0,W,H);}
}
function loop(now){
  const dt=Math.min(.032,(now-lastTime)/1000);lastTime=now;if(state==="playing")update(dt);draw();requestAnimationFrame(loop);
}

loadLevel(0);
state="menu";
requestAnimationFrame(loop);
