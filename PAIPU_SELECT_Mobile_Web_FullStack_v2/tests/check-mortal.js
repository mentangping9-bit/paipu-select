const assert=require("node:assert/strict");
const {gzipSync}=require("node:zlib");
const original=require("./fixture.json");
require("../public/converter.js");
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
 console.log("PASS: paste submits once, only PAIPU receives the report filename, scores and selections round-trip, previous transfer links still open");
}
check().catch(e=>{console.error(e);process.exitCode=1;});
