(function(root){
    'use strict';
    const D=root.DCCircuit||(root.DCCircuit={});
    const clone=value=>JSON.parse(JSON.stringify(value));
    const TYPES=['resistor','potentiometer','rheostat','lamp','capacitor','inductor','voltage','current','switch','pushbutton','fuse','diode','schottky','led','zener','npn','pnp','nmos','pmos','ac','transformer','ammeter','voltmeter','ohmmeter','seg7_led'];
    const THREE_PIN_TYPES=['potentiometer','npn','pnp','nmos','pmos'];
    const MULTI_PIN_TYPES=['seg7_led'];
    const PREFIX={resistor:'R',potentiometer:'POT',rheostat:'RH',lamp:'L',capacitor:'C',inductor:'L',voltage:'V',current:'I',switch:'S',pushbutton:'PB',fuse:'F',diode:'D',schottky:'SD',led:'LED',zener:'ZD',npn:'Q',pnp:'Q',nmos:'M',pmos:'M',ac:'AC',transformer:'T',ammeter:'A',voltmeter:'VM',ohmmeter:'OHM',seg7_led:'SEG'};
    const TERMINAL_NAMES={transformer:['P1','P2','S1','S2'],potentiometer:['A','B','W'],npn:['B','C','E'],pnp:['B','C','E'],nmos:['G','D','S'],pmos:['G','D','S'],seg7_led:['a','b','c','d','e','f','g','COM']};
    const terminalName=(c,i)=>TERMINAL_NAMES[c.type]?.[i]||(i?'B':'A');
    const defaults={resistor:1000,potentiometer:10000,rheostat:10000,lamp:100,capacitor:.001,inductor:.1,voltage:9,current:.01,switch:0,pushbutton:0,fuse:.5,diode:.7,schottky:.3,led:2,zener:5.1,npn:100,pnp:100,nmos:2,pmos:2,ac:10,transformer:0,ammeter:.001,voltmeter:1e7,ohmmeter:1000,seg7_led:2};
    let serial=0;
    const uid=prefix=>`${prefix}-${Date.now().toString(36)}-${++serial}`;
    function blank(){return {schemaVersion:1,components:[],junctions:[],wires:[],referenceEndpoints:[],probes:[],view:{panX:0,panY:0,zoom:1}};}
    function component(type,x,y,label){
        const id=uid(type);
        let terminals;
        if(type==='transformer')terminals=['p1','p2','s1','s2'].map(s=>`${id}:${s}`);
        else if(type==='potentiometer')terminals=['a','b','w'].map(s=>`${id}:${s}`);
        else if(type==='npn'||type==='pnp')terminals=['b','c','e'].map(s=>`${id}:${s}`);
        else if(type==='nmos'||type==='pmos')terminals=['g','d','s'].map(s=>`${id}:${s}`);
        else if(type==='seg7_led')terminals=['a','b','c','d','e','f','g','com'].map(s=>`${id}:${s}`);
        else terminals=[`${id}:a`,`${id}:b`];
        const c={id,type,label:label||`${PREFIX[type]}${serial}`,terminals,value:defaults[type],position:{x,y},rotation:0};
        if(type==='capacitor')c.initialVoltage=0;
        if(type==='inductor')c.initialCurrent=0;
        if(type==='switch'||type==='pushbutton')c.closed=false;
        if(type==='potentiometer'||type==='rheostat')c.wiper=0.5;
        if(type==='fuse')c.blown=false;
        if(type==='ac'){c.frequency=0.5;c.phase=0;}
        if(type==='transformer'){c.turnsPrimary=null;c.turnsSecondary=null;}
        return c;
    }
    // Terminal offsets in local coordinates:
    // - 2-pin parts: (-60,0), (+60,0)
    // - transformer: P1/P2 left (-60,∓30), S1/S2 right (+60,∓30)
    // - potentiometer: A (-60,0), B (+60,0), Wiper W (0,-48)
    // - npn / nmos: B/G (-48,0), C/D (+36,-48), E/S (+36,+48)
    // - pnp / pmos: B/G (-48,0), C/D (+36,+48), E/S (+36,-48) (Emitter/Source at top!)
    // - seg7_led: a..g left (-48, -72..+72 step 24), COM right (+48, +72)
    function terminalPosition(c,index){
        const angle=(c.rotation||0)*Math.PI/180;
        let lx,ly;
        if(c.type==='transformer'){lx=index<2?-60:60;ly=index%2?30:-30;}
        else if(c.type==='potentiometer'){lx=index===0?-60:index===1?60:0;ly=index===2?-48:0;}
        else if(c.type==='npn'||c.type==='nmos'){lx=index===0?-48:36;ly=index===0?0:(index===1?-48:48);}
        else if(c.type==='pnp'||c.type==='pmos'){lx=index===0?-48:36;ly=index===0?0:(index===1?48:-48);}
        else if(c.type==='seg7_led'){lx=index<7?-48:48;ly=index<7?(-72+index*24):72;}
        else{lx=index?60:-60;ly=0;}
        return {x:c.position.x+lx*Math.cos(angle)-ly*Math.sin(angle),y:c.position.y+lx*Math.sin(angle)+ly*Math.cos(angle)};
    }
    function endpoints(doc){const out=new Map(doc.junctions.map(j=>[j.id,{...j.position,id:j.id,kind:'junction'}]));for(const c of doc.components)c.terminals.forEach((id,i)=>out.set(id,{...terminalPosition(c,i),id,kind:'terminal',componentId:c.id,index:i}));return out;}
    const allowed={resistor:['id','type','label','terminals','value','position','rotation'],capacitor:['id','type','label','terminals','value','position','rotation','initialVoltage'],inductor:['id','type','label','terminals','value','position','rotation','initialCurrent'],voltage:['id','type','label','terminals','value','position','rotation'],current:['id','type','label','terminals','value','position','rotation'],switch:['id','type','label','terminals','value','position','rotation','closed']};
    allowed.pushbutton=allowed.switch;
    allowed.lamp=[...allowed.resistor,'nonlinear'];
    allowed.diode=allowed.resistor;allowed.schottky=allowed.resistor;allowed.led=allowed.resistor;allowed.zener=allowed.resistor;
    allowed.potentiometer=[...allowed.resistor,'wiper'];
    allowed.rheostat=[...allowed.resistor,'wiper'];
    allowed.fuse=[...allowed.resistor,'blown'];
    allowed.npn=allowed.resistor;allowed.pnp=allowed.resistor;allowed.nmos=allowed.resistor;allowed.pmos=allowed.resistor;
    allowed.ammeter=allowed.resistor;allowed.voltmeter=allowed.resistor;allowed.ohmmeter=allowed.resistor;
    allowed.seg7_led=allowed.resistor;
    allowed.ac=[...allowed.voltage,'frequency','phase'];allowed.transformer=[...allowed.resistor,'turnsPrimary','turnsSecondary'];
    const turnsValid=n=>n===null||(Number.isInteger(n)&&n>=1&&n<=100000);
    // A fixed-resistance teaching model; 1 W is the visual full-glow reference.
    function lampBrightness(result){return Number.isFinite(result?.power)?Math.min(1,Math.max(0,result.power)):0;}
    function ledBrightness(result){return (result?.conducting&&Number.isFinite(result?.current))?Math.min(1,Math.max(0,result.current/.02)):0;}
    // Display layer only. The solver keeps the passive convention (V = A − B, I = A → B);
    // users see loads as magnitudes plus direction, and sources as their output
    // (positive voltage/current/power = delivering energy to the circuit).
    const SOURCE_TYPES=['voltage','ac','current'];
    function presentResult(comp,r){
        if(!comp||!r||comp.type==='transformer'||THREE_PIN_TYPES.includes(comp.type)||MULTI_PIN_TYPES.includes(comp.type))return null;
        const fin=v=>v!==null&&v!==undefined&&Number.isFinite(v);
        const v=fin(r.voltage)?r.voltage:null,i=fin(r.current)?r.current:null,p=fin(r.power)?r.power:null;
        const eps=1e-12;
        if(SOURCE_TYPES.includes(comp.type)){
            // Battery/AC: A is the + terminal, output current leaves A. Current source: pushes A → B internally, so B is the output (+) terminal.
            const isCurrent=comp.type==='current';
            const voltage=v===null?null:(isCurrent?-v:v),current=i===null?null:(isCurrent?i:-i),power=p===null?null:-p;
            return {role:'source',voltage,current,power,state:power===null?'Unavailable':Math.abs(power)<eps?'Idle':power>0?'Delivering power':'Absorbing power',positiveTerminal:isCurrent?'B':'A'};
        }
        const voltage=v===null?null:Math.abs(v),current=i===null?null:Math.abs(i),power=p===null?null:Math.abs(p);
        const higher=v===null||Math.abs(v)<1e-9?null:v>0?'A':'B';
        const flow=i===null||Math.abs(i)<1e-14?null:i>0?'A → B':'B → A';
        return {role:'load',voltage,current,power,higher,flow,absorbing:p===null?null:p>=-eps};
    }
    function validateDocument(doc){
        const errors=[],fail=message=>errors.push(message),point=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y);
        if(!doc||doc.schemaVersion!==1||!['components','junctions','wires','referenceEndpoints','probes'].every(k=>Array.isArray(doc[k])))return ['Invalid circuit document or schema version.'];
        if(Object.keys(doc).some(k=>!['schemaVersion','components','junctions','wires','referenceEndpoints','probes','view'].includes(k)))fail('Unknown document field.');
        if(doc.components.length>500)fail('This lab supports up to 500 components.');
        if(doc.junctions.length>2000||doc.wires.length>4000)fail('This lab supports up to 2000 junctions and 4000 wires.');
        const ids=new Set(),ends=new Set();
        const unique=id=>{if(typeof id!=='string'||!id||ids.has(id))fail('Missing or duplicate ID.');ids.add(id);};
        for(const c of doc.components){
            if(!c||typeof c!=='object'){fail('Invalid component.');continue;}
            unique(c.id);
            if(!TYPES.includes(c.type)){fail('Unknown component type.');continue;}
            if(Object.keys(c).some(k=>!allowed[c.type].includes(k)))fail(`Unknown field on ${c.label||c.id}.`);
            if(typeof c.label!=='string'||c.label.length>50||!point(c.position)||!Number.isFinite(c.rotation)||!Number.isFinite(c.value))fail(`Invalid values on ${c.id}.`);
            if(['resistor','potentiometer','rheostat','lamp','capacitor','inductor','schottky','led','zener','fuse','npn','pnp','nmos','pmos','ammeter','voltmeter','ohmmeter','seg7_led'].includes(c.type)&&c.value<=0)fail(`${c.label}: value must be positive.`);
            if(c.type==='lamp'&&c.nonlinear!==undefined&&typeof c.nonlinear!=='boolean')fail(`${c.label}: invalid nonlinear lamp flag.`);
            if(c.type==='capacitor'&&!Number.isFinite(c.initialVoltage))fail(`${c.label}: invalid initial voltage.`);
            if(c.type==='inductor'&&!Number.isFinite(c.initialCurrent))fail(`${c.label}: invalid initial current.`);
            if((c.type==='switch'||c.type==='pushbutton')&&typeof c.closed!=='boolean')fail(`${c.label}: invalid switch state.`);
            if((c.type==='potentiometer'||c.type==='rheostat')&&(!Number.isFinite(c.wiper)||c.wiper<0||c.wiper>1))fail(`${c.label}: wiper must be between 0 and 1.`);
            if(c.type==='fuse'&&typeof c.blown!=='boolean')fail(`${c.label}: invalid fuse state.`);
            if((c.type==='npn'||c.type==='pnp')&&(c.value<5||c.value>2000))fail(`${c.label}: transistor gain β must be between 5 and 2000.`);
            if((c.type==='nmos'||c.type==='pmos')&&(c.value<0.2||c.value>15))fail(`${c.label}: MOSFET threshold Vth must be between 0.2 V and 15 V.`);
            if(c.type==='ac'&&(!Number.isFinite(c.frequency)||c.frequency<=0||c.frequency>20000||!Number.isFinite(c.phase)))fail(`${c.label}: frequency must be above 0 and at most 20000 Hz.`);
            if(c.type==='transformer'&&(!turnsValid(c.turnsPrimary)||!turnsValid(c.turnsSecondary)))fail(`${c.label}: turns must be whole numbers from 1 to 100000.`);
            const terminalCount=c.type==='transformer'?4:(c.type==='seg7_led'?8:(THREE_PIN_TYPES.includes(c.type)?3:2));
            if(!Array.isArray(c.terminals)||c.terminals.length!==terminalCount)fail(terminalCount===2?'Each component requires two terminals.':`${c.label}: requires ${terminalCount} terminals.`);
            else for(const id of c.terminals){unique(id);ends.add(id);}
        }
        for(const j of doc.junctions){if(!j||typeof j!=='object'){fail('Invalid junction.');continue;}unique(j.id);ends.add(j.id);if(!point(j.position)||Object.keys(j).some(k=>!['id','position'].includes(k)))fail('Invalid junction.');}
        for(const w of doc.wires){if(!w||typeof w!=='object'){fail('Invalid wire.');continue;}unique(w.id);if(!ends.has(w.fromEndpoint)||!ends.has(w.toEndpoint)||!Array.isArray(w.waypoints)||w.waypoints.length>200||!w.waypoints.every(point)||Object.keys(w).some(k=>!['id','fromEndpoint','toEndpoint','waypoints'].includes(k)))fail('Invalid wire or endpoint.');}
        for(const id of doc.referenceEndpoints)if(!ends.has(id))fail('Invalid reference endpoint.');
        for(const p of doc.probes){if(!p||typeof p!=='object'){fail('Invalid voltage probe.');continue;}unique(p.id);if(p.kind!=='voltage'||!Array.isArray(p.endpoints)||p.endpoints.length!==2||p.endpoints.some(id=>!ends.has(id))||Object.keys(p).some(k=>!['id','kind','endpoints'].includes(k)))fail('Invalid voltage probe.');}
        if(!doc.view||!Number.isFinite(doc.view.zoom)||doc.view.zoom<=0||!Number.isFinite(doc.view.panX)||!Number.isFinite(doc.view.panY))fail('Invalid view.');
        return errors;
    }
    class History{
        constructor(doc){this.doc=clone(doc);this.undoStack=[];this.redoStack=[];}
        commit(next){const errors=validateDocument(next);if(errors.length)throw new Error(errors.join(' '));this.undoStack.push(clone(this.doc));if(this.undoStack.length>80)this.undoStack.shift();this.doc=clone(next);this.redoStack=[];}
        undo(){if(!this.undoStack.length)return false;this.redoStack.push(clone(this.doc));this.doc=this.undoStack.pop();return true;}
        redo(){if(!this.redoStack.length)return false;this.undoStack.push(clone(this.doc));this.doc=this.redoStack.pop();return true;}
    }
    function wire(doc,a,b,waypoints=[]){const w={id:uid('wire'),fromEndpoint:a,toEndpoint:b,waypoints};doc.wires.push(w);return w;}
    function removeEndpoints(doc,ids){const removed=new Set(ids);doc.wires=doc.wires.filter(w=>!removed.has(w.fromEndpoint)&&!removed.has(w.toEndpoint));doc.referenceEndpoints=doc.referenceEndpoints.filter(id=>!removed.has(id));doc.probes=doc.probes.filter(p=>!p.endpoints.some(id=>removed.has(id)));}
    function removeComponent(doc,id){const c=doc.components.find(c=>c.id===id);if(!c)return;doc.components=doc.components.filter(c=>c.id!==id);removeEndpoints(doc,c.terminals);}
    function removeJunction(doc,id){doc.junctions=doc.junctions.filter(j=>j.id!==id);removeEndpoints(doc,[id]);}
    function reading(value,unit){
        if(unit==='A'&&Number.isFinite(value)&&Math.abs(value)>=1e-14&&Math.abs(value)<1e-6)return `${value<0?'−':''}<1 µA`;
        return format(value,unit);
    }
    // Display thresholds only: never round the values used by the circuit solver.
    function format(value,unit=''){
        if(value===null||value===undefined||!Number.isFinite(value))return '—';
        const a=Math.abs(value),minimum=unit==='A'?1e-6:1e-9;
        if(value===0||a<minimum){
            if(unit==='F'&&a>0)return '<1 nF';
            return `0 ${unit}`.trim();
        }
        const powers=[[1e9,'G'],[1e6,'M'],[1e3,'k'],[1,''],[1e-3,'m'],[1e-6,'µ'],[1e-9,'n']];
        let [scale,prefix]=powers.find(([s])=>a>=s);
        let number=Number((value/scale).toPrecision(3));
        // Rounding 999.9 µA should produce 1 mA, not an awkward 1000 µA.
        if(Math.abs(number)>=1000&&scale<1e9){[scale,prefix]=powers[powers.findIndex(([s])=>s===scale)-1];number=Number((value/scale).toPrecision(3));}
        return `${number} ${prefix}${unit}`.trim();
    }
    Object.assign(D,{clone,TYPES,THREE_PIN_TYPES,MULTI_PIN_TYPES,PREFIX,terminalName,uid,blank,component,terminalPosition,endpoints,validateDocument,History,wire,removeComponent,removeJunction,reading,format,lampBrightness,ledBrightness,presentResult});
    if(typeof module!=='undefined')module.exports=D;
})(typeof window!=='undefined'?window:globalThis);
