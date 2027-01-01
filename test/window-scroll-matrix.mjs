import fs from 'node:fs';
import ts from 'typescript';
import { build, transform } from 'esbuild';
import { withChrome } from './chrome.mjs';
import assert from 'node:assert/strict';

// Mount the actual row callbacks in isolation. Mock their surrounding page state,
// child controls and network pagination, preserving the row DOM and Preact keys.
const cases = [];
for (const path of fs.readdirSync('frontend/src',{recursive:true}).sort()) {
  if (!path.endsWith('.tsx')) continue;
  const code = fs.readFileSync('frontend/src/'+path,'utf8');
  if (!code.includes('<WindowRows')) continue;
  const tree = ts.createSourceFile(path,code,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
  function visit(node) {
    if(ts.isJsxSelfClosingElement(node) && node.tagName.getText()==='WindowRows'){
      const attr = name => node.attributes.properties.find(p=>p.name?.getText()===name);
      const scope = attr('scope').getText().split(/["']/)[1]?.split(':')[0] || path;
      cases.push({scope, file:path, table:!!attr('table'), estimate:Number(attr('estimate')?.initializer.expression.text??68),
        source:attr('render').initializer.expression.getText()});
    }
    ts.forEachChild(node,visit);
  }
  visit(tree);
}
for(const c of cases){
  const result = await transform('const row = '+c.source,{loader:'tsx',jsxFactory:'h',jsxFragment:'Fragment',target:'es2022'});
  c.code = result.code+'\nreturn row';
}
const bundle = await build({stdin:{contents:`
import {WindowRows,More,appendRows} from './frontend/src/components/ui/continuous';
import {h,render,Fragment} from 'preact';
import {useState} from 'preact/hooks';
Object.assign(window,{WindowRows,More,appendRows,h,render,Fragment,useState});`,resolveDir:process.cwd()},
  alias:{'@':process.cwd()+'/frontend/src'}, bundle:true,write:false,jsxFactory:'h',jsxFragment:'Fragment'});
const css = fs.readdirSync('dist/assets').filter(f=>f.endsWith('.css')).map(f=>fs.readFileSync('dist/assets/'+f,'utf8')).join('\n');
await withChrome(async page=>{
  const browser=page.context().browser();
  const results = [];
  for(const mobile of process.env.ONLY?[false]:[false,true]){
    const context=await browser.newContext({viewport:mobile?{width:375,height:740}:{width:1366,height:840},isMobile:mobile,hasTouch:mobile});
    const pages=await Promise.all(Array.from({length:7},()=>context.newPage()));
    let next=0;
    await Promise.all(pages.map(async tab=>{
      await tab.setContent('<meta name="viewport" content="width=device-width, initial-scale=1"><div class="shell client"><div id="mount"></div></div>');
      await tab.addStyleTag({content:css});
      await tab.addStyleTag({content:'#mount{display:block;width:100%;height:80vh;overflow-y:auto;overflow-x:hidden} #mount [data-record]{min-height:36px;overflow-wrap:anywhere;max-width:100%} #mount table{width:100%;table-layout:fixed}'});
      await tab.addScriptTag({content:bundle.outputFiles[0].text});
      while(next<cases.length){
        const index=next++;
        const c=cases[index];
        if(process.env.ONLY && !process.env.ONLY.split(',').includes(String(index)))continue;
        try{
          const result=await tab.evaluate(async spec=>{
            const host=document.getElementById('mount');
            render(null,host);
            host.scrollTop=0;
            const dummy=new Proxy(function(){return dummy},{
              get(_,k){
                if(k===Symbol.toPrimitive)return ()=> 'mock';
                if(k===Symbol.iterator)return function*(){};
                if(k==='length')return 0;
                if(k==='map'||k==='filter'||k==='slice')return ()=>[];
                if(k==='has'||k==='includes')return ()=>false;
                if(k==='toJSON')return ()=> 'sample';
                return dummy;
              }
            });
            const env=new Proxy({h,Fragment,JSON,Math,Number,String,Array,Date,Boolean,Object,Map,Set,Intl,
              identity:r=>r.id,mailKey:r=>r.id,columns:[{label:'名称',render:r=>r.name}],rules:[],labels:{},items:[]},
              {has:()=>true,get:(o,k)=>k===Symbol.unscopables?undefined:k in o?o[k]:dummy});
            const draw=Function('ctx','with(ctx){'+spec.code+'}')(env);
            const rows=Array.from({length:180},(_,i)=>{
              const id='id'+i, name='成员'+i;
              const r={id,userId:id,key:id,name,rank:i+1,command:'/指令'+i,app:'test',kind:'exact',trigger:name,
                text:name,items:[],blocks:[],targets:[],data:{},history:[],allowed:[],attempts:[],conflicts:[],aliases:[],format:'csv',source:{platform:'test',botId:'42'},value:{content:{blocks:[]},recipients:[]},labels:[],features:[],roles:[],time:Date.now(),messages:240-i,
                state:'confirmed',target:{id,scope:'user'},platform:'onebot',botId:'42',requestId:id};
              return Object.assign([id,name],r,{row:r,rule:r,i:spec.scope.includes("receiptRows")?r:i,index:i,item:r});
            });
            env.rows=rows;env.items=rows;env.columns=[{label:"Name",render:r=>r.name}];
            function simplify(v){
              if(Array.isArray(v))return v.map(simplify);
              if(!v||typeof v!=='object'||!v.props)return typeof v==='function'?null:v;
              const tag=typeof v.type==='string'?v.type:'span';
              return h(tag,{key:v.key,className:typeof v.props.className==='string'?v.props.className:''}, simplify(v.props.children));
            }
            const mounted = new Map();
            function row(x,i,all){
              const v=draw(x,i,all);
              if(v?.key==null)throw Error('missing key '+i);
              if(mounted.has(v.key)&&mounted.get(v.key)!==i)throw Error('duplicate key '+i);
              mounted.set(v.key,i);
              const tag=spec.table?'tr':typeof v.type==='string'?v.type:'div';
              return h(tag,{key:v.key,className:v.props.className,'data-record':i,style:{paddingBlock:i%4?'9px':'18px'}},
                simplify(v.props.children),h(spec.table?'td':'span',null,'记录 '+i));
            }
            const sizes=[];
            function List(){
              const [data,set]=useState(rows.slice(0,60));
              if(sizes.at(-1)!==data.length)sizes.push(data.length);
              const list=h(WindowRows,{rows:data,estimate:spec.estimate,scope:spec.scope,table:spec.table,render:row});
              return h(Fragment,null,spec.table?h('table',null,h('tbody',null,list)):list,
                data.length<rows.length&&h(More,{token:data.length,load:()=>set(appendRows(data,rows.slice(data.length,data.length+60),data.length))}));
            }
            render(h(List),host);
            const frames=async()=>{for(let n=0;n<2;n++)await new Promise(requestAnimationFrame)};
            await frames();
            let max=0;
            for(const dir of [1,-1]){
              for(let step=0;step<650;step++){
                const start=host.scrollTop;
                const previous=host.scrollHeight;
                host.scrollBy(0,dir*280);
                const target=host.scrollTop;
                const top=host.getBoundingClientRect().top;
                const anchor=[...host.querySelectorAll('[data-record]')].find(el=>el.getBoundingClientRect().bottom>top);
                const y=anchor?.getBoundingClientRect().top;
                await frames();
                const drift=anchor?.isConnected ? Math.abs(anchor.getBoundingClientRect().top-y) : Math.abs(host.scrollTop-target);
                max=Math.max(max,drift);
                if(drift>5)throw Error('jump '+[start,target,host.scrollTop,previous,host.scrollHeight,sizes.at(-1),host.querySelector('[data-record]')?.dataset.record]);
                if(dir===1&&host.querySelector('[data-record="179"]')&&host.scrollHeight-host.clientHeight-host.scrollTop<=2)break;
                if(dir===-1&&host.scrollTop===0)break;
                if(step===649)throw Error('stalled '+[dir,host.scrollTop,host.scrollHeight,host.clientHeight,host.querySelector('[data-record]')?.offsetHeight,host.querySelector('[data-record]')?.innerText.slice(0,45)]);
              }
            }
            if(!host.querySelector('[data-record="0"]')||host.scrollTop!==0||sizes.join()!=='60,120,180')throw Error('bounds '+sizes);
            return {max,sizes};
          },c);
          results.push({index,mobile,name:c.scope,...result});
        }catch(e){results.push({index,mobile,name:c.scope,error:e.message.split('\n')[0]});}
      }
    }));
    await context.close();
  }
  if(process.env.SCROLL_RESULTS) fs.writeFileSync(process.env.SCROLL_RESULTS,JSON.stringify(results));
  console.log('runs',results.length,'failed',results.filter(r=>r.error).length);
  assert.ok(results.length && results.every(r=>!r.error));
});
