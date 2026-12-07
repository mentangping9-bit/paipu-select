const assert=require("node:assert/strict");
const {gzipSync}=require("node:zlib");
const original=require("./fixture.json");
require("../public/converter.js");
require("../public/link-utils.js");
require("../public/mortal-classic.js");
require("../public/mortal-import.js");
const p=globalThis.PaipuMortal, parser=globalThis.NagaParser;
const root="https://mjai.ekyu.moe", file="a1234567890bcdef.json", direct=root+"/report/"+file;
const viewer=root+"/killerducky/?data="+encodeURIComponent("/report/"+file)+"&hand=2";
const source=JSON.stringify({split_logs:original.log.map(hand=>({...original,log:[hand]})),review:{rating:50}});
async function check(){
 for(const s of [direct,viewer,root+"/killerducky/index.html?data="+encodeURIComponent(direct)])assert.equal(p.reportUrl(s),direct);
 assert.equal(p.reportUrl(direct.replace(".json",".html")),direct.replace(".json",".html"));
 for(const link of [direct.replace(root,root+".example.org"),root+"/killerducky/?data=https://example.com/r.json",viewer+"&data=/report/"+file,direct+"?id=1",direct.replace("https://","https://user@"),root+"/report/../file.json"]){assert.throws(()=>p.reportUrl(link));}
 assert.deepEqual(p.parseReport(source),original);
 assert.throws(()=>p.parseReport('{"split_logs":[null]}'));
 const rounds=parser.parseText(JSON.stringify(p.parseReport(source)));
 const links=parser.urlsForSelection(rounds,new Set([1,8]),true).split("\n");
 assert.deepEqual(links.map(x=>parser.parseUrlJSON(x).log[0][16][1]),[original.log[1][16][1],original.log[8][16][1]]);
 const scored=structuredClone(original);scored.log=scored.log.slice(0,1);
 scored.log[0][16]=["和了",[5800,-4800,0,0],[0,1,0,"25符3飜4800点","七対子(2飜)","ドラ(1飜)"]];
 const selected=parser.urlsForSelection(parser.parseText(JSON.stringify(scored)),new Set([0]),true);
 assert.deepEqual(parser.parseUrlJSON(selected).log[0][16],scored.log[0][16]);
 const urls=[1,8].map(i=>"https://tenhou.net/5/#json="+encodeURIComponent(JSON.stringify({...original,log:[original.log[i]]})));
 for(const sep of ["\n","\r\n"," "])assert.deepEqual(p.editorList(urls.join(sep)).map(x=>x.log[0]),[original.log[1],original.log[8]]);
 assert.equal(p.editorList(viewer),null);
 assert.deepEqual(p.localRecord(source),original);
 assert.deepEqual(p.localRecord(JSON.stringify(original)),original);
 assert.deepEqual(p.localRecord(urls.join(" ")).map(x=>x.log[0]),[original.log[1],original.log[8]]);
 assert.equal(p.localRecord(viewer),null);
 for(const [type,bytes] of [["g",gzipSync(JSON.stringify(original))],["u",Buffer.from(JSON.stringify(original))]]){
  assert.deepEqual(await p.unpackRecord("#mortal="+type+"."+bytes.toString("base64url")),original);
 }
 let requests=0;
 const api=async(path,options)=>{
  requests++;assert.equal(path,"/api/mortal/import");assert.equal(options.method,"POST");assert.deepEqual(JSON.parse(options.body),{report:file});
  return Response.json({record:original});
 };
 assert.deepEqual(await p.readReport(viewer,api),original);assert.deepEqual(await p.readReport(direct,api),original);assert.equal(requests,1);
 const denied=async()=>{requests++;return Response.json({error:"denied",upstream_status:403},{status:503});};
 await assert.rejects(p.readReport(direct.replace("a123","b123"),denied),err=>err.upstream===403&&err.message==="denied");assert.equal(requests,2);
 const input=new EventTarget();input.value="";let imports=0;p.onPaste(input,()=>imports++);
 input.dispatchEvent(new Event("paste"));input.value=viewer;const event=new Event("input");event.inputType="insertFromPaste";input.dispatchEvent(event);
 await new Promise(resolve=>setTimeout(resolve,8));assert.equal(imports,1);
 input.value="invalid";input.dispatchEvent(event);await new Promise(resolve=>setTimeout(resolve,8));assert.equal(imports,1);
 input.value=urls.join(" ");input.dispatchEvent(event);await new Promise(resolve=>setTimeout(resolve,8));assert.equal(imports,2);
 // Exercise the maintenance form, including the real receiver's #json format.
 const {runInNewContext}=require("node:vm"),home=require("node:fs").readFileSync(require.resolve("../public/mortal-home.js"),"utf8");
 function homeForm(value,permission){
  const form=new EventTarget(),input=new EventTarget(),error={hidden:true},loc={};
  input.value=value;
  runInNewContext(home,{document:{getElementById:k=>({mortalHomeForm:form,mortalHomeInput:input,mortalHomeError:error})[k],documentElement:{dataset:{mortalRemote:permission}}},
   window:new EventTarget(),location:{assign:u=>loc.url=u},PaipuMortal:p,PaipuClassic:globalThis.PaipuClassic,PaipuI18n:{error:s=>s},URL,encodeURIComponent});
  form.dispatchEvent(new Event("submit",{cancelable:true}));return {loc,error};
 }
 const closed=homeForm(viewer,"paused");assert.equal(closed.loc.url,undefined);assert.equal(closed.error.hidden,false);
 assert.match(homeForm(viewer,"ready").loc.url,/#report=a1234567890bcdef.json$/);
 const localURL=new URL(homeForm(urls.join(" "),"paused").loc.url,"https://paipu-select.onrender.com/");
 assert.equal(localURL.search,"?source=mortal");
 const localHands=parser.parseText(decodeURIComponent(localURL.hash.slice(6)));
 assert.deepEqual(localHands.map(h=>[h.roundNo,h.honba]),[1,8].map(i=>original.log[i][0].slice(0,2)));

 const shareURL="https://mahjongsoul.game.yo-star.com/kr/?paipu=260414-dbec76ec-6e86-41cb-9cde-84bab7a26134_a782529436";
 const keyboardText="작혼 패보 "+shareURL+"&tracking=test";
 let shareCalls=0;
 const form=new EventTarget(), shareInput=new EventTarget();
 const shareButton={disabled:false}, shareStatus={hidden:true}, shareError={hidden:true}, next={};
 const readSharedReplay=value=>p.readSharedReplay(value,async(path,options)=>{
  shareCalls++;
  assert.equal(path,"https://ricochet.cn/api/naga/analyze_majsoul_step1");
  assert.equal(options.credentials,"omit");
  assert.equal(options.redirect,"error");
  assert.deepEqual(Object.fromEntries(options.body),{url:shareURL,game_index:"-1",id:"-1",ret_format:"v2",src:"mjs"});
  return Response.json({status:1,data:urls.map(text=>({text}))});
 });
 runInNewContext(home,{document:{getElementById:k=>({
  mortalHomeForm:form,mortalHomeInput:shareInput,mortalHomeError:shareError,
  mortalHomeSubmit:shareButton,mortalHomeStatus:shareStatus,
 })[k]},window:new EventTarget(),location:{assign:u=>next.url=u},
 PaipuMortal:{...p,readSharedReplay},PaipuClassic:globalThis.PaipuClassic,PaipuI18n:{t:s=>s,error:s=>s},URL,encodeURIComponent});
 const replacement=new Event("input");replacement.inputType="insertReplacementText";
 shareInput.dispatchEvent(new Event("paste"));shareInput.value=keyboardText;shareInput.dispatchEvent(replacement);
 shareInput.dispatchEvent(replacement);
 await new Promise(resolve=>setTimeout(resolve,180));
 assert.equal(shareCalls,1);
 assert.equal(shareError.hidden,true);
 assert.equal(shareButton.disabled,false);
 const originalFromShare=p.localRecord(decodeURIComponent(next.url.split("#shared-replay=")[1]));
 assert.deepEqual(originalFromShare.map(part=>part.log[0]),[original.log[1],original.log[8]]);
 console.log("PASS: Classic and KillerDucky inputs remain compatible; a mobile replay paste makes one guest lookup and preserves the selected hands");
}
check().catch(e=>{console.error(e);process.exitCode=1;});
