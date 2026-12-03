import express from "express";
import session from "express-session";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import bcrypt from "bcryptjs";
import { google } from "googleapis";
import multer from "multer";
import crypto from "node:crypto";
import { Readable } from "node:stream";
import fs from "node:fs";

const app = express();
const PORT = process.env.PORT || 3000;
const required = ["SESSION_SECRET","PERSOXALT_PASSWORD_HASH","GOOGLE_CLIENT_ID","GOOGLE_CLIENT_SECRET","GOOGLE_REDIRECT_URI","TOKEN_ENCRYPTION_KEY"];
for (const k of required) if (!process.env[k]) throw new Error(`Missing environment variable: ${k}`);
if (!/^[0-9a-f]{64}$/i.test(process.env.TOKEN_ENCRYPTION_KEY)) throw new Error("TOKEN_ENCRYPTION_KEY must be 64 hex characters (32 bytes).");

app.set("trust proxy", 1);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "1mb" }));
app.use(session({
  name: "px.sid",
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", maxAge: 8*60*60*1000 }
}));
app.use("/api/login", rateLimit({windowMs:15*60*1000, max:8, standardHeaders:true, legacyHeaders:false}));

const oauth = new google.auth.OAuth2(process.env.GOOGLE_CLIENT_ID, process.env.GOOGLE_CLIENT_SECRET, process.env.GOOGLE_REDIRECT_URI);
const tokenPath = process.env.TOKEN_FILE || "./private/google-token.enc";
fs.mkdirSync("./private",{recursive:true});
const key = Buffer.from(process.env.TOKEN_ENCRYPTION_KEY,"hex");
function encrypt(obj){
  const iv=crypto.randomBytes(12), cipher=crypto.createCipheriv("aes-256-gcm",key,iv);
  const data=Buffer.concat([cipher.update(JSON.stringify(obj),"utf8"),cipher.final()]);
  return Buffer.concat([iv,cipher.getAuthTag(),data]).toString("base64");
}
function decrypt(s){
  const b=Buffer.from(s,"base64"),iv=b.subarray(0,12),tag=b.subarray(12,28),data=b.subarray(28);
  const d=crypto.createDecipheriv("aes-256-gcm",key,iv);d.setAuthTag(tag);
  return JSON.parse(Buffer.concat([d.update(data),d.final()]).toString("utf8"));
}
function saveTokens(tokens){ fs.writeFileSync(tokenPath,encrypt(tokens),{mode:0o600}); }
function loadTokens(){ if(!fs.existsSync(tokenPath)) return null; return decrypt(fs.readFileSync(tokenPath,"utf8")); }
function auth(req,res,next){ if(!req.session.ok) return res.status(401).json({error:"Login required"}); next(); }
async function driveClient(){
  const t=loadTokens(); if(!t?.refresh_token) throw new Error("Google Drive has not been connected by the owner yet.");
  oauth.setCredentials(t);
  oauth.on("tokens",fresh=>saveTokens({...t,...fresh}));
  return google.drive({version:"v3",auth:oauth});
}
async function workspaceId(drive){
  const q=await drive.files.list({q:"name='PERSOXALT Workspace' and mimeType='application/vnd.google-apps.folder' and trashed=false",fields:"files(id,name)",pageSize:1});
  if(q.data.files?.length) return q.data.files[0].id;
  const made=await drive.files.create({requestBody:{name:"PERSOXALT Workspace",mimeType:"application/vnd.google-apps.folder"},fields:"id"});
  return made.data.id;
}
app.get("/api/status",(req,res)=>res.json({loggedIn:!!req.session.ok,driveConnected:!!loadTokens()}));
app.post("/api/login",async(req,res)=>{
  const password=String(req.body?.password||"");
  if(password.length<1) return res.status(400).json({error:"Enter your PERSOXALT password."});
  const ok=await bcrypt.compare(password,process.env.PERSOXALT_PASSWORD_HASH);
  if(!ok) return res.status(401).json({error:"Incorrect password."});
  req.session.regenerate(err=>{if(err)return res.status(500).json({error:"Session error"});req.session.ok=true;res.json({ok:true});});
});
app.post("/api/logout",(req,res)=>req.session.destroy(()=>res.json({ok:true})));
app.get("/owner/google/connect",(req,res)=>{
  const state=crypto.randomBytes(24).toString("hex");
  req.session.oauthState=state;
  const url=oauth.generateAuthUrl({access_type:"offline",prompt:"consent",scope:["https://www.googleapis.com/auth/drive.file"],state});
  res.redirect(url);
});
app.get("/owner/google/callback",async(req,res)=>{
  try{
    if(!req.query.code) return res.status(400).send("Missing authorization code.");
    if(!req.query.state || String(req.query.state)!==req.session.oauthState) return res.status(403).send("OAuth state check failed.");
    delete req.session.oauthState;
    const {tokens}=await oauth.getToken(String(req.query.code));
    if(!tokens.refresh_token && !loadTokens()) return res.status(400).send("Google did not return a refresh token. Revoke the app's prior access and connect again.");
    saveTokens({...loadTokens(),...tokens});
    res.send("PERSOXALT owner connection saved securely. You may close this page.");
  }catch(e){res.status(500).send("Google connection failed. Check server configuration.");}
});
app.get("/api/files",auth,async(req,res)=>{
  try{const d=await driveClient(),parent=await workspaceId(d);
    const r=await d.files.list({q:`'${parent}' in parents and trashed=false`,fields:"files(id,name,mimeType,size,modifiedTime)",pageSize:1000,orderBy:"folder,name"});
    res.json({files:r.data.files||[]});
  }catch(e){res.status(503).json({error:e.message});}
});
const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:100*1024*1024}});
app.post("/api/files",auth,upload.single("file"),async(req,res)=>{
  if(!req.file)return res.status(400).json({error:"Choose a file."});
  try{const d=await driveClient(),parent=await workspaceId(d);
    const r=await d.files.create({requestBody:{name:req.file.originalname,parents:[parent]},media:{mimeType:req.file.mimetype||"application/octet-stream",body:BufferToStream(req.file.buffer)},fields:"id,name,mimeType,size"});
    res.json(r.data);
  }catch(e){res.status(503).json({error:e.message});}
});
function BufferToStream(buffer){ return Readable.from(buffer); }
app.get("/api/files/:id/download",auth,async(req,res)=>{
  try{const d=await driveClient(),r=await d.files.get({fileId:req.params.id,alt:"media"},{responseType:"stream"});r.data.pipe(res);}
  catch(e){res.status(404).json({error:"File unavailable."});}
});
app.delete("/api/files/:id",auth,async(req,res)=>{
  try{const d=await driveClient();await d.files.delete({fileId:req.params.id});res.json({ok:true});}
  catch(e){res.status(400).json({error:"Could not delete file."});}
});
app.use(express.static("public"));
app.listen(PORT,()=>console.log(`PERSOXALT backend listening on ${PORT}`));
