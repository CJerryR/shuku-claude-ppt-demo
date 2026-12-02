(()=>{
 const params=new URLSearchParams(location.search),nonce=globalThis.__SHUKU_VISUAL_BOOT__?.nonce||params.get('nonce');
 let editing=false,model={bindings:[],patches:[]},bindings=new Map(),patches=new Map(),rendered=false,scheduled=false,selected=null;
 const states=new WeakMap(),decoded=new Map();let queue=Promise.resolve();
 let inline=null;
 const targetStyle=document.createElement('style');
 targetStyle.textContent='[data-shuku-editable-text]{outline:1px dashed #b7773d!important;outline-offset:3px!important;cursor:text!important;pointer-events:auto!important;user-select:text!important}[data-shuku-editable-text]:hover{outline:2px solid #b7773d!important}';
 (document.head||document.documentElement).append(targetStyle);
 const send=(action,data={})=>parent.postMessage({channel:'source-demo',nonce,action,...data},'*');
 const idOf=el=>el.getAttribute('shuku-edit-id');
 const textOf=el=>[...el.childNodes].map(node=>node.nodeName==='BR'?'\n':node.textContent).join('');
 const elements=()=>[...document.querySelectorAll('[shuku-edit-id]')];
 const byId=id=>elements().filter(el=>idOf(el)===id);
 function state(el,b){
  let entry=states.get(el);if(entry&&entry.id===b.id&&entry.kind===b.kind)return entry;
  if(b.kind==='text'){
   if(textOf(el)!==b.text||[...el.children].some(c=>c.tagName!=='BR'))return null;
   entry={id:b.id,kind:'text',original:b.text,last:b.text};
  }else{
   if(el.tagName!=='IMG'||el.hasAttribute('srcset')||el.closest('picture'))return null;
   entry={id:b.id,kind:'image',original:el.getAttribute('src'),originalURL:el.currentSrc||el.src,lastURL:el.src};
  }
  states.set(el,entry);return entry;
 }
 function valid(el,b){
  if(!b||byId(b.id).length!==1)return false;const entry=state(el,b);if(!entry)return false;
  return b.kind==='text'?(textOf(el)===entry.original||textOf(el)===entry.last):(el.src===entry.originalURL||el.src===entry.lastURL);
 }
 function info(el){const b=bindings.get(idOf(el)),entry=state(el,b),rect=el.getBoundingClientRect();return {id:b.id,kind:b.kind,text:textOf(el),baselineImageURL:entry?.originalURL,x:rect.x,y:rect.y,width:rect.width,height:rect.height};}
 function coverage(){const all=elements();return {marked:all.length,editable:all.filter(el=>el.getBoundingClientRect().width>0&&valid(el,bindings.get(idOf(el)))).length};}
 function report(){const root=document.getElementById('root');rendered=!!(root?.childElementCount||document.querySelector('[data-ppt-canvas],.course-page-surface'));send('snapshot',{rendered,coverage:coverage()});}
 async function decode(src){if(!/^data:image\/webp;base64,/.test(src))throw Error('替换图片格式不合法');if(!decoded.has(src))decoded.set(src,new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve();img.onerror=()=>reject(Error('替换图片无法解码'));img.src=src;}));return decoded.get(src);}
 async function apply(candidate,required){
  const nextBindings=new Map((candidate.bindings||[]).map(b=>[b.id,b])),nextPatches=new Map((candidate.patches||[]).map(p=>[p.id,p]));
  // Decode before changing either visible content or the accepted model.
  for(const p of nextPatches.values())if(p.kind==='image')await decode(p.src);
  if(required){const matches=byId(required),b=nextBindings.get(required);if(matches.length!==1||!valid(matches[0],b)||!matches[0].getBoundingClientRect().width)throw Error('目标元素已变化、重复或不在当前画面，未应用替换');}
  for(const [id,b] of nextBindings){
   if(!patches.has(id)&&!nextPatches.has(id))continue;
   const visible=byId(id).filter(el=>el.getBoundingClientRect().width>0);
   if(visible.length&&(visible.length!==1||!valid(visible[0],b)))throw Error('已有编辑元素发生动态变化，未应用本次操作');
  }
  const liveImages=new Set([...nextPatches.values()].filter(p=>p.kind==='image').map(p=>p.src));for(const src of decoded.keys())if(!liveImages.has(src))decoded.delete(src);
  model=candidate;bindings=nextBindings;patches=nextPatches;
  reconcile();
 }
 function reconcile(){
  for(const el of elements()){
   const b=bindings.get(idOf(el));if(!valid(el,b))continue;const entry=state(el,b),patch=patches.get(b.id);
   if(b.kind==='text'){
    const desired=patch?.kind==='text'?patch.text:entry.original;
    if(textOf(el)!==desired)el.replaceChildren(document.createTextNode(desired));entry.last=desired;
   }else{
    const desired=patch?.kind==='image'?patch.src:entry.original;
    if(el.getAttribute('src')!==desired){if(desired===null)el.removeAttribute('src');else el.setAttribute('src',desired);}entry.lastURL=el.src;
   }
  }
  markTextTargets();
 }
 function markTextTargets(){
  const targets=new Set();
  if(editing)for(const el of elements()){
   const b=bindings.get(idOf(el));if(b?.kind!=='text'||!valid(el,b))continue;
   const rect=el.getBoundingClientRect(),style=getComputedStyle(el);
   if((rect.width&&rect.height&&style.display!=='none'&&style.visibility!=='hidden'&&style.opacity!=='0')||inline?.el===el)targets.add(el);
  }
  for(const el of document.querySelectorAll('[data-shuku-editable-text]'))if(!targets.has(el))el.removeAttribute('data-shuku-editable-text');
  for(const el of targets)if(!el.hasAttribute('data-shuku-editable-text'))el.setAttribute('data-shuku-editable-text','');
 }
 function schedule(){if(scheduled)return;scheduled=true;setTimeout(()=>{scheduled=false;reconcile();report();},60);}
 function finishInline(cancel=false){
  if(!inline)return;
  const {el,input,id,before,visibility}=inline;inline=null;
  const text=input.value;input.remove();el.style.visibility=visibility;
  if(!cancel&&text!==before)send('inline-change',{id,text});
  send('inline-editing',{active:false});
 }
 function beginInline(el,event){
  if(inline?.el===el)return;
  finishInline();
  const b=bindings.get(idOf(el));if(b?.kind!=='text'||!valid(el,b))return;
  const rect=el.getBoundingClientRect(),style=getComputedStyle(el),input=document.createElement('textarea');
  let offset=textOf(el).length;
  const caret=document.caretRangeFromPoint?.(event.clientX,event.clientY);
  if(caret&&el.contains(caret.startContainer)){const prefix=document.createRange();prefix.selectNodeContents(el);prefix.setEnd(caret.startContainer,caret.startOffset);offset=textOf(prefix.cloneContents()).length;}
  input.value=textOf(el);input.setAttribute('aria-label','直接编辑文字');input.setAttribute('data-shuku-inline-editor','');
  input.style.cssText='position:fixed;box-sizing:border-box;margin:0;resize:none;z-index:2147483647;border:0;border-radius:0;outline:2px solid #b7773d;outline-offset:3px;background:transparent;overflow:auto;';
  for(const key of ['fontFamily','fontSize','fontWeight','fontStyle','lineHeight','letterSpacing','textAlign','textTransform','color','paddingTop','paddingRight','paddingBottom','paddingLeft','wordSpacing'])input.style[key]=style[key];
  Object.assign(input.style,{left:rect.left+'px',top:rect.top+'px',width:rect.width+'px',height:Math.max(rect.height,parseFloat(style.lineHeight)||parseFloat(style.fontSize)*1.2)+'px'});
  inline={el,input,id:b.id,before:textOf(el),visibility:el.style.visibility};
  el.style.visibility='hidden';document.body.append(input);
  input.addEventListener('input',()=>send('inline-editing',{active:true,dirty:input.value!==inline?.before}));
  input.addEventListener('blur',()=>finishInline());
  input.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Escape'&&!e.isComposing){e.preventDefault();finishInline(true);}else if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)&&!e.isComposing){e.preventDefault();finishInline();}});
  input.focus();
  input.setSelectionRange(offset,offset);
  send('inline-editing',{active:true,dirty:false});
 }
 function reportError(message,source='',line=0,column=0,stack=''){
  // An extension can inject scripts into this frame. Its failure is not a
  // course failure. Keep the browser's original console error untouched.
  const firstFrame=stack.split('\n').find(value=>/^\s*at\s/.test(value)||/^[^@]*@\w[\w-]*:\/\//.test(value))||'';
  const extensionSource=/^(?:chrome|moz|safari-web)-extension:\/\//i.test(source.trim())||/\b(?:chrome|moz|safari-web)-extension:\/\//i.test(firstFrame);
  // Some injected scripts expose only a basename in ErrorEvent.filename.
  // Match this reported sniffer narrowly, never all SecurityErrors.
  const snifferFile=/(?:^|[\/\s(])(?:get-video-src|video-src-sniff)\.js(?=[:?#)\s]|$)/;
  const knownVideoSniffer=(snifferFile.test(source)||snifferFile.test(firstFrame))&&
   /\b(?:getVideoObj|GetVideoSrc\.(?:scan|getVideoUrls))\b/.test(stack)&&
   /SecurityError|Blocked a frame.*cross-origin frame/.test(message);
  if(extensionSource||knownVideoSniffer){
   console.warn('[源码预览] 浏览器注入脚本报错，未归类为演示故障。',{message,source,line,column,stack});
   return;
  }
  send('error',{message,source,line,column,stack});
 }
 addEventListener('error',e=>reportError(e.message||'资源加载失败',e.filename||'',e.lineno||0,e.colno||0,String(e.error?.stack||'')));
 addEventListener('unhandledrejection',e=>reportError(String(e.reason?.message||e.reason),'',0,0,String(e.reason?.stack||'')));


 addEventListener('message',e=>{
  const d=e.data;if(e.source!==parent||d?.channel!=='source-demo'||d.nonce!==nonce)return;
  if(d.action==='flush-inline'){finishInline();send('inline-flushed',{requestId:d.requestId});return;}
  if(d.action==='inspect'){send('inspect-result',{requestId:d.requestId,items:elements().filter(el=>el.getBoundingClientRect().width>0&&valid(el,bindings.get(idOf(el)))).map(info)});return;}
  if(d.action==='configure'||d.action==='apply'){
   queue=queue.catch(()=>{}).then(async()=>{
    try{await apply(d.model||{bindings:[],patches:[]},d.required);editing=!!d.editing;markTextTargets();send('model-applied',{requestId:d.requestId,ok:true});report();}
    catch(error){send('model-applied',{requestId:d.requestId,ok:false,message:error.message});}
   });
  }
 });
 document.addEventListener('click',e=>{
  if(!editing)return;let el=e.target.closest?.('[shuku-edit-id]');
  // A marked <br> or other non-editable child must not swallow its editable text parent.
  while(el&&!valid(el,bindings.get(idOf(el))))el=el.parentElement?.closest('[shuku-edit-id]');
  if(!el)return;const b=bindings.get(idOf(el));
  if(!valid(el,b)){if(b)send('unsupported',{message:'此元素重复渲染或内容已变化，暂不支持替换'});return;}
  e.preventDefault();e.stopImmediatePropagation();selected=el;send('selected',{selection:info(el)});
  if(b.kind==='text')beginInline(el,e);
 },true);
 // Reapply temporary feedback only while a node still matches its baseline or last accepted edit.
 // Unexpected dynamic values remain untouched. No React internals, wrappers or source markers are injected.
 new MutationObserver(schedule).observe(document.documentElement,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['src','shuku-edit-id','style','class','hidden']});
 addEventListener('load',schedule,true);addEventListener('resize',schedule);document.addEventListener('scroll',()=>{if(selected?.isConnected&&valid(selected,bindings.get(idOf(selected)))){const r=selected.getBoundingClientRect();send('selection-position',{selection:{id:idOf(selected),x:r.x,y:r.y,width:r.width,height:r.height}});}},true);
 // ---- Workbench protocol (Claude-style editor): element picking, live style preview, comment pins.
 // Additive: hosts that never send wb-* messages see the original behaviour.
 const wb={mode:'off',selected:null,flash:null,pins:[],styles:new Map()};
 const wbStyle=document.createElement('style');
 wbStyle.textContent='[data-wb-hover]{outline:1.5px solid rgba(47,124,246,.6)!important;outline-offset:1px!important}[data-wb-selected]{outline:2px solid #2f7cf6!important;outline-offset:2px!important}[data-wb-anchor]{outline:2px dashed #e07a1f!important;outline-offset:3px!important}[data-wb-flash]{outline:3px solid #e07a1f!important;outline-offset:4px!important;transition:outline-offset .3s}#wb-pins{position:fixed;inset:0;pointer-events:none;z-index:2147483646}#wb-pins button{position:fixed;pointer-events:auto;transform:translate(-4px,-100%);min-width:64px;height:64px;padding:0 14px;border-radius:32px 32px 32px 6px;border:4px solid #fff;background:#e07a1f;color:#fff;font:800 30px/1 Inter,sans-serif;box-shadow:0 6px 16px rgba(0,0,0,.3);cursor:pointer}#wb-pins button[data-status="resolved"]{background:#9a948c;opacity:.75}#wb-pins button[data-active]{background:#2f7cf6}html[data-wb-mode="comment"],html[data-wb-mode="comment"] *{cursor:crosshair!important}';
 (document.head||document.documentElement).append(wbStyle);
 const wbText=el=>(el.innerText||el.textContent||'').replace(/\s+/g,' ').trim();
 const wbPath=el=>{const root=document.getElementById('root');const path=[];for(let node=el;node&&node!==root&&node.parentElement;node=node.parentElement)path.unshift([...node.parentElement.children].indexOf(node));return path;};
 const wbAt=path=>{let node=document.getElementById('root');for(const i of path||[]){node=node?.children[i];if(!node)return null;}return node;};
 const wbKind=el=>{const tag=el.tagName.toLowerCase();if(tag==='img')return 'image';if(tag==='svg'||el.closest('svg'))return 'icon';const b=bindings.get(idOf(el)||'');if(b?.kind==='text')return 'text';if(!el.children.length||[...el.children].every(c=>c.tagName==='BR'))return wbText(el)?'text':'shape';return 'group';};
 const WB_PROPS=['display','flexDirection','flexWrap','alignItems','justifyContent','gap','paddingTop','paddingRight','paddingBottom','paddingLeft','marginTop','marginRight','marginBottom','marginLeft','width','height','backgroundColor','backgroundImage','opacity','borderTopLeftRadius','borderTopStyle','borderTopColor','borderTopWidth','borderRightWidth','borderBottomWidth','borderLeftWidth','boxShadow','filter','fontFamily','fontSize','fontWeight','color','textAlign','lineHeight','letterSpacing','fontStyle','textDecorationLine','textTransform','textShadow','transform','mixBlendMode','objectFit','objectPosition','flexGrow','flexShrink','flexBasis','aspectRatio','position','gridTemplateColumns'];
 function wbInfo(el){
  const cs=getComputedStyle(el),style={};for(const k of WB_PROPS)style[k]=cs[k];
  const own={};for(let i=0;i<el.style.length;i++){const k=el.style[i];own[k.replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]=el.style.getPropertyValue(k);}
  const r=el.getBoundingClientRect(),chain=[];
  for(let node=el.parentElement;node&&node!==document.body;node=node.parentElement){const id=idOf(node);if(id)chain.unshift({id,tag:node.tagName.toLowerCase(),text:wbText(node).slice(0,24)});}
  const parent=el.parentElement?getComputedStyle(el.parentElement):null;
  return {id:idOf(el),tag:el.tagName.toLowerCase(),kind:wbKind(el),text:wbText(el).slice(0,400),className:typeof el.className==='string'?el.className:'',alt:el.getAttribute('alt')||'',src:el.tagName==='IMG'?(el.currentSrc||el.src).slice(0,200000):undefined,
   rect:{x:r.x,y:r.y,width:r.width,height:r.height},style,inline:own,chain,path:wbPath(el),parentLayout:parent?{display:parent.display,direction:parent.flexDirection}:null,
   editableText:bindings.get(idOf(el)||'')?.kind==='text',editableImage:bindings.get(idOf(el)||'')?.kind==='image',viewport:{width:innerWidth,height:innerHeight}};
 }
 function wbMark(attr,el){for(const node of document.querySelectorAll('['+attr+']'))if(node!==el)node.removeAttribute(attr);if(el&&!el.hasAttribute(attr))el.setAttribute(attr,'');}
 const wbFind=id=>id?byId(id).find(el=>el.getBoundingClientRect().width>0)||byId(id)[0]||null:null;
 function wbPins(){
  let host=document.getElementById('wb-pins');if(!host){host=document.createElement('div');host.id='wb-pins';document.body.append(host);}
  host.replaceChildren(...wb.pins.map(pin=>{
   const anchor=wbFind(pin.id),r=anchor?.getBoundingClientRect();
   const x=r&&r.width?r.x+r.width*pin.fx:pin.fx*innerWidth,y=r&&r.width?r.y+r.height*pin.fy:pin.fy*innerHeight;
   const b=document.createElement('button');b.type='button';b.textContent=String(pin.number);b.dataset.status=pin.status;if(pin.active)b.dataset.active='';
   b.style.left=x+'px';b.style.top=y+'px';b.title=pin.text||'';
   b.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();send('wb-pin',{commentId:pin.commentId});});
   return b;
  }));
 }
 function wbRefresh(){wbMark('data-wb-selected',wb.mode==='select'?wbFind(wb.selected):null);wbPins();}
 function wbPick(e,final){
  if(wb.mode==='off')return null;
  let el=e.target instanceof Element?e.target:null;if(!el||el.closest('#wb-pins'))return null;
  if(el.closest('[data-shuku-inline-editor]')){if(wb.mode!=='comment')return null;finishInline();}
  // Converted slides often stack full-size absolutely positioned boxes: pick the smallest box under the
  // pointer that actually draws something (text, image, icon or a filled shape), like a design tool would.
  const root=document.getElementById('root'),area=n=>{const r=n.getBoundingClientRect();return r.width*r.height;};
  const stack=(document.elementsFromPoint?.(e.clientX,e.clientY)||[]).filter(n=>n instanceof Element&&n!==root&&root?.contains(n)&&!n.closest('#wb-pins')&&!n.hasAttribute('data-shuku-inline-editor')&&area(n)>4);
  const visible=n=>{const k=wbKind(n);if(k!=='group')return true;const cs=getComputedStyle(n);return cs.backgroundColor!=='rgba(0, 0, 0, 0)'||cs.backgroundImage!=='none'||parseFloat(cs.borderTopWidth)>0;};
  const drawn=stack.filter(n=>visible(n)&&(wbKind(n)!=='text'||wbText(n))).sort((a,b)=>area(a)-area(b));
  if(drawn.length)el=drawn[0];else if(stack.length)el=stack.sort((a,b)=>area(a)-area(b))[0];
  if(el.closest('svg')&&el.tagName.toLowerCase()!=='svg')el=el.closest('svg');
  // Prefer an element the source can address; fall back to the clicked element (the host can assign an id).
  const addressed=el.closest('[shuku-edit-id]');
  return {el,addressed};
 }
 addEventListener('click',e=>{
  if(wb.mode==='off')return;const hit=wbPick(e);if(!hit)return;
  const r=hit.el.getBoundingClientRect(),anchor=hit.addressed&&(wb.mode==='comment'||hit.addressed===hit.el)?hit.addressed:hit.el;const ar=anchor.getBoundingClientRect();
  const point={x:e.clientX,y:e.clientY,fx:ar.width?(e.clientX-ar.x)/ar.width:e.clientX/innerWidth,fy:ar.height?(e.clientY-ar.y)/ar.height:e.clientY/innerHeight};
  if(wb.mode==='comment'){e.preventDefault();e.stopImmediatePropagation();send('wb-pick',{mode:'comment',element:wbInfo(anchor),point});return;}
  send('wb-pick',{mode:'select',element:wbInfo(hit.el),addressed:hit.addressed&&hit.addressed!==hit.el?wbInfo(hit.addressed):null,point,clickRect:{x:r.x,y:r.y,width:r.width,height:r.height}});
  // The picked element may sit under a transparent overlay: start inline text editing on it directly.
  const b=bindings.get(idOf(hit.el)||'');
  if(editing&&b?.kind==='text'&&valid(hit.el,b)&&!hit.el.contains(e.target)){e.preventDefault();e.stopImmediatePropagation();selected=hit.el;send('selected',{selection:info(hit.el)});beginInline(hit.el,e);}
 },true);
 addEventListener('mousemove',e=>{if(wb.mode==='off'){wbMark('data-wb-hover',null);return;}const hit=wbPick(e);wbMark('data-wb-hover',hit?(wb.mode==='comment'&&hit.addressed?hit.addressed:hit.el):null);},true);
 addEventListener('mouseleave',()=>wbMark('data-wb-hover',null));
 addEventListener('message',e=>{
  const d=e.data;if(e.source!==parent||d?.channel!=='source-demo'||d.nonce!==nonce||!String(d.action).startsWith('wb-'))return;
  if(d.action==='wb-mode'){if(d.mode==='comment')finishInline();wb.mode=d.mode||'off';document.documentElement.dataset.wbMode=wb.mode;if(wb.mode==='off')wbMark('data-wb-hover',null);wbRefresh();}
  else if(d.action==='wb-select'){wb.selected=d.id||null;wbRefresh();const el=wbFind(d.id);if(d.id&&el&&d.report)send('wb-info',{requestId:d.requestId,element:wbInfo(el)});else if(d.report)send('wb-info',{requestId:d.requestId,element:null});}
  else if(d.action==='wb-anchor'){wbMark('data-wb-anchor',wbFind(d.id));}
  else if(d.action==='wb-flash'){const el=wbFind(d.id);if(el){el.scrollIntoView?.({block:'nearest'});wbMark('data-wb-flash',el);setTimeout(()=>el.removeAttribute('data-wb-flash'),1200);}}
  else if(d.action==='wb-style'){for(const el of byId(d.id)){for(const [k,v] of Object.entries(d.style||{})){const prop=k.replace(/[A-Z]/g,c=>'-'+c.toLowerCase());if(v===null||v==='')el.style.removeProperty(prop);else el.style.setProperty(prop,String(v));}}wbPins();}
  else if(d.action==='wb-pins'){wb.pins=d.pins||[];wbPins();}
  else if(d.action==='wb-resolve'){const el=wbAt(d.path);send('wb-info',{requestId:d.requestId,element:el?wbInfo(el):null});}
  else if(d.action==='wb-elements'){const listed=[...new Set([...elements(),...document.querySelectorAll('#root img')])];send('wb-elements',{requestId:d.requestId,items:listed.filter(el=>el.getBoundingClientRect().width>0).map(el=>{const r=el.getBoundingClientRect();return {id:idOf(el),tag:el.tagName.toLowerCase(),kind:wbKind(el),text:wbText(el).slice(0,80),alt:el.getAttribute('alt')||'',src:el.tagName==='IMG'?(el.currentSrc||el.src):undefined,path:wbPath(el),rect:{x:r.x,y:r.y,width:r.width,height:r.height}};})});}
 });
 addEventListener('resize',()=>wbPins());document.addEventListener('scroll',()=>wbPins(),true);
 new MutationObserver(()=>{if(wb.pins.length||wb.selected){clearTimeout(wb.t);wb.t=setTimeout(wbRefresh,80);}}).observe(document.getElementById('root')||document.documentElement,{subtree:true,childList:true});
 send('bridge-ready');schedule();
})();
