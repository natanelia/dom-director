#!/usr/bin/env python3
"""Paired surface startup measurement against the PR base's surface module."""
import json
import os
import platform
import subprocess
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
BASE = os.environ["PREFLIGHT_BASE"]
# Use a separate URL namespace so relative imports resolve against the
# baseline's exact module closure, not the candidate's dependencies.
base_modules = {
    name: subprocess.check_output(
        ["git", "show", f"{BASE}:packages/core/src/{name}"], cwd=ROOT, text=True
    )
    for name in ("surface.js", "geometry.js", "errors.js", "journal.js")
}
output = ROOT / "performance-results" / "preflight.json"
output.parent.mkdir(exist_ok=True)
result = {"base": BASE, "candidate": subprocess.check_output(
    ["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip(), "complete": False}
server = ThreadingHTTPServer(
    ("127.0.0.1", 0), partial(SimpleHTTPRequestHandler, directory=str(ROOT))
)
thread = threading.Thread(target=server.serve_forever, daemon=True)
thread.start()
try:
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        page = browser.new_page(viewport={"width": 1200, "height": 900})
        def serve_baseline(route):
            name = route.request.url.rsplit("/", 1)[-1]
            if name not in base_modules:
                route.abort()  # Never fall through to candidate modules.
                return
            route.fulfill(body=base_modules[name], content_type="text/javascript")
        page.route("**/preflight-baseline/*.js", serve_baseline)
        page.goto(f"http://127.0.0.1:{server.server_port}/performance/fixture.html")
        page.wait_for_function("window.performanceReady")
        result["environment"] = {"browser": browser.version, "os": platform.platform(),
                                 "python": platform.python_version()}
        result["method"] = {"warmupsPerVariant": 5, "pairs": 20,
                            "scope": "synchronous createSurface only; fresh DOM before each sample",
                            "order": "alternating baseline/candidate within each pair",
                            "baseline": "base surface.js and exact base geometry/errors/journal modules"}
        result.update(page.evaluate("""async () => {
          const baseline=(await import('/preflight-baseline/surface.js')).createSurface;
          const candidate=(await import('/packages/core/src/surface.js')).createSurface;
          const viewport=document.querySelector('#viewport');
          const scene=document.querySelector('#scene');
          const overlay=document.querySelector('#overlay');
          const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
          function fixture(count, positioned){
            const fragment=document.createDocumentFragment();
            for(let i=0;i<count;i++){
              const el=document.createElement('div');
              el.className='cell';
              if(i===count-1 && positioned)el.style.position=positioned;
              fragment.append(el);
            }
            scene.replaceChildren(fragment);
          }
          function verify(create,count,allowPositioned,positioned,expectedKind,expectedWarning){
            fixture(count,positioned);
            const original=window.getComputedStyle;
            let reads=0;
            window.getComputedStyle=function(element,...args){
              if(element!==scene && scene.contains(element))reads++;
              return original.call(this,element,...args);
            };
            try {
              const surface=create({viewport,scene,overlay,allowPositioned});
              try {
                if(surface.kind!==expectedKind || surface.warnings[0]?.code!==expectedWarning)
                  throw new Error('Unexpected surface strategy or diagnostic');
                if(scene.children.length!==count)throw new Error('Host DOM changed');
              } finally {surface.destroy();}
            } finally {window.getComputedStyle=original;}
            return reads;
          }
          const cases=[
            {count:1000,allow:false,kind:'managed-dom'},
            {count:1000,allow:true,kind:'managed-dom'},
            {count:1000,allow:false,positioned:'fixed',kind:'overlay-only',warning:'POSITIONED_DESCENDANT'},
            {count:1000,allow:false,positioned:'sticky',kind:'overlay-only',warning:'POSITIONED_DESCENDANT'},
            {count:1000,allow:true,positioned:'fixed',kind:'managed-dom'},
            {count:1000,allow:true,positioned:'sticky',kind:'managed-dom'},
            {count:10000,allow:true,kind:'managed-dom'},
            {count:10001,allow:false,kind:'overlay-only',warning:'PREFLIGHT_LIMIT'},
            {count:10001,allow:true,kind:'overlay-only',warning:'PREFLIGHT_LIMIT'}
          ];
          const correctness=cases.map(({count,allow,positioned,kind,warning})=>{
            const before=verify(baseline,count,allow,positioned,kind,warning);
            const after=verify(candidate,count,allow,positioned,kind,warning);
            if(allow&&after!==0)
              throw new Error('Unexpected opt-in descendant style-read count: '+before+'/'+after);
            return {count,allow,positioned,kind,warning,baselineStyleReads:before,candidateStyleReads:after};
          });
          const quantile=(values,p)=>[...values].sort((a,b)=>a-b)[Math.ceil(values.length*p)-1];
          const summarize=values=>({p50Ms:quantile(values,.5),p95Ms:quantile(values,.95),
            minMs:Math.min(...values),maxMs:Math.max(...values)});
          const workloads=[];
          for(const count of [1000,10000]){
            for(const allowPositioned of [false,true]){
              const pairs=[];
              for(let i=-5;i<20;i++){
                const pair={};
                const order=i%2===0?['baseline','candidate']:['candidate','baseline'];
                for(const name of order){
                  fixture(count);
                  await frame();
                  const create=name==='baseline'?baseline:candidate;
                  const start=performance.now();
                  const surface=create({viewport,scene,overlay,allowPositioned});
                  const elapsed=performance.now()-start;
                  try {
                    if(surface.kind!=='managed-dom')throw new Error('Unexpected fallback');
                  } finally {surface.destroy();}
                  pair[name]=elapsed;
                }
                if(i>=0)pairs.push(pair);
              }
              const before=pairs.map(p=>p.baseline),after=pairs.map(p=>p.candidate);
              workloads.push({count,allowPositioned,pairs,baseline:summarize(before),
                candidate:summarize(after),pairedDeltaMs:summarize(pairs.map(p=>p.candidate-p.baseline))});
            }
          }
          return {correctness,workloads};
        }"""))
        result["nestedSnapshots"] = page.evaluate("""async () => {
          const baseline=(await import('/preflight-baseline/surface.js')).createSurface;
          const candidate=(await import('/packages/core/src/surface.js')).createSurface;
          const viewport=document.querySelector('#viewport'),scene=document.querySelector('#scene'),
            overlay=document.querySelector('#overlay');
          const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
          const quantile=(values,p)=>[...values].sort((a,b)=>a-b)[Math.ceil(values.length*p)-1];
          const summarize=values=>({p50Ms:quantile(values,.5),p95Ms:quantile(values,.95)});
          function fixture(count,clipping){
            const outer=document.createElement('div');
            outer.style.cssText='position:relative;width:800px;height:500px;';
            if(clipping)outer.style.overflow='hidden';
            const targets=[];
            for(let i=0;i<count;i++){
              let parent=outer;
              for(let depth=0;depth<10;depth++){
                const node=document.createElement('div');
                if(depth===0)node.style.cssText='position:absolute;left:'+(20+i%8*80)+'px;top:'+(20+Math.floor(i/8)*80)+'px';
                parent.append(node);parent=node;
              }
              const target=document.createElement('button');
              target.textContent='Target';parent.append(target);targets.push(target);
            }
            const background=document.createDocumentFragment();
            for(let i=0;i<9000;i++){
              const el=document.createElement('div');el.className='cell';background.append(el);
            }
            scene.replaceChildren(outer,background);
            return targets;
          }
          function evidence(measurement,targets){
            if(measurement.bounds.length!==targets.length ||
               measurement.bounds.some((bound,i)=>bound.space!=='scene'||bound.element!==targets[i]||
                 !Object.values(bound.rect).every(Number.isFinite)))
              throw new Error('Invalid nested snapshot');
            return JSON.stringify({origin:measurement.origin,box:measurement.box,
              bounds:measurement.bounds.map(bound=>bound.rect)});
          }
          const workloads=[];
          for(const count of [1,8,32]){
            for(const clipping of [false,true]){
              const pairs=[];
              for(let i=-5;i<20;i++){
                const targets=fixture(count,clipping),pair={},observed={};
                for(const name of i%2===0?['baseline','candidate']:['candidate','baseline']){
                  const create=name==='baseline'?baseline:candidate;
                  const surface=create({viewport,scene,overlay});
                  try{
                    if(surface.kind!=='managed-dom')throw new Error('Unexpected nested fixture fallback');
                    surface.apply({x:10,y:20,scale:1.25});
                    await frame();
                    const samples=[];
                    for(let sample=0;sample<5;sample++){
                      const start=performance.now();
                      const measured=surface.snapshot(targets);
                      samples.push(performance.now()-start);
                      const value=evidence(measured,targets);
                      if(sample===0)observed[name]=value;
                      else if(observed[name]!==value)throw new Error('Unstable snapshot');
                    }
                    pair[name]=samples;
                  }finally{surface.destroy();}
                  if(scene.style.transform!=='')throw new Error('Transform survived destroy');
                }
                if(observed.baseline!==observed.candidate)throw new Error('Snapshot geometry differs');
                if(i>=0)pairs.push(pair);
              }
              const before=pairs.flatMap(p=>p.baseline),after=pairs.flatMap(p=>p.candidate);
              workloads.push({count,clipping,pairs,baseline:summarize(before),candidate:summarize(after),
                pairedMedianDelta:summarize(pairs.map(p=>quantile(p.candidate,.5)-quantile(p.baseline,.5)))});
            }
          }
          return {method:{warmups:5,pairs:20,snapshotsPerVariant:5,backgroundElements:9000,
            targetAncestorDepth:11,scope:'synchronous full surface.snapshot; stable layout; transformed scene'},
            workloads};
        }"""))
        result["complete"] = True
        browser.close()
finally:
    output.write_text(json.dumps(result, indent=2) + "\n")
    print(json.dumps(result, indent=2), flush=True)
    server.shutdown()
    server.server_close()
    thread.join()
