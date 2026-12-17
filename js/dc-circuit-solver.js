(function(root){
    'use strict';
    const D=typeof module!=='undefined'?require('./dc-circuit-topology.js'):root.DCCircuit;
    const SimCore=typeof module!=='undefined'?require('./sim-core.js'):root.SimCore;
    class CircuitError extends Error{constructor(message,ids=[]){super(message);this.ids=ids;this.name='CircuitError';}}
    const DIODE_RON=1e-3,DIODE_GOFF=1e-12,DIODE_VSCALE=0.0032,DIODE_IREF=0.0083,ZENER_IREF=0.005;
    const INDUCTOR_RW=1e-6,TRANSFORMER_LM=10,TRANSFORMER_RW=1e-3,TRANSFORMER_GLEAK=1e-12,FUSE_RON=0.05,FUSE_GOFF=1e-12;
    const AMMETER_R=1e-3,VOLTMETER_R=1e7,OHMMETER_VTEST=1.0,SEG7_RON=2.0;
    const NONLINEAR_TYPES=['diode','schottky','led','zener','npn','pnp','nmos','pmos','seg7_led'];
    const isNonlinearComp=c=>NONLINEAR_TYPES.includes(c.type)||(c.type==='lamp'&&c.nonlinear===true);
    const _planCache=new WeakMap();
    const _ringingCache=new WeakMap();

    function linearSolve(matrix,rhs){
        const n=rhs.length;if(!n)return [];
        const flat=new Float64Array(n*n);
        for(let i=0;i<n;i++){
            const row=matrix[i];
            let rMax=0;
            for(let j=0;j<n;j++){const av=Math.abs(row[j]);if(av>rMax)rMax=av;flat[i*n+j]=row[j];}
            if(!rMax)throw new CircuitError('Unconstrained node or source: add a return path or remove redundant ideal sources.');
        }
        if(SimCore&&typeof SimCore.factorLU==='function'){
            const fact=SimCore.factorLU(flat,n,{colScale:true});
            for(let k=0;k<n;k++)if(Math.abs(fact.lu[k*n+k])<1e-12)throw new CircuitError('Circuit is singular or ill-conditioned. Check floating nodes and ideal-source loops.');
            const xRaw=SimCore.solveFactoredLU(fact,rhs);
            return Array.from(xRaw);
        }
        const a=matrix.map((row,i)=>{const scale=Math.max(...row.map(Math.abs));if(!scale)throw new CircuitError('Unconstrained node or source: add a return path or remove redundant ideal sources.');return [...row.map(v=>v/scale),rhs[i]/scale];});
        const columns=Array.from({length:n},(_,j)=>Math.max(...a.map(row=>Math.abs(row[j])))||1);
        for(const row of a)for(let j=0;j<n;j++)row[j]/=columns[j];
        for(let k=0;k<n;k++){
            let pivot=k;for(let i=k+1;i<n;i++)if(Math.abs(a[i][k])>Math.abs(a[pivot][k]))pivot=i;
            if(Math.abs(a[pivot][k])<1e-12)throw new CircuitError('Circuit is singular or ill-conditioned. Check floating nodes and ideal-source loops.');
            [a[k],a[pivot]]=[a[pivot],a[k]];
            for(let i=k+1;i<n;i++){const f=a[i][k]/a[k][k];a[i][k]=0;for(let j=k+1;j<=n;j++)a[i][j]-=f*a[k][j];}
        }
        const x=Array(n).fill(0);for(let i=n-1;i>=0;i--){let v=a[i][n];for(let j=i+1;j<n;j++)v-=a[i][j]*x[j];x[i]=v/a[i][i];}return x.map((v,i)=>v/columns[i]);
    }
    function sourceValue(c,time=0){
        if(c.type==='ac'){
            const f=Number.isFinite(c.frequency)?c.frequency:0.5,phase=(Number.isFinite(c.phase)?c.phase:0)*Math.PI/180;
            return c.value*Math.sin(2*Math.PI*f*time+phase);
        }
        return c.value;
    }
    function isDynamic(compiled){
        return compiled.components.some(c=>c.type==='capacitor'||c.type==='inductor'||c.type==='ac'||(c.type==='transformer'&&c.ratio!==null));
    }
    function constraints(compiled,initial,time=0){
        const accepted=[],adj=new Map(compiled.nets.map(n=>[n.id,[]]));
        function known(a,b){const queue=[[a,0]],seen=new Set([a]);for(let index=0;index<queue.length;index++){const [id,delta]=queue[index];if(id===b)return delta;for(const edge of adj.get(id))if(!seen.has(edge.id)){seen.add(edge.id);queue.push([edge.id,delta+edge.value]);}}return null;}
        for(const c of [...compiled.components.filter(c=>c.type==='voltage'||c.type==='ac'),...(initial?compiled.components.filter(c=>c.type==='capacitor'):[])]){
            const value=(c.type==='voltage'||c.type==='ac')?sourceValue(c,time):initial[c.id],existing=known(c.a,c.b);
            if(existing!==null){
                if(Math.abs(existing-value)>1e-8*Math.max(1,Math.abs(value),Math.abs(existing)))throw new CircuitError(`${c.label}: incompatible ideal voltage constraints. A source/charged capacitor across an ideal short can require an impulse; insert an explicit resistor.`,[c.id]);
                if(c.type==='voltage'||c.type==='ac')throw new CircuitError(`${c.label}: redundant ideal voltage constraints have nonunique source currents. Add explicit source resistance.`,[c.id]);
                continue;
            }
            accepted.push({...c,constraint:value});adj.get(c.a).push({id:c.b,value});adj.get(c.b).push({id:c.a,value:-value});
        }
        return accepted;
    }
    function getPlan(compiled,mode,initial,time){
        let byKey=_planCache.get(compiled);
        if(!byKey){byKey=new Map();_planCache.set(compiled,byKey);}
        const hasInitial=!!initial;
        const planKey=`${mode}|${hasInitial?1:0}`;
        let plan=byKey.get(planKey);
        const voltageSources=constraints(compiled,initial,time);
        if(plan&&!hasInitial&&plan.vsCount===voltageSources.length){
            plan.voltageSources=voltageSources;
            return plan;
        }
        const refs=D.referenceDomains(compiled,mode),referenceSet=new Set(refs.domains.map(d=>d.reference));
        const nodeIds=compiled.nets.map(n=>n.id).filter(id=>!referenceSet.has(id)),index=new Map(nodeIds.map((id,i)=>[id,i]));
        const transformers=compiled.components.filter(c=>c.type==='transformer'&&c.ratio!==null);
        const diodes=compiled.components.filter(c=>c.type==='diode'||c.type==='schottky'||c.type==='led'||c.type==='zener');
        const bjts=compiled.components.filter(c=>c.type==='npn'||c.type==='pnp');
        const mosfets=compiled.components.filter(c=>c.type==='nmos'||c.type==='pmos');
        const ptcLamps=compiled.components.filter(c=>c.type==='lamp'&&c.nonlinear===true);
        const seg7s=compiled.components.filter(c=>c.type==='seg7_led');
        const fuses=compiled.components.filter(c=>c.type==='fuse');
        const vsIndexMap=new Map(voltageSources.map((s,k)=>[s.id,k]));
        const tfIndexMap=new Map(transformers.map((t,k)=>[t.id,k]));
        const n=nodeIds.length+voltageSources.length+transformers.length;
        plan={
            refs,nodeIds,index,voltageSources,vsCount:voltageSources.length,vsIndexMap,
            transformers,tfIndexMap,diodes,bjts,mosfets,ptcLamps,seg7s,fuses,
            isNonlinear:diodes.length>0||bjts.length>0||mosfets.length>0||ptcLamps.length>0||seg7s.length>0,
            n,
            mnaCache:new Map(),
            stats:{factorCount:0,solveCount:0,cacheHits:0}
        };
        if(!hasInitial)byKey.set(planKey,plan);
        return plan;
    }
    function diodeParams(c){
        const vf=c.type==='zener'?0.7:(Number.isFinite(c.value)&&c.value>0?c.value:(c.type==='led'?2.0:c.type==='schottky'?0.3:0.7));
        const vz=c.type==='zener'?(Number.isFinite(c.value)&&c.value>0?c.value:5.1):0;
        const vScale=c.type==='schottky'?0.0028:DIODE_VSCALE;
        return {vf,vz,vScale,vScaleZ:DIODE_VSCALE,iRef:DIODE_IREF,iRefZ:ZENER_IREF,rs:DIODE_RON,gmin:DIODE_GOFF};
    }
    function getOrBuildStaticMNA(compiled,plan,mode,initial,h,method){
        const mKey=mode==='transient'&&!initial?`${method}|${h}`:'static';
        let entry=plan.mnaCache.get(mKey);
        if(entry){
            plan.stats.cacheHits++;
            return entry;
        }
        const {nodeIds,index,voltageSources,transformers,n}=plan;
        const mna=new SimCore.MNASystem(n,{colScale:true});
        const idxOf=id=>index.has(id)?index.get(id):-1;
        const stampG=(a,b,g)=>{
            if(!Number.isFinite(g))throw new CircuitError('Component values exceed numerical resolution.');
            mna.stampG(idxOf(a),idxOf(b),g,false);
        };
        const useTrap=method==='trap'&&mode==='transient'&&!initial;
        for(const c of compiled.components){
            if(c.type==='resistor'||(c.type==='lamp'&&!c.nonlinear))stampG(c.a,c.b,1/c.value);
            if(c.type==='rheostat'){
                const w=Math.max(0,Math.min(1,c.wiper??0.5));
                const rEff=Math.max(1e-3,c.value*w);
                stampG(c.a,c.b,1/rEff);
            }
            if(c.type==='ammeter')stampG(c.a,c.b,1/Math.max(1e-4,c.value||AMMETER_R));
            if(c.type==='voltmeter')stampG(c.a,c.b,1/Math.max(1e3,c.value||VOLTMETER_R));
            if(c.type==='ohmmeter')stampG(c.a,c.b,1/Math.max(10,c.value||1000));
            if(c.type==='potentiometer'){
                const w=Math.max(0,Math.min(1,c.wiper??0.5));
                const rAW=Math.max(1e-3,c.value*w),rWB=Math.max(1e-3,c.value*(1-w));
                stampG(c.a,c.c,1/rAW);
                stampG(c.c,c.b,1/rWB);
            }
            if(c.type==='fuse'){
                stampG(c.a,c.b,c.blown?FUSE_GOFF:(1/FUSE_RON));
            }
            if(c.type==='nmos'||c.type==='pmos'){
                // High-Z gate insulation leakage keeps an unconnected gate numerically well-defined
                stampG(c.a,c.c,1e-12);
            }
            if(c.type==='capacitor'&&mode==='transient'&&!initial){
                const g=useTrap?(2*c.value/h):(c.value/h);
                stampG(c.a,c.b,g);
            }
            if(c.type==='inductor'){
                if(mode==='transient'&&!initial){
                    const g=useTrap?(h/(2*c.value)):(h/c.value);
                    stampG(c.a,c.b,g);
                }else if(mode==='dc'){
                    stampG(c.a,c.b,1/INDUCTOR_RW);
                }else if(initial){
                    stampG(c.a,c.b,1e-12);
                }
            }
            if(c.type==='transformer'){
                stampG(c.a,c.b,TRANSFORMER_GLEAK);
                stampG(c.sa,c.sb,TRANSFORMER_GLEAK);
                if(c.ratio!==null){
                    if(mode==='transient'&&!initial){
                        const gm=useTrap?(h/(2*TRANSFORMER_LM)):(h/TRANSFORMER_LM);
                        stampG(c.a,c.b,gm);
                    }else if(mode==='dc'){
                        stampG(c.a,c.b,1/TRANSFORMER_RW);
                    }
                }
            }
        }
        voltageSources.forEach((s,k)=>{
            const j=nodeIds.length+k;
            mna.stampVoltageSource(j,idxOf(s.a),idxOf(s.b),0,false);
        });
        transformers.forEach((t,k)=>{
            const j=nodeIds.length+voltageSources.length+k,r=t.ratio;
            const isa=idxOf(t.sa),isb=idxOf(t.sb),ia=idxOf(t.a),ib=idxOf(t.b);
            if(isa>=0){mna.stampMatrix(isa,j,1,false);mna.stampMatrix(j,isa,1,false);}
            if(isb>=0){mna.stampMatrix(isb,j,-1,false);mna.stampMatrix(j,isb,-1,false);}
            if(mode!=='dc'){
                if(ia>=0){mna.stampMatrix(ia,j,-r,false);mna.stampMatrix(j,ia,-r,false);}
                if(ib>=0){mna.stampMatrix(ib,j,r,false);mna.stampMatrix(j,ib,r,false);}
            }
            mna.stampMatrix(j,j,-TRANSFORMER_RW,false);
        });
        // Check for all-zero rows on purely linear matrices before factoring
        const isNonlinear=plan.isNonlinear;
        if(!isNonlinear&&n>0){
            for(let i=0;i<n;i++){
                let rMax=0;const off=i*n;
                for(let j=0;j<n;j++){const av=Math.abs(mna.origA[off+j]);if(av>rMax)rMax=av;}
                if(!rMax)throw new CircuitError('Unconstrained node or source: add a return path or remove redundant ideal sources.');
            }
            const fact=mna.factorStatic();
            plan.stats.factorCount++;
            for(let k=0;k<n;k++)if(Math.abs(fact.lu[k*n+k])<1e-12)throw new CircuitError('Circuit is singular or ill-conditioned. Check floating nodes and ideal-source loops.');
        }
        entry={mna,method:useTrap?'trap':'be'};
        if(plan.mnaCache.size>=6){
            const oldest=plan.mnaCache.keys().next().value;
            plan.mnaCache.delete(oldest);
        }
        plan.mnaCache.set(mKey,entry);
        return entry;
    }
    function computeResidual(mat,rhs,x,n){
        let maxX=1;
        for(let i=0;i<n;i++){
            if(!Number.isFinite(x[i]))return Infinity;
            const av=Math.abs(x[i]);if(av>maxX)maxX=av;
        }
        let residual=0;
        for(let i=0;i<n;i++){
            let sum=-rhs[i],scale=Math.abs(rhs[i]),rowNorm=0;
            const off=i*n;
            for(let j=0;j<n;j++){
                const aij=mat[off+j];
                sum+=aij*x[j];
                scale+=Math.abs(aij*x[j]);
                rowNorm+=Math.abs(aij);
            }
            const r=Math.abs(sum)/Math.max(1e-12,scale,rowNorm*maxX*1e-3);
            if(!Number.isFinite(r))return Infinity;
            if(r>residual)residual=r;
        }
        return residual;
    }
    function solve(compiled,{mode='dc',previous={},previousInductors={},previousCapCurrents=null,previousIndVoltages=null,previousDiodeVoltages=null,previousSemiState=null,h=0,initial=null,time=0,method='be',measureWires=true}={}){
        if(mode==='transient'&&!initial&&(!Number.isFinite(h)||h<=0))throw new CircuitError('Transient step must be positive and finite.');
        const useTrap=method==='trap'&&mode==='transient'&&!initial&&!!(previousCapCurrents||previousIndVoltages);
        const effMethod=useTrap?'trap':'be';
        const plan=getPlan(compiled,mode,initial,time);
        const {refs,nodeIds,index,voltageSources,vsIndexMap,transformers,tfIndexMap,diodes,bjts,mosfets,ptcLamps,seg7s,fuses,n}=plan;
        const idxOf=id=>index.has(id)?index.get(id):-1;
        let staticEntry;
        try{
            staticEntry=getOrBuildStaticMNA(compiled,plan,mode,initial,h,effMethod);
        }catch(error){
            if(error instanceof CircuitError&&!error.ids.length)error.ids=compiled.components.map(c=>c.id);
            throw error;
        }
        const mna=staticEntry.mna;
        const diagnostics=[];

        const stampDynamicRhs=(srcScale=1)=>{
            for(const c of compiled.components){
                if(c.type==='current'){
                    mna.stampI(idxOf(c.b),idxOf(c.a),sourceValue(c,time)*srcScale,true);
                }else if(c.type==='ohmmeter'){
                    const rRef=Math.max(10,c.value||1000);
                    mna.stampI(idxOf(c.a),idxOf(c.b),(OHMMETER_VTEST/rRef)*srcScale,true);
                }else if(c.type==='capacitor'&&mode==='transient'&&!initial){
                    const vPrev=previous[c.id]||0;
                    if(useTrap&&previousCapCurrents&&Number.isFinite(previousCapCurrents[c.id])){
                        const comp=SimCore.ReactiveCompanion.capCompanionTrap(c.value,h,vPrev,previousCapCurrents[c.id],0);
                        mna.stampI(idxOf(c.a),idxOf(c.b),comp.iEq,true);
                    }else{
                        mna.stampI(idxOf(c.a),idxOf(c.b),(c.value/h)*vPrev,true);
                    }
                }else if(c.type==='inductor'){
                    const iPrev=previousInductors[c.id]!==undefined?previousInductors[c.id]:(c.initialCurrent||0);
                    if(mode==='transient'&&!initial){
                        if(useTrap&&previousIndVoltages&&Number.isFinite(previousIndVoltages[c.id])){
                            const comp=SimCore.ReactiveCompanion.indCompanionTrap(c.value,h,iPrev,previousIndVoltages[c.id],0);
                            mna.stampI(idxOf(c.b),idxOf(c.a),comp.iEq,true);
                        }else{
                            mna.stampI(idxOf(c.b),idxOf(c.a),iPrev,true);
                        }
                    }else if(initial){
                        mna.stampI(idxOf(c.b),idxOf(c.a),iPrev,true);
                    }
                }else if(c.type==='transformer'&&c.ratio!==null){
                    const imPrev=(mode==='transient')?(previousInductors[c.id]||0):0;
                    if(mode==='transient'&&!initial){
                        if(useTrap&&previousIndVoltages&&Number.isFinite(previousIndVoltages[c.id])){
                            const comp=SimCore.ReactiveCompanion.indCompanionTrap(TRANSFORMER_LM,h,imPrev,previousIndVoltages[c.id],0);
                            mna.stampI(idxOf(c.b),idxOf(c.a),comp.iEq,true);
                        }else{
                            mna.stampI(idxOf(c.b),idxOf(c.a),imPrev,true);
                        }
                    }else if(initial){
                        mna.stampI(idxOf(c.b),idxOf(c.a),imPrev,true);
                    }
                }
            }
            for(let k=0;k<voltageSources.length;k++){
                mna.workB[nodeIds.length+k]=voltageSources[k].constraint*srcScale;
            }
        };

        let x=null,residual=0;
        const diodeVoltages=new Map();
        const diodeCompanions=new Map();
        const bjtState=new Map();
        const bjtCompanions=new Map();
        const mosState=new Map();
        const mosCompanions=new Map();
        const ptcVoltages=new Map();
        const ptcCompanions=new Map();
        const seg7Voltages=new Map();
        const seg7Companions=new Map();
        const trippedFuses=new Set();

        const runCoreSolve=()=>{
            const hasActiveFuseTrip=trippedFuses.size>0;
            if(!plan.isNonlinear&&!hasActiveFuseTrip){
                mna.beginLinearStep();
                stampDynamicRhs(1);
                const res=mna.solveLinear();
                plan.stats.solveCount++;
                x=res.x;
                residual=computeResidual(mna.origA,mna.workB,x,n);
                return;
            }
            const dParamMap=new Map();
            for(const d of diodes)dParamMap.set(d.id,diodeParams(d));

            const initNonlinearStates=(zeroStart=false)=>{
                for(const d of diodes){
                    const vInit=!zeroStart&&previousDiodeVoltages&&Number.isFinite(previousDiodeVoltages[d.id])?previousDiodeVoltages[d.id]:0;
                    diodeVoltages.set(d.id,vInit);
                }
                for(const l of ptcLamps){
                    const vInit=!zeroStart&&previousDiodeVoltages&&Number.isFinite(previousDiodeVoltages[l.id])?previousDiodeVoltages[l.id]:0;
                    ptcVoltages.set(l.id,vInit);
                }
                for(const s of seg7s){
                    const prevArr=!zeroStart?previousSemiState?.[s.id]?.segV:null;
                    seg7Voltages.set(s.id,Array.isArray(prevArr)&&prevArr.length===7?prevArr.slice():[0,0,0,0,0,0,0]);
                }
                for(const q of bjts){
                    const ps=!zeroStart?previousSemiState?.[q.id]:null;
                    bjtState.set(q.id,ps?{...ps}:{vB:0,vC:0,vE:0,vbePrev:zeroStart?0:0.5,vbcPrev:zeroStart?0:-0.5});
                }
                for(const m of mosfets){
                    const ps=!zeroStart?previousSemiState?.[m.id]:null;
                    mosState.set(m.id,ps?{...ps}:{vG:0,vD:0,vS:0,hasPrev:false});
                }
            };

            const runNewtonPass=({gDiag=0,srcScale=1,maxIter=80}={})=>{
                const iters=plan.isNonlinear?maxIter:1;
                let converged=!plan.isNonlinear;
                let prevX=null,prevDx=null;
                for(let iter=0;iter<iters;iter++){
                    mna.beginNonlinearIter();
                    stampDynamicRhs(srcScale);
                    if(gDiag>0){
                        for(let i=0;i<nodeIds.length;i++)mna.stampMatrix(i,i,gDiag,true);
                    }
                    // Replace tripped fuses in workA cleanly without mutating origA or compiled
                    for(const f of fuses){
                        if(!f.blown&&trippedFuses.has(f.id)){
                            const deltaG=FUSE_GOFF-(1/FUSE_RON);
                            mna.stampG(idxOf(f.a),idxOf(f.b),deltaG,true);
                        }
                    }
                    for(const d of diodes){
                        const p=dParamMap.get(d.id);
                        const vd=diodeVoltages.get(d.id);
                        const comp=SimCore.Nonlinear.diodeCompanion(vd,{...p,subiter:iter});
                        diodeCompanions.set(d.id,comp);
                        const ia=idxOf(d.a),ib=idxOf(d.b);
                        mna.stampG(ia,ib,comp.geq,true);
                        mna.stampI(ib,ia,comp.ieq,true);
                    }
                    for(const l of ptcLamps){
                        const vl=ptcVoltages.get(l.id);
                        const comp=SimCore.Nonlinear.ptcFilamentCompanion(vl,{rHot:l.value,rCold:l.value/8,vRated:9});
                        ptcCompanions.set(l.id,comp);
                        const ia=idxOf(l.a),ib=idxOf(l.b);
                        mna.stampG(ia,ib,comp.geq,true);
                        mna.stampI(ib,ia,comp.ieq,true);
                    }
                    for(const s of seg7s){
                        const vArr=seg7Voltages.get(s.id);
                        const comps=[];
                        const iCom=idxOf(s.pinNets[7]);
                        const vfSeg=Number.isFinite(s.value)&&s.value>0?s.value:2.0;
                        for(let k=0;k<7;k++){
                            const comp=SimCore.Nonlinear.diodeCompanion(vArr[k],{vf:vfSeg,vz:0,vScale:DIODE_VSCALE,iRef:DIODE_IREF,rs:SEG7_RON,gmin:DIODE_GOFF,subiter:iter});
                            comps.push(comp);
                            const iAn=idxOf(s.pinNets[k]);
                            mna.stampG(iAn,iCom,comp.geq,true);
                            mna.stampI(iCom,iAn,comp.ieq,true);
                        }
                        seg7Companions.set(s.id,comps);
                    }
                    for(const q of bjts){
                        const st=bjtState.get(q.id);
                        const p=q.type==='pnp'?-1:1;
                        const gEff=Math.max(gDiag>0?Math.min(gDiag,1e-6):1e-12,iter>45?Math.min(1e-2,Math.exp(-20*(1-Math.min(1,iter/160)))):1e-12);
                        const comp=SimCore.Nonlinear.bjtCompanion(st.vB,st.vC,st.vE,{
                            polarity:p,betaF:q.value,betaR:2.0,vaf:100,is:1e-13,gmin:gEff,
                            vbePrev:iter>0?st.vbePrev:undefined,vbcPrev:iter>0?st.vbcPrev:undefined
                        });
                        bjtCompanions.set(q.id,comp);
                        const iB=idxOf(q.a),iC=idxOf(q.b),iE=idxOf(q.c);
                        mna.stampMatrix(iB,iB,comp.gpi+comp.gmu,true);mna.stampMatrix(iB,iC,-comp.gmu,true);mna.stampMatrix(iB,iE,-comp.gpi,true);
                        mna.stampMatrix(iC,iB,comp.gm-comp.gmu,true);mna.stampMatrix(iC,iC,comp.gmu+comp.go,true);mna.stampMatrix(iC,iE,-(comp.gm+comp.go),true);
                        mna.stampMatrix(iE,iB,-(comp.gpi+comp.gm),true);mna.stampMatrix(iE,iC,-comp.go,true);mna.stampMatrix(iE,iE,comp.gpi+comp.gm+comp.go,true);
                        mna.stampRhs(iB,comp.rhsB,true);mna.stampRhs(iC,comp.rhsC,true);mna.stampRhs(iE,comp.rhsE,true);
                    }
                    for(const m of mosfets){
                        const st=mosState.get(m.id);
                        const p=m.type==='pmos'?-1:1;
                        const gEff=gDiag>0?Math.max(1e-12,Math.min(gDiag,1e-6)):1e-12;
                        const comp=SimCore.Nonlinear.mosfetCompanion(st.vG,st.vD,st.vS,{
                            polarity:p,vth:m.value,beta:0.25,lambda:0.02,gmin:gEff,
                            vGPrev:st.hasPrev?st.vG:undefined,vDPrev:st.hasPrev?st.vD:undefined,vSPrev:st.hasPrev?st.vS:undefined
                        });
                        mosCompanions.set(m.id,comp);
                        const iG=idxOf(m.a),iD0=idxOf(m.b),iS0=idxOf(m.c);
                        const iD=comp.swapped?iS0:iD0,iS=comp.swapped?iD0:iS0;
                        mna.stampG(iD,iS,comp.gds,true);
                        if(comp.gm!==0)mna.stampVCCS(iD,iS,iG,iS,comp.gm,true);
                        mna.stampRhs(iD,comp.rhsEffD,true);mna.stampRhs(iS,comp.rhsEffS,true);
                    }
                    if(n>0){
                        for(let i=0;i<n;i++){
                            let rMax=0;const off=i*n;
                            for(let j=0;j<n;j++){const av=Math.abs(mna.workA[off+j]);if(av>rMax)rMax=av;}
                            if(!rMax)return {ok:false,converged:false,structuralZero:true,error:new CircuitError('Unconstrained node or source: add a return path or remove redundant ideal sources.',compiled.components.map(c=>c.id))};
                        }
                    }
                    const res=mna.solveNonlinear();
                    plan.stats.factorCount++;
                    plan.stats.solveCount++;
                    if(res.singularCount>0)return {ok:false,converged:false,structuralZero:false,error:new CircuitError('Circuit is singular or ill-conditioned. Check floating nodes and ideal-source loops.',compiled.components.map(c=>c.id))};
                    const lu=mna._scratch.lu;
                    for(let k=0;k<n;k++)if(Math.abs(lu[k*n+k])<1e-12)return {ok:false,converged:false,structuralZero:false,error:new CircuitError('Circuit is singular or ill-conditioned. Check floating nodes and ideal-source loops.',compiled.components.map(c=>c.id))};
                    x=res.x;
                    if(!plan.isNonlinear){converged=true;break;}
                    // Direction-aware Newton 2-cycle damping safeguard
                    let damp=1.0;
                    const prevXBefore=prevX;
                    if(prevXBefore&&SimCore.Stability){
                        const dxCur=new Float64Array(n);
                        for(let i=0;i<n;i++)dxCur[i]=x[i]-prevXBefore[i];
                        if(prevDx&&iter>=4)damp=SimCore.Stability.newtonDampCheck(dxCur,prevDx);
                        prevDx=dxCur;
                    }
                    const xEval=damp<1.0&&prevXBefore?Float64Array.from(x,(v,i)=>prevXBefore[i]+damp*(v-prevXBefore[i])):x;
                    prevX=Float64Array.from(xEval);
                    let maxDelta=0,anyLimited=damp<1.0;
                    for(const d of diodes){
                        const ia=idxOf(d.a),ib=idxOf(d.b);
                        const vSolved=(ia>=0?xEval[ia]:0)-(ib>=0?xEval[ib]:0);
                        const vOld=diodeVoltages.get(d.id);
                        const lim=SimCore.Nonlinear.limitDiodeStep(vSolved,vOld,dParamMap.get(d.id));
                        const delta=Math.abs(vSolved-vOld);
                        if(delta>maxDelta)maxDelta=delta;
                        if(lim.limited)anyLimited=true;
                        diodeVoltages.set(d.id,lim.v);
                    }
                    for(const l of ptcLamps){
                        const ia=idxOf(l.a),ib=idxOf(l.b);
                        const vSolved=(ia>=0?xEval[ia]:0)-(ib>=0?xEval[ib]:0);
                        const vOld=ptcVoltages.get(l.id);
                        const delta=Math.abs(vSolved-vOld);
                        if(delta>maxDelta)maxDelta=delta;
                        ptcVoltages.set(l.id,vSolved);
                    }
                    for(const s of seg7s){
                        const vArr=seg7Voltages.get(s.id);
                        const iCom=idxOf(s.pinNets[7]);
                        const vfSeg=Number.isFinite(s.value)&&s.value>0?s.value:2.0;
                        const pSeg={vf:vfSeg,vz:0,vScale:DIODE_VSCALE,iRef:DIODE_IREF};
                        for(let k=0;k<7;k++){
                            const iAn=idxOf(s.pinNets[k]);
                            const vSolved=(iAn>=0?xEval[iAn]:0)-(iCom>=0?xEval[iCom]:0);
                            const vOld=vArr[k];
                            const lim=SimCore.Nonlinear.limitDiodeStep(vSolved,vOld,pSeg);
                            const delta=Math.abs(vSolved-vOld);
                            if(delta>maxDelta)maxDelta=delta;
                            if(lim.limited)anyLimited=true;
                            vArr[k]=lim.v;
                        }
                    }
                    for(const q of bjts){
                        const iB=idxOf(q.a),iC=idxOf(q.b),iE=idxOf(q.c);
                        const nB=iB>=0?xEval[iB]:0,nC=iC>=0?xEval[iC]:0,nE=iE>=0?xEval[iE]:0;
                        const comp=bjtCompanions.get(q.id);
                        const p=q.type==='pnp'?-1:1;
                        const newVbe=p*(nB-nE),newVbc=p*(nB-nC);
                        const delta=Math.max(Math.abs(newVbe-comp.vbe),Math.abs(newVbc-comp.vbc));
                        if(delta>maxDelta)maxDelta=delta;
                        if(comp.limited)anyLimited=true;
                        bjtState.set(q.id,{vB:nB,vC:nC,vE:nE,vbePrev:comp.vbe,vbcPrev:comp.vbc});
                    }
                    for(const m of mosfets){
                        const iG=idxOf(m.a),iD=idxOf(m.b),iS=idxOf(m.c);
                        const nG=iG>=0?xEval[iG]:0,nD=iD>=0?xEval[iD]:0,nS=iS>=0?xEval[iS]:0;
                        const st=mosState.get(m.id),comp=mosCompanions.get(m.id);
                        const delta=Math.max(Math.abs(nG-st.vG),Math.abs(nD-st.vD),Math.abs(nS-st.vS));
                        if(delta>maxDelta)maxDelta=delta;
                        if(comp&&comp.limited)anyLimited=true;
                        mosState.set(m.id,{vG:nG,vD:nD,vS:nS,hasPrev:true});
                    }
                    // Dual SPICE convergence check: node voltages + nonlinear branch-current consistency
                    if(!anyLimited&&maxDelta<1e-7&&(iter>=1||!plan.isNonlinear)){
                        const nodeOk=!prevXBefore||!SimCore.Stability||SimCore.Stability.checkNodeConvergence(xEval,prevXBefore,nodeIds.length);
                        let branchOk=nodeOk;
                        if(branchOk&&SimCore.Stability){
                            for(const d of diodes){
                                const ia=idxOf(d.a),ib=idxOf(d.b);
                                const vSolved=(ia>=0?xEval[ia]:0)-(ib>=0?xEval[ib]:0);
                                const comp=diodeCompanions.get(d.id);
                                const iHat=comp.geq*vSolved+comp.ieq;
                                const iEval=SimCore.Nonlinear.diodeCompanion(vSolved,{...dParamMap.get(d.id),subiter:iter}).i;
                                if(!SimCore.Stability.checkBranchCurrentConvergence(iHat,iEval)){branchOk=false;break;}
                            }
                            if(branchOk){
                                for(const l of ptcLamps){
                                    const ia=idxOf(l.a),ib=idxOf(l.b);
                                    const vSolved=(ia>=0?xEval[ia]:0)-(ib>=0?xEval[ib]:0);
                                    const comp=ptcCompanions.get(l.id);
                                    const iHat=comp.geq*vSolved+comp.ieq;
                                    const iEval=SimCore.Nonlinear.ptcFilamentCompanion(vSolved,{rHot:l.value,rCold:l.value/8,vRated:9}).i;
                                    if(!SimCore.Stability.checkBranchCurrentConvergence(iHat,iEval)){branchOk=false;break;}
                                }
                            }
                            if(branchOk){
                                for(const q of bjts){
                                    const iB=idxOf(q.a),iC=idxOf(q.b),iE=idxOf(q.c);
                                    const nB=iB>=0?xEval[iB]:0,nC=iC>=0?xEval[iC]:0,nE=iE>=0?xEval[iE]:0;
                                    const comp=bjtCompanions.get(q.id);
                                    const p=q.type==='pnp'?-1:1;
                                    const gEff=Math.max(gDiag>0?Math.min(gDiag,1e-6):1e-12,iter>45?Math.min(1e-2,Math.exp(-20*(1-Math.min(1,iter/160)))):1e-12);
                                    const iBHat=(comp.gpi+comp.gmu)*nB-comp.gmu*nC-comp.gpi*nE-comp.rhsB;
                                    const iCHat=(comp.gm-comp.gmu)*nB+(comp.gmu+comp.go)*nC-(comp.gm+comp.go)*nE-comp.rhsC;
                                    const evalQ=SimCore.Nonlinear.bjtCompanion(nB,nC,nE,{polarity:p,betaF:q.value,betaR:2.0,vaf:100,is:1e-13,gmin:gEff});
                                    if(!SimCore.Stability.checkBranchCurrentConvergence(iBHat,evalQ.ib)||!SimCore.Stability.checkBranchCurrentConvergence(iCHat,evalQ.ic)){branchOk=false;break;}
                                }
                            }
                            if(branchOk){
                                for(const m of mosfets){
                                    const iG=idxOf(m.a),iD=idxOf(m.b),iS=idxOf(m.c);
                                    const nG=iG>=0?xEval[iG]:0,nD=iD>=0?xEval[iD]:0,nS=iS>=0?xEval[iS]:0;
                                    const comp=mosCompanions.get(m.id);
                                    const p=m.type==='pmos'?-1:1;
                                    const gEff=gDiag>0?Math.max(1e-12,Math.min(gDiag,1e-6)):1e-12;
                                    const vEffD=comp.swapped?nS:nD,vEffS=comp.swapped?nD:nS;
                                    const iEffDHat=comp.gds*(vEffD-vEffS)+comp.gm*(nG-vEffS)-comp.rhsEffD;
                                    const iDHat=comp.swapped?-iEffDHat:iEffDHat;
                                    const evalM=SimCore.Nonlinear.mosfetCompanion(nG,nD,nS,{polarity:p,vth:m.value,beta:0.25,lambda:0.02,gmin:gEff});
                                    if(!SimCore.Stability.checkBranchCurrentConvergence(iDHat,evalM.id)){branchOk=false;break;}
                                }
                            }
                        }
                        if(branchOk){
                            converged=true;
                            break;
                        }
                    }
                }
                const resNorm=x?computeResidual(mna.workA,mna.workB,x,n):Infinity;
                return {ok:true,converged,residual:resNorm};
            };

            // Stage 1: Direct Newton-Raphson (zero overhead on well-behaved circuits)
            initNonlinearStates(false);
            let out=runNewtonPass({gDiag:0,srcScale:1,maxIter:80});
            if(!out.ok&&out.structuralZero)throw out.error;

            // Stage 2: Dynamic Diagonal Gmin Stepping (SPICE DC continuation fallback)
            if(plan.isNonlinear&&(!out.ok||!out.converged)){
                initNonlinearStates(false);
                const gLadder=[1e-2,1e-4,1e-6,1e-8,1e-10,1e-12,0];
                let ladderOk=true;
                for(let gi=0;gi<gLadder.length;gi++){
                    const gStep=gLadder[gi];
                    const stepRes=runNewtonPass({gDiag:gStep,srcScale:1,maxIter:gStep===0?80:40});
                    if(!stepRes.ok){ladderOk=false;out=stepRes;break;}
                    out=stepRes;
                }
                if(!ladderOk&&out.structuralZero)throw out.error;
            }

            // Stage 3: Adaptive Source Stepping (0 -> 1 continuation for ultra-stiff circuits)
            if(plan.isNonlinear&&(!out.ok||!out.converged)){
                initNonlinearStates(true);
                let sCur=0,sStep=0.25,sTries=0;
                let sRes=runNewtonPass({gDiag:1e-12,srcScale:0,maxIter:30});
                if(sRes.ok){
                    while(sCur<1-1e-9&&sTries++<24){
                        const sNext=Math.min(1,sCur+sStep);
                        const tryRes=runNewtonPass({gDiag:1e-12,srcScale:sNext,maxIter:45});
                        if(tryRes.ok&&tryRes.converged){
                            sCur=sNext;
                            sStep=Math.min(0.5,sStep*1.5);
                            sRes=tryRes;
                        }else{
                            sStep*=0.5;
                            if(sStep<1e-3)break;
                        }
                    }
                    if(sCur>=1-1e-9){
                        out=runNewtonPass({gDiag:0,srcScale:1,maxIter:80});
                    }else{
                        out=sRes;
                    }
                }
            }

            if(!out.ok)throw out.error;
            residual=out.residual;
            if(!out.converged)diagnostics.push('Nonlinear semiconductor solver settled at iteration cap.');
        };

        runCoreSolve();
        // Pure fuse overcurrent check: if any intact fuse exceeds its rated current, trip locally and re-solve!
        if(fuses.length){
            for(let pass=0;pass<fuses.length;pass++){
                let newlyTripped=false;
                for(const f of fuses){
                    if(f.blown||trippedFuses.has(f.id))continue;
                    const ia=idxOf(f.a),ib=idxOf(f.b);
                    const v=(ia>=0?x[ia]:0)-(ib>=0?x[ib]:0);
                    if(Math.abs(v/FUSE_RON)>f.value*1.001){
                        trippedFuses.add(f.id);
                        newlyTripped=true;
                    }
                }
                if(!newlyTripped)break;
                runCoreSolve();
            }
        }

        if(!Number.isFinite(residual)||residual>1e-6)throw new CircuitError('Numerical residual is too large; rescale extreme component values.');
        // Copy solution vector out of reusable mna.x workspace before returning
        const xSnap=Float64Array.from(x);
        const nodeVoltages={};
        for(const net of compiled.nets)nodeVoltages[net.id]={value:index.has(net.id)?xSnap[index.get(net.id)]:0,domain:refs.domainOf.get(net.id).id,local:refs.domainOf.get(net.id).local,reference:refs.domainOf.get(net.id).reference};
        const componentResults={};
        for(const c of compiled.components){
            if(c.type==='transformer'){
                const vpa=nodeVoltages[c.a].value,vpb=nodeVoltages[c.b].value,vsa=nodeVoltages[c.sa].value,vsb=nodeVoltages[c.sb].value;
                const vp=vpa-vpb,vs=vsa-vsb;
                const k=tfIndexMap.has(c.id)?tfIndexMap.get(c.id):-1;
                const is=k<0?0:xSnap[nodeIds.length+voltageSources.length+k];
                const imPrev=previousInductors[c.id]||0;
                let im=0;
                if(c.ratio!==null){
                    if(mode==='transient'&&!initial){
                        if(useTrap&&previousIndVoltages&&Number.isFinite(previousIndVoltages[c.id])){
                            im=SimCore.ReactiveCompanion.updateIndCurrentTrap(imPrev,previousIndVoltages[c.id],vp,TRANSFORMER_LM,h,0).iInd;
                        }else{
                            im=imPrev+(h/TRANSFORMER_LM)*vp;
                        }
                    }else if(mode==='dc'){
                        im=vp/TRANSFORMER_RW;
                    }else{
                        im=imPrev;
                    }
                }
                const ip=c.ratio===null?0:(mode==='dc'?im:(-c.ratio*is+im));
                const power=vp*ip+vs*is;
                componentResults[c.id]={
                    va:vpa,vb:vpb,vsa,vsb,
                    voltage:vp,primaryVoltage:vp,secondaryVoltage:vs,
                    current:ip,primaryCurrent:ip,secondaryCurrent:is,magnetizingCurrent:im,
                    power,ratio:c.ratio,configured:c.ratio!==null,
                    domainA:nodeVoltages[c.a].domain,domainB:nodeVoltages[c.b].domain,
                    domainSA:nodeVoltages[c.sa].domain,domainSB:nodeVoltages[c.sb].domain,
                    local:nodeVoltages[c.a].local||nodeVoltages[c.b].local||nodeVoltages[c.sa].local||nodeVoltages[c.sb].local
                };
                continue;
            }
            if(c.type==='potentiometer'){
                const va=nodeVoltages[c.a].value,vb=nodeVoltages[c.b].value,vw=nodeVoltages[c.c].value;
                const w=Math.max(0,Math.min(1,c.wiper??0.5));
                const rAW=Math.max(1e-3,c.value*w),rWB=Math.max(1e-3,c.value*(1-w));
                const iAW=(va-vw)/rAW,iWB=(vw-vb)/rWB;
                const ia=iAW,ib=-iWB,ic=iWB-iAW; // exact KCL: ia + ib + ic === 0
                const power=(va-vw)*iAW+(vw-vb)*iWB;
                componentResults[c.id]={
                    va,vb,vc:vw,vw,
                    voltage:vw-vb,vAW:va-vw,vWB:vw-vb,
                    current:iAW,ia,ib,ic,iAW,iWB,
                    rAW,rWB,wiper:w,power,
                    domainA:nodeVoltages[c.a].domain,domainB:nodeVoltages[c.b].domain,domainC:nodeVoltages[c.c].domain,
                    local:nodeVoltages[c.a].local||nodeVoltages[c.b].local||nodeVoltages[c.c].local
                };
                continue;
            }
            if(c.type==='npn'||c.type==='pnp'){
                const vB=nodeVoltages[c.a].value,vC=nodeVoltages[c.b].value,vE=nodeVoltages[c.c].value;
                const comp=bjtCompanions.get(c.id);
                // Exact KCL terminal currents matching the final stamped linearized Jacobian Y_BCE * V - rhs
                const iB=comp?((comp.gpi+comp.gmu)*vB-comp.gmu*vC-comp.gpi*vE-comp.rhsB):0;
                const iC=comp?((comp.gm-comp.gmu)*vB+(comp.gmu+comp.go)*vC-(comp.gm+comp.go)*vE-comp.rhsC):0;
                const iE=-(iB+iC);
                const p=c.type==='pnp'?-1:1;
                const vbe=p*(vB-vE),vce=p*(vC-vE),vbc=p*(vB-vC);
                const conducting=Math.abs(iC)>1e-6||Math.abs(iB)>1e-6;
                const region=!conducting?'Cutoff':(vbc>0.35?'Saturation':'Active');
                const power=vB*iB+vC*iC+vE*iE;
                componentResults[c.id]={
                    va:vB,vb:vC,vc:vE,vB,vC,vE,vbe,vce,vbc,
                    voltage:vce,current:p*iC,
                    ia:iB,ib:iC,ic:iE, // terminal 0=B, 1=C, 2=E
                    iBase:iB,iCollector:iC,iEmitter:iE,
                    conducting,region,beta:c.value,power,
                    domainA:nodeVoltages[c.a].domain,domainB:nodeVoltages[c.b].domain,domainC:nodeVoltages[c.c].domain,
                    local:nodeVoltages[c.a].local||nodeVoltages[c.b].local||nodeVoltages[c.c].local
                };
                continue;
            }
            if(c.type==='nmos'||c.type==='pmos'){
                const vG=nodeVoltages[c.a].value,vD=nodeVoltages[c.b].value,vS=nodeVoltages[c.c].value;
                const comp=mosCompanions.get(c.id);
                const iG=(vG-vS)*1e-12;
                let iD=0,iS=-iG;
                if(comp){
                    const vEffD=comp.swapped?vS:vD,vEffS=comp.swapped?vD:vS;
                    const iEffD=comp.gds*(vEffD-vEffS)+comp.gm*(vG-vEffS)-comp.rhsEffD;
                    iD=comp.swapped?-iEffD:iEffD;
                    iS=-(iG+iD);
                }
                const p=c.type==='pmos'?-1:1;
                const vgs=p*(vG-vS),vds=p*(vD-vS);
                const region=comp?(comp.region==='CUTOFF'?'Cutoff':comp.region==='TRIODE'?'Triode':'Saturation'):'Cutoff';
                const conducting=region!=='Cutoff'&&Math.abs(iD)>1e-7;
                const power=vG*iG+vD*iD+vS*iS;
                componentResults[c.id]={
                    va:vG,vb:vD,vc:vS,vG,vD,vS,vgs,vds,
                    voltage:vds,current:p*iD,
                    ia:iG,ib:iD,ic:iS, // terminal 0=G, 1=D, 2=S
                    iGate:iG,iDrain:iD,iSource:iS,
                    conducting,region,vth:c.value,power,
                    domainA:nodeVoltages[c.a].domain,domainB:nodeVoltages[c.b].domain,domainC:nodeVoltages[c.c].domain,
                    local:nodeVoltages[c.a].local||nodeVoltages[c.b].local||nodeVoltages[c.c].local
                };
                continue;
            }
            if(c.type==='seg7_led'){
                const vCom=nodeVoltages[c.pinNets[7]].value;
                const comps=seg7Companions.get(c.id)||[];
                const segVoltages=[],segCurrents=[],segBrightness=[],segLit=[];
                let totalI=0,power=0;
                for(let k=0;k<7;k++){
                    const vaK=nodeVoltages[c.pinNets[k]].value;
                    const vk=vaK-vCom;
                    const comp=comps[k];
                    const ik=comp?(comp.geq*vk+comp.ieq):0;
                    const b=ik>1e-5?Math.min(1,ik/0.015):0;
                    segVoltages.push(vk);segCurrents.push(ik);segBrightness.push(b);segLit.push(ik>1e-4);
                    totalI+=ik;power+=vk*ik;
                }
                componentResults[c.id]={
                    va:nodeVoltages[c.pinNets[0]].value,vb:vCom,vCom,
                    voltage:Math.max(0,...segVoltages),current:totalI,power,
                    segVoltages,segCurrents,segBrightness,segLit,
                    litCount:segLit.filter(Boolean).length,
                    domainA:nodeVoltages[c.pinNets[0]].domain,domainB:nodeVoltages[c.pinNets[7]].domain,
                    local:c.pinNets.some(nid=>nodeVoltages[nid].local)
                };
                continue;
            }
            const va=nodeVoltages[c.a].value,vb=nodeVoltages[c.b].value,same=nodeVoltages[c.a].domain===nodeVoltages[c.b].domain,v=same?va-vb:null;
            let i=0;
            if(c.type==='resistor'||(c.type==='lamp'&&!c.nonlinear))i=v/c.value;
            if(c.type==='lamp'&&c.nonlinear){
                const comp=ptcCompanions.get(c.id);
                i=v===null?null:(comp?(comp.geq*v+comp.ieq):v/c.value);
            }
            if(c.type==='rheostat'){
                const w=Math.max(0,Math.min(1,c.wiper??0.5));
                const rEff=Math.max(1e-3,c.value*w);
                i=v===null?null:(v/rEff);
            }
            if(c.type==='ammeter')i=v===null?null:(v/Math.max(1e-4,c.value||AMMETER_R));
            if(c.type==='voltmeter')i=v===null?null:(v/Math.max(1e3,c.value||VOLTMETER_R));
            if(c.type==='ohmmeter'){
                const rRef=Math.max(10,c.value||1000);
                // Current entering terminal A from the external circuit: (V - V_test)/R_ref
                i=v===null?null:((v-OHMMETER_VTEST)/rRef);
            }
            if(c.type==='fuse'){const isBlown=Boolean(c.blown||trippedFuses.has(c.id));i=v===null?null:(isBlown?v*FUSE_GOFF:v/FUSE_RON);}
            if(c.type==='current')i=sourceValue(c,time);
            if(c.type==='voltage'||c.type==='ac'){const k=vsIndexMap.has(c.id)?vsIndexMap.get(c.id):-1;i=k<0?null:xSnap[nodeIds.length+k];}
            if(c.type==='capacitor'){
                if(mode==='dc')i=0;
                else if(initial)i=null;
                else if(useTrap&&previousCapCurrents&&Number.isFinite(previousCapCurrents[c.id])){
                    i=SimCore.ReactiveCompanion.updateCapVoltageTrap(previous[c.id]||0,previousCapCurrents[c.id],v,c.value,h,0).iBranch;
                }else{
                    i=(c.value/h)*(v-(previous[c.id]||0));
                }
            }
            if(c.type==='inductor'){
                const iPrev=previousInductors[c.id]!==undefined?previousInductors[c.id]:(c.initialCurrent||0);
                if(v===null)i=null;
                else if(mode==='transient'&&!initial){
                    if(useTrap&&previousIndVoltages&&Number.isFinite(previousIndVoltages[c.id])){
                        i=SimCore.ReactiveCompanion.updateIndCurrentTrap(iPrev,previousIndVoltages[c.id],v,c.value,h,0).iInd;
                    }else{
                        i=iPrev+(h/c.value)*v;
                    }
                }else if(mode==='dc')i=v/INDUCTOR_RW;
                else i=iPrev;
            }
            if(c.type==='diode'||c.type==='schottky'||c.type==='led'||c.type==='zener'){
                const comp=diodeCompanions.get(c.id);
                // Exact KCL current matching the final stamped linearized companion at solved v
                i=v===null?null:(comp?(comp.geq*v+comp.ieq):v*DIODE_GOFF);
            }
            if((c.type==='switch'||c.type==='pushbutton')&&c.closed)i=null;
            const result={va,vb,voltage:v,current:i,power:i===null||v===null?null:v*i,domainA:nodeVoltages[c.a].domain,domainB:nodeVoltages[c.b].domain,local:nodeVoltages[c.a].local||nodeVoltages[c.b].local};
            if(c.type==='rheostat'){
                const w=Math.max(0,Math.min(1,c.wiper??0.5));
                result.wiper=w;result.effectiveResistance=Math.max(1e-3,c.value*w);
            }
            if(c.type==='lamp'&&c.nonlinear){
                const comp=ptcCompanions.get(c.id);
                result.nonlinear=true;
                result.effectiveResistance=comp?comp.rEff:c.value;
                result.temperatureK=comp?comp.tempK:300;
            }
            if(c.type==='ammeter'){result.measuredCurrent=i;result.burdenVoltage=v;}
            if(c.type==='voltmeter'){result.measuredVoltage=v;}
            if(c.type==='ohmmeter'){
                const rRef=Math.max(10,c.value||1000);
                const myDom=nodeVoltages[c.a].domain;
                const hasLiveSource=compiled.components.some(other=>
                    (other.type==='voltage'||other.type==='ac'||other.type==='current')&&
                    nodeVoltages[other.a]?.domain===myDom&&
                    Math.abs(sourceValue(other,time))>1e-9
                );
                const liveWarning=hasLiveSource||v===null||v<-1e-3||v>OHMMETER_VTEST+1e-3;
                const isOpen=!liveWarning&&v>=OHMMETER_VTEST-1e-6;
                const measuredResistance=liveWarning?null:(isOpen?Infinity:Math.max(0,rRef*v/(OHMMETER_VTEST-v)));
                result.measuredResistance=measuredResistance;
                result.liveWarning=liveWarning;
                result.openCircuit=isOpen;
            }
            if(c.type==='capacitor'){result.charge=v===null?null:c.value*v;result.energy=v===null?null:.5*c.value*v*v;}
            if(c.type==='inductor'){result.inductorCurrent=i;result.flux=i===null?null:c.value*i;result.energy=i===null?null:.5*c.value*i*i;}
            if(c.type==='diode'||c.type==='schottky'||c.type==='led'||c.type==='zener'){
                const fwdOn=i!==null&&i>1e-6;
                const revOn=c.type==='zener'&&i!==null&&i<-1e-6;
                result.conducting=fwdOn||revOn;
                result.conductionMode=fwdOn?'Forward ON':revOn?'Zener Breakdown':'Reverse OFF';
                result.forwardVoltage=c.type==='zener'?0.7:(Number.isFinite(c.value)&&c.value>0?c.value:(c.type==='led'?2.0:c.type==='schottky'?0.3:0.7));
                if(c.type==='zener')result.zenerVoltage=Number.isFinite(c.value)&&c.value>0?c.value:5.1;
                result.overloaded=i!==null&&Math.abs(i)>(c.type==='led'?0.05:5.0);
            }
            if(c.type==='fuse'){
                const isBlown=Boolean(c.blown||trippedFuses.has(c.id));
                result.blown=isBlown;
                result.tripped=trippedFuses.has(c.id);
                result.ratedCurrent=c.value;
                result.overloaded=isBlown;
            }
            if(c.type==='ac'){result.instantaneousVoltage=sourceValue(c,time);result.peakVoltage=c.value;result.rmsVoltage=Math.abs(c.value)/Math.SQRT2;result.frequency=c.frequency;result.phase=c.phase||0;}
            componentResults[c.id]=result;
        }
        const recovered=measureWires?D.recoverWireCurrents(compiled,componentResults):{wireResults:{},maxKCL:0};
        for(const c of compiled.components)if((c.type==='switch'||c.type==='pushbutton')&&c.closed&&recovered.wireResults[c.id]){const r=componentResults[c.id];r.current=recovered.wireResults[c.id].current;r.power=r.current===null?null:0;}
        compiled._solverStats={...plan.stats};
        return {nodeVoltages,componentResults,wireResults:recovered.wireResults,branchResults:measureWires?D.traceBranches(compiled,componentResults,recovered.wireResults):[],residuals:{matrix:residual,kcl:recovered.maxKCL},diagnostics,initialCurrentEstimate:!!initial&&compiled.components.some(c=>c.type==='capacitor')};
    }
    function voltages(compiled,solution){return Object.fromEntries(compiled.components.filter(c=>c.type==='capacitor').map(c=>[c.id,solution.componentResults[c.id].voltage]));}
    function capCurrents(compiled,solution){return Object.fromEntries(compiled.components.filter(c=>c.type==='capacitor').map(c=>[c.id,solution.componentResults[c.id].current??0]));}
    function inductorCurrents(compiled,solution){
        return Object.fromEntries(compiled.components.filter(c=>c.type==='inductor'||(c.type==='transformer'&&c.ratio!==null)).map(c=>[c.id,c.type==='inductor'?(solution.componentResults[c.id].inductorCurrent??solution.componentResults[c.id].current??0):(solution.componentResults[c.id].magnetizingCurrent||0)]));
    }
    function inductorVoltages(compiled,solution){
        return Object.fromEntries(compiled.components.filter(c=>c.type==='inductor'||(c.type==='transformer'&&c.ratio!==null)).map(c=>[c.id,c.type==='inductor'?(solution.componentResults[c.id].voltage??0):(solution.componentResults[c.id].primaryVoltage??0)]));
    }
    function diodeVoltagesMap(compiled,solution){
        return Object.fromEntries(compiled.components.filter(c=>c.type==='diode'||c.type==='schottky'||c.type==='led'||c.type==='zener'||(c.type==='lamp'&&c.nonlinear)).map(c=>[c.id,solution.componentResults[c.id].voltage??0]));
    }
    function semiStateMap(compiled,solution){
        const out={};
        for(const c of compiled.components){
            const r=solution.componentResults[c.id];if(!r)continue;
            if(c.type==='npn'||c.type==='pnp')out[c.id]={vB:r.vB??0,vC:r.vC??0,vE:r.vE??0,vbePrev:r.vbe??0,vbcPrev:r.vbc??0};
            else if(c.type==='nmos'||c.type==='pmos')out[c.id]={vG:r.vG??0,vD:r.vD??0,vS:r.vS??0,hasPrev:true};
            else if(c.type==='seg7_led')out[c.id]={segV:(r.segVoltages||[0,0,0,0,0,0,0]).slice()};
        }
        return out;
    }
    function diodeModesKey(compiled,solution){
        return compiled.components.filter(isNonlinearComp).map(c=>{const r=solution.componentResults[c.id];return r?.conductionMode||r?.region||(r?.segLit?r.segLit.map(b=>b?'1':'0').join(''):'');}).join('|');
    }
    function maxStepForAC(compiled){
        const freqs=compiled.components.filter(c=>c.type==='ac'&&Number.isFinite(c.frequency)&&c.frequency>0).map(c=>c.frequency);
        return freqs.length?Math.min(1,1/(Math.max(...freqs)*48)):1;
    }
    function initialStep(compiled){
        const rs=compiled.components.filter(c=>c.type==='resistor'||c.type==='lamp'||c.type==='rheostat').map(c=>c.type==='rheostat'?Math.max(1e-3,c.value*(c.wiper??0.5)):c.value);
        const cs=compiled.components.filter(c=>c.type==='capacitor').map(c=>c.value);
        const ls=compiled.components.filter(c=>c.type==='inductor').map(c=>c.value);
        const candidates=[];
        if(rs.length&&cs.length)candidates.push(Math.min(...rs)*Math.min(...cs)*1e-6);
        if(rs.length&&ls.length)candidates.push((Math.min(...ls)/Math.max(...rs))*1e-5);
        if(ls.length&&cs.length)candidates.push(Math.sqrt(Math.min(...ls)*Math.min(...cs))*1e-5);
        if(candidates.length)return Math.max(1e-14,Math.min(...candidates));
        const acMax=maxStepForAC(compiled);
        return acMax<1?acMax*1e-2:1e-8;
    }
    function initializeTransient(compiled,initialVoltages,initialInductors,time=0,warmStart=null){
        const caps=initialVoltages||Object.fromEntries(compiled.components.filter(c=>c.type==='capacitor').map(c=>[c.id,c.initialVoltage]));
        const inductors=initialInductors||Object.fromEntries(compiled.components.filter(c=>c.type==='inductor'||(c.type==='transformer'&&c.ratio!==null)).map(c=>[c.id,c.type==='inductor'?(c.initialCurrent||0):0]));
        const hasReactive=Object.keys(caps).length>0||Object.keys(inductors).length>0;
        const prevDV=warmStart?.diodeVoltagesById||null;
        const prevSS=warmStart?.semiStateById||null;
        const exact=solve(compiled,{mode:hasReactive?'transient':'dc',initial:caps,previousInductors:inductors,previousDiodeVoltages:prevDV,previousSemiState:prevSS,time,measureWires:false});
        if(Object.keys(caps).length){
            const estimate=solve(compiled,{mode:'transient',previous:caps,previousInductors:inductors,previousDiodeVoltages:diodeVoltagesMap(compiled,exact),previousSemiState:semiStateMap(compiled,exact),h:initialStep(compiled),time,method:'be',measureWires:false});
            for(const c of compiled.components){
                if(c.type==='inductor')continue;
                if((D.THREE_PIN_TYPES&&D.THREE_PIN_TYPES.includes(c.type))||c.type==='seg7_led'){
                    exact.componentResults[c.id]={...estimate.componentResults[c.id]};
                    continue;
                }
                exact.componentResults[c.id].current=estimate.componentResults[c.id].current;
                exact.componentResults[c.id].power=exact.componentResults[c.id].voltage*estimate.componentResults[c.id].current;
                if(c.type==='transformer'){
                    exact.componentResults[c.id].primaryCurrent=estimate.componentResults[c.id].primaryCurrent;
                    exact.componentResults[c.id].secondaryCurrent=estimate.componentResults[c.id].secondaryCurrent;
                    exact.componentResults[c.id].magnetizingCurrent=estimate.componentResults[c.id].magnetizingCurrent;
                    exact.componentResults[c.id].power=estimate.componentResults[c.id].power;
                }
            }
        }
        const recovered=D.recoverWireCurrents(compiled,exact.componentResults);exact.wireResults=recovered.wireResults;exact.branchResults=D.traceBranches(compiled,exact.componentResults,exact.wireResults);
        exact.residuals.kcl=recovered.maxKCL;
        for(const c of compiled.components)if((c.type==='switch'||c.type==='pushbutton')&&c.closed){const r=exact.componentResults[c.id];r.current=exact.wireResults[c.id]?.current??null;r.power=r.current===null?null:0;}
        const hasDiodesInit=compiled.components.some(isNonlinearComp);
        const hasInductorsInit=Object.keys(inductors).length>0;
        if(SimCore?.Stability)_ringingCache.set(compiled,new SimCore.Stability.TrapezoidalRingingGuard());
        return {
            time,
            capacitorVoltagesById:{...caps},
            capacitorCurrentsById:capCurrents(compiled,exact),
            inductorCurrentsById:{...inductors},
            inductorVoltagesById:inductorVoltages(compiled,exact),
            diodeVoltagesById:diodeVoltagesMap(compiled,exact),
            semiStateById:semiStateMap(compiled,exact),
            useBEDamping:hasDiodesInit||hasInductorsInit,
            acceptedSolution:exact,
            lastStepSize:Math.min(maxStepForAC(compiled),Math.max(1e-8,initialStep(compiled)*100)),
            diagnostics:[],traceSamples:[],events:[]
        };
    }
    function advanceTransient(compiled,state,targetTime,{relative=1e-5,absolute=1e-7,maxAttempts=240,budgetMs=Infinity,now=()=>performance.now()}={}){
        if(!Number.isFinite(targetTime)||targetTime<state.time)throw new CircuitError('Target time must be finite and cannot go backwards.');
        const started=Number.isFinite(budgetMs)?now():0;
        let time=state.time,caps={...state.capacitorVoltagesById},inductors={...(state.inductorCurrentsById||{})};
        let capI=state.capacitorCurrentsById?{...state.capacitorCurrentsById}:null;
        let indV=state.inductorVoltagesById?{...state.inductorVoltagesById}:null;
        let diodeV=state.diodeVoltagesById?{...state.diodeVoltagesById}:null;
        let semiSt=state.semiStateById?{...state.semiStateById}:null;
        let useBEDamping=state.useBEDamping!==undefined?Boolean(state.useBEDamping):true;
        let ringingGuard=_ringingCache.get(compiled)||null;
        if(!ringingGuard&&SimCore?.Stability){ringingGuard=new SimCore.Stability.TrapezoidalRingingGuard();_ringingCache.set(compiled,ringingGuard);}
        let solution=state.acceptedSolution,h=state.lastStepSize||1e-4,attempts=0;const samples=[];
        const hasCaps=Object.keys(caps).length>0,hasInductors=Object.keys(inductors).length>0,hasAC=compiled.components.some(c=>c.type==='ac'),hasDiodes=compiled.components.some(isNonlinearComp);
        if(!hasCaps&&!hasInductors&&!hasAC){
            solution=solve(compiled,{time:targetTime,previousDiodeVoltages:diodeV,previousSemiState:semiSt});
            return {...state,time:targetTime,diodeVoltagesById:diodeVoltagesMap(compiled,solution),semiStateById:semiStateMap(compiled,solution),acceptedSolution:solution,samples:[{time:targetTime,solution}],behind:false};
        }
        const stepCap=maxStepForAC(compiled);
        if(!hasCaps&&!hasInductors){
            while(time<targetTime-1e-12&&attempts++<maxAttempts){
                if(attempts>1&&Number.isFinite(budgetMs)&&now()-started>=budgetMs)break;
                const step=Math.min(stepCap,targetTime-time);
                time+=step;
                solution=solve(compiled,{mode:'dc',time,previousDiodeVoltages:diodeV,previousSemiState:semiSt,measureWires:false});
                if(hasDiodes){diodeV=diodeVoltagesMap(compiled,solution);semiSt=semiStateMap(compiled,solution);}
                samples.push({time,solution});
            }
            const recovered=D.recoverWireCurrents(compiled,solution.componentResults);
            solution={...solution,wireResults:recovered.wireResults,branchResults:D.traceBranches(compiled,solution.componentResults,recovered.wireResults),residuals:{...solution.residuals,kcl:recovered.maxKCL}};
            solution.componentResults=Object.fromEntries(Object.entries(solution.componentResults).map(([id,r])=>[id,{...r}]));
            for(const c of compiled.components)if((c.type==='switch'||c.type==='pushbutton')&&c.closed){const r=solution.componentResults[c.id];r.current=solution.wireResults[c.id]?.current??null;r.power=r.current===null?null:0;}
            return {...state,time,capacitorVoltagesById:caps,inductorCurrentsById:inductors,diodeVoltagesById:diodeV,semiStateById:semiSt,acceptedSolution:solution,lastStepSize:stepCap,samples,behind:time<targetTime-1e-9};
        }
        let prevModeKey=hasDiodes&&solution?diodeModesKey(compiled,solution):'';
        while(time<targetTime-1e-12&&attempts++<maxAttempts){
            if(attempts>1&&Number.isFinite(budgetMs)&&now()-started>=budgetMs)break;
            h=Math.min(h,targetTime-time,stepCap);if(h<1e-14)throw new CircuitError('The transient requires steps below numerical resolution. Use less extreme values.');
            // 2nd-order Trapezoidal on smooth steps; Backward Euler damping on startup, mode switches, or Trapezoidal ringing guard
            const guardBE=ringingGuard?ringingGuard.shouldUseBE():false;
            const stepMethod=(!useBEDamping&&!guardBE&&(capI||indV))?'trap':'be';
            let full,half,fine;
            try{
                full=solve(compiled,{mode:'transient',previous:caps,previousInductors:inductors,previousCapCurrents:capI,previousIndVoltages:indV,previousDiodeVoltages:diodeV,previousSemiState:semiSt,h,time:time+h,method:stepMethod,measureWires:false});
                half=solve(compiled,{mode:'transient',previous:caps,previousInductors:inductors,previousCapCurrents:capI,previousIndVoltages:indV,previousDiodeVoltages:diodeV,previousSemiState:semiSt,h:h/2,time:time+h/2,method:stepMethod,measureWires:false});
                const halfCapI=capCurrents(compiled,half),halfIndV=inductorVoltages(compiled,half),halfDiodeV=hasDiodes?diodeVoltagesMap(compiled,half):null,halfSemiSt=hasDiodes?semiStateMap(compiled,half):null;
                fine=solve(compiled,{mode:'transient',previous:voltages(compiled,half),previousInductors:inductorCurrents(compiled,half),previousCapCurrents:halfCapI,previousIndVoltages:halfIndV,previousDiodeVoltages:halfDiodeV,previousSemiState:halfSemiSt,h:h/2,time:time+h,method:stepMethod,measureWires:false});
            }catch(err){
                if(hasDiodes&&h>1e-12&&err instanceof CircuitError){
                    useBEDamping=true;
                    if(ringingGuard)ringingGuard.forceDamping();
                    h=Math.max(1e-13,h*0.25);
                    continue;
                }
                throw err;
            }
            const next=voltages(compiled,fine),nextInd=inductorCurrents(compiled,fine);
            let error=0;
            // For 2nd-order Trapezoidal, scale local error by remaining-span steps to bound global error at targetTime
            const globalFactor=stepMethod==='trap'?Math.max(1,Math.min(200,(targetTime-state.time)/Math.max(h,1e-12))):1;
            for(const id of Object.keys(caps))error=Math.max(error,globalFactor*Math.abs(next[id]-full.componentResults[id].voltage)/(absolute+relative*Math.max(Math.abs(next[id]),Math.abs(caps[id]))));
            for(const id of Object.keys(inductors)){
                const fullI=full.componentResults[id].inductorCurrent??full.componentResults[id].magnetizingCurrent??0;
                error=Math.max(error,globalFactor*Math.abs(nextInd[id]-fullI)/(absolute+relative*Math.max(Math.abs(nextInd[id]),Math.abs(inductors[id]))));
            }
            const errScale=stepMethod==='trap'?(e=>Math.cbrt(Math.max(e,1e-15))):(e=>Math.sqrt(Math.max(e,1e-12)));
            if(error<=1||(hasDiodes&&h<=Math.min(1e-5,stepCap*0.02))){
                time+=h;caps=next;inductors=nextInd;
                capI=capCurrents(compiled,fine);indV=inductorVoltages(compiled,fine);
                if(ringingGuard){
                    if(guardBE)ringingGuard.consumeStep();
                    for(const id of Object.keys(caps))ringingGuard.observe(`c:${id}`,caps[id]);
                    for(const id of Object.keys(inductors))ringingGuard.observe(`l:${id}`,inductors[id]);
                }
                if(hasDiodes){
                    diodeV=diodeVoltagesMap(compiled,fine);
                    semiSt=semiStateMap(compiled,fine);
                    const nextModeKey=diodeModesKey(compiled,fine);
                    useBEDamping=nextModeKey!==prevModeKey;
                    prevModeKey=nextModeKey;
                }else{
                    useBEDamping=false;
                }
                solution=fine;samples.push({time,solution});
                h*=error<=1?Math.min(2,Math.max(.5,.9/errScale(error))):1;
            }else{
                h*=Math.max(.1,.9/errScale(error));
            }
        }
        const recovered=D.recoverWireCurrents(compiled,solution.componentResults);solution={...solution,wireResults:recovered.wireResults,branchResults:D.traceBranches(compiled,solution.componentResults,recovered.wireResults),residuals:{...solution.residuals,kcl:recovered.maxKCL}};
        solution.componentResults=Object.fromEntries(Object.entries(solution.componentResults).map(([id,r])=>[id,{...r}]));
        for(const c of compiled.components)if((c.type==='switch'||c.type==='pushbutton')&&c.closed){const r=solution.componentResults[c.id];r.current=solution.wireResults[c.id]?.current??null;r.power=r.current===null?null:0;}
        return {...state,time,capacitorVoltagesById:caps,capacitorCurrentsById:capI,inductorCurrentsById:inductors,inductorVoltagesById:indV,diodeVoltagesById:diodeV,semiStateById:semiSt,useBEDamping,acceptedSolution:solution,lastStepSize:h,samples,behind:time<targetTime-1e-9};
    }
    // Nodal voltage of the electrical node (net) containing an endpoint, junction, ground symbol or wire.
    function nodeInfo(compiled,solution,id){
        if(!compiled)return null;
        const wire=compiled.document.wires.find(w=>w.id===id),endpoint=wire?wire.fromEndpoint:id,net=compiled.netOf.get(endpoint);
        if(net===undefined)return null;
        const record=compiled.nets.find(n=>n.id===net),r=solution?.nodeVoltages?.[net]||null;
        const connections=[];
        for(const c of compiled.document.components)c.terminals.forEach((t,i)=>{if(compiled.netOf.get(t)===net)connections.push({componentId:c.id,label:c.label,type:c.type,terminal:D.terminalName(c,i)});});
        const junctions=record.endpoints.filter(e=>compiled.points.get(e)?.kind==='junction').length;
        const referenceNet=r?compiled.nets.find(n=>n.id===r.reference):null;
        return {net,label:record.ground?'Ground node':record.label,ground:record.ground,voltage:r?r.value:null,local:r?r.local:null,isReference:!!r&&r.reference===net,referenceLabel:!r?null:r.local?(referenceNet?.label||'local node'):'Ground (0 V)',connections,junctions};
    }
    Object.assign(D,{CircuitError,linearSolve,sourceValue,isDynamic,solveDC:c=>solve(c),solve,initializeTransient,advanceTransient,nodeInfo});if(typeof module!=='undefined')module.exports=D;
})(typeof window!=='undefined'?window:globalThis);
