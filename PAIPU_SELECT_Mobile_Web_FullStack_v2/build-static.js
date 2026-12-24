const fs=require('node:fs'),path=require('node:path');
const root=__dirname,out=path.join(root,'static-dist');
fs.rmSync(out,{recursive:true,force:true});fs.mkdirSync(out,{recursive:true});
const backend='https://paipu-select.onrender.com';
const build=(process.env.RENDER_GIT_COMMIT||'local').slice(0,12);
const scripts=['converter.js','mortal-classic.js','mortal-import.js','mortal-home.js','usage.js','link-utils.js','backend.js','clipboard.js','service-status.js','operator-dashboard.js','sanma-jsonl.js','epsilon-jsonl.js','epsilon-convlog.js','app.js'];
for(const name of ['index.html','styles.css','i18n.js',...scripts]){
 let text=fs.readFileSync(path.join(root,'public',name),'utf8');
 if(name==='index.html'){
  // A static deploy must respect the live operator setting on every visit.
  text=text.replace('<body>','<body data-site-mode="loading">');
  text=text.replace('<head>','<head>\n<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'self\' \'wasm-unsafe-eval\'; style-src \'self\'; connect-src \'self\' '+backend+' https://mjai.ekyu.moe/report/ https://gh.ekyu.moe; img-src \'self\'; font-src \'self\'; base-uri \'none\'; object-src \'none\'; form-action \'self\'">');
  text=text.replace('<script src="./i18n.js">','<script src="./backend-config.js"></script><script src="./i18n.js">');
  text=text.replaceAll('href="?setup=1"','href="'+backend+'/?setup=1"');
  text=text.replace(/(src|href)="\.\/([^"?]+\.(?:js|css))"/g,(_,attr,file)=>attr+'="./'+file+'?v='+build+'"');
 }
 fs.writeFileSync(path.join(out,name),text);
}
fs.cpSync(path.join(root,'public','assets'),path.join(out,'assets'),{recursive:true});
fs.copyFileSync(path.join(root,'public','epsilon-convlog_bg.wasm'),path.join(out,'epsilon-convlog_bg.wasm'));
fs.writeFileSync(path.join(out,'backend-config.js'),'globalThis.PaipuBackendOrigin='+JSON.stringify(backend)+';\nif(new URL(location.href).searchParams.get("setup")==="1")location.replace('+JSON.stringify(backend+'/?setup=1')+');\n');
console.log('Static frontend built:',build);
