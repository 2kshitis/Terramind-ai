import {NextRequest,NextResponse} from "next/server";
export async function GET(req:NextRequest){
 const q=new URLSearchParams({start:req.nextUrl.searchParams.get("start")??"",end:req.nextUrl.searchParams.get("end")??""});
 try {const r=await fetch((process.env.API_URL??"http://localhost:8000")+"/v1/scenes?"+q,{cache:"no-store",signal:AbortSignal.timeout(20000)});return NextResponse.json(await r.json(),{status:r.status});}
 catch{return NextResponse.json({detail:"Catalogue unavailable"},{status:503});}
}
