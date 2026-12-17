(function(root){
    'use strict';
    const D=typeof module!=='undefined'?require('./dc-circuit-solver.js'):root.DCCircuit;
    const SimCore=typeof module!=='undefined'?require('./sim-core.js'):root.SimCore;

    // Geometry is deliberately absent: moving a symbol never resets stored energy.
    function electricalKey(doc){
        return JSON.stringify({
            components:doc.components.map(({id,type,terminals,value,closed,wiper,blown,nonlinear,initialVoltage,initialCurrent,frequency,phase,turnsPrimary,turnsSecondary})=>({id,type,terminals,value,closed,wiper,blown,nonlinear,initialVoltage,initialCurrent,frequency,phase,turnsPrimary,turnsSecondary})),
            wires:doc.wires.map(({id,fromEndpoint,toEndpoint})=>({id,fromEndpoint,toEndpoint})),
            junctions:doc.junctions.map(j=>j.id),references:doc.referenceEndpoints
        });
    }
    class Simulation{
        constructor(document=D.blank()){
            this.history=new D.History(document);this.state=null;this.retained=null;
            this.compiled=null;this.error=null;this.key=null;this.rebuild();
        }
        get doc(){return this.history.doc;}
        rebuild(reset=false){
            const nextKey=electricalKey(this.doc),changed=reset||nextKey!==this.key||!!this.error;
            this.error=null;
            try{
                const compiled=D.compileCircuit(this.doc);
                if(changed){
                    const previous=reset?null:this.state||this.retained;
                    const caps=Object.fromEntries(this.doc.components.filter(c=>c.type==='capacitor').map(c=>[c.id,previous?.capacitorVoltagesById?.[c.id]??c.initialVoltage]));
                    const inductors=Object.fromEntries(this.doc.components.filter(c=>c.type==='inductor'||(c.type==='transformer'&&Number.isInteger(c.turnsPrimary)&&Number.isInteger(c.turnsSecondary))).map(c=>[c.id,previous?.inductorCurrentsById?.[c.id]??(c.type==='inductor'?(c.initialCurrent||0):0)]));
                    const next=D.initializeTransient(compiled,caps,inductors,previous?.time||0,previous);
                    this.state=next;this.retained=next;
                }
                this.compiled=compiled;this.key=nextKey;
            }catch(error){
                this.error=error;this.state=null;this.compiled=null;
            }
            return changed;
        }
        commit(next){if(JSON.stringify(next)===JSON.stringify(this.doc))return false;this.history.commit(next);return this.rebuild();}
        undo(redo=false){
            if(!(redo?this.history.redo():this.history.undo()))return null;
            return this.rebuild();
        }
        reset(){this.retained=null;this.state=null;return this.rebuild(true);}
        advance(target,options){
            if(this.error||!this.state)return;
            if(!D.isDynamic(this.compiled)){
                this.state={...this.state,time:target,samples:[],behind:false};this.retained=this.state;return this.state;
            }
            const next=D.advanceTransient(this.compiled,this.state,target,options);
            this.state=next;this.retained=next;return next;
        }
    }

    const wrap=(distance,length)=>length>0?((distance%length)+length)%length:0;
    function pathMetrics(points){
        const cumulative=[0];
        for(let i=1;i<points.length;i++)cumulative.push(cumulative.at(-1)+Math.hypot(points[i].x-points[i-1].x,points[i].y-points[i-1].y));
        return {points,cumulative,length:cumulative.at(-1)||0};
    }
    function pointAtDistance(path,distance){
        if(!path.points.length)return {x:0,y:0,angle:0};
        const d=Math.max(0,Math.min(path.length,distance));
        for(let i=1;i<path.points.length;i++)if(d<=path.cumulative[i]){
            const a=path.points[i-1],b=path.points[i],length=path.cumulative[i]-path.cumulative[i-1],t=length?(d-path.cumulative[i-1])/length:0;
            return {x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,angle:Math.atan2(b.y-a.y,b.x-a.x)};
        }
        return {...path.points.at(-1),angle:0};
    }
    class CurrentMotion{
        constructor(){this.distances=new Map();this.reference=.01;this.clipped=false;this._acVisPhase=0;this._acWireStats=new Map();}
        reset(){this.distances.clear();this.clipped=false;this._acVisPhase=0;this._acWireStats.clear();}
        calibrate(solution,compiled=null){
            const currentPeak=s=>Math.max(0,...Object.values(s?.componentResults||{}).flatMap(r=>[Math.abs(r.current)||0,Math.abs(r.primaryCurrent)||0,Math.abs(r.secondaryCurrent)||0]));
            let peak=currentPeak(solution);
            this._acWireStats.clear();
            const trackWireSample=sol=>{
                if(!sol?.wireResults)return;
                for(const [id,wr] of Object.entries(sol.wireResults)){
                    if(!Number.isFinite(wr.current))continue;
                    let st=this._acWireStats.get(id);
                    if(!st){st={min:wr.current,max:wr.current,sum:0,count:0};this._acWireStats.set(id,st);}
                    if(wr.current<st.min)st.min=wr.current;
                    if(wr.current>st.max)st.max=wr.current;
                    st.sum+=wr.current;st.count++;
                }
            };
            trackWireSample(solution);
            if(compiled&&compiled.components.some(c=>c.type==='ac')){
                const freqs=compiled.components.filter(c=>c.type==='ac'&&c.frequency>0).map(c=>c.frequency);
                const period=freqs.length?1/Math.min(...freqs):1;
                const hasReactive=compiled.components.some(c=>c.type==='capacitor'||c.type==='inductor'||(c.type==='transformer'&&c.ratio!==null));
                try{
                    if(hasReactive){
                        let st=D.initializeTransient(compiled);
                        for(let k=1;k<=8;k++){
                            st=D.advanceTransient(compiled,st,period*k/8,{maxAttempts:48});
                            peak=Math.max(peak,currentPeak(st.acceptedSolution));
                            trackWireSample(st.acceptedSolution);
                        }
                    }else{
                        for(let k=1;k<=8;k++){
                            const sample=D.solve(compiled,{mode:'dc',time:period*k/8,measureWires:true});
                            peak=Math.max(peak,currentPeak(sample));
                            trackWireSample(sample);
                        }
                    }
                }catch{}
            }
            this.reference=peak>1e-14?Math.pow(10,Math.ceil(Math.log10(peak))):.01;
        }
        advance(solution,dt,previous=solution){
            if(!Number.isFinite(dt)||dt<=0)return;
            this.clipped=false;
            for(const [id,result] of Object.entries(solution?.wireResults||{})){
                if(!Number.isFinite(result.current))continue;
                const old=previous?.wireResults[id]?.current;
                const current=Number.isFinite(old)?(old+result.current)/2:result.current;
                const raw=60*current/this.reference,velocity=Math.max(-240,Math.min(240,raw));
                this.clipped=this.clipped||Math.abs(raw)>240;
                this.distances.set(id,(this.distances.get(id)||0)+velocity*dt);
            }
        }
        // Perceptually comfortable AC current animation for high-frequency AC (up to 20 kHz):
        // Keeps exact DC/rectified wires flowing forward while mapping AC reversals logarithmically
        // with kHz so fast AC oscillates briskly back-and-forth without 60 Hz stroboscopic aliasing.
        advanceVisual(solution,simDt,previous,compiled,wallDt=0.016,timeScale=1){
            const acFreqs=compiled?compiled.components.filter(c=>c.type==='ac'&&Number.isFinite(c.frequency)&&c.frequency>0).map(c=>c.frequency):[];
            const effFreq=acFreqs.length?Math.max(...acFreqs)*Math.max(1e-6,timeScale):0;
            if(!acFreqs.length||effFreq<=1.5){
                return this.advance(solution,simDt,previous);
            }
            if(!Number.isFinite(wallDt)||wallDt<=0)return;
            const fVis=SimCore?.WaveGenerator?SimCore.WaveGenerator.perceptualACVisualFreq(effFreq):Math.min(5.8,1.5+1.04*Math.log10(effFreq/1.5));
            this._acVisPhase=(this._acVisPhase+2*Math.PI*fVis*wallDt)%(2*Math.PI);
            const osc=Math.sin(this._acVisPhase);
            this.clipped=false;
            for(const [id,result] of Object.entries(solution?.wireResults||{})){
                if(!Number.isFinite(result.current))continue;
                let st=this._acWireStats.get(id);
                if(!st){st={min:result.current,max:result.current,sum:result.current,count:1};this._acWireStats.set(id,st);}
                else{
                    // Exponential decay of tracked min/max envelope so live value edits adjust smoothly
                    st.min=Math.min(result.current,st.min*0.985);
                    st.max=Math.max(result.current,st.max*0.985);
                    st.sum=st.sum*0.92+result.current*0.08;
                }
                const peak=Math.max(Math.abs(st.min),Math.abs(st.max),Math.abs(result.current));
                const isBiDirectional=(st.min<-0.05*peak)&&(st.max>0.05*peak);
                let effI;
                if(isBiDirectional){
                    effI=peak*osc;
                }else{
                    effI=Math.abs(st.sum)>1e-14?st.sum:result.current;
                }
                // Scale marker excursion gracefully with visual frequency so back-and-forth swing stays crisp
                const freqGain=isBiDirectional?Math.min(2.2,1+0.25*Math.log10(Math.max(1,effFreq))):1;
                const raw=(60*effI/this.reference)*freqGain;
                const velocity=Math.max(-240,Math.min(240,raw));
                this.clipped=this.clipped||Math.abs(raw)>240;
                this.distances.set(id,(this.distances.get(id)||0)+velocity*wallDt);
            }
        }
        distance(id){return this.distances.get(id)||0;}
        reconcile(before,after){
            const ids=new Set(after.wires.map(w=>w.id));
            const removed=before.wires.filter(w=>!ids.has(w.id)).map(w=>({id:w.id,path:pathMetrics(D.wireRoute(before,w))}));
            function locate(path,point){
                for(let i=1;i<path.points.length;i++){
                    const a=path.points[i-1],b=path.points[i],length=path.cumulative[i]-path.cumulative[i-1];
                    if(Math.abs(Math.hypot(point.x-a.x,point.y-a.y)+Math.hypot(point.x-b.x,point.y-b.y)-length)<1e-6)return path.cumulative[i-1]+Math.hypot(point.x-a.x,point.y-a.y);
                }
                return null;
            }
            for(const wire of after.wires){
                if(this.distances.has(wire.id))continue;
                const path=pathMetrics(D.wireRoute(after,wire));
                for(const old of removed){
                    const from=locate(old.path,path.points[0]),to=locate(old.path,path.points.at(-1));
                    if(from!==null&&to!==null&&Math.abs(Math.abs(to-from)-path.length)<1e-6){this.distances.set(wire.id,to>=from?this.distance(old.id)-from:from-this.distance(old.id));break;}
                }
            }
            for(const id of this.distances.keys())if(!ids.has(id))this.distances.delete(id);
        }
    }
    Object.assign(D,{Simulation,electricalKey,CurrentMotion,pathMetrics,pointAtDistance,wrap});
    if(typeof module!=='undefined')module.exports=D;
})(typeof window!=='undefined'?window:globalThis);
