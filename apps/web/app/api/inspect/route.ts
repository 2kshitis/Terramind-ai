import {NextRequest,NextResponse} from "next/server";
export async function GET(req:NextRequest){
 const q=new URLSearchParams({lat:req.nextUrl.searchParams.get("lat")??"",lon:req.nextUrl.searchParams.get("lon")??""});
 try { const r=await fetch((process.env.API_URL??"http://localhost:8000")+"/v1/inspect?"+q,{cache:"no-store",signal:AbortSignal.timeout(5000)});return NextResponse.json(await r.json(),{status:r.status}); }
 catch {return NextResponse.json({detail:"API unavailable"},{status:503});}
}
