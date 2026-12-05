import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
const root = new URL('./public/',import.meta.url);
const assets = new Map([['/','index.html'],['/index.html','index.html'],['/style.css','style.css'],['/app.mjs','app.mjs'],['/model.mjs','model.mjs'],['/graph.mjs','graph.mjs'],['/demo.mjs','demo.mjs']]);
const types={html:'text/html; charset=utf-8',css:'text/css; charset=utf-8',mjs:'text/javascript; charset=utf-8'};
export const createStudioServer = () => createServer(async (req,res)=>{
 res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
 res.setHeader('X-Content-Type-Options','nosniff');
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405);res.end();return;}
 const path=assets.get(req.url);
 if(!path){res.writeHead(404);res.end();return;}
 try{const body=await readFile(new URL(path,root));res.writeHead(200,{'Content-Type':types[path.split('.').at(-1)]});res.end(req.method==='HEAD'?undefined:body);}catch{res.writeHead(500);res.end();}
});
export const startStudio = (port=4179) => {
 if(!Number.isInteger(port)||port<1||port>65535)throw new Error('Invalid port');
 const server=createStudioServer();
 server.on('error',error=>{console.error(error.message);process.exitCode=1;});
 server.listen(port,'127.0.0.1',()=>console.log('nanoState Co-Creator: http://127.0.0.1:'+port));
 return server;
};
if(process.argv[1] && fileURLToPath(import.meta.url)===resolve(process.argv[1]))startStudio(Number(process.argv[2]??4179));
