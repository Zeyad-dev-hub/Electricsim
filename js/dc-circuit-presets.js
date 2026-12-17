(function(root){
    'use strict';const D=typeof module!=='undefined'?require('./dc-circuit-model.js'):root.DCCircuit;
    function fixture(definitions,positions={}){
        const doc=D.blank(),nodes=new Map();
        function node(name){if(!nodes.has(name)){const i=nodes.size;const j={id:`node-${name}`,position:positions[name]||{x:160+(i%4)*180,y:120+Math.floor(i/4)*240}};nodes.set(name,j);doc.junctions.push(j);}return nodes.get(name);}
        definitions.forEach(([label,type,a,b,value,extra={}],i)=>{const pa=node(a).position,pb=node(b).position,c=D.component(type,(pa.x+pb.x)/2,(pa.y+pb.y)/2,label);c.id=label;c.terminals=[`${label}:a`,`${label}:b`];c.value=value;Object.assign(c,extra);c.rotation=pa.x===pb.x?90:0;doc.components.push(c);D.wire(doc,`${label}:a`,node(a).id);D.wire(doc,`${label}:b`,node(b).id);});
        if(nodes.has('0'))doc.referenceEndpoints=[nodes.get('0').id];return doc;
    }
    function place(doc,id,type,x,y,rotation,value,extra={}){
        const c=D.component(type,x,y,id);c.id=id;
        if(type==='transformer')c.terminals=['p1','p2','s1','s2'].map(s=>`${id}:${s}`);
        else if(type==='potentiometer')c.terminals=['a','b','w'].map(s=>`${id}:${s}`);
        else if(type==='npn'||type==='pnp')c.terminals=['b','c','e'].map(s=>`${id}:${s}`);
        else if(type==='nmos'||type==='pmos')c.terminals=['g','d','s'].map(s=>`${id}:${s}`);
        else if(type==='seg7_led')c.terminals=['a','b','c','d','e','f','g','com'].map(s=>`${id}:${s}`);
        else c.terminals=[`${id}:a`,`${id}:b`];
        c.value=value;c.rotation=rotation;Object.assign(c,extra);doc.components.push(c);return c;
    }
    function junc(doc,id,x,y){const j={id,position:{x,y}};doc.junctions.push(j);return j;}
    function makeHalfWave(){
        const doc=D.blank();
        const ac=place(doc,'AC1','ac',-240,0,90,10,{frequency:0.5});
        const d1=place(doc,'D1','diode',0,-144,0,.7);
        const r1=place(doc,'R1','resistor',240,0,90,5000);
        D.wire(doc,ac.terminals[0],d1.terminals[0]);
        D.wire(doc,d1.terminals[1],r1.terminals[0]);
        D.wire(doc,r1.terminals[1],ac.terminals[1]);
        doc.referenceEndpoints.push(ac.terminals[1]);
        return doc;
    }
    function makeFullWaveBridge(){
        const doc=D.blank();
        // Classic 4-diode diamond bridge (no center tap) using 45° / 135° diode orientations!
        const ac=place(doc,'AC1','ac',-360,0,90,12,{frequency:0.5});
        const nTop={id:'node-ac-top',position:{x:0,y:-168}};
        const nBot={id:'node-ac-bot',position:{x:0,y:168}};
        const nLeft={id:'node-dc-neg',position:{x:-168,y:0}};
        const nRight={id:'node-dc-pos',position:{x:168,y:0}};
        doc.junctions.push(nTop,nBot,nLeft,nRight);
        // D1: top AC node -> right (+) DC node (45°)
        const d1=place(doc,'D1','diode',84,-84,45,.7);
        // D2: bottom AC node -> right (+) DC node (-45° / 315°)
        const d2=place(doc,'D2','diode',84,84,315,.7);
        // D3: left (-) DC node -> top AC node (-45° / 315°)
        const d3=place(doc,'D3','diode',-84,-84,315,.7);
        // D4: left (-) DC node -> bottom AC node (45°)
        const d4=place(doc,'D4','diode',-84,84,45,.7);
        const rLoad=place(doc,'R1','resistor',432,-72,90,5000);
        D.wire(doc,d1.terminals[0],nTop.id);D.wire(doc,d1.terminals[1],nRight.id);
        D.wire(doc,d2.terminals[0],nBot.id);D.wire(doc,d2.terminals[1],nRight.id);
        D.wire(doc,d3.terminals[0],nLeft.id);D.wire(doc,d3.terminals[1],nTop.id);
        D.wire(doc,d4.terminals[0],nLeft.id);D.wire(doc,d4.terminals[1],nBot.id);
        D.wire(doc,ac.terminals[0],nTop.id,[{x:-360,y:-240},{x:0,y:-240}]);
        D.wire(doc,ac.terminals[1],nBot.id,[{x:-360,y:240},{x:0,y:240}]);
        D.wire(doc,nRight.id,rLoad.terminals[0],[{x:312,y:0},{x:312,y:-168},{x:432,y:-168}]);
        D.wire(doc,rLoad.terminals[1],nLeft.id,[{x:432,y:288},{x:-168,y:288}]);
        doc.referenceEndpoints.push(nLeft.id);
        return doc;
    }
    function makeFullWaveFiltered(){
        const doc=makeFullWaveBridge();
        const rLoad=doc.components.find(c=>c.id==='R1');
        const nTopLoad={id:'node-load-top',position:{x:432,y:-168}};
        const nBotLoad={id:'node-load-bot',position:{x:432,y:288}};
        doc.junctions.push(nTopLoad,nBotLoad);
        // Rewire R1 through explicit top/bottom load rail junctions so C1 sits cleanly in parallel
        doc.wires=doc.wires.filter(w=>w.toEndpoint!==rLoad.terminals[0]&&w.fromEndpoint!==rLoad.terminals[1]);
        D.wire(doc,'node-dc-pos',nTopLoad.id,[{x:312,y:0},{x:312,y:-168}]);
        D.wire(doc,nTopLoad.id,rLoad.terminals[0]);
        D.wire(doc,rLoad.terminals[1],nBotLoad.id);
        D.wire(doc,nBotLoad.id,'node-dc-neg',[{x:-168,y:288}]);
        const cFilter=place(doc,'C1','capacitor',576,-72,90,0.001);
        D.wire(doc,nTopLoad.id,cFilter.terminals[0],[{x:576,y:-168}]);
        D.wire(doc,cFilter.terminals[1],nBotLoad.id,[{x:576,y:288}]);
        return doc;
    }
    function makeTransformerStepUp(){
        const doc=D.blank();
        const ac=place(doc,'AC1','ac',-240,0,90,10,{frequency:0.5});
        const tr=place(doc,'T1','transformer',0,0,0,0,{turnsPrimary:1,turnsSecondary:5});
        const rLoad=place(doc,'R1','resistor',240,0,90,250);
        D.wire(doc,ac.terminals[0],tr.terminals[0]);
        D.wire(doc,ac.terminals[1],tr.terminals[1]);
        D.wire(doc,tr.terminals[2],rLoad.terminals[0]);
        D.wire(doc,tr.terminals[3],rLoad.terminals[1]);
        doc.referenceEndpoints.push(ac.terminals[1],tr.terminals[3]);
        return doc;
    }
    function makeRCChargeDischarge(){
        const doc=D.blank();
        const ns=junc(doc,'node-s',96,120);
        const na=junc(doc,'node-a',312,120);
        const nb=junc(doc,'node-b',552,120);
        const nd=junc(doc,'node-d',792,120);
        const n0=junc(doc,'node-0',552,408);
        const v1=place(doc,'V1','voltage',96,264,90,9);
        const s1=place(doc,'S1','switch',216,120,0,0,{closed:true});
        const r1=place(doc,'R1','resistor',432,120,0,1000);
        const c1=place(doc,'C1','capacitor',552,264,90,.001);
        const s2=place(doc,'S2','switch',672,120,0,0,{closed:false});
        const r2=place(doc,'R2','resistor',792,264,90,1000);
        D.wire(doc,v1.terminals[0],ns.id);
        D.wire(doc,v1.terminals[1],n0.id);
        D.wire(doc,s1.terminals[0],ns.id);
        D.wire(doc,s1.terminals[1],na.id);
        D.wire(doc,r1.terminals[0],na.id);
        D.wire(doc,r1.terminals[1],nb.id);
        D.wire(doc,c1.terminals[0],nb.id);
        D.wire(doc,c1.terminals[1],n0.id);
        D.wire(doc,s2.terminals[0],nb.id);
        D.wire(doc,s2.terminals[1],nd.id);
        D.wire(doc,r2.terminals[0],nd.id);
        D.wire(doc,r2.terminals[1],n0.id);
        doc.referenceEndpoints=[n0.id];
        return doc;
    }
    function makeRCLamp(){
        const doc=D.blank();
        const ns=junc(doc,'node-s',96,120);
        const na=junc(doc,'node-a',312,120);
        const nb=junc(doc,'node-b',552,120);
        const nd=junc(doc,'node-d',792,120);
        const n0=junc(doc,'node-0',552,408);
        const v1=place(doc,'V1','voltage',96,264,90,12);
        const s1=place(doc,'S1','switch',216,120,0,0,{closed:true});
        const r1=place(doc,'R1','resistor',432,120,0,100);
        const c1=place(doc,'C1','capacitor',552,264,90,.01);
        const s2=place(doc,'S2','switch',672,120,0,0,{closed:false});
        const l1=place(doc,'L1','lamp',792,264,90,100);
        D.wire(doc,v1.terminals[0],ns.id);
        D.wire(doc,v1.terminals[1],n0.id);
        D.wire(doc,s1.terminals[0],ns.id);
        D.wire(doc,s1.terminals[1],na.id);
        D.wire(doc,r1.terminals[0],na.id);
        D.wire(doc,r1.terminals[1],nb.id);
        D.wire(doc,c1.terminals[0],nb.id);
        D.wire(doc,c1.terminals[1],n0.id);
        D.wire(doc,s2.terminals[0],nb.id);
        D.wire(doc,s2.terminals[1],nd.id);
        D.wire(doc,l1.terminals[0],nd.id);
        D.wire(doc,l1.terminals[1],n0.id);
        doc.referenceEndpoints=[n0.id];
        return doc;
    }
    function makeRCLadder(){
        const doc=D.blank();
        const ns=junc(doc,'node-s',96,120);
        const na=junc(doc,'node-a',312,120);
        const nb=junc(doc,'node-b',552,120);
        const nc=junc(doc,'node-c',792,120);
        const ng=junc(doc,'node-g',312,408);
        const n0=junc(doc,'node-0',552,408);
        const v1=place(doc,'V1','voltage',96,264,90,10);
        const s1=place(doc,'S1','switch',216,120,0,0,{closed:true});
        const s2=place(doc,'S2','switch',312,264,90,0,{closed:false});
        const r1=place(doc,'R1','resistor',432,120,0,1000);
        const c1=place(doc,'C1','capacitor',552,264,90,.001);
        const r2=place(doc,'R2','resistor',672,120,0,1000);
        const c2=place(doc,'C2','capacitor',792,264,90,.001);
        D.wire(doc,v1.terminals[0],ns.id);
        D.wire(doc,v1.terminals[1],ng.id);
        D.wire(doc,s1.terminals[0],ns.id);
        D.wire(doc,s1.terminals[1],na.id);
        D.wire(doc,s2.terminals[0],na.id);
        D.wire(doc,s2.terminals[1],ng.id);
        D.wire(doc,ng.id,n0.id);
        D.wire(doc,r1.terminals[0],na.id);
        D.wire(doc,r1.terminals[1],nb.id);
        D.wire(doc,c1.terminals[0],nb.id);
        D.wire(doc,c1.terminals[1],n0.id);
        D.wire(doc,r2.terminals[0],nb.id);
        D.wire(doc,r2.terminals[1],nc.id);
        D.wire(doc,c2.terminals[0],nc.id);
        D.wire(doc,c2.terminals[1],n0.id);
        doc.referenceEndpoints=[n0.id];
        return doc;
    }
    function makeOhm(){
        const doc=D.blank();
        const na=junc(doc,'node-a',144,120);
        const nb=junc(doc,'node-b',528,120);
        const n0=junc(doc,'node-0',528,408);
        const v1=place(doc,'V1','voltage',144,264,90,12);
        const s1=place(doc,'S1','switch',336,120,0,0,{closed:true});
        const r1=place(doc,'R1','resistor',528,264,90,300);
        D.wire(doc,v1.terminals[0],na.id);
        D.wire(doc,v1.terminals[1],n0.id);
        D.wire(doc,s1.terminals[0],na.id);
        D.wire(doc,s1.terminals[1],nb.id);
        D.wire(doc,r1.terminals[0],nb.id);
        D.wire(doc,r1.terminals[1],n0.id);
        doc.referenceEndpoints=[n0.id];
        return doc;
    }
    function makeSeries(){
        const doc=D.blank();
        const na=junc(doc,'node-a',144,120);
        const nb=junc(doc,'node-b',576,120);
        const n0=junc(doc,'node-0',576,408);
        const v1=place(doc,'V1','voltage',144,264,90,12);
        const r1=place(doc,'R1','resistor',360,120,0,100);
        const r2=place(doc,'R2','resistor',576,264,90,200);
        D.wire(doc,v1.terminals[0],na.id);
        D.wire(doc,v1.terminals[1],n0.id);
        D.wire(doc,r1.terminals[0],na.id);
        D.wire(doc,r1.terminals[1],nb.id);
        D.wire(doc,r2.terminals[0],nb.id);
        D.wire(doc,r2.terminals[1],n0.id);
        doc.referenceEndpoints=[n0.id];
        return doc;
    }
    function makeParallel(){
        const doc=D.blank();
        const na=junc(doc,'node-a',384,120);
        const n0=junc(doc,'node-0',384,408);
        const v1=place(doc,'V1','voltage',192,264,90,12);
        const r1=place(doc,'R1','resistor',384,264,90,100);
        const r2=place(doc,'R2','resistor',576,264,90,200);
        D.wire(doc,v1.terminals[0],na.id);
        D.wire(doc,v1.terminals[1],n0.id);
        D.wire(doc,r1.terminals[0],na.id);
        D.wire(doc,r1.terminals[1],n0.id);
        D.wire(doc,r2.terminals[0],na.id);
        D.wire(doc,r2.terminals[1],n0.id);
        doc.referenceEndpoints=[n0.id];
        return doc;
    }
    function makeCurrentDivider(){
        const doc=D.blank();
        const na=junc(doc,'node-a',384,120);
        const n0=junc(doc,'node-0',384,408);
        const i1=place(doc,'I1','current',192,264,270,.03);
        const r1=place(doc,'R1','resistor',384,264,90,100);
        const r2=place(doc,'R2','resistor',576,264,90,200);
        D.wire(doc,i1.terminals[0],n0.id);
        D.wire(doc,i1.terminals[1],na.id);
        D.wire(doc,r1.terminals[0],na.id);
        D.wire(doc,r1.terminals[1],n0.id);
        D.wire(doc,r2.terminals[0],na.id);
        D.wire(doc,r2.terminals[1],n0.id);
        doc.referenceEndpoints=[n0.id];
        return doc;
    }
    function makeMixed(){
        const doc=D.blank();
        const na=junc(doc,'node-a',120,120);
        const nb=junc(doc,'node-b',504,120);
        const n0=junc(doc,'node-0',504,408);
        const v1=place(doc,'V1','voltage',120,264,90,12);
        const r1=place(doc,'R1','resistor',312,120,0,100);
        const r2=place(doc,'R2','resistor',504,264,90,200);
        const r3=place(doc,'R3','resistor',696,264,90,300);
        D.wire(doc,v1.terminals[0],na.id);
        D.wire(doc,v1.terminals[1],n0.id);
        D.wire(doc,r1.terminals[0],na.id);
        D.wire(doc,r1.terminals[1],nb.id);
        D.wire(doc,r2.terminals[0],nb.id);
        D.wire(doc,r2.terminals[1],n0.id);
        D.wire(doc,r3.terminals[0],nb.id);
        D.wire(doc,r3.terminals[1],n0.id);
        doc.referenceEndpoints=[n0.id];
        return doc;
    }
    function makeBridge(){
        const doc=D.blank();
        const na=junc(doc,'node-a',312,72);
        const nc=junc(doc,'node-c',312,264);
        const nd=junc(doc,'node-d',600,264);
        const n0=junc(doc,'node-0',312,456);
        const v1=place(doc,'V1','voltage',120,264,90,10);
        const r1=place(doc,'R1','resistor',312,168,90,100);
        const r2=place(doc,'R2','resistor',312,360,90,100);
        const r3=place(doc,'R3','resistor',600,168,90,100);
        const r4=place(doc,'R4','resistor',600,360,90,200);
        const r5=place(doc,'R5','resistor',456,264,0,100);
        D.wire(doc,v1.terminals[0],na.id);
        D.wire(doc,v1.terminals[1],n0.id);
        D.wire(doc,r1.terminals[0],na.id);
        D.wire(doc,r1.terminals[1],nc.id);
        D.wire(doc,r2.terminals[0],nc.id);
        D.wire(doc,r2.terminals[1],n0.id);
        D.wire(doc,r3.terminals[0],na.id);
        D.wire(doc,r3.terminals[1],nd.id);
        D.wire(doc,r4.terminals[0],nd.id);
        D.wire(doc,r4.terminals[1],n0.id);
        D.wire(doc,r5.terminals[0],nc.id);
        D.wire(doc,r5.terminals[1],nd.id);
        doc.referenceEndpoints=[n0.id];
        return doc;
    }
    function makeRLTransient(){
        const doc=D.blank();
        const ns=junc(doc,'node-s',96,120);
        const na=junc(doc,'node-a',312,120);
        const nb=junc(doc,'node-b',552,120);
        const nd=junc(doc,'node-d',792,264);
        const n0=junc(doc,'node-0',552,408);
        const v1=place(doc,'V1','voltage',96,264,90,12);
        const s1=place(doc,'S1','switch',204,120,0,0,{closed:true});
        const r1=place(doc,'R1','resistor',432,120,0,100);
        const l1=place(doc,'L1','inductor',552,264,90,20,{initialCurrent:0});
        const d1=place(doc,'D1','diode',792,192,270,0.7);
        const r2=place(doc,'R2','resistor',792,336,90,100);
        D.wire(doc,v1.terminals[0],ns.id);
        D.wire(doc,v1.terminals[1],n0.id);
        D.wire(doc,s1.terminals[0],ns.id);
        D.wire(doc,s1.terminals[1],na.id);
        D.wire(doc,r1.terminals[0],na.id);
        D.wire(doc,r1.terminals[1],nb.id);
        D.wire(doc,l1.terminals[0],nb.id);
        D.wire(doc,l1.terminals[1],n0.id);
        D.wire(doc,d1.terminals[1],nb.id);
        D.wire(doc,d1.terminals[0],nd.id);
        D.wire(doc,r2.terminals[0],nd.id);
        D.wire(doc,r2.terminals[1],n0.id);
        doc.referenceEndpoints=[n0.id];
        return doc;
    }
    function makeRLCResonance(){
        const doc=D.blank();
        const ns=junc(doc,'node-s',96,120);
        const na=junc(doc,'node-a',288,120);
        const nb=junc(doc,'node-b',480,120);
        const nc=junc(doc,'node-c',696,120);
        const n0=junc(doc,'node-0',696,408);
        const v1=place(doc,'V1','voltage',96,264,90,10);
        const s1=place(doc,'S1','switch',192,120,0,0,{closed:true});
        const r1=place(doc,'R1','resistor',384,120,0,10);
        const l1=place(doc,'L1','inductor',588,120,0,1,{initialCurrent:0});
        const c1=place(doc,'C1','capacitor',696,264,90,0.001,{initialVoltage:0});
        D.wire(doc,v1.terminals[0],ns.id);
        D.wire(doc,v1.terminals[1],n0.id);
        D.wire(doc,s1.terminals[0],ns.id);
        D.wire(doc,s1.terminals[1],na.id);
        D.wire(doc,r1.terminals[0],na.id);
        D.wire(doc,r1.terminals[1],nb.id);
        D.wire(doc,l1.terminals[0],nb.id);
        D.wire(doc,l1.terminals[1],nc.id);
        D.wire(doc,c1.terminals[0],nc.id);
        D.wire(doc,c1.terminals[1],n0.id);
        doc.referenceEndpoints=[n0.id];
        return doc;
    }
    function makeZenerRegulator(){
        const doc=D.blank();
        const ns=junc(doc,'node-s',120,120);
        const nz=junc(doc,'node-z',432,120);
        const nled=junc(doc,'node-led',696,240);
        const n0=junc(doc,'node-0',432,408);
        const v1=place(doc,'V1','voltage',120,264,90,12);
        const r1=place(doc,'R1','resistor',276,120,0,100);
        const z1=place(doc,'Z1','zener',432,264,270,5.1);
        const r2=place(doc,'R2','resistor',696,168,90,150);
        const led1=place(doc,'LED1','led',696,324,90,2.0);
        D.wire(doc,v1.terminals[0],ns.id);
        D.wire(doc,v1.terminals[1],n0.id);
        D.wire(doc,r1.terminals[0],ns.id);
        D.wire(doc,r1.terminals[1],nz.id);
        D.wire(doc,z1.terminals[1],nz.id);
        D.wire(doc,z1.terminals[0],n0.id);
        D.wire(doc,r2.terminals[0],nz.id);
        D.wire(doc,r2.terminals[1],nled.id);
        D.wire(doc,led1.terminals[0],nled.id);
        D.wire(doc,led1.terminals[1],n0.id);
        doc.referenceEndpoints=[n0.id];
        return doc;
    }
    function makeNpnSwitch(){
        const doc=D.blank();
        const nTop=junc(doc,'node-vcc',96,96);
        const nTopR=junc(doc,'node-vcc-r',456,96);
        const nLed=junc(doc,'node-led',456,216);
        const n0=junc(doc,'node-0',456,432);
        const v1=place(doc,'V1','voltage',96,264,90,9);
        const s1=place(doc,'S1','switch',204,288,0,0,{closed:true});
        const rB=place(doc,'RB','resistor',324,288,0,10000);
        const rC=place(doc,'RC','resistor',456,156,90,330);
        const led1=place(doc,'LED1','led',456,264,90,2.0);
        const q1=place(doc,'Q1','npn',420,348,0,100);
        D.wire(doc,v1.terminals[0],nTop.id);
        D.wire(doc,nTop.id,nTopR.id);
        D.wire(doc,nTop.id,s1.terminals[0],[{x:96,y:288}]);
        D.wire(doc,s1.terminals[1],rB.terminals[0]);
        D.wire(doc,rB.terminals[1],q1.terminals[0],[{x:372,y:288}]);
        D.wire(doc,nTopR.id,rC.terminals[0]);
        D.wire(doc,rC.terminals[1],nLed.id);
        D.wire(doc,nLed.id,led1.terminals[0]);
        D.wire(doc,led1.terminals[1],q1.terminals[1]);
        D.wire(doc,q1.terminals[2],n0.id);
        D.wire(doc,v1.terminals[1],n0.id,[{x:96,y:432}]);
        doc.referenceEndpoints=[n0.id];
        return doc;
    }
    function makeNpnAmplifier(){
        const doc=D.blank();
        const nVcc=junc(doc,'node-vcc',288,72);
        const nBase=junc(doc,'node-base',288,264);
        const nCol=junc(doc,'node-col',480,216);
        const n0=junc(doc,'node-0',480,456);
        const vcc=place(doc,'VCC','voltage',600,264,90,12);
        const ac=place(doc,'VIN','ac',72,360,90,0.05,{frequency:1});
        const cin=place(doc,'C1','capacitor',180,264,0,100e-6);
        const r1=place(doc,'R1','resistor',288,168,90,47000);
        const r2=place(doc,'R2','resistor',288,360,90,10000);
        const rc=place(doc,'RC','resistor',480,144,90,2200);
        const re=place(doc,'RE','resistor',480,384,90,470);
        const q1=place(doc,'Q1','npn',444,264,0,100);
        D.wire(doc,vcc.terminals[0],nVcc.id,[{x:600,y:72}]);
        D.wire(doc,vcc.terminals[1],n0.id,[{x:600,y:456}]);
        D.wire(doc,ac.terminals[0],cin.terminals[0],[{x:72,y:264}]);
        D.wire(doc,ac.terminals[1],n0.id,[{x:72,y:456}]);
        D.wire(doc,cin.terminals[1],nBase.id);
        D.wire(doc,nVcc.id,r1.terminals[0]);
        D.wire(doc,r1.terminals[1],nBase.id);
        D.wire(doc,nBase.id,r2.terminals[0]);
        D.wire(doc,r2.terminals[1],n0.id,[{x:288,y:456}]);
        D.wire(doc,nBase.id,q1.terminals[0]);
        D.wire(doc,nVcc.id,rc.terminals[0],[{x:480,y:72}]);
        D.wire(doc,rc.terminals[1],nCol.id);
        D.wire(doc,nCol.id,q1.terminals[1]);
        D.wire(doc,q1.terminals[2],re.terminals[0]);
        D.wire(doc,re.terminals[1],n0.id);
        doc.referenceEndpoints=[n0.id];
        return doc;
    }
    function makeMosfetDimmer(){
        const doc=D.blank();
        const nVcc=junc(doc,'node-vcc',96,96);
        const nTopR=junc(doc,'node-vcc-r',456,96);
        const n0=junc(doc,'node-0',456,432);
        const v1=place(doc,'V1','voltage',96,264,90,12);
        const pot=place(doc,'POT1','potentiometer',252,360,0,10000,{wiper:0.35}); // A(192,360)=0V, B(312,360)=+12V, W(252,312)->G
        const l1=place(doc,'L1','lamp',456,180,90,48);
        const m1=place(doc,'M1','nmos',420,312,0,2.0);
        D.wire(doc,v1.terminals[0],nVcc.id);
        D.wire(doc,nVcc.id,nTopR.id);
        D.wire(doc,pot.terminals[0],n0.id,[{x:192,y:432}]);
        D.wire(doc,nVcc.id,pot.terminals[1],[{x:312,y:96}]);
        D.wire(doc,pot.terminals[2],m1.terminals[0]);
        D.wire(doc,nTopR.id,l1.terminals[0]);
        D.wire(doc,l1.terminals[1],m1.terminals[1]);
        D.wire(doc,m1.terminals[2],n0.id);
        D.wire(doc,v1.terminals[1],n0.id,[{x:96,y:432}]);
        doc.referenceEndpoints=[n0.id];
        return doc;
    }
    function makeOhmmeterBench(){
        const doc=D.blank();
        const na=junc(doc,'node-a',240,120);
        const nb=junc(doc,'node-b',480,120);
        const n0=junc(doc,'node-0',480,384);
        const ohm=place(doc,'OHM1','ohmmeter',120,252,90,1000);
        const r1=place(doc,'R1','resistor',360,120,0,100);
        const r2=place(doc,'R2','resistor',480,252,90,200);
        const r3=place(doc,'R3','resistor',648,252,90,200);
        D.wire(doc,ohm.terminals[0],na.id);
        D.wire(doc,ohm.terminals[1],n0.id);
        D.wire(doc,r1.terminals[0],na.id);
        D.wire(doc,r1.terminals[1],nb.id);
        D.wire(doc,r2.terminals[0],nb.id);
        D.wire(doc,r2.terminals[1],n0.id);
        D.wire(doc,r3.terminals[0],nb.id);
        D.wire(doc,r3.terminals[1],n0.id);
        doc.referenceEndpoints=[n0.id];
        return doc;
    }
    function makePtcLampBench(){
        const doc=D.blank();
        const na=junc(doc,'node-a',144,120);
        const nb=junc(doc,'node-b',456,120);
        const nc=junc(doc,'node-c',672,120);
        const n0=junc(doc,'node-0',672,384);
        const v1=place(doc,'V1','voltage',144,252,90,9);
        const rh=place(doc,'RH1','rheostat',300,120,0,200,{wiper:0.25});
        const am=place(doc,'A1','ammeter',564,120,0,0.001);
        const l1=place(doc,'L1','lamp',672,252,90,100,{nonlinear:true});
        const vm=place(doc,'VM1','voltmeter',816,252,90,1e7);
        D.wire(doc,v1.terminals[0],na.id);
        D.wire(doc,v1.terminals[1],n0.id);
        D.wire(doc,rh.terminals[0],na.id);
        D.wire(doc,rh.terminals[1],nb.id);
        D.wire(doc,am.terminals[0],nb.id);
        D.wire(doc,am.terminals[1],nc.id);
        D.wire(doc,l1.terminals[0],nc.id);
        D.wire(doc,l1.terminals[1],n0.id);
        D.wire(doc,vm.terminals[0],nc.id);
        D.wire(doc,vm.terminals[1],n0.id);
        doc.referenceEndpoints=[n0.id];
        return doc;
    }
    const presets={
        ohm:{name:'Ohm’s law & switch',question:'Toggle S1 or double R1 to see how resistance controls current around the loop.',make:makeOhm,customLayout:true},
        ohmmeterBench:{name:'Ohmmeter · equivalent resistance Req',question:'OHM1 injects a safe 1 V / 1 kΩ test bridge into the passive network: R1 + (R2 ∥ R3) = 100 + 100 = 200 Ω.',make:makeOhmmeterBench,customLayout:true},
        ptcLampBench:{name:'Tungsten PTC lamp · rheostat, ammeter & voltmeter',question:'Select RH1 and slide its wiper live to trace L1’s nonlinear tungsten filament V–I curve while reading A1 and VM1!',make:makePtcLampBench,customLayout:true},
        series:{name:'Series · voltage divider',question:'Both resistors carry the same 40 mA current. Notice how the 12 V divides in proportion to resistance.',make:makeSeries,customLayout:true},
        parallel:{name:'Parallel · current split',question:'Equal 12 V across each branch, unequal branch currents. Check KCL at the top junction.',make:makeParallel,customLayout:true},
        currentDivider:{name:'Current source · parallel divider',question:'I1 injects 30 mA into the top node: 20 mA flows through 100 Ω and 10 mA through 200 Ω (inverse to resistance).',make:makeCurrentDivider,customLayout:true},
        mixed:{name:'Mixed series-parallel network',question:'R2 and R3 share voltage in parallel while R1 carries their combined current in series.',make:makeMixed,customLayout:true},
        bridge:{name:'Wheatstone bridge network',question:'An unbalanced bridge is not a simple series/parallel tree. Change R4 to 100 Ω to balance the bridge and zero the current in R5.',make:makeBridge,customLayout:true},
        rc:{name:'RC · charge & discharge',question:'Press Run to charge C1 through S1 & R1. Then open S1 and close S2 to discharge C1 through R2.',make:makeRCChargeDischarge,customLayout:true},
        rcLamp:{name:'RC · capacitor lamp flash & fade',question:'Press Run to charge C1 to 12 V. Then open S1 and close S2 to discharge C1 through lamp L1 and watch its glow fade.',make:makeRCLamp,customLayout:true},
        ladder:{name:'Two-capacitor RC ladder',question:'Press Run to charge C1 and C2 through the two-stage ladder. Open S1 and close S2 to discharge both capacitors.',make:makeRCLadder,customLayout:true},
        rlTransient:{name:'RL · inductor ramp & flyback diode',question:'Press Run: L1 opposes sudden current changes (I ramps up with τ = L/R). Open S1 to see inductive kickback clamp safely through flyback diode D1 & R2!',make:makeRLTransient,customLayout:true},
        rlcResonance:{name:'RLC · underdamped resonant ringing',question:'Press Run: energy sloshes back and forth between inductor magnetic field (½LI²) and capacitor electric field (½CV²), producing damped sinusoidal ringing.',make:makeRLCResonance,customLayout:true},
        zenerRegulator:{name:'Zener 5.1V regulator & LED load',question:'Z1 operates in reverse Zener breakdown to clamp the load bus at 5.1 V, driving ~20.7 mA through R2 and illuminating LED1.',make:makeZenerRegulator,customLayout:true},
        npnSwitch:{name:'NPN transistor · switch & LED',question:'Toggle S1 to switch Q1 between Cutoff and Saturation (~21 mA through LED1). Select Q1 to inspect VBE, VCE, IB, IC and region.',make:makeNpnSwitch,customLayout:true},
        npnAmplifier:{name:'NPN transistor · common-emitter AC amplifier',question:'Press Run and probe RC on the oscilloscope: voltage-divider biasing holds Q1 in the Active region to amplify the 50 mV AC input.',make:makeNpnAmplifier,customLayout:true},
        mosfetDimmer:{name:'N-MOSFET & potentiometer · variable lamp dimmer',question:'Select POT1 and slide its wiper from 0% to 100% to sweep M1 through Cutoff, Saturation, and Triode while dimming lamp L1 live.',make:makeMosfetDimmer,customLayout:true},
        halfWave:{name:'Half-wave rectifier',question:'Press Run: D1 conducts on positive AC half-cycles (dropping 0.7 V) and blocks negative half-cycles. Connect a 1 mF capacitor in parallel with R1 to observe sawtooth ripple!',make:makeHalfWave,customLayout:true},
        fullWaveBridge:{name:'Full-wave bridge rectifier',question:'Press Run: D1 & D4 conduct on positive half-cycles and D2 & D3 on negative half-cycles, so R1 always receives positive current.',make:makeFullWaveBridge,customLayout:true},
        fullWaveFiltered:{name:'Full-wave bridge + filter capacitor (ripple)',question:'C1 (1 mF) in parallel with R1 (5 kΩ) smooths the 0.5 Hz (1s forward / 1s backward) full-wave rectified pulses into DC with a clear sawtooth ripple on the oscilloscope.',make:makeFullWaveFiltered,customLayout:true},
        transformerStepUp:{name:'AC transformer · 1:5 step-up',question:'Press Run: 10 Vp AC on the primary is stepped up to 50 Vp across R1 on the isolated secondary.',make:makeTransformerStepUp,customLayout:true},
        transform:{name:'Thévenin ↔ Norton',question:'Select V1 and transform it with R1. R2 must still receive 8 V and 40 mA.',make:()=>fixture([['V1','voltage','s','0',12],['R1','resistor','s','a',100],['R2','resistor','a','0',200]],{s:{x:144,y:120},a:{x:576,y:120},'0':{x:576,y:408}}),hidden:true},
        transformRC:{name:'Source transformation · RC load',question:'Transform V1 with R1 while paused. C1 keeps its voltage and the external transient stays equivalent.',make:()=>fixture([['V1','voltage','s','0',12],['R1','resistor','s','a',100],['R2','resistor','a','b',200],['C1','capacitor','b','0',.001]],{s:{x:120,y:120},a:{x:408,y:120},b:{x:720,y:120},'0':{x:720,y:408}}),hidden:true},
        ramp:{name:'Current source · capacitor ramp',question:'A constant current produces dV/dt = I/C.',make:()=>fixture([['I1','current','0','a',.001],['C1','capacitor','a','0',.001]],{a:{x:408,y:120},'0':{x:408,y:408}}),hidden:true},
        blank:{name:'Blank circuit',question:'Place components, then choose Wire and connect their terminal dots. Crossings join only at explicit junctions.',make:D.blank}
    };
    // Route repeated parallel elements on separate lanes, keeping endpoint identities intact.
    function layout(doc){
        const groups=new Map();for(const c of doc.components){const attached=c.terminals.map(t=>doc.wires.find(w=>w.fromEndpoint===t||w.toEndpoint===t)).map(w=>w?.fromEndpoint===c.terminals[0]||w?.fromEndpoint===c.terminals[1]?w.toEndpoint:w?.fromEndpoint);const key=attached.slice().sort().join('|');if(!groups.has(key))groups.set(key,[]);groups.get(key).push(c);}
        for(const group of groups.values())if(group.length>1)group.forEach((c,i)=>{c.position.x+=(i-(group.length-1)/2)*200;c.rotation=90;});
        for(const c of doc.components){if(c.type==='voltage'&&groups.size>1&&doc.components.length>2){c.position.x=90;c.rotation=90;}}
        // Distinguish charge/discharge return paths in the default experiment.
        const c1=doc.components.find(c=>c.id==='C1'),r2=doc.components.find(c=>c.id==='R2');
        if(doc.components.some(c=>c.id==='S2')&&c1&&r2){c1.position={x:600,y:260};c1.rotation=90;r2.position={x:800,y:260};r2.rotation=90;}
        return doc;
    }
    function makePreset(id){const p=presets[id];return p.customLayout?p.make():layout(p.make());}
    Object.assign(D,{fixture,presets,makePreset});if(typeof module!=='undefined')module.exports=D;
})(typeof window!=='undefined'?window:globalThis);
